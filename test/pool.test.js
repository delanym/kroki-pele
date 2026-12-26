import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RenderPool } from '../src/pool.js';

const script = new URL('./fixture-worker.js', import.meta.url);

test('stops a render that takes too long, and keeps serving', async (t) => {
  const pool = new RenderPool({ workers: 1, timeoutMs: 300 }, script);
  t.after(() => pool.close());
  const slow = pool.render('hang');
  const queued = pool.render('next');
  await assert.rejects(slow, { status: 408, name: 'TimeoutError' });
  assert.equal(await queued, 'next');
});

test('replaces a worker that crashes', async (t) => {
  const pool = new RenderPool({ workers: 1, timeoutMs: 5_000 }, script);
  t.after(() => pool.close());
  await assert.rejects(pool.render('crash'), { status: 500 });
  await assert.rejects(pool.render('throw'), { status: 500, stacktrace: /unexpected/ });
  assert.equal(await pool.render('next'), 'next');
});

test('queues more renders than it has workers', async (t) => {
  const pool = new RenderPool({ workers: 2, timeoutMs: 5_000 }, script);
  t.after(() => pool.close());
  const sources = Array.from({ length: 20 }, (_, i) => `diagram ${i}`);
  assert.deepEqual(await Promise.all(sources.map((source) => pool.render(source))), sources);
});

test('rejects what is left when it closes', async () => {
  const pool = new RenderPool({ workers: 1, timeoutMs: 5_000 }, script);
  const results = Promise.allSettled([pool.render('hang'), pool.render('queued')]);
  await pool.close();
  assert.deepEqual((await results).map(({ reason }) => reason.status), [503, 503]);
  await assert.rejects(pool.render('late'), { status: 503 });
});
