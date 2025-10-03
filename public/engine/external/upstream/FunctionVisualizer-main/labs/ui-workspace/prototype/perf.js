export function debounce(fn, wait) {
  let t; return function(...args) {
    clearTimeout(t);
    t = setTimeout(() => fn.apply(this, args), wait);
  };
}

export function rafThrottle(fn) {
  let locked = false, lastArgs = null;
  return function(...args) {
    lastArgs = args;
    if (locked) return;
    locked = true;
    requestAnimationFrame(() => { locked = false; fn.apply(this, lastArgs); });
  };
}
