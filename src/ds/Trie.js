// Prefix tree used for `KEYS prefix*` lookups.
export class Trie {
  constructor() { this.root = { c: new Map(), end: false }; }
  insert(word) {
    let n = this.root;
    for (const ch of word) {
      if (!n.c.has(ch)) n.c.set(ch, { c: new Map(), end: false });
      n = n.c.get(ch);
    }
    n.end = true;
  }
  delete(word) {
    const path = []; let n = this.root;
    for (const ch of word) {
      const next = n.c.get(ch);
      if (!next) return;
      path.push([n, ch]); n = next;
    }
    n.end = false;
    for (let i = path.length - 1; i >= 0; i--) {       // prune empty branches
      const [p, ch] = path[i], child = p.c.get(ch);
      if (child.end || child.c.size) break;
      p.c.delete(ch);
    }
  }
  startsWith(prefix) {
    let n = this.root;
    for (const ch of prefix) { n = n.c.get(ch); if (!n) return []; }
    const out = [];
    const walk = (node, s) => {
      if (node.end) out.push(s);
      for (const [ch, nx] of node.c) walk(nx, s + ch);
    };
    walk(n, prefix);
    return out;
  }
}
