// Building the answer buttons for a play and scoring a tap. Pure functions, no DOM.
// A button's shown position is not its choice number: scoring and saving always use the
// original index, the choice's place in the full list (the play's choices, then any extras).
import { shuffleOrder, originalIndex } from './shuffle.js';
import { scoreAnswer } from './scoring.js';
import { usesExtraChoices } from './harder.js';
import { recordAnswer, setReview } from './progress.js';
import { afterPlay, afterReview } from './review.js';
import { withOpenedLevels } from './levels.js';

// Returns { choices, order }:
//   choices = the play's choices, plus its wrong extraChoices where the level adds them
//   order[shownPosition] = index in choices
export function prepareChoices(play, rng = Math.random) {
  const extras = usesExtraChoices(play) && Array.isArray(play.extraChoices) ? play.extraChoices : [];
  const choices = [
    ...play.choices,
    ...extras.map((e) => ({ text: e.text, why: e.why, correct: false })),
  ];
  return { choices, order: shuffleOrder(choices.length, rng) };
}

// The tap at a shown position, scored by the original index.
// Returns { index, correct, correctIndexes }.
export function answerAt(prepared, play, shownPosition) {
  const index = originalIndex(prepared.order, shownPosition);
  const r = scoreAnswer({ id: play.id, choices: prepared.choices }, index);
  return { index, correct: r.correct, correctIndexes: r.correctIndexes };
}

// Records an answer and applies the review rule, in one place so a test can cover it.
// A timeout counts as wrong. Inside Review, a right answer moves the play up a box and a
// wrong one sends it back to box 1; in normal play only a miss changes the boxes.
// With "plays" (the sport's plays) it also records any level this answer opened, and a level
// that opened stays open even if a later answer is wrong (decision D18).
// Returns the new progress. Pure: the caller saves it.
export function resolveAnswer(progress, sport, play, { index, correct, hinted, timedOut, fromReview }, now, plays) {
  const wasCorrect = timedOut ? false : correct;
  const withAnswer = recordAnswer(
    progress,
    sport,
    play.id,
    { correct: wasCorrect, picked: index === null || index === undefined ? undefined : index, hinted, timedOut },
    now
  );
  const current = (withAnswer.sports[sport] && withAnswer.sports[sport].review) || {};
  const review = (fromReview ? afterReview : afterPlay)(current, play.id, wasCorrect);
  const withReview = setReview(withAnswer, sport, review);
  return Array.isArray(plays) ? withOpenedLevels(withReview, sport, plays) : withReview;
}
