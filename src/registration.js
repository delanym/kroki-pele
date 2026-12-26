import { setTimeout as sleep } from 'node:timers/promises';
import { NAME, PELE_VERSION } from './config.js';

const REQUEST_TIMEOUT_MS = 5_000;

// Keeps the companion registered with the gateway:
// https://docs.kroki.io/kroki/extending/#_registration
export class Registration {
  #config;
  #retryMs;
  #log;
  #stopping = new AbortController();
  #registered = false;
  #lastProblem;
  #loop;

  constructor(config, { retryMs = 3_000, log = console } = {}) {
    this.#config = config;
    this.#retryMs = retryMs;
    this.#log = log;
  }

  start() {
    this.#loop = this.#run();
  }

  async stop() {
    this.#stopping.abort();
    await this.#loop;
    if (!this.#registered) return;
    try {
      await this.#request('DELETE', `/services/${NAME}`);
      this.#log.info('Unregistered from the gateway.');
    } catch (error) {
      this.#log.warn(`Could not unregister from the gateway: ${reason(error)}`);
    }
  }

  async #run() {
    const { signal } = this.#stopping;
    while (!signal.aborted) {
      try {
        if (this.#registered) await this.#heartbeat();
        if (!this.#registered) await this.#register();
      } catch (error) {
        // The gateway is starting or restarting. A registration it still has stays valid.
        this.#problem(`Could not reach the gateway at ${this.#config.gatewayUrl}: ${reason(error)}`);
      }
      const healthy = this.#registered && this.#lastProblem === undefined;
      await sleep(healthy ? this.#config.heartbeatMs : this.#retryMs, undefined, { signal }).catch(() => {});
    }
  }

  async #register() {
    const { advertisedHost: host, advertisedPort: port, gatewayUrl } = this.#config;
    const response = await this.#request('POST', '/services', {
      name: NAME,
      version: PELE_VERSION,
      formats: ['svg'],
      host,
      port,
    });
    if (response.status === 201) {
      this.#registered = true;
      this.#lastProblem = undefined;
      this.#log.info(`Registered with ${gatewayUrl} as '${NAME}' ${PELE_VERSION} at ${host}:${port}.`);
      return;
    }
    // 422: the name is taken, for instance by this companion before it was killed. The gateway
    // evicts that registration once its heartbeats stop, so trying again is enough.
    this.#problem(`The gateway refused the registration (${response.status}): ${await response.text()}`);
  }

  async #heartbeat() {
    const response = await this.#request('PUT', `/services/${NAME}/heartbeat`);
    if (response.status === 404) {
      this.#log.info('The gateway no longer knows this companion, registering again.');
      this.#registered = false;
    } else if (response.ok) {
      this.#lastProblem = undefined;
    } else {
      this.#problem(`The gateway refused the heartbeat (${response.status}).`);
    }
  }

  #request(method, path, body) {
    const { gatewayUrl, token } = this.#config;
    return fetch(gatewayUrl + path, {
      method,
      headers: {
        ...(token !== undefined && { Authorization: `Bearer ${token}` }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  }

  // Retries happen every few seconds: log a problem once, not each time.
  #problem(message) {
    if (message !== this.#lastProblem) this.#log.warn(message);
    this.#lastProblem = message;
  }
}

const reason = (error) => error.cause?.message || error.cause?.code || error.message;
