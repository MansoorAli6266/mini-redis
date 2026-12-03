// Doubly linked list with sentinel head/tail nodes. O(1) push, unshift, remove, move.
export class DoublyLinkedList {
  constructor() {
    this.head = {}; this.tail = {};
    this.head.next = this.tail; this.tail.prev = this.head;
    this.size = 0;
  }
  _link(node, prev, next) {
    node.prev = prev; node.next = next; prev.next = node; next.prev = node;
    this.size++; return node;
  }
  unshift(v) { return this._link({ value: v }, this.head, this.head.next); }
  push(v)    { return this._link({ value: v }, this.tail.prev, this.tail); }
  removeNode(n) { n.prev.next = n.next; n.next.prev = n.prev; this.size--; return n.value; }
  moveToFront(n) { this.removeNode(n); this._link(n, this.head, this.head.next); }
  front() { return this.size ? this.head.next.value : undefined; }
  back() { return this.size ? this.tail.prev.value : undefined; }
  shift() { return this.size ? this.removeNode(this.head.next) : undefined; }
  pop() { return this.size ? this.removeNode(this.tail.prev) : undefined; }
  *[Symbol.iterator]() { for (let n = this.head.next; n !== this.tail; n = n.next) yield n.value; }
}
