import { HashMap } from './HashMap.js';

// Sorted set = AVL tree ordered by (score, member) + hash map member -> score.

const h = n => (n ? n.h : 0);
const upd = n => { n.h = 1 + Math.max(h(n.l), h(n.r)); };
const cmp = (a, b) => a.score - b.score || (a.member < b.member ? -1 : a.member > b.member ? 1 : 0);

function rotR(y) { const x = y.l; y.l = x.r; x.r = y; upd(y); upd(x); return x; }
function rotL(x) { const y = x.r; x.r = y.l; y.l = x; upd(x); upd(y); return y; }
function balance(n) {
  upd(n);
  const b = h(n.l) - h(n.r);
  if (b > 1)  { if (h(n.l.l) < h(n.l.r)) n.l = rotL(n.l); return rotR(n); }
  if (b < -1) { if (h(n.r.r) < h(n.r.l)) n.r = rotR(n.r); return rotL(n); }
  return n;
}
function insert(n, k) {
  if (!n) return { score: k.score, member: k.member, l: null, r: null, h: 1 };
  const c = cmp(k, n);
  if (c < 0) n.l = insert(n.l, k); else if (c > 0) n.r = insert(n.r, k);
  return balance(n);
}
function remove(n, k) {
  if (!n) return null;
  const c = cmp(k, n);
  if (c < 0) n.l = remove(n.l, k);
  else if (c > 0) n.r = remove(n.r, k);
  else {
    if (!n.l) return n.r;
    if (!n.r) return n.l;
    let m = n.r; while (m.l) m = m.l;           // in-order successor
    const succ = { score: m.score, member: m.member };
    n.score = succ.score; n.member = succ.member;
    n.r = remove(n.r, succ);
  }
  return balance(n);
}

export class SortedSet {
  constructor() { this.root = null; this.scores = new HashMap(); }
  get size() { return this.scores.size; }
  score(member) { return this.scores.get(member); }
  add(score, member) {
    const had = this.scores.has(member);
    if (had) this.root = remove(this.root, { score: this.scores.get(member), member });
    this.root = insert(this.root, { score, member });
    this.scores.set(member, score);
    return had ? 0 : 1;
  }
  delete(member) {
    if (!this.scores.has(member)) return 0;
    this.root = remove(this.root, { score: this.scores.get(member), member });
    this.scores.delete(member);
    return 1;
  }
  range(start, stop, rev = false) {              // in-order walk with early stop
    const n = this.size;
    if (start < 0) start += n;
    if (stop < 0) stop += n;
    start = Math.max(0, start); stop = Math.min(n - 1, stop);
    const out = []; let i = 0;
    if (start > stop) return out;
    const walk = node => {
      if (!node || i > stop) return;
      walk(rev ? node.r : node.l);
      if (i > stop) return;
      if (i >= start) out.push([node.member, node.score]);
      i++;
      walk(rev ? node.l : node.r);
    };
    walk(this.root);
    return out;
  }
}
