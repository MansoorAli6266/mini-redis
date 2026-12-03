// Example: Mini Redis as a cache + rate limiter in an Express app.
// Run inside a project that has express installed:  npm i express @mansoorali6266/mini-redis
import express from 'express';
import { MiniRedis, cached } from '@mansoorali6266/mini-redis';

const app = express();
const db = new MiniRedis({ maxKeys: 1000, persistPath: './cache.aof' });

// Pretend this is a slow database call (e.g. User.findById(id).lean())
const findUser = async id => {
  await new Promise(r => setTimeout(r, 200));
  return { id, name: `User ${id}` };
};

app.get('/api/users/:id', async (req, res) => {
  const user = await cached(db, `user:${req.params.id}`, 300, () => findUser(req.params.id));
  res.json(user);
});

// Rate limit: max 5 login tries per minute per IP
app.post('/api/login', (req, res) => {
  const k = `login:${req.ip}`;
  const tries = db.incr(k);
  if (tries === 1) db.expire(k, 60);
  if (tries > 5) return res.status(429).json({ error: 'Too many attempts' });
  res.json({ ok: true, tries });
});

app.listen(5000, () => console.log('http://localhost:5000'));
