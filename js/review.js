// Review boxes: a missed play goes in box 1 and has to be won back. Pure functions, no DOM.
// review = { [playId]: box }, box is 1, 2 or 3.

export const TOP_BOX = 3;

// A normal play (not from Review): a miss goes to box 1; a right answer changes nothing.
export function afterPlay(review, playId, correct) {
  if (correct) return { ...review };
  return { ...review, [playId]: 1 };
}

// A play answered inside Review: right moves it up a box, right from the top box clears it,
// wrong sends it back to box 1.
export function afterReview(review, playId, correct) {
  const next = { ...review };
  if (!correct) {
    next[playId] = 1;
    return next;
  }
  const box = next[playId];
  if (box === undefined) return next;
  if (box >= TOP_BOX) delete next[playId];
  else next[playId] = box + 1;
  return next;
}

// The plays waiting in review: box 1 first, then box 2, then box 3; data order inside a box.
export function reviewQueue(plays, review) {
  const out = [];
  for (let box = 1; box <= TOP_BOX; box++) {
    for (const p of plays) if (review[p.id] === box) out.push(p);
  }
  return out;
}

export function reviewCount(plays, review) {
  return reviewQueue(plays, review).length;
}
