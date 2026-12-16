// Progress kept on the phone. Pure functions plus load/save that take a storage object,
// so tests pass a fake one. Saved under one key with a version number.

export const STORAGE_KEY = 'coachgames.v1';
export const VERSION = 1;
export const SPORTS = ['football', 'basketball'];

// Fields added after ticket 1 are optional and extra, so version 1 saves still load:
//   settings: { clock }  (the play clock switch)
//   sports[s].review: { [playId]: box }  (review boxes 1 to 3)
//   an answer may carry hinted: true or timedOut: true
//   sports[s].opened: [level numbers]  (levels that have opened; once open, a level stays open,
//     decision D18. Saves from before this field get it worked out on load from their answers.)
export function emptyProgress() {
  const sports = {};
  for (const s of SPORTS) sports[s] = { answers: {}, review: {}, opened: [] };
  return { version: VERSION, settings: { clock: true }, sports };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function validAnswer(a) {
  return isObj(a) && typeof a.correct === 'boolean' && Number.isFinite(a.at) &&
    (a.picked === undefined || Number.isInteger(a.picked)) &&
    (a.hinted === undefined || typeof a.hinted === 'boolean') &&
    (a.timedOut === undefined || typeof a.timedOut === 'boolean');
}

const validBox = (b) => Number.isInteger(b) && b >= 1 && b <= 3;
const validLevel = (n) => Number.isInteger(n) && n >= 1 && n <= 9;
const cleanLevels = (list) => [...new Set(list.filter(validLevel))].sort((a, b) => a - b);

// True only if the whole structure is the shape this version writes.
export function isValidProgress(p) {
  if (!isObj(p) || p.version !== VERSION || !isObj(p.sports)) return false;
  for (const s of SPORTS) {
    const sp = p.sports[s];
    if (!isObj(sp) || !isObj(sp.answers)) return false;
    for (const id of Object.keys(sp.answers)) if (!validAnswer(sp.answers[id])) return false;
    if (sp.review !== undefined) {
      if (!isObj(sp.review)) return false;
      for (const id of Object.keys(sp.review)) if (!validBox(sp.review[id])) return false;
    }
    if (sp.opened !== undefined && (!Array.isArray(sp.opened) || !sp.opened.every(validLevel))) return false;
  }
  if (p.settings !== undefined && (!isObj(p.settings) || (p.settings.clock !== undefined && typeof p.settings.clock !== 'boolean'))) {
    return false;
  }
  return true;
}

// Keeps what is good in saved data and drops only the bad parts: a bad answer entry, or a
// sport whose answers are not an object. A wrong version or a wrong top level gives a fresh start.
export function repairProgress(p) {
  if (!isObj(p) || p.version !== VERSION || !isObj(p.sports)) return emptyProgress();
  const out = emptyProgress();
  if (isObj(p.settings) && typeof p.settings.clock === 'boolean') out.settings.clock = p.settings.clock;
  for (const s of SPORTS) {
    const sp = p.sports[s];
    if (!isObj(sp) || !isObj(sp.answers)) continue;
    for (const id of Object.keys(sp.answers)) {
      const a = sp.answers[id];
      if (validAnswer(a)) out.sports[s].answers[id] = a;
    }
    if (isObj(sp.review)) {
      for (const id of Object.keys(sp.review)) if (validBox(sp.review[id])) out.sports[s].review[id] = sp.review[id];
    }
    if (Array.isArray(sp.opened)) out.sports[s].opened = cleanLevels(sp.opened);
  }
  return out;
}

// Never throws. Missing or unreadable data gives a fresh start; damaged parts are dropped.
export function loadProgress(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw === null || raw === undefined) return emptyProgress();
    return repairProgress(JSON.parse(raw));
  } catch {
    return emptyProgress();
  }
}

// Returns true if the write worked. A full or blocked storage returns false, never throws.
export function saveProgress(storage, progress) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}

function copyProgress(progress) {
  const next = { version: VERSION, settings: { ...emptyProgress().settings, ...(progress.settings || {}) }, sports: {} };
  for (const s of SPORTS) {
    const sp = progress.sports[s];
    next.sports[s] = {
      answers: { ...sp.answers },
      review: { ...(sp.review || {}) },
      opened: Array.isArray(sp.opened) ? [...sp.opened] : [],
    };
  }
  return next;
}

function checkSport(sport) {
  if (!SPORTS.includes(sport)) throw new RangeError(`unknown sport ${sport}`);
}

// Returns a new progress object with this answer stored as the latest for the play.
// hinted and timedOut are stored only when true.
export function recordAnswer(progress, sport, playId, { correct, picked, hinted, timedOut }, now) {
  checkSport(sport);
  const next = copyProgress(progress);
  const a = { correct: Boolean(correct), picked, at: now };
  if (hinted === true) a.hinted = true;
  if (timedOut === true) a.timedOut = true;
  next.sports[sport].answers[playId] = a;
  return next;
}

// Returns a new progress object with this sport's review boxes replaced.
export function setReview(progress, sport, review) {
  checkSport(sport);
  const next = copyProgress(progress);
  next.sports[sport].review = { ...review };
  return next;
}

// Returns a new progress object with this sport's list of opened levels replaced.
export function setOpened(progress, sport, levels) {
  checkSport(sport);
  const next = copyProgress(progress);
  next.sports[sport].opened = cleanLevels(levels);
  return next;
}

// Returns a new progress object with one setting changed (settings are kept for both sports).
export function setClockSetting(progress, on) {
  const next = copyProgress(progress);
  next.settings.clock = on === true;
  return next;
}

// Returns a new progress object with one sport erased (answers and review); the other sport
// and the settings stay.
export function resetSport(progress, sport) {
  checkSport(sport);
  const next = copyProgress(progress);
  next.sports[sport] = { answers: {}, review: {}, opened: [] };
  return next;
}
