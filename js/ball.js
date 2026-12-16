// Who has the ball and where it goes. Pure functions, no DOM.
// The data says who starts with the ball (ballWith). The ball moves only where an action note
// makes it clear:
//  - A dribble needs nothing extra: the ball stays with the dribbler and goes where he goes.
//  - A pass by the ball holder (a note with the word "pass") flies along that action's path to the
//    one teammate who is at the end of it, then goes with that teammate.
//  - A shot by the ball holder (a note with "shot" or "shoots") flies along that action's path.
// Anything less clear leaves the ball with the player who has it. No guessing.
import { pointAlong } from './geometry.js';
import { labelBox, boxesOverlap, LABEL_R } from './labels.js';

export const FLIGHT_SHARE = 0.5; // a pass or shot takes the first half of the animation
export const RECEIVE_REACH = 3; // feet from the end of a pass to the receiver's spot or path end

const PASS_NOTE = /\bpass(es|ed)?\b/i;
const SHOT_NOTE = /\b(shot|shoots?|shooting)\b/i;
// A pass or shot that is denied or faked ("no pass", "does not pass", "fakes a pass") is not a
// flight. The denial word must sit right next to the pass or shot (an optional "a", "the" or "any"
// between), so "drives with no hesitation and passes" is still a pass. "without" is not a denial
// word: "passes without a shot" is a real pass.
const DENIED =
  /\b(?:no|not|never|\w+n't)\s+(?:(?:a|an|the|any)\s+)?(?:pass(?:es|ed)?|shot|shoots?|shooting)\b|\b(?:fakes?|faked|faking|pretends?(?:\s+to)?)\s+(?:(?:a|an|the)\s+)?(?:pass(?:es|ed)?|shot|shoots?|shooting)\b/i;
const isPass = (note) => PASS_NOTE.test(note || '') && !DENIED.test(note || '');
const isShot = (note) => SHOT_NOTE.test(note || '') && !DENIED.test(note || '');

const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= RECEIVE_REACH;

// Returns { holder, flight } where flight is null (ball stays with the holder) or
// { action, path, receiver } (receiver is null for a shot).
export function ballPlan(play) {
  const holder = play.ballWith;
  const offense = play.offense || [];
  const none = { holder, flight: null };
  if (!offense.some((m) => m.id === holder)) return none;
  const actions = play.offenseActions || [];
  const flightAction = actions.find(
    (a) => a.player === holder && Array.isArray(a.path) && a.path.length >= 2 && (isPass(a.note) || isShot(a.note))
  );
  if (!flightAction) return none;
  const path = flightAction.path;
  if (!isPass(flightAction.note)) return { holder, flight: { action: flightAction, path, receiver: null } };

  const end = path[path.length - 1];
  const receivers = new Set();
  for (const m of offense) {
    if (m.id === holder) continue;
    let reaches = near([m.x, m.y], end);
    for (const a of actions) {
      if (a === flightAction || a.player !== m.id || !Array.isArray(a.path) || !a.path.length) continue;
      if (near(a.path[a.path.length - 1], end)) reaches = true;
    }
    if (reaches) receivers.add(m.id);
  }
  if (receivers.size !== 1) return none; // nobody there, or two players there: not clear
  return { holder, flight: { action: flightAction, path, receiver: [...receivers][0] } };
}

// The ball's spot (data coordinates) a fraction f of the way through the animation.
// markAt(playerId, f) gives the live spot of an offensive player.
export function ballPosition(plan, f, markAt) {
  if (!plan.flight) return markAt(plan.holder, f);
  const { path, receiver } = plan.flight;
  const u = Math.min(1, Math.max(0, f) / FLIGHT_SHARE);
  const along = pointAlong(path, u);
  // The path's first point can sit a little off the holder's spot: fade that gap out as the ball leaves.
  const spot = markAt(plan.holder, 0);
  const base = [along[0] + (spot[0] - path[0][0]) * (1 - u), along[1] + (spot[1] - path[0][1]) * (1 - u)];
  if (!receiver) return base;
  const r = markAt(receiver, f);
  return [base[0] + (r[0] - base[0]) * u, base[1] + (r[1] - base[1]) * u];
}

// Where the ball mark sits next to its holder, in drawing units: just above the player's mark,
// unless that spot runs into a label or another player, then the first free spot around him.
export const BALL_R = 3.6;
const BALL_SPOTS = [
  { dx: 0, dy: -10 },
  { dx: 10, dy: -8 },
  { dx: -10, dy: -8 },
  { dx: 11, dy: 2 },
  { dx: -11, dy: 2 },
  { dx: 0, dy: 11 },
];
export const BALL_OFFSET = BALL_SPOTS[0];

// marks: every mark in drawing units ({ id, side, x, y }); places: the Map from placeLabels.
// Returns { dx, dy } for the holder (the first spot is used when none is free).
export function ballOffset(marks, places, holder) {
  const me = marks.find((m) => m.side === 'offense' && m.id === holder);
  if (!me) return BALL_SPOTS[0];
  const blocks = [];
  marks.forEach((m, i) => {
    if (places.has(i)) blocks.push(labelBox(m, places.get(i)));
    if (m !== me) blocks.push({ x0: m.x - LABEL_R - 1, x1: m.x + LABEL_R + 1, y0: m.y - LABEL_R - 1, y1: m.y + LABEL_R + 1 });
  });
  for (const spot of BALL_SPOTS) {
    const cx = me.x + spot.dx;
    const cy = me.y + spot.dy;
    const box = { x0: cx - BALL_R, x1: cx + BALL_R, y0: cy - BALL_R, y1: cy + BALL_R };
    // The holder's own label may sit under or beside him; only the ball covering it counts.
    if (!blocks.some((b) => boxesOverlap(box, b))) return spot;
  }
  return BALL_SPOTS[0];
}
