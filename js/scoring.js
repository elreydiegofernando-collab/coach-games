// Answer scoring. Pure functions.

export function correctIndexes(play) {
  const out = [];
  play.choices.forEach((c, i) => {
    if (c.correct) out.push(i);
  });
  return out;
}

// picked is the index of the tapped choice. A play with more than one correct choice
// (a coaching disagreement) counts any of them as right.
export function scoreAnswer(play, picked) {
  if (!Number.isInteger(picked) || picked < 0 || picked >= play.choices.length) {
    throw new RangeError(`choice ${picked} is not on play ${play.id}`);
  }
  return {
    picked,
    correct: play.choices[picked].correct === true,
    correctIndexes: correctIndexes(play),
  };
}
