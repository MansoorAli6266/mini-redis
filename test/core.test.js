import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MiniRedis, cached, HashMap, MinHeap, SortedSet, Trie, parse } from '../src/index.js';

const tmpFile = name => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mini-redis-')), name);

test('set/get/del', () => {
  const db = new MiniRedis();
  assert.equal(db.set('a', '1'), 'OK'); assert.equal(db.get('a'), '1');
  assert.equal(db.del('a'), 1); assert.equal(db.get('a'), null);
  assert.equal(db.del('a'), 0); db.close();
});

test('expiry removes key automatically (active cleaner)', async () => {
  const db = new MiniRedis({ cleanEveryMs: 50 });
  db.set('otp', '1', 'PX', '100');
  await new Promise(r => setTimeout(r, 250));
  assert.equal(db.data.size, 0, 'cleaner should remove the key without a read');
  assert.equal(db.get('otp'), null); db.close();
});

test('overwriting a key clears its old expiry (stale heap entry ignored)', async () => {
  const db = new MiniRedis({ cleanEveryMs: 20 });
  db.set('k', 'old', 'PX', '50');
  db.set('k', 'new');
  await new Promise(r => setTimeout(r, 120));
  assert.equal(db.get('k'), 'new'); assert.equal(db.ttl('k'), -1); db.close();
});

test('TTL', () => {
  const db = new MiniRedis();
  db.set('k', 'v', 'EX', 60);
  assert.ok(db.ttl('k') > 0 && db.ttl('k') <= 60);
  db.set('p', 'v'); assert.equal(db.ttl('p'), -1);
  assert.equal(db.ttl('nokey'), -2); db.close();
});

test('invalid expire values are rejected', () => {
  const db = new MiniRedis();
  db.set('k', 'v');
  assert.throws(() => db.expire('k', 'abc'), /not an integer/);
  assert.throws(() => db.set('k', 'v', 'EX', '0'), /invalid expire/);
  assert.throws(() => db.set('k', 'v', 'NX'), /syntax error/);
  assert.equal(db.heap.size, 0); db.close();
});

test('INCR', () => {
  const db = new MiniRedis();
  assert.equal(db.incr('visits'), 1); assert.equal(db.incr('visits'), 2);
  db.set('f', '1.5'); assert.throws(() => db.incr('f'), /not an integer/);
  db.rpush('l', 'x'); assert.throws(() => db.incr('l'), /WRONGTYPE/); db.close();
});

test('LRU evicts oldest', () => {
  const db = new MiniRedis({ maxKeys: 2 });
  db.set('a', '1'); db.set('b', '2'); db.get('a'); db.set('c', '3');
  assert.equal(db.exists('b'), 0); assert.equal(db.exists('a'), 1);
  assert.equal(db.dbsize(), 2); assert.deepEqual(db.keys('').sort(), ['a', 'c']); db.close();
});

test('lists', () => {
  const db = new MiniRedis();
  db.rpush('l', 'a', 'b'); db.lpush('l', 'z');
  assert.deepEqual(db.lrange('l', 0, -1), ['z', 'a', 'b']);
  assert.deepEqual(db.lrange('l', -2, -1), ['a', 'b']);
  assert.deepEqual(db.lrange('l', 5, 10), []);
  assert.deepEqual(db.lrange('missing', 0, -1), []);
  db.set('s', 'x'); assert.throws(() => db.lpush('s', 'y'), /WRONGTYPE/);
  assert.equal(db.get('s'), 'x'); db.close();
});

test('leaderboard top 3', () => {
  const db = new MiniRedis();
  [['Ali', 60], ['Sara', 75], ['Omar', 90], ['Hina', 82], ['Zain', 95]].forEach(([n, s]) => db.zadd('board', s, n));
  assert.deepEqual(db.zrevrange('board', 0, 2), ['Zain', 'Omar', 'Hina']);
  assert.deepEqual(db.zrange('board', 0, 1), ['Ali', 'Sara']);
  assert.deepEqual(db.zrange('board', 0, 0, 'WITHSCORES'), ['Ali', 60]);
  assert.equal(db.zadd('board', 99, 'Ali'), 0);                   // update score, not a new member
  assert.deepEqual(db.zrevrange('board', 0, 0), ['Ali']);
  assert.equal(db.zadd('board', 1, 'X', 2, 'Y'), 2);
  assert.deepEqual(db.zrange('board', 0, 1), ['X', 'Y']); db.close();
});

test('prefix keys', () => {
  const db = new MiniRedis(); db.set('user:1', 'a'); db.set('user:2', 'b'); db.set('sess:1', 'c');
  assert.deepEqual(db.keys('user:').sort(), ['user:1', 'user:2']);
  assert.deepEqual(db.keys('user:*').sort(), ['user:1', 'user:2']);
  assert.equal(db.keys('*').length, 3);
  db.del('user:1'); assert.deepEqual(db.keys('user:'), ['user:2']); db.close();
});

