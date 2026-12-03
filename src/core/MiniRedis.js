import fs from 'node:fs';
import { HashMap } from '../ds/HashMap.js';
import { MinHeap } from '../ds/MinHeap.js';
import { LRU } from '../ds/LRU.js';
import { Trie } from '../ds/Trie.js';
import { DoublyLinkedList } from '../ds/DoublyLinkedList.js';
import { SortedSet } from '../ds/SortedSet.js';

const COMMANDS = new Set(['ping', 'set', 'get', 'del', 'exists', 'expire', 'pexpireat', 'ttl', 'incr',
  'lpush', 'rpush', 'lrange', 'zadd', 'zrange', 'zrevrange', 'keys', 'dbsize']);
const WRONGTYPE = 'WRONGTYPE Operation against a key holding the wrong kind of value';
const INT_RE = /^-?\d+$/;

function toInt(x, what = 'value') {
  const s = String(x);
  if (!INT_RE.test(s)) throw new Error(`${what} is not an integer or out of range`);
  return Number(s);
}

export class MiniRedis {
  constructor({ maxKeys = Infinity, persistPath = null, cleanEveryMs = 1000 } = {}) {
    this.data = new HashMap();
    this.heap = new MinHeap();
    this.lru = new LRU();
    this.trie = new Trie();
    this.maxKeys = maxKeys;
    this.persistPath = persistPath;
    this.replaying = false;
    if (persistPath) this._replay();
    this.timer = setInterval(() => this._cleanExpired(), cleanEveryMs);
    this.timer.unref();                       // don't keep the process alive
  }
  close() { clearInterval(this.timer); }

  /* ---------- the one entry point ---------- */
  execute(args) {
    if (!Array.isArray(args) || !args.length) throw new Error('empty command');
    const name = String(args[0]).toLowerCase();
    if (!COMMANDS.has(name)) throw new Error(`unknown command '${args[0]}'`);
    return this[name](...args.slice(1).map(String));
  }

  /* ---------- internals ---------- */
  _get(key, touch = true) {
    const e = this.data.get(key);
    if (!e) return undefined;
    if (e.expiresAt !== null && e.expiresAt <= Date.now()) { this._del(key); return undefined; }  // lazy expiry
    if (touch) this.lru.touch(key);
    return e;
  }
  _del(key) {
    if (!this.data.has(key)) return false;
    this.data.delete(key); this.lru.remove(key); this.trie.delete(key);
    return true;
  }
  _put(key, entry) {
    const isNew = !this.data.has(key);
    this.data.set(key, entry);
    this.lru.touch(key);
    if (isNew) this.trie.insert(key);
    if (entry.expiresAt !== null) this.heap.push({ key, at: entry.expiresAt });
    while (this.data.size > this.maxKeys) {                 // LRU eviction
      const victim = this.lru.oldest();
      this._del(victim);
      this._log(['DEL', victim]);
    }
  }
  _cleanExpired() {
    const now = Date.now();
    for (;;) {
      const top = this.heap.peek();
      if (!top || top.at > now) break;          // root not due, so nothing else is
      this.heap.pop();
      const e = this.data.get(top.key);
      if (e && e.expiresAt === top.at) this._del(top.key);   // ignore stale entries
    }
  }
  _log(args) {
    if (this.persistPath && !this.replaying)
      fs.appendFileSync(this.persistPath, JSON.stringify(args) + '\n');
  }
  _replay() {
    if (!fs.existsSync(this.persistPath)) return;
    this.replaying = true;
    try {
      for (const line of fs.readFileSync(this.persistPath, 'utf8').split('\n')) {
        if (!line) continue;
        try { this.execute(JSON.parse(line)); } catch { /* skip corrupt line */ }
      }
    } finally {
      this.replaying = false;
    }
  }
  _typed(key, type, create) {
    let e = this._get(key);
    if (e && e.type !== type) throw new Error(WRONGTYPE);
    if (!e && create) { e = { type, value: create(), expiresAt: null }; this._put(key, e); }
    return e;
  }

  /* ---------- commands ---------- */
  ping(msg) { return msg ?? 'PONG'; }
  dbsize() { return this.data.size; }

