# @mansoorali6266/mini-redis

A small Redis-like in-memory store built from scratch with classic data structures:
hash map, min-heap, LRU (hash map + doubly linked list), AVL tree and trie.
Zero dependencies. Node.js 18+.

## Install

    npm install @mansoorali6266/mini-redis

## Three ways to use it

### 1. Embedded (Express, Fastify, NestJS, scripts)

```js
import { MiniRedis, cached } from '@mansoorali6266/mini-redis';

const db = new MiniRedis({ maxKeys: 1000, persistPath: './data.aof' });

db.set('otp', '4821', 'EX', 60);
db.get('otp');          // '4821'
db.ttl('otp');          // seconds left

// cache-aside: the database is queried only on a MISS
const user = await cached(db, 'user:42', 300, () => User.findById(42).lean());
```

You can also run any command as an array: `db.execute(['SET', 'name', 'Ali'])`.

### 2. Standalone server (TCP)

    npx @mansoorali6266/mini-redis --port 6380 --http 8080 --aof data.aof --max-keys 1000

```js
import { MiniRedisClient } from '@mansoorali6266/mini-redis/client';

const c = new MiniRedisClient({ port: 6380 });
await c.set('otp', '4821', 60);
console.log(await c.get('otp'));
c.close();
```

The wire protocol is one command per line (plain text like `SET a 1` or a JSON array like `["SET","a","1"]`),
and one JSON reply per line: `{"ok":true,"data":"OK","tookMs":0.03}`.

### 3. HTTP (React, Vue, Angular, curl, Python)

```js
const r = await fetch('http://localhost:8080/command', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ command: 'GET user:42' }),   // or { args: ['GET', 'user:42'] }
});
const { ok, data, error, tookMs } = await r.json();
```

```bash
curl -X POST http://localhost:8080/command -H "content-type: application/json" -d '{"command":"SET name Ali EX 60"}'
```

## Commands

| Command | Meaning | Example |
|---|---|---|
| SET | Store a value (optional `EX seconds` or `PX ms`) | `SET name Ali EX 60` |
| GET | Read a value | `GET name` |
| DEL | Delete keys, returns how many were removed | `DEL a b` |
| EXISTS | Count of given keys that exist | `EXISTS name` |
| EXPIRE | Expire key after N seconds | `EXPIRE otp 60` |
| PEXPIREAT | Expire key at a Unix time in ms | `PEXPIREAT otp 1767225600000` |
| TTL | Seconds left (-1 no expiry, -2 missing) | `TTL otp` |
| INCR | Add 1 to an integer | `INCR visits` |
| LPUSH / RPUSH | Add to the head / tail of a list | `LPUSH recent item9` |
| LRANGE | Read part of a list (negative indexes allowed) | `LRANGE recent 0 -1` |
| ZADD | Add members with scores | `ZADD board 90 Ali 75 Sara` |
| ZRANGE / ZREVRANGE | Read sorted by score (`WITHSCORES` optional) | `ZREVRANGE board 0 9` |
| KEYS | Find keys by prefix (`user:`, `user:*`, `*`) | `KEYS user:` |
| DBSIZE | Number of keys | `DBSIZE` |
| PING | Health check | `PING` |

## Options

| Option | CLI flag | Default | Meaning |
|---|---|---|---|
| `maxKeys` | `--max-keys` | unlimited | Evict the least recently used key above this count |
| `persistPath` | `--aof` | none | Append-only log file, replayed on restart |
| `cleanEveryMs` | | 1000 | How often the active expiry cleaner runs |
| | `--port` | 6380 | TCP port |
| | `--http` | 8080 | HTTP port |
| | `--host` | 127.0.0.1 | Bind address (use `0.0.0.0` inside Docker) |

## How it works

| Problem | Data structure | File |
|---|---|---|
| Find value by key | Hash map (chaining + resize) | `src/ds/HashMap.js` |
| Which key expires next | Min-heap | `src/ds/MinHeap.js` |
| Evict least recently used key | Hash map + doubly linked list | `src/ds/LRU.js` |
| Leaderboards | AVL tree + hash map | `src/ds/SortedSet.js` |
| Prefix search (`KEYS user:`) | Trie | `src/ds/Trie.js` |
| Lists | Doubly linked list | `src/ds/DoublyLinkedList.js` |
| Restore after restart | Append-only log (AOF) | `src/core/MiniRedis.js` |

**Expiry has two layers.** Every read checks `expiresAt` (lazy expiry), and a timer peeks at the
min-heap root and pops only keys that are due (active expiry) — it never scans all keys.
If a key is overwritten, its old heap entry is ignored because its time no longer matches.

**Persistence.** Every write is appended to the log as JSON. Relative expiries are stored as
absolute times (`PEXPIREAT`), so TTLs survive restarts correctly.

## Limits

- Node.js only. Browsers must use the HTTP server.
- ESM package (`import`). From CommonJS use `const { MiniRedis } = await import('@mansoorali6266/mini-redis')`.
- No authentication, replication, transactions or pub/sub. **Do not expose the ports to the public internet.**
- The AOF uses synchronous appends and is never compacted, so it grows over time.

## License

MIT
