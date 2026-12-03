import { HashMap } from './HashMap.js';
import { DoublyLinkedList } from './DoublyLinkedList.js';

// Recency tracker: front of the list = most recently used, back = least recently used.
export class LRU {
  constructor() { this.list = new DoublyLinkedList(); this.nodes = new HashMap(); }
  touch(key) {
    const n = this.nodes.get(key);
    if (n) this.list.moveToFront(n);
    else this.nodes.set(key, this.list.unshift(key));
  }
  remove(key) {
    const n = this.nodes.get(key);
    if (n) { this.list.removeNode(n); this.nodes.delete(key); }
  }
  oldest() { return this.list.back(); }
}
