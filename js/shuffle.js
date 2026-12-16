// Order of the answer buttons. Pure functions, no DOM.
// An "order" is a list where order[shownPosition] = the index of that choice in play.choices.
// Scoring and saving always use the original index, never the shown position.

// Small seeded random number generator (mulberry32), so tests are repeatable.
export function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fisher-Yates shuffle of 0..n-1. With 2 or more choices the result is never the
// original order, so a choice written first in the data never stays first by luck.
export function shuffleOrder(n, rng = Math.random) {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`cannot shuffle ${n} choices`);
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i -= 1) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (n >= 2 && order.every((v, i) => v === i)) order.push(order.shift());
  return order;
}

// The index in play.choices for the button at this shown position.
export function originalIndex(order, shownPosition) {
  if (!Number.isInteger(shownPosition) || shownPosition < 0 || shownPosition >= order.length) {
    throw new RangeError(`position ${shownPosition} is not on screen`);
  }
  return order[shownPosition];
}
