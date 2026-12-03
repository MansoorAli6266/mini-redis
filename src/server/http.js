import http from 'node:http';
import { runLine } from './tcp.js';

const MAX_BODY = 1024 * 1024;   // 1 MB

// POST /command  with  {"command":"SET a 1"}  or  {"args":["SET","a","1"]}
export function createHttpServer(db, { cors = true } = {}) {
  return http.createServer((req, res) => {
    const headers = { 'content-type': 'application/json' };
    if (cors) {
      headers['access-control-allow-origin'] = '*';
      headers['access-control-allow-headers'] = 'content-type';
      headers['access-control-allow-methods'] = 'POST, OPTIONS';
    }
    const reply = (status, obj) => { res.writeHead(status, headers); res.end(JSON.stringify(obj)); };

    if (req.method === 'OPTIONS') { res.writeHead(204, headers); return res.end(); }
    const path = (req.url || '').split('?')[0];
    if (req.method !== 'POST' || path !== '/command') return reply(404, { ok: false, error: 'not found' });

    let body = '', tooBig = false;
    req.setEncoding('utf8');
    req.on('data', c => {
      if (tooBig) return;
      body += c;
      if (body.length > MAX_BODY) { tooBig = true; reply(413, { ok: false, error: 'body too large' }); req.destroy(); }
    });
    req.on('end', () => {
      if (tooBig) return;
      let payload;
      try { payload = JSON.parse(body); } catch { return reply(400, { ok: false, error: 'bad request: invalid JSON' }); }
      const { command, args } = payload ?? {};
      if (Array.isArray(args)) return reply(200, runLine(db, args.map(String)));
      if (typeof command === 'string') return reply(200, runLine(db, command));
      return reply(400, { ok: false, error: 'bad request: send {"command":"..."} or {"args":[...]}' });
    });
  });
}
