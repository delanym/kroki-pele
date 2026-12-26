// Stands in for src/worker.js, to act out what a real diagram should never do.
import { parentPort } from 'node:worker_threads';

parentPort.on('message', (source) => {
  if (source === 'hang') for (;;);
  if (source === 'crash') process.exit(1);
  if (source === 'throw') throw new Error('unexpected');
  parentPort.postMessage({ svg: source });
});