test('execute() and parser', () => {
  const db = new MiniRedis();
  assert.deepEqual(parse('SET name "Ali Khan" EX 60'), ['SET', 'name', 'Ali Khan', 'EX', '60']);
  assert.equal(db.execute(parse('set name "Ali Khan"')), 'OK');
  assert.equal(db.execute(['GET', 'name']), 'Ali Khan');
  assert.throws(() => db.execute(['FLY']), /unknown command/);
  assert.throws(() => db.execute([]), /empty command/);
  assert.throws(() => db.execute(['_put', 'x']), /unknown command/); db.close();
});

test('persistence: data returns after restart', () => {
  const file = tmpFile('test.aof');
  const a = new MiniRedis({ persistPath: file });
  a.set('name', 'Ali'); a.set('tmp', 'x', 'EX', 100); a.incr('n'); a.incr('n');
  a.rpush('l', 'x', 'y'); a.zadd('z', 5, 'm'); a.set('gone', '1'); a.del('gone'); a.close();
  const b = new MiniRedis({ persistPath: file });
  assert.equal(b.get('name'), 'Ali');
  assert.ok(b.ttl('tmp') > 0);
  assert.equal(b.get('n'), '2');
  assert.deepEqual(b.lrange('l', 0, -1), ['x', 'y']);
  assert.deepEqual(b.zrange('z', 0, -1, 'WITHSCORES'), ['m', 5]);
  assert.equal(b.exists('gone'), 0); b.close();
  fs.rmSync(path.dirname(file), { recursive: true, force: true });
});

test('persistence: LRU evictions are logged', () => {
  const file = tmpFile('evict.aof');
  const a = new MiniRedis({ persistPath: file, maxKeys: 1 });
  a.set('a', '1'); a.set('b', '2'); a.close();
  const b = new MiniRedis({ persistPath: file });
  assert.equal(b.exists('a'), 0); assert.equal(b.get('b'), '2'); b.close();
  fs.rmSync(path.dirname(file), { recursive: true, force: true });
});

test('cached() helper: hit, miss, undefined', async () => {
  const db = new MiniRedis();
  let calls = 0;
  const load = async () => { calls++; return { id: 42 }; };
  assert.deepEqual(await cached(db, 'u', 60, load), { id: 42 });
  assert.deepEqual(await cached(db, 'u', 60, load), { id: 42 });
  assert.equal(calls, 1);
  assert.equal(await cached(db, 'none', 60, async () => undefined), undefined);
  assert.equal(db.exists('none'), 0); db.close();
});

/* ---------- data structures ---------- */

test('HashMap resize keeps all entries', () => {
  const m = new HashMap();
  for (let i = 0; i < 1000; i++) m.set('k' + i, i);
  assert.equal(m.size, 1000);
  for (let i = 0; i < 1000; i++) assert.equal(m.get('k' + i), i);
  for (let i = 0; i < 1000; i += 2) assert.ok(m.delete('k' + i));
  assert.equal(m.size, 500); assert.equal(m.has('k0'), false); assert.equal(m.has('k1'), true);
});

test('MinHeap pops in sorted order', () => {
  const h = new MinHeap(), nums = Array.from({ length: 500 }, () => Math.random());
  nums.forEach(at => h.push({ at }));
  const out = []; while (h.size) out.push(h.pop().at);
  assert.deepEqual(out, [...nums].sort((a, b) => a - b));
});

test('SortedSet (AVL) stays sorted and balanced under random ops', () => {
  const z = new SortedSet(), ref = new Map();
  for (let i = 0; i < 2000; i++) {
    const m = 'm' + Math.floor(Math.random() * 300), s = Math.floor(Math.random() * 100);
    if (Math.random() < 0.25) { z.delete(m); ref.delete(m); } else { z.add(s, m); ref.set(m, s); }
  }
  const expected = [...ref].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
  assert.deepEqual(z.range(0, -1), expected);
  const height = n => (n ? 1 + Math.max(height(n.l), height(n.r)) : 0);
  assert.ok(height(z.root) <= 1.45 * Math.log2(ref.size + 2), 'AVL height bound');
});

test('Trie insert/delete/startsWith', () => {
  const t = new Trie();
  ['car', 'cart', 'cat', 'dog'].forEach(w => t.insert(w));
  assert.deepEqual(t.startsWith('ca').sort(), ['car', 'cart', 'cat']);
  t.delete('car');
  assert.deepEqual(t.startsWith('car'), ['cart']);
  t.delete('cart');
  assert.deepEqual(t.startsWith('car'), []);
  assert.equal(t.root.c.get('c').c.get('a').c.has('r'), false, 'empty branch pruned');
});