  // SET key value [EX seconds | PX milliseconds]
  set(key, value, ...opts) {
    if (key === undefined || value === undefined) throw new Error("wrong number of arguments for 'set'");
    let expiresAt = null;
    for (let i = 0; i < opts.length; i += 2) {
      const opt = String(opts[i]).toUpperCase();
      if (opt !== 'EX' && opt !== 'PX') throw new Error(`syntax error near '${opts[i]}'`);
      if (opts[i + 1] === undefined) throw new Error('syntax error');
      const n = toInt(opts[i + 1]);
      if (n <= 0) throw new Error("invalid expire time in 'set' command");
      expiresAt = Date.now() + (opt === 'EX' ? n * 1000 : n);
    }
    this._put(key, { type: 'string', value: String(value), expiresAt });
    this._log(['SET', key, value]);
    if (expiresAt !== null) this._log(['PEXPIREAT', key, String(expiresAt)]);
    return 'OK';
  }
  get(key) {
    const e = this._get(key);
    if (!e) return null;
    if (e.type !== 'string') throw new Error(WRONGTYPE);
    return e.value;
  }
  del(...keys) {
    let n = 0;
    for (const k of keys) {
      const alive = this._get(k, false);          // expired keys don't count
      if (alive && this._del(k)) { n++; this._log(['DEL', k]); }
    }
    return n;
  }
  exists(...keys) {
    let n = 0;
    for (const k of keys) if (this._get(k, false)) n++;
    return n;
  }
  expire(key, secs) {
    return this.pexpireat(key, String(Date.now() + toInt(secs) * 1000));
  }
  pexpireat(key, ms) {
    const at = toInt(ms);
    const e = this._get(key, false);
    if (!e) return 0;
    e.expiresAt = at;
    this.heap.push({ key, at });
    this._log(['PEXPIREAT', key, String(at)]);
    return 1;
  }
  ttl(key) {
    const e = this._get(key, false);
    if (!e) return -2;
    if (e.expiresAt === null) return -1;
    return Math.ceil((e.expiresAt - Date.now()) / 1000);
  }
  incr(key) {
    const e = this._get(key);
    if (e && e.type !== 'string') throw new Error(WRONGTYPE);
    const n = (e ? toInt(e.value) : 0) + 1;
    if (e) e.value = String(n);
    else this._put(key, { type: 'string', value: String(n), expiresAt: null });
    this._log(['INCR', key]);
    return n;
  }
  lpush(key, ...vals) {
    if (!vals.length) throw new Error("wrong number of arguments for 'lpush'");
    const e = this._typed(key, 'list', () => new DoublyLinkedList());
    for (const v of vals) e.value.unshift(v);
    this._log(['LPUSH', key, ...vals]);
    return e.value.size;
  }
  rpush(key, ...vals) {
    if (!vals.length) throw new Error("wrong number of arguments for 'rpush'");
    const e = this._typed(key, 'list', () => new DoublyLinkedList());
    for (const v of vals) e.value.push(v);
    this._log(['RPUSH', key, ...vals]);
    return e.value.size;
  }
  lrange(key, start, stop) {
    let s = toInt(start), t = toInt(stop);
    const e = this._typed(key, 'list');
    if (!e) return [];
    const arr = [...e.value], n = arr.length;
    if (s < 0) s += n;
    if (t < 0) t += n;
    s = Math.max(0, s);
    if (s > t) return [];
    return arr.slice(s, t + 1);
  }
  // ZADD key score member [score member ...]
  zadd(key, ...pairs) {
    if (!pairs.length || pairs.length % 2) throw new Error("wrong number of arguments for 'zadd'");
    const parsed = [];
    for (let i = 0; i < pairs.length; i += 2) {
      const sc = Number(pairs[i]);
      if (!Number.isFinite(sc)) throw new Error('value is not a valid float');
      parsed.push([sc, String(pairs[i + 1])]);
    }
    const e = this._typed(key, 'zset', () => new SortedSet());
    let added = 0;
    for (const [sc, m] of parsed) added += e.value.add(sc, m);
    this._log(['ZADD', key, ...pairs]);
    return added;
  }
  _zrange(key, start, stop, flags, rev) {
    const s = toInt(start), t = toInt(stop);
    const e = this._typed(key, 'zset');
    if (!e) return [];
    const f = flags.map(x => String(x).toUpperCase());
    const pairs = e.value.range(s, t, rev !== f.includes('REV'));
    return f.includes('WITHSCORES') ? pairs.flat() : pairs.map(p => p[0]);
  }
  zrange(key, start, stop, ...flags) { return this._zrange(key, start, stop, flags, false); }
  zrevrange(key, start, stop, ...flags) { return this._zrange(key, start, stop, flags, true); }

  // KEYS prefix   (also accepts "prefix*" and "*")
  keys(prefix = '') {
    return this.trie.startsWith(String(prefix).replace(/\*$/, '')).filter(k => this._get(k, false));
  }
}
