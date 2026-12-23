// Player's-eye (V6): pure rules. No DOM. The person is one defender and picks his job on this play from the jobs
// written in the play's own notes (decision D25): the right one, plus up to 3 other defenders' jobs from the same
// play. A wrong choice is never a copy of the right job or of another wrong choice.
import { shuffleOrder } from './shuffle.js';

export const WRONG_CHOICES = 3;

// A job compared without capitals, punctuation or extra spaces.
export function normalizeJob(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// The jobs of the play's defenders: [{ id, role, job }], in the order the play lists them. A defender's job is the
// first non-empty note of his actions; a defender with no note has no job and is left out.
export function defenderJobs(play, defenders) {
  const byId = new Map((defenders || []).map((d) => [d.id, d]));
  const out = [];
  const seen = new Set();
  for (const a of (play && play.defenseActions) || []) {
    const d = a && byId.get(a.player);
    if (!d || seen.has(d.id) || typeof a.note !== 'string' || !a.note.trim()) continue;
    seen.add(d.id);
    out.push({ id: d.id, role: d.role, job: a.note.trim() });
  }
  return out;
}

// The defenders who can be asked about: those with at least one other defender whose job is written differently.
export function eyeSubjects(jobs) {
  return jobs.filter((j) => jobs.some((o) => normalizeJob(o.job) !== normalizeJob(j.job)));
}

const words = (text) => new Set(normalizeJob(text).split(' ').filter(Boolean));

function similarity(a, b) {
  const x = words(a);
  const y = words(b);
  let both = 0;
  for (const w of x) if (y.has(w)) both += 1;
  const all = x.size + y.size - both;
  return all === 0 ? 1 : both / all;
}

// The defender whose job is most different from the others': the lowest best match with any other job
// (shared words over all words). A tie goes to the one the play lists first. Null when nobody can be asked.
export function mostDifferent(jobs) {
  const subjects = eyeSubjects(jobs);
  let pick = null;
  let pickScore = Infinity;
  for (const j of subjects) {
    const score = Math.max(...jobs.filter((o) => o.id !== j.id).map((o) => similarity(j.job, o.job)));
    if (score < pickScore) {
      pickScore = score;
      pick = j;
    }
  }
  return pick;
}

// The defender after this one in the list of those who can be asked, wrapping around.
export function nextSubject(jobs, currentId) {
  const subjects = eyeSubjects(jobs);
  if (subjects.length === 0) return null;
  const i = subjects.findIndex((j) => j.id === currentId);
  return subjects[(i + 1) % subjects.length];
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The offensive player a job note names (his key), or null. A whole word equal to one of the ids, matched
// exactly as written ("man on X" names X; "x" or "next" do not). The one named first wins.
export function keyOf(job, offenseIds) {
  let found = null;
  let at = Infinity;
  for (const id of offenseIds || []) {
    if (typeof id !== 'string' || !id) continue;
    const m = new RegExp(`(^|[^A-Za-z0-9])${escapeRe(id)}(?![A-Za-z0-9])`).exec(String(job || ''));
    if (m && m.index + m[1].length < at) {
      at = m.index + m[1].length;
      found = id;
    }
  }
  return found;
}

// The buttons for one defender: his own job plus up to 3 others from the same play, no repeats, in a shuffled order.
// Returns [{ text, correct }]. rng is only for tests.
export function eyeChoices(jobs, subjectId, rng = Math.random) {
  const me = jobs.find((j) => j.id === subjectId);
  if (!me) return [];
  const taken = new Set([normalizeJob(me.job)]);
  const others = [];
  for (const j of jobs) {
    const key = normalizeJob(j.job);
    if (j.id === me.id || taken.has(key)) continue;
    taken.add(key);
    others.push(j.job);
  }
  const wrong = shuffleOrder(others.length, rng).slice(0, WRONG_CHOICES).map((i) => ({ text: others[i], correct: false }));
  const all = [{ text: me.job, correct: true }, ...wrong];
  return shuffleOrder(all.length, rng).map((i) => all[i]);
}

// A job note shown as a line: first letter a capital.
export function sentence(text) {
  const t = String(text || '').trim();
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}

// Which play Player's-eye opens from the Play screen: the plays that have a defender to ask about. Never random
// inside this pure function: the caller passes the pick (a number from 0 up to 1) so tests are repeatable.
export function pickEyePlay(plays, excludeId, roll = Math.random()) {
  const list = (plays || []).filter((p) => p.id !== excludeId);
  const pool = list.length > 0 ? list : plays || [];
  if (pool.length === 0) return null;
  return pool[Math.min(pool.length - 1, Math.floor(roll * pool.length))];
}
