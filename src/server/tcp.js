import net from 'node:net';
import { performance } from 'node:perf_hooks';
import { parse } from '../protocol/parser.js';

const MAX_LINE = 1024 * 1024;   // 1 MB per command

// Runs one command (plain text or a JSON array) and returns { ok, data | error, tookMs }.
export function runLine(db, line) {
  const t0 = performance.now();
  try {
    const args = Array.isArray(line) ? line : line.startsWith('[') ? JSON.parse(line) : parse(line);
    const data = db.execute(args);
    return { ok: true, data, tookMs: performance.now() - t0 };
  } catch (e) {
    return { ok: false, error: e.message, tookMs: performance.now() - t0 };
  }
}

export function createTcpServer(db) {
  return net.createServer(sock => {
    sock.setEncoding('utf8');
    let buf = '';
    sock.on('data', chunk => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (line) sock.write(JSON.stringify(runLine(db, line)) + '\n');
      }
      if (buf.length > MAX_LINE) {
        sock.end(JSON.stringify({ ok: false, error: 'command too long' }) + '\n');
        buf = '';
      }
    });
    sock.on('error', () => {});
  });
}
