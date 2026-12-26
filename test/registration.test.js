import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { PELE_VERSION, readConfig } from '../src/config.js';
import { Registration } from '../src/registration.js';
import { listen } from './helpers.js';

const log = { info() {}, warn() {} };

// Answers with the given statuses in turn, then with the last one, and records the requests.
async function gateway(t, answer) {
  const requests = [];
  const waiting = [];
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    const call = `${request.method} ${request.url}`;
    requests.push({ call, body: body && JSON.parse(body), authorization: request.headers.authorization });
    response.writeHead(answer(call, requests.length)).end();
    for (const check of waiting) check();
  });
  const url = await listen(server);
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const received = (count) =>
    new Promise((resolve) => {
      const check = () => requests.length >= count && resolve();
      waiting.push(check);
      check();
    });
  return { url, requests, received };
}

function register(url, env = {}) {
  const config = readConfig({ KROKI_GATEWAY_URL: url, KROKI_PELE_HEARTBEAT_INTERVAL_MS: '20', ...env });
  const registration = new Registration(config, { retryMs: 5, log });
  registration.start();
  return registration;
}

test('registers, sends heartbeats and unregisters', async (t) => {
  const { url, requests, received } = await gateway(t, (call) => (call.startsWith('POST') ? 201 : 200));
  const registration = register(url, {
    KROKI_COMPANION_REGISTRATION_TOKEN: 's3cr3t',
    KROKI_PELE_ADDRESS: 'diagrams:9000',
  });
  await received(3);
  await registration.stop();
  assert.deepEqual(requests[0].body, {
    name: 'pele',
    version: PELE_VERSION,
    formats: ['svg'],
    host: 'diagrams',
    port: 9000,
  });
  const calls = requests.map(({ call }) => call);
  assert.deepEqual(calls.slice(0, 3), ['POST /services', 'PUT /services/pele/heartbeat', 'PUT /services/pele/heartbeat']);
  assert.equal(calls.at(-1), 'DELETE /services/pele');
  assert.ok(requests.every(({ authorization }) => authorization === 'Bearer s3cr3t'));
});

test('registers again when the gateway has forgotten it', async (t) => {
  const { url, requests, received } = await gateway(t, (call) => (call.startsWith('PUT') ? 404 : 201));
  const registration = register(url);
  await received(3);
  await registration.stop();
  assert.deepEqual(
    requests.slice(0, 3).map(({ call }) => call),
    ['POST /services', 'PUT /services/pele/heartbeat', 'POST /services']
  );
});

test('keeps trying while the name is taken, and does not unregister another companion', async (t) => {
  const { url, requests, received } = await gateway(t, () => 422);
  const registration = register(url);
  await received(3);
  await registration.stop();
  assert.ok(requests.every(({ call }) => call === 'POST /services'));
});

test('stops while the gateway is unreachable', async () => {
  const registration = register('http://127.0.0.1:1');
  await registration.stop();
});
