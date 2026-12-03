// Hash map with separate chaining. Doubles capacity when load factor > 0.75.
export class HashMap {
  constructor(capacity = 8) {
    this.buckets = new Array(capacity).fill(null);
    this.size = 0;
  }
  _hash(key) {                       // djb2 hash
    let h = 5381;
    for (let i = 0; i < key.length; i++) h = ((h << 5) + h + key.charCodeAt(i)) >>> 0;
    return h;
  }
  _idx(key) { return this._hash(key) % this.buckets.length; }
  set(key, val) {
    const i = this._idx(key);
    for (let n = this.buckets[i]; n; n = n.next) {
      if (n.key === key) { n.val = val; return; }
    }
    this.buckets[i] = { key, val, next: this.buckets[i] };   // chaining
    if (++this.size / this.buckets.length > 0.75) this._resize();
  }
  get(key) {
    for (let n = this.buckets[this._idx(key)]; n; n = n.next) if (n.key === key) return n.val;
    return undefined;
  }
  has(key) {
    for (let n = this.buckets[this._idx(key)]; n; n = n.next) if (n.key === key) return true;
    return false;
  }
  delete(key) {
    const i = this._idx(key);
    let prev = null;
    for (let n = this.buckets[i]; n; prev = n, n = n.next) {
      if (n.key === key) {
        if (prev) prev.next = n.next; else this.buckets[i] = n.next;
        this.size--;
        return true;
      }
    }
    return false;
  }
  *keys() {
    for (let n of this.buckets) for (; n; n = n.next) yield n.key;
  }
  _resize() {
    const old = this.buckets;
    this.buckets = new Array(old.length * 2).fill(null);
    for (let n of old) {
      while (n) {
        const next = n.next, i = this._idx(n.key);
        n.next = this.buckets[i]; this.buckets[i] = n;
        n = next;
      }
    }
  }
}
