// Lessons (V7 Learn): pure rules for the lesson list, the board pauses, Spot it and Prove it. No DOM.
// A lesson is data (docs/lessons-<sport>.json, shipped as data/lessons-<sport>.json); a sport is data, not code.

export const LESSON_STEP_NAMES = ['see', 'spot', 'whatif', 'try', 'prove'];

// The lessons of one level, in the order the file lists them.
export function lessonsForLevel(lessons, level) {
  return (Array.isArray(lessons) ? lessons : []).filter((l) => l.level === level);
}

// 'done', 'next' (the first one not done: suggested now) or 'locked' (waits for the one above).
// Lessons gate only each other inside a level. They never gate plays or levels.
export function lessonStatus(levelLessons, done, lesson) {
  if (done.includes(lesson.id)) return 'done';
  const firstUndone = levelLessons.find((l) => !done.includes(l.id));
  return firstUndone && firstUndone.id === lesson.id ? 'next' : 'locked';
}

export function lessonCounts(levelLessons, done) {
  return { total: levelLessons.length, done: levelLessons.filter((l) => done.includes(l.id)).length };
}

// The lesson after this one in its level, or null at the end of the level.
export function lessonAfter(lessons, lesson) {
  const list = lessonsForLevel(lessons, lesson.level);
  const i = list.findIndex((l) => l.id === lesson.id);
  return i >= 0 && i + 1 < list.length ? list[i + 1] : null;
}

// Every play id a lesson uses, once each.
export function lessonPlayIds(lesson) {
  const ids = [lesson.see.playId, lesson.spot.playId, ...lesson.whatIf.map((o) => o.playId), ...lesson.tryIt, lesson.proveIt];
  return [...new Set(ids)];
}

// The job of one player in one play: the note of his action, or null when he has no action.
// Offense and defense ids never repeat inside a play (a test checks every real play).
export function jobOf(play, playerId) {
  const actions = [...(play.offenseActions || []), ...(play.defenseActions || [])];
  const a = actions.find((x) => x && x.player === playerId && typeof x.note === 'string' && x.note.trim());
  return a ? a.note.trim() : null;
}

// Spot it: any id listed in answers is right.
export function isRightSpot(spot, playerId) {
  return Array.isArray(spot.answers) && spot.answers.includes(playerId);
}

// Prove it: the lesson is done when the latest answer to its Prove it play is right without the hint.
export function proveIsRight(answers, lesson) {
  const a = answers[lesson.proveIt];
  return Boolean(a && a.correct === true && !a.hinted); // a hinted answer does not prove it (D33)
}

// What the app does when a lesson run (Try it, then Prove it) ends.
// view: the run's view ({ stage: 'try' | 'prove' }); answers: the saved answers by play id.
// Returns { action: 'prove' } after Try it, { action: 'done' } after a right Prove it,
// and { action: 'missed' } after a wrong or missing one. Only 'done' marks the lesson done.
export function nextAfterRun(view, answers, lesson) {
  if (view && view.stage === 'try') return { action: 'prove' };
  return { action: proveIsRight(answers || {}, lesson) ? 'done' : 'missed' };
}

// See it pauses at a percent of the animation: 0 is before the snap, 100 is the end of every path.
export function stepFraction(step) {
  const at = Number.isFinite(step && step.at) ? step.at : 0;
  return Math.min(1, Math.max(0, at / 100));
}

// The time to move the board from one pause to the next: the full animation scaled by the distance,
// never shorter than a quarter second so a small step still reads as a move.
export function stepDurationMs(from, to, fullMs) {
  return Math.max(250, Math.round(Math.abs(to - from) * fullMs));
}

// A mark's tap area in drawing units: 22 CSS px each way (44 px across) on the narrowest phone,
// where a board of viewWidth units is drawn about REFERENCE_PX wide.
export const HIT_TARGET_PX = 44;
export const REFERENCE_PX = 296; // a 320 px phone minus the page margins and the board border
export function hitRadius(viewWidth) {
  return Math.round(((HIT_TARGET_PX / 2) * viewWidth) / REFERENCE_PX * 10) / 10;
}

// The same tap area from the board as it is really drawn: the drawing scales to fit its box
// (width and height), so one drawing unit is min(width / viewW, height / viewH) CSS px.
export function fittedHitRadius(boxW, boxH, viewW, viewH) {
  if (!(boxW > 0) || !(boxH > 0) || !(viewW > 0) || !(viewH > 0)) return hitRadius(viewW);
  const scale = Math.min(boxW / viewW, boxH / viewH);
  return Math.round(((HIT_TARGET_PX / 2) / scale) * 10) / 10;
}
