import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { MiniRedis, createTcpServer, createHttpServer, MiniRedisClient } from '../src/index.js';

test('TCP server + client', async () => {
  const db = new MiniRedis();
  const server = createTcpServer(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const c = new MiniRedisClient({ port: server.address().port });
  try {
    assert.equal(await c.ping(), 'PONG');
    assert.equal(await c.set('otp', '4821', 60), 'OK');
    assert.equal(await c.get('otp'), '4821');
    assert.ok((await c.ttl('otp')) > 0);
    const [a, b] = await Promise.all([c.incr('n'), c.incr('n')]);   // pipelined, in order
    assert.deepEqual([a, b], [1, 2]);
    await assert.rejects(c.send('NOPE'), /unknown command/);
    assert.equal(await c.get('missing'), null);
  } finally {
    c.close(); server.close(); db.close();
  }
});

test('client rejects when server is unreachable', async () => {
  const c = new MiniRedisClient({ port: 1 });
  await assert.rejects(c.get('x'));
});

test('HTTP server', async () => {
  const db = new MiniRedis();
  const server = createHttpServer(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}/command`;
  const post = async body => {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    return { status: r.status, cors: r.headers.get('access-control-allow-origin'), json: await r.json() };
  };
  try {
    let r = await post(JSON.stringify({ command: 'SET name "Ali Khan" EX 60' }));
    assert.equal(r.status, 200); assert.equal(r.json.ok, true); assert.equal(r.cors, '*');
    r = await post(JSON.stringify({ args: ['GET', 'name'] }));
    assert.equal(r.json.data, 'Ali Khan'); assert.equal(typeof r.json.tookMs, 'number');
    r = await post(JSON.stringify({ command: 'BAD' }));
    assert.equal(r.json.ok, false);
    r = await post('not json');
    assert.equal(r.status, 400);
    r = await post(JSON.stringify({}));
    assert.equal(r.status, 400);
    const pre = await fetch(url, { method: 'OPTIONS' });
    assert.equal(pre.status, 204);
    const nf = await fetch(url.replace('/command', '/nope'));
    assert.equal(nf.status, 404);
  } finally {
    server.close(); db.close();
  }
});
