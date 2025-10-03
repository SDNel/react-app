// labs/ui-workspace/mocks/mock-registry.js
export class MockRegistry {
  constructor() {
    this.reals = [];             // array of x
    this.pairs = [];             // array of { a, b }
    this._subs = new Set();
  }
  subscribe(fn)  { this._subs.add(fn); }
  unsubscribe(fn){ this._subs.delete(fn); }
  _emit()        { for (const fn of this._subs) try { fn(); } catch {} }

  addReal(x = (Math.random()-0.5)*4) {
    this.reals.push(x);
    this._emit();
  }
  addPair(a = (Math.random()-0.5)*3, b = Math.random()*2+0.5) {
    this.pairs.push({ a, b: Math.abs(b) });
    this._emit();
  }
  clear() {
    this.reals.length = 0;
    this.pairs.length = 0;
    this._emit();
  }
}
