export { MiniRedis } from './core/MiniRedis.js';
export { createTcpServer, runLine } from './server/tcp.js';
export { createHttpServer } from './server/http.js';
export { MiniRedisClient } from './client/client.js';
export { parse } from './protocol/parser.js';
export * from './ds/HashMap.js';
export * from './ds/MinHeap.js';
export * from './ds/Trie.js';
export * from './ds/SortedSet.js';
export * from './ds/LRU.js';
export * from './ds/DoublyLinkedList.js';

// Cache-aside helper: check the cache, on a MISS ask the real database, then store the result.
// `undefined` results are not cached (they can't be stored as JSON).
export async function cached(db, key, ttlSeconds, loader) {
  const hit = db.get(key);
  if (hit !== null) return JSON.parse(hit);          // HIT
  const fresh = await loader();                      // MISS -> real database
  if (fresh !== undefined) db.set(key, JSON.stringify(fresh), 'EX', String(ttlSeconds));
  return fresh;
}
