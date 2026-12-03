#!/usr/bin/env node
import { MiniRedis, createTcpServer, createHttpServer } from './index.js';

const argv = process.argv.slice(2);
if (argv.includes('--help') || argv.includes('-h')) {
  console.log(`Usage: mini-redis [options]

  --port <n>       TCP port (default 6380)
  --http <n>       HTTP port (default 8080)
  --host <addr>    Bind address (default 127.0.0.1)
  --aof <file>     Append-only log file for persistence
  --max-keys <n>   Evict least recently used keys above this count`);
  process.exit(0);
}

const arg = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i > -1 && argv[i + 1] !== undefined ? argv[i + 1] : def;
};
const num = (name, def) => {
  const v = Number(arg(name, def));
  if (Number.isNaN(v)) { console.error(`--${name} must be a number`); process.exit(1); }
  return v;
};

const db = new MiniRedis({ maxKeys: num('max-keys', Infinity), persistPath: arg('aof', null) });
const host = arg('host', '127.0.0.1');
const tcpPort = num('port', 6380), httpPort = num('http', 8080);

const onError = (what, port) => err => {
  console.error(err.code === 'EADDRINUSE' ? `${what} port ${port} is already in use` : err.message);
  process.exit(1);
};
const tcp = createTcpServer(db).on('error', onError('TCP', tcpPort))
  .listen(tcpPort, host, () => console.log(`TCP  on ${host}:${tcpPort}`));
const web = createHttpServer(db).on('error', onError('HTTP', httpPort))
  .listen(httpPort, host, () => console.log(`HTTP on ${host}:${httpPort}  (POST /command)`));

const shutdown = () => {
  db.close(); tcp.close(); web.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
