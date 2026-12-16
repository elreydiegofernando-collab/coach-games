// Football board geometry. Pure functions, no DOM, so Node tests can run them.
// Coordinates in the data: ball at (0, 0), x = yards across (negative = offense's left),
// y = yards from the line of scrimmage (positive = downfield, where the defense lines up).

export const FIELD_WIDTH = 53.3;
export const HASH_OFFSET = 3.1; // pro hashes, yards either side of the field's center
export const SCALE = 6.6; // drawing units per yard
const SIDE_MARGIN = 1; // yards beyond each sideline
const END_MARGIN = 3; // yards beyond the farthest point of the play

// "left hash" or "right hash" in the situation text; otherwise the middle.
export function hashOf(situation) {
  const s = String(situation || '').toLowerCase();
  if (/\bleft hash\b/.test(s)) return 'left';
  if (/\bright hash\b/.test(s)) return 'right';
  return 'middle';
}

// Where the middle of the field sits, in ball-relative yards. The ball is on the hash,
// so with the ball on the left hash the field's center is 3.1 yards to the ball's right.
export function fieldCenter(hash) {
  if (hash === 'left') return HASH_OFFSET;
  if (hash === 'right') return -HASH_OFFSET;
  return 0;
}

function everyPoint(play, formation, look) {
  const pts = [];
  for (const p of formation.players) pts.push([p.x, p.y]);
  for (const p of look.players) pts.push([p.x, p.y]);
  for (const a of [...(play.offenseActions || []), ...(play.defenseActions || [])]) {
    for (const pt of a.path || []) pts.push(pt);
  }
  return pts;
}

// The view fits every spot and path point with a margin, across the full field width.
export function boardGeometry(play, formation, look) {
  const hash = hashOf(play.situation);
  const center = fieldCenter(hash);
  const half = FIELD_WIDTH / 2;
  const xmin = center - half - SIDE_MARGIN;
  const xmax = center + half + SIDE_MARGIN;
  const pts = everyPoint(play, formation, look);
  let lo = 0;
  let hi = 0;
  for (const [, y] of pts) {
    lo = Math.min(lo, y);
    hi = Math.max(hi, y);
  }
  const ymin = lo - END_MARGIN;
  const ymax = hi + END_MARGIN;
  const yardLines = [];
  for (let y = Math.ceil(ymin / 5) * 5; y <= ymax; y += 5) if (y !== 0) yardLines.push(y);
  const ticks = [];
  for (let y = Math.ceil(ymin); y <= ymax; y += 1) ticks.push(y);
  return {
    hash,
    center,
    width: (xmax - xmin) * SCALE,
    height: (ymax - ymin) * SCALE,
    xmin,
    xmax,
    ymin,
    ymax,
    leftSideline: center - half,
    rightSideline: center + half,
    hashLeft: center - HASH_OFFSET,
    hashRight: center + HASH_OFFSET,
    yardLines,
    ticks,
    sx: (x) => (x - xmin) * SCALE,
    sy: (y) => (ymax - y) * SCALE,
  };
}

// Every mark on the board before the snap: O's from the formation, X's from the look.
export function boardMarks(formation, look) {
  const offense = formation.players.map((p) => ({ id: p.id, role: p.role, x: p.x, y: p.y, side: 'offense' }));
  const defense = look.players.map((p) => ({ id: p.id, role: p.role, x: p.x, y: p.y, side: 'defense' }));
  return { offense, defense };
}

function segLengths(path) {
  const lens = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const l = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    lens.push(l);
    total += l;
  }
  return { lens, total };
}

// The point a fraction f (0 to 1) of the way along a path, by length.
export function pointAlong(path, f) {
  if (!path.length) return null;
  if (path.length === 1 || f <= 0) return [path[0][0], path[0][1]];
  const { lens, total } = segLengths(path);
  if (f >= 1 || total === 0) return [path[path.length - 1][0], path[path.length - 1][1]];
  let remaining = f * total;
  for (let i = 0; i < lens.length; i++) {
    if (remaining <= lens[i] && lens[i] > 0) {
      const t = remaining / lens[i];
      return [
        path[i][0] + (path[i + 1][0] - path[i][0]) * t,
        path[i][1] + (path[i + 1][1] - path[i][1]) * t,
      ];
    }
    remaining -= lens[i];
  }
  return [path[path.length - 1][0], path[path.length - 1][1]];
}

// The trail so far: every path point already passed, then the current point.
export function partialPath(path, f) {
  if (!path.length) return [];
  if (f >= 1) return path.map((p) => [p[0], p[1]]);
  const { lens, total } = segLengths(path);
  const out = [[path[0][0], path[0][1]]];
  if (f <= 0 || total === 0) return out;
  let remaining = f * total;
  for (let i = 0; i < lens.length; i++) {
    if (remaining >= lens[i]) {
      out.push([path[i + 1][0], path[i + 1][1]]);
      remaining -= lens[i];
    } else {
      const t = lens[i] > 0 ? remaining / lens[i] : 0;
      out.push([
        path[i][0] + (path[i + 1][0] - path[i][0]) * t,
        path[i][1] + (path[i + 1][1] - path[i][1]) * t,
      ]);
      break;
    }
  }
  return out;
}

// Ease in and out so the motion starts and stops gently.
export function ease(t) {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}
