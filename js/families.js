// Weak-spot coaching: accuracy by play family and the practice set. Pure functions, no DOM.
// Every play carries a "family" (decision D27). Only the latest answer to a play counts.

export const MIN_ANSWERED = 3; // a family needs this many answered plays before it can be the weakest
export const PRACTICE_MAX = 6;

// One entry per family, in the order each first appears in the plays:
// { family, total, answered, right, percent } (percent is null until a play is answered).
export function familyStats(plays, answers) {
  const byFamily = new Map();
  for (const p of plays) {
    if (typeof p.family !== 'string' || !p.family) continue;
    if (!byFamily.has(p.family)) byFamily.set(p.family, { family: p.family, total: 0, answered: 0, right: 0, percent: null });
    const f = byFamily.get(p.family);
    f.total += 1;
    const a = answers[p.id];
    if (a) {
      f.answered += 1;
      if (a.correct) f.right += 1;
    }
  }
  const list = [...byFamily.values()];
  for (const f of list) f.percent = f.answered === 0 ? null : Math.round((100 * f.right) / f.answered);
  return list;
}

// The family with the lowest accuracy among those with at least MIN_ANSWERED answered plays.
// A tie goes to the family that comes first in the list. Returns null when no family qualifies.
export function weakestFamily(stats, min = MIN_ANSWERED) {
  let best = null;
  for (const f of stats) {
    if (f.answered < min) continue;
    if (best === null || f.right / f.answered < best.right / best.answered) best = f;
  }
  return best;
}

// Up to "max" plays of the family: the ones you missed first, then plays not answered yet,
// then the ones you got right. Data order inside each group.
export function practiceSet(plays, answers, family, max = PRACTICE_MAX) {
  const inFamily = plays.filter((p) => p.family === family);
  const missed = inFamily.filter((p) => answers[p.id] && !answers[p.id].correct);
  const fresh = inFamily.filter((p) => !answers[p.id]);
  const right = inFamily.filter((p) => answers[p.id] && answers[p.id].correct);
  return [...missed, ...fresh, ...right].slice(0, Math.max(0, max));
}
