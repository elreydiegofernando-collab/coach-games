// Draw it (V6): pure rules. No DOM. The person drags each defender to where he thinks he ends up; the score
// counts how many are within the tolerance of their real end spot. Built from the play's own data (decision D25):
// a defender's target is the last point of his path in defenseActions, and a defender with no action stays
// where he is and is not scored.

// How close counts as right, in the units of the sport's data (yards in football, feet in basketball).
export const TOLERANCE = { football: 3, basketball: 4 };
export const NUDGE_UNITS = 1; // one arrow key press moves a player this far (1 yard or 1 foot)
export const NUDGE_BIG = 3; // Shift plus an arrow key
export const MAX_UNDO = 200;

export const toleranceFor = (sport) => (sport in TOLERANCE ? TOLERANCE[sport] : TOLERANCE.football);

const isPoint = (p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);

// The defenders to place: [{ id, role, start, end, note }] in the order the play lists them.
// defenders = the board's defense marks ({ id, role, x, y }). A defender with no usable path (fewer than 2 points, which the board never animates) is left out.
export function drawTargets(play, defenders) {
  const byId = new Map((defenders || []).map((d) => [d.id, d]));
  const out = new Map();
  for (const a of (play && play.defenseActions) || []) {
    const d = byId.get(a && a.player);
    if (!d || !Array.isArray(a.path) || a.path.length < 2) continue;
    const end = a.path[a.path.length - 1];
    if (!isPoint(end)) continue;
    // A defender with two actions ends where his last one ends.
    out.set(d.id, { id: d.id, role: d.role, start: [d.x, d.y], end: [end[0], end[1]], note: typeof a.note === 'string' ? a.note : '' });
  }
  return [...out.values()];
}

export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const round1 = (n) => Math.round(n * 10) / 10;

// Scores a drawing. guesses = { id: [x, y] } (a Map works too). A defender never moved is where he started,
// so a defender who barely moves in the real play can be scored right without a drag. A guess that is not a
// real point is a miss. Returns { right, total, tolerance, results: [{ id, distance, ok }] }.
export function scoreDrawing(targets, guesses, tolerance) {
  const get = (id) => (guesses instanceof Map ? guesses.get(id) : guesses ? guesses[id] : undefined);
  const results = targets.map((t) => {
    const g = get(t.id) === undefined ? t.start : get(t.id);
    if (!isPoint(g)) return { id: t.id, distance: null, ok: false };
    const d = distance(g, t.end);
    return { id: t.id, distance: round1(d), ok: d <= tolerance };
  });
  return { right: results.filter((r) => r.ok).length, total: results.length, tolerance, results };
}

// A saved best is { right, total }. A new score is better only when its share right is higher.
export function isBetterDraw(prev, next) {
  if (!next || !(next.total > 0)) return false;
  if (!prev || !(prev.total > 0)) return true;
  return next.right * prev.total > prev.right * next.total;
}

// Which play Draw it opens from the Play screen: the first play never drawn, else the one with the lowest
// best score (the first in the list on a tie). The play just played is skipped unless it is the only one.
export function nextDrawPlay(plays, best, excludeId) {
  const list = (plays || []).filter((p) => p.id !== excludeId);
  const pool = list.length > 0 ? list : plays || [];
  if (pool.length === 0) return null;
  const never = pool.find((p) => !best || !best[p.id]);
  if (never) return never;
  let low = pool[0];
  const share = (p) => best[p.id].right / best[p.id].total;
  for (const p of pool) if (share(p) < share(low)) low = p;
  return low;
}

// ---------- the board's own coordinates ----------

// Turns a board's project(x, y) (data to drawing units; always a straight-line mapping) into its inverse.
export function invertProject(project) {
  const o = project(0, 0);
  const ex = project(1, 0);
  const ey = project(0, 1);
  const a = ex[0] - o[0];
  const b = ey[0] - o[0];
  const c = ex[1] - o[1];
  const d = ey[1] - o[1];
  const det = a * d - b * c;
  if (!Number.isFinite(det) || det === 0) throw new RangeError('the board mapping cannot be turned around');
  return (px, py) => {
    const u = px - o[0];
    const v = py - o[1];
    return [(d * u - b * v) / det, (-c * u + a * v) / det];
  };
}

// A finger or mouse position (client pixels) to drawing units, for an SVG of viewW by viewH units shown in a box
// with preserveAspectRatio "xMidYMid meet". box = { left, top, width, height }.
export function clientToView(box, viewW, viewH, clientX, clientY) {
  if (!(box.width > 0) || !(box.height > 0) || !(viewW > 0) || !(viewH > 0)) return null;
  const scale = Math.min(box.width / viewW, box.height / viewH);
  const offX = (box.width - viewW * scale) / 2;
  const offY = (box.height - viewH * scale) / 2;
  return [(clientX - box.left - offX) / scale, (clientY - box.top - offY) / scale];
}

// The data-coordinate rectangle the drawing shows: { xmin, xmax, ymin, ymax }.
export function dataBounds(toData, viewW, viewH) {
  const corners = [toData(0, 0), toData(viewW, 0), toData(0, viewH), toData(viewW, viewH)];
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  return { xmin: Math.min(...xs), xmax: Math.max(...xs), ymin: Math.min(...ys), ymax: Math.max(...ys) };
}

// Keeps a point inside the rectangle, so a player can never be dropped off the board.
export function clampPoint(p, bounds) {
  return [Math.min(bounds.xmax, Math.max(bounds.xmin, p[0])), Math.min(bounds.ymax, Math.max(bounds.ymin, p[1]))];
}

// The id of the player nearest the point, if he is within maxDist (the same units as the points); else null.
// points = [{ id, x, y }]. A tie goes to the one listed first.
export function nearestPlayer(points, p, maxDist) {
  let best = null;
  let bestD = Infinity;
  for (const q of points) {
    const d = Math.hypot(q.x - p[0], q.y - p[1]);
    if (d < bestD) {
      bestD = d;
      best = q.id;
    }
  }
  return bestD <= maxDist ? best : null;
}

// Moves a point one step in the direction the person SEES (an arrow key): dx and dy are -1, 0 or 1 on the screen
// (dy 1 is down). Works in drawing units so it is right for the football field and for both court views.
export function nudgePoint(project, toData, point, dx, dy, units = NUDGE_UNITS) {
  const o = project(0, 0);
  const e = project(1, 0);
  const unit = Math.hypot(e[0] - o[0], e[1] - o[1]); // drawing units in one yard or foot
  const [px, py] = project(point[0], point[1]);
  return toData(px + dx * unit * units, py + dy * unit * units);
}

// Undo: a list of moves { id, from, to }. Returns the list without its last move and that move (or null).
export function popMove(moves) {
  if (!Array.isArray(moves) || moves.length === 0) return { moves: [], move: null };
  return { moves: moves.slice(0, -1), move: moves[moves.length - 1] };
}

export function pushMove(moves, move) {
  return [...moves, move].slice(-MAX_UNDO);
}
