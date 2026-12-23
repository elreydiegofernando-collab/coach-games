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
// Added in version 1.1.0 (the same key and version number; older saves load unchanged and get these defaults):
//   sports[s].rapid: { best: { score, right, looks } or null }  (Rapid reads personal best)
//   daily: { last: 'YYYY-MM-DD' or null, streak }  (Daily five, local date)
//   settings.dailyBoth: true mixes both sports into the Daily five (default false: the sport shown)
// Added in version 1.3.0 (V7 Learn; same key and version number, old saves load with an empty list):
//   sports[s].lessons: [lesson ids]  (lessons finished by a right Prove it answer)
// Added in version 1.4.0 (V6 Draw it; same key and version number, old saves load with an empty record):
//   sports[s].draw: { [playId]: { right, total } }  (the best Draw it score for each play)
export function emptyProgress() {
  const sports = {};
  for (const s of SPORTS) sports[s] = { answers: {}, review: {}, opened: [], rapid: { best: null }, lessons: [], draw: {} };
  return { version: VERSION, settings: { clock: true, dailyBoth: false }, daily: { last: null, streak: 0 }, sports };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function validAnswer(a) {
  return isObj(a) && typeof a.correct === 'boolean' && Number.isFinite(a.at) &&
    (a.picked === undefined || Number.isInteger(a.picked)) &&
    (a.hinted === undefined || typeof a.hinted === 'boolean') &&
    (a.timedOut === undefined || typeof a.timedOut === 'boolean');
}

const validBest = (b) => b === null || (isObj(b) && Number.isInteger(b.score) && b.score >= 0 &&
  Number.isInteger(b.right) && b.right >= 0 && Number.isInteger(b.looks) && b.looks >= 0);
const validDateKey = (k) => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k);
const validDaily = (d) => isObj(d) && (d.last === null || validDateKey(d.last)) && Number.isInteger(d.streak) && d.streak >= 0;
const validBox = (b) => Number.isInteger(b) && b >= 1 && b <= 3;
const validDrawScore = (b) => isObj(b) && Number.isInteger(b.right) && Number.isInteger(b.total) && b.total >= 1 && b.total <= 30 &&
  b.right >= 0 && b.right <= b.total;
const validDrawKey = (id) => validLessonId(id) && id !== '__proto__';
const validLevel = (n) => Number.isInteger(n) && n >= 1 && n <= 9;
const validLessonId = (id) => typeof id === 'string' && id.length > 0 && id.length <= 40;
const cleanLessons = (list) => [...new Set(list.filter(validLessonId))].slice(0, 200);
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
    if (sp.rapid !== undefined && (!isObj(sp.rapid) || (sp.rapid.best !== undefined && !validBest(sp.rapid.best)))) return false;
    if (sp.lessons !== undefined && (!Array.isArray(sp.lessons) || !sp.lessons.every(validLessonId))) return false;
    if (sp.draw !== undefined) {
      if (!isObj(sp.draw)) return false;
      for (const id of Object.keys(sp.draw)) if (!validDrawKey(id) || !validDrawScore(sp.draw[id])) return false;
    }
  }
  if (p.settings !== undefined) {
    if (!isObj(p.settings)) return false;
    if (p.settings.clock !== undefined && typeof p.settings.clock !== 'boolean') return false;
    if (p.settings.dailyBoth !== undefined && typeof p.settings.dailyBoth !== 'boolean') return false;
  }
  if (p.daily !== undefined && !validDaily(p.daily)) return false;
  return true;
}

