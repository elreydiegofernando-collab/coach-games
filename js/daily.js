// Daily five: the same 5 plays for everyone on a date, and a streak. Pure functions, no DOM.
// The date is the phone's LOCAL date (never the UTC date string, which changes the day early in the evening).
import { seededRng, shuffleOrder } from './shuffle.js';

export const DAILY_COUNT = 5;
export const DAILY_MAX_LEVEL = 3; // decision D30: a beginner never gets a Head Coach play

// The plays the Daily five may draw from: levels 1 to 3 only. Everyone still gets the same five.
export function dailyPlays(plays) {
  return plays.filter((p) => Number.isInteger(p.level) && p.level >= 1 && p.level <= DAILY_MAX_LEVEL);
}

const pad = (n) => String(n).padStart(2, '0');

// "2026-12-16" from the local year, month and day of a Date.
export function localDateKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// The key of the day before, by calendar arithmetic (safe across month ends, leap days and clock changes).
export function previousDateKey(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return null;
  return localDateKey(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) - 1));
}

// A fixed number from text (FNV-1a), used as the seed.
export function hashText(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// entries: [{ sport, id }] for every play that may be picked. Sorted first, so the data order
// cannot change the answer. The same date and the same entries always give the same five.
export function dailyFive(entries, dateKey, count = DAILY_COUNT) {
  const sorted = [...entries].sort((a, b) => { const x = a.sport + ':' + a.id; const y = b.sport + ':' + b.id; return x < y ? -1 : x > y ? 1 : 0; });
  const rng = seededRng(hashText(`${sorted.map((e) => e.sport).filter((s, i, l) => l.indexOf(s) === i).join('+')}|${dateKey}`));
  return shuffleOrder(sorted.length, rng).slice(0, Math.max(0, count)).map((i) => sorted[i]);
}

// daily: { last: dateKey or null, streak: number }. Finishing a five on "today":
// the same day again changes nothing; the day after the last one adds 1; any gap starts over at 1.
export function completeDaily(daily, today) {
  const d = daily || { last: null, streak: 0 };
  if (d.last === today) return { last: d.last, streak: d.streak };
  if (d.last !== null && d.last === previousDateKey(today)) return { last: today, streak: d.streak + 1 };
  return { last: today, streak: 1 };
}

// The streak to show on a given day: it still stands if the last five was today or yesterday,
// and is 0 once a whole day has been missed.
export function shownStreak(daily, today) {
  if (!daily || daily.last === null) return 0;
  return daily.last === today || daily.last === previousDateKey(today) ? daily.streak : 0;
}

export const doneToday = (daily, today) => Boolean(daily) && daily.last === today;
