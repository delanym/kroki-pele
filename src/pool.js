import { Worker } from 'node:worker_threads';

export class RenderError extends Error {
  constructor(status, { name, message, line, column, stacktrace }) {
    super(message);
    this.name = name;
    this.status = status;
    this.line = line;
    this.column = column;
    this.stacktrace = stacktrace;
  }

  toJSON() {
    const { name, message, line, column, stacktrace } = this;
    return { name, message, line, column, stacktrace };
  }
}

// Pele is synchronous, so a diagram that takes too long can only be stopped from another thread.
// Each worker renders one diagram at a time; one that times out or crashes is replaced.
export class RenderPool {
  #script;
  #options;
  #timeoutMs;
  #workers = new Set();
  #idle = [];
  #queue = [];
  #closed = false;

  constructor({ workers, timeoutMs, render }, script = new URL('./worker.js', import.meta.url)) {
    this.#script = script;
    this.#options = render;
    this.#timeoutMs = timeoutMs;
    for (let i = 0; i < workers; i++) this.#spawn();
  }

  render(source) {
    if (this.#closed) return Promise.reject(shuttingDown());
    return new Promise((resolve, reject) => {
      this.#queue.push({ source, resolve, reject });
      this.#next();
    });
  }

  async close() {
    this.#closed = true;
    for (const job of this.#queue.splice(0)) job.reject(shuttingDown());
    await Promise.all([...this.#workers].map((slot) => slot.worker.terminate()));
  }

  #spawn() {
    const worker = new Worker(this.#script, {
      workerData: this.#options,
      resourceLimits: { maxOldGenerationSizeMb: 256 },
    });
    const slot = { worker, job: undefined, timer: undefined, failure: undefined };
    worker.on('message', ({ svg, error }) => {
      const job = this.#finish(slot);
      if (job === undefined) return;
      this.#idle.push(slot);
      if (error === undefined) job.resolve(svg);
      else job.reject(new RenderError(error.diagram ? 400 : 500, error));
      this.#next();
    });
    worker.on('error', (error) => {
      slot.failure = error;
    });
    // Emitted after `error`, and after terminate().
    worker.on('exit', () => {
      this.#workers.delete(slot);
      this.#idle = this.#idle.filter((other) => other !== slot);
      this.#finish(slot)?.reject(this.#closed ? shuttingDown() : crashed(slot.failure));
      if (!this.#closed) {
        this.#spawn();
        this.#next();
      }
    });
    this.#workers.add(slot);
    this.#idle.push(slot);
  }

  #next() {
    while (this.#idle.length > 0 && this.#queue.length > 0) {
      const slot = this.#idle.shift();
      slot.job = this.#queue.shift();
      slot.timer = setTimeout(() => {
        this.#finish(slot).reject(
          new RenderError(408, {
            name: 'TimeoutError',
            message: `The diagram took longer than ${this.#timeoutMs} ms to render.`,
          })
        );
        slot.worker.terminate();
      }, this.#timeoutMs);
      slot.worker.postMessage(slot.job.source);
    }
  }

  #finish(slot) {
    clearTimeout(slot.timer);
    const { job } = slot;
    slot.job = undefined;
    return job;
  }
}

function crashed(error) {
  if (error?.code === 'ERR_WORKER_OUT_OF_MEMORY') {
    return new RenderError(400, { name: 'LimitError', message: 'The diagram needs too much memory to render.' });
  }
  return new RenderError(500, { name: 'Error', message: 'The renderer crashed.', stacktrace: error?.stack });
}

function shuttingDown() {
  return new RenderError(503, { name: 'Error', message: 'The companion is shutting down.' });
}