// Keeps what is good in saved data and drops only the bad parts: a bad answer entry, or a
// sport whose answers are not an object. A wrong version or a wrong top level gives a fresh start.
export function repairProgress(p) {
  if (!isObj(p) || p.version !== VERSION || !isObj(p.sports)) return emptyProgress();
  const out = emptyProgress();
  if (isObj(p.settings) && typeof p.settings.clock === 'boolean') out.settings.clock = p.settings.clock;
  if (isObj(p.settings) && typeof p.settings.dailyBoth === 'boolean') out.settings.dailyBoth = p.settings.dailyBoth;
  if (validDaily(p.daily)) out.daily = { last: p.daily.last, streak: p.daily.streak };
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
    if (Array.isArray(sp.lessons)) out.sports[s].lessons = cleanLessons(sp.lessons);
    if (isObj(sp.draw)) {
      for (const id of Object.keys(sp.draw).slice(0, 400)) {
        if (validDrawKey(id) && validDrawScore(sp.draw[id])) out.sports[s].draw[id] = { right: sp.draw[id].right, total: sp.draw[id].total };
      }
    }
    if (isObj(sp.rapid) && isObj(sp.rapid.best) && validBest(sp.rapid.best)) {
      const b = sp.rapid.best;
      out.sports[s].rapid = { best: { score: b.score, right: b.right, looks: b.looks } };
    }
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
  const next = {
    version: VERSION,
    settings: { ...emptyProgress().settings, ...(progress.settings || {}) },
    daily: { ...emptyProgress().daily, ...(progress.daily || {}) },
    sports: {},
  };
  for (const s of SPORTS) {
    const sp = progress.sports[s];
    next.sports[s] = {
      answers: { ...sp.answers },
      review: { ...(sp.review || {}) },
      opened: Array.isArray(sp.opened) ? [...sp.opened] : [],
      rapid: { best: sp.rapid && sp.rapid.best ? { ...sp.rapid.best } : null },
      lessons: Array.isArray(sp.lessons) ? [...sp.lessons] : [],
      draw: { ...(sp.draw || {}) },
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

// Returns a new progress object with this lesson marked done (once; a repeat changes nothing).
export function setLessonDone(progress, sport, lessonId) {
  checkSport(sport);
  const next = copyProgress(progress);
  if (validLessonId(lessonId)) next.sports[sport].lessons = cleanLessons([...next.sports[sport].lessons, lessonId]);
  return next;
}

// Returns a new progress object with this play's best Draw it score kept: a new score replaces the saved one only
// when its share right is higher. A score that is not { right, total } in range changes nothing.
export function setDrawBest(progress, sport, playId, score) {
  checkSport(sport);
  const next = copyProgress(progress);
  if (!validDrawKey(playId) || !validDrawScore(score)) return next;
  const prev = next.sports[sport].draw[playId];
  if (!prev || score.right * prev.total > prev.right * score.total) {
    next.sports[sport].draw[playId] = { right: score.right, total: score.total };
  }
  return next;
}

// Returns a new progress object with one setting changed (settings are kept for both sports).
export function setClockSetting(progress, on) {
  const next = copyProgress(progress);
  next.settings.clock = on === true;
  return next;
}

// Returns a new progress object with this sport's Rapid reads best replaced.
export function setRapidBest(progress, sport, best) {
  checkSport(sport);
  const next = copyProgress(progress);
  next.sports[sport].rapid = { best: validBest(best) ? best : null };
  return next;
}

// Returns a new progress object with the Daily five streak record replaced.
export function setDaily(progress, daily) {
  const next = copyProgress(progress);
  next.daily = validDaily(daily) ? { last: daily.last, streak: daily.streak } : next.daily;
  return next;
}

// Returns a new progress object with the "mix both sports in the Daily five" setting changed.
export function setDailyBoth(progress, on) {
  const next = copyProgress(progress);
  next.settings.dailyBoth = on === true;
  return next;
}

// Returns a new progress object with one sport erased (answers, review, Rapid reads best, lessons done and Draw it scores); the
// other sport, the Daily five streak and the settings stay.
export function resetSport(progress, sport) {
  checkSport(sport);
  const next = copyProgress(progress);
  next.sports[sport] = { answers: {}, review: {}, opened: [], rapid: { best: null }, lessons: [], draw: {} };
  return next;
}
