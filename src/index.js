import { PELE_VERSION, readConfig } from './config.js';
import { RenderPool } from './pool.js';
import { Registration } from './registration.js';
import { createServer } from './server.js';

const config = readConfig();
const pool = new RenderPool(config);
const server = createServer(pool, config);
const registration = new Registration(config);

server.listen(config.port, () => {
  console.info(`Pele ${PELE_VERSION} listening on port ${config.port}.`);
  registration.start();
});

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  // Unregister first, so the gateway sends nothing more, then finish what is in progress.
  await registration.stop();
  await new Promise((resolve) => {
    server.close(resolve);
    server.closeIdleConnections();
  });
  await pool.close();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
