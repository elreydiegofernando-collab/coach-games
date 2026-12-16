// Level unlock and level numbers. Pure functions.
import { setOpened } from './progress.js';

// "modes" is the list of play modes the app can play right now (Read and Call), so a
// level never waits on a play the person cannot open yet.

export const PASS_PERCENT = 80;
export const LEVELS = [1, 2, 3, 4, 5];
export const PLAYABLE_MODES = ['read', 'call'];

export function levelPlays(plays, level, modes = PLAYABLE_MODES) {
  return plays.filter((p) => p.level === level && modes.includes(p.mode));
}

// answers: { [playId]: { correct } } (the latest answer for each play)
export function levelStats(plays, answers, level, modes = PLAYABLE_MODES) {
  const inLevel = levelPlays(plays, level, modes);
  let answered = 0;
  let right = 0;
  for (const p of inLevel) {
    const a = answers[p.id];
    if (a) {
      answered += 1;
      if (a.correct) right += 1;
    }
  }
  const total = inLevel.length;
  const needed = Math.ceil((PASS_PERCENT * total) / 100);
  const passed = total > 0 && answered === total && right * 100 >= PASS_PERCENT * total;
  return { total, answered, right, needed, passed };
}

// Level 1 is always open. Level N+1 opens when level N is open and passed. Once a level has
// opened it stays open (decision D18): "opened" is the saved list of levels that have opened.
export function isLevelOpen(plays, answers, level, modes = PLAYABLE_MODES, opened = []) {
  if (level <= 1) return true;
  if (opened.includes(level)) return true;
  if (!isLevelOpen(plays, answers, level - 1, modes, opened)) return false;
  return levelStats(plays, answers, level - 1, modes).passed;
}

// The saved list plus every level the unlock rule opens right now. Never drops a level.
export function openedLevels(plays, answers, saved = [], modes = PLAYABLE_MODES) {
  const out = [...saved];
  for (const level of LEVELS) {
    if (level > 1 && !out.includes(level) && isLevelOpen(plays, answers, level, modes, out)) out.push(level);
  }
  return out.sort((a, b) => a - b);
}

// Returns progress with this sport's opened levels brought up to date (the same object if nothing
// changed). Called after every answer and when the plays load, so old saves get their list worked out.
export function withOpenedLevels(progress, sport, plays) {
  const sp = progress.sports[sport];
  const saved = Array.isArray(sp.opened) ? sp.opened : [];
  const next = openedLevels(plays, sp.answers, saved);
  if (next.length === saved.length && next.every((n, i) => n === saved[i])) return progress;
  return setOpened(progress, sport, next);
}

// Percent right on the latest answers of the plays answered so far, or null if none answered.
export function percentRight(stats) {
  return stats.answered === 0 ? null : Math.round((100 * stats.right) / stats.answered);
}
