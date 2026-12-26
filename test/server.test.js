import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { PELE_VERSION, readConfig } from '../src/config.js';
import { RenderPool } from '../src/pool.js';
import { createServer } from '../src/server.js';
import { listen } from './helpers.js';

const config = readConfig({ KROKI_PELE_MAX_BODY_SIZE: '100000' });
const pool = new RenderPool(config);
const server = createServer(pool, config);
let url;

before(async () => {
  url = await listen(server);
});
after(async () => {
  server.close();
  server.closeAllConnections();
  await pool.close();
});

const convert = (body, path = '/pele/svg') => fetch(url + path, { method: 'POST', body });

const examples = new URL('../examples/', import.meta.url);
for (const file of readdirSync(examples)) {
  test(`renders ${file}`, async () => {
    const response = await convert(readFileSync(new URL(file, examples), 'utf8'));
    const svg = await response.text();
    assert.equal(response.status, 200, svg);
    assert.match(response.headers.get('content-type'), /^image\/svg\+xml/);
    assert.match(svg, /^<svg [^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.match(svg, /<\/svg>$/);
  });
}

test('gives the same diagram the same output', async () => {
  const source = 'flowchart LR\n  accTitle: Two steps\n  A --> B';
  const [first, second, other] = await Promise.all(
    [source, source, source + ' --> C'].map(async (text) => (await convert(text)).text())
  );
  assert.equal(first, second);
  const id = (svg) => /\sid="([^"]+)"/.exec(svg)[1];
  assert.notEqual(id(first), id(other));
});

test('ignores diagram options', async () => {
  assert.equal((await convert('flowchart LR\n  A --> B', '/pele/svg?limit=1&images=true')).status, 200);
});

test('reports a syntax error with its position', async () => {
  const response = await convert('flowchart LR\n  A --> B[[');
  assert.equal(response.status, 400);
  const { error } = await response.json();
  assert.equal(error.name, 'PeleError');
  assert.match(error.message, /^Parse error on line 2/);
  assert.equal(error.line, 2);
  assert.ok(error.column > 0);
  assert.equal(error.stacktrace, undefined);
});

test('leaves the position out when there is none', async () => {
  const response = await convert('not a diagram');
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    error: { name: 'PeleError', message: 'No diagram type detected for the given text.' },
  });
});

test('limits the size of the source', async () => {
  assert.equal((await convert('flowchart LR\n' + ' '.repeat(60_000))).status, 400);
  const response = await convert('x'.repeat(200_000));
  assert.equal(response.status, 413);
  assert.match((await response.json()).error.message, /100000 bytes/);
});

test('leaves images out, and unsafe links', async () => {
  const image = 'flowchart LR\n  A@{ img: "https://example.com/a.png", label: "A", w: 60, h: 60 }';
  assert.doesNotMatch(await (await convert(image)).text(), /example\.com/);
  const link = (href) => `flowchart LR\n  A --> B\n  click A "${href}"`;
  assert.match(await (await convert(link('https://example.com'))).text(), /href="https:\/\/example\.com/);
  assert.doesNotMatch(await (await convert(link('javascript:alert(1)'))).text(), /javascript:/);
});

test('answers only its own endpoints', async () => {
  assert.equal((await convert('flowchart LR', '/pele/png')).status, 404);
  assert.equal((await fetch(url + '/pele/svg')).status, 405);
  const health = await fetch(url + '/health');
  assert.deepEqual(await health.json(), { status: 'pass', version: { pele: PELE_VERSION } });
});
