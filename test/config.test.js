import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readConfig } from '../src/config.js';

test('has defaults that work with the documented docker-compose.yaml', () => {
  const config = readConfig({});
  assert.equal(config.gatewayUrl, 'http://kroki:8000');
  assert.equal(config.advertisedHost, 'pele');
  assert.equal(config.advertisedPort, config.port);
  assert.equal(config.render.images, false);
});

test('the advertised port defaults to the one listened on', () => {
  const config = readConfig({ KROKI_PELE_PORT: '9000', KROKI_PELE_ADDRESS: 'diagrams' });
  assert.deepEqual([config.advertisedHost, config.advertisedPort], ['diagrams', 9000]);
});

test('rejects invalid values', () => {
  assert.throws(() => readConfig({ KROKI_PELE_PORT: '70000' }), /KROKI_PELE_PORT/);
  assert.throws(() => readConfig({ KROKI_PELE_IMAGES: 'yes' }), /KROKI_PELE_IMAGES/);
  assert.throws(() => readConfig({ KROKI_PELE_ADDRESS: 'http://pele' }), /KROKI_PELE_ADDRESS/);
});
