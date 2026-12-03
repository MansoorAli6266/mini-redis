import net from 'node:net';

// Promise-based TCP client. Replies come back in the same order as requests.
export class MiniRedisClient {
  constructor({ host = '127.0.0.1', port = 6380 } = {}) {
    this.queue = []; this.buf = ''; this.closed = false;
    this.sock = net.connect(port, host);
    this.sock.setEncoding('utf8');
    this.ready = new Promise((res, rej) => {
      this.sock.once('connect', res);
      this.sock.once('error', rej);
    });
    this.ready.catch(() => {});                       // avoid unhandled rejection; send() re-throws
    this.sock.on('data', chunk => {
      this.buf += chunk;
      let i;
      while ((i = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, i); this.buf = this.buf.slice(i + 1);
        const p = this.queue.shift();
        if (!p) continue;
        let msg;
        try { msg = JSON.parse(line); } catch { p.rej(new Error('invalid reply from server')); continue; }
        msg.ok ? p.res(msg.data) : p.rej(new Error(msg.error));
      }
    });
    const failAll = err => { for (const p of this.queue.splice(0)) p.rej(err); };
    this.sock.on('error', failAll);
    this.sock.on('close', () => { this.closed = true; failAll(new Error('connection closed')); });
  }
  async send(...args) {
    await this.ready;
    if (this.closed) throw new Error('connection closed');
    return new Promise((res, rej) => {
      this.queue.push({ res, rej });
      this.sock.write(JSON.stringify(args.map(String)) + '\n');
    });
  }
  ping() { return this.send('PING'); }
  set(k, v, ex) { return ex ? this.send('SET', k, v, 'EX', ex) : this.send('SET', k, v); }
  get(k) { return this.send('GET', k); }
  del(...k) { return this.send('DEL', ...k); }
  exists(...k) { return this.send('EXISTS', ...k); }
  expire(k, s) { return this.send('EXPIRE', k, s); }
  ttl(k) { return this.send('TTL', k); }
  incr(k) { return this.send('INCR', k); }
  lpush(k, ...v) { return this.send('LPUSH', k, ...v); }
  rpush(k, ...v) { return this.send('RPUSH', k, ...v); }
  lrange(k, a, b) { return this.send('LRANGE', k, a, b); }
  zadd(k, score, member) { return this.send('ZADD', k, score, member); }
  zrange(k, a, b, ...f) { return this.send('ZRANGE', k, a, b, ...f); }
  zrevrange(k, a, b, ...f) { return this.send('ZREVRANGE', k, a, b, ...f); }
  keys(prefix = '') { return this.send('KEYS', prefix); }
  dbsize() { return this.send('DBSIZE'); }
  close() { this.sock.end(); }
}
