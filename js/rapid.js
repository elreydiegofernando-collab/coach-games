// Rapid reads: 10 looks in 60 seconds. Pure functions, no DOM.
// Only Read plays are used. A look not answered when time runs out counts as missed.
import { shuffleOrder } from './shuffle.js';

export const RAPID_LOOKS = 10;
export const RAPID_SECONDS = 60;
export const FEEDBACK_MS = 900; // how long right or wrong shows before the next look
export const POINTS_PER_RIGHT = 100;

// Only plays from levels the person has opened. isOpen is a function of the level number.
export function openPlays(plays, isOpen) {
  return plays.filter((p) => isOpen(p.level));
}

// Up to "count" different Read plays, in a random order. Fewer if the sport has fewer Read plays.
export function pickLooks(plays, rng = Math.random, count = RAPID_LOOKS) {
  const reads = plays.filter((p) => p.mode === 'read');
  const order = shuffleOrder(reads.length, rng);
  return order.slice(0, Math.max(0, count)).map((i) => reads[i]);
}

// The answer buttons for a look: the play's own choices only (no extra wrong ones), shuffled.
// Same shape as prepareChoices in answering.js, so answerAt scores it.
export function rapidChoices(play, rng = Math.random) {
  return { choices: play.choices, order: shuffleOrder(play.choices.length, rng) };
}

// Speed and accuracy in one number: each right look is worth 100 points plus one point for
// each second left on the clock. Looks never answered, or answered wrong, score nothing.
export function rapidScore(right, secondsLeft) {
  const r = Math.max(0, Math.floor(right) || 0);
  const s = Math.max(0, Math.min(RAPID_SECONDS, Math.floor(secondsLeft) || 0));
  return r * (POINTS_PER_RIGHT + s);
}

// outcomes: one true or false for each look answered, in order. looks: how many looks the run had.
// Looks with no outcome were not reached in time and count as missed.
export function rapidResult(outcomes, looks, secondsLeft) {
  const right = outcomes.filter((o) => o === true).length;
  return { right, looks, missed: looks - right, secondsLeft: Math.max(0, secondsLeft), score: rapidScore(right, secondsLeft) };
}

// A saved best is { score, right, looks }. The first run that scores anything is a best;
// later ones must beat it. A score of 0 is never a best.
export function isNewBest(best, score) {
  return score > 0 && (!best || score > best.score);
}
