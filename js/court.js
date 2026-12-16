// Basketball court geometry. Pure functions, no DOM, so Node tests can run them.
// Coordinates in the data: x = feet from the middle of the court (the court is 50 wide), y = feet
// from the baseline the offense attacks. The basket is at (0, 5.25). A play with any point past
// y 47 (half court) uses the full-court view, which runs to y 94 (decision D10).

export const COURT_WIDTH = 50;
export const HALF_LENGTH = 47;
export const FULL_LENGTH = 94;
export const BASKET = [0, 5.25];
export const LANE_HALF = 8; // the lane is 16 feet wide
export const FREE_THROW_Y = 19;
export const CIRCLE_R = 6; // free throw circle and center circle
export const ARC_R = 23.75;
export const CORNER_X = 22;
export const HALF_SCALE = 7; // drawing units per foot, half court (basket at the top)
export const FULL_SCALE = 4; // full court is drawn sideways, so it fits a phone's width
const MARGIN = 3; // feet beyond the court or the farthest point

function everyPoint(play) {
  const pts = [];
  for (const m of [...(play.offense || []), ...(play.defense || [])]) pts.push([m.x, m.y]);
  for (const a of [...(play.offenseActions || []), ...(play.defenseActions || [])]) {
    for (const pt of a.path || []) pts.push(pt);
  }
  return pts;
}

// True when any spot or path point is past half court.
export function isFullCourt(play) {
  return everyPoint(play).some(([, y]) => y > HALF_LENGTH);
}

// The view for one play. project(x, y) gives drawing units.
//  Half court: the basket is at the top, the offense's left is the screen's left.
//  Full court: turned on its side, the offense attacks to the right, its left is the screen's top.
export function courtGeometry(play) {
  const full = isFullCourt(play);
  const pts = everyPoint(play);
  let xlo = -COURT_WIDTH / 2;
  let xhi = COURT_WIDTH / 2;
  let ylo = 0;
  let yhi = full ? FULL_LENGTH : HALF_LENGTH;
  for (const [x, y] of pts) {
    xlo = Math.min(xlo, x);
    xhi = Math.max(xhi, x);
    ylo = Math.min(ylo, y);
    yhi = Math.max(yhi, y);
  }
  xlo -= MARGIN;
  xhi += MARGIN;
  ylo -= MARGIN;
  yhi += MARGIN;
  const scale = full ? FULL_SCALE : HALF_SCALE;
  const project = full
    ? (x, y) => [(yhi - y) * scale, (x - xlo) * scale]
    : (x, y) => [(x - xlo) * scale, (y - ylo) * scale];
  return {
    full,
    scale,
    width: (full ? yhi - ylo : xhi - xlo) * scale,
    height: (full ? xhi - xlo : yhi - ylo) * scale,
    project,
  };
}

function arcPoints(cx, cy, r, from, to, steps = 24) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

// The markings at the basket end, in data coordinates. `at` turns a y into the far end's y.
function endLines(at) {
  const lines = [];
  const mirror = (pts) => pts.map(([x, y]) => [x, at(y)]);
  const half = LANE_HALF;
  lines.push({ cls: 'court-line', points: mirror([[-half, 0], [-half, FREE_THROW_Y], [half, FREE_THROW_Y], [half, 0]]) });
  lines.push({ cls: 'court-line', points: mirror(arcPoints(0, FREE_THROW_Y, CIRCLE_R, 0, Math.PI * 2)) });
  // The three-point line: straight in the corners, then the arc around the basket.
  const cornerY = BASKET[1] + Math.sqrt(ARC_R * ARC_R - CORNER_X * CORNER_X);
  const a0 = Math.atan2(cornerY - BASKET[1], CORNER_X);
  const arc = arcPoints(BASKET[0], BASKET[1], ARC_R, a0, Math.PI - a0, 36);
  lines.push({ cls: 'court-line', points: mirror([[CORNER_X, 0], ...arc, [-CORNER_X, 0]]) });
  lines.push({ cls: 'court-line', points: mirror([[-3, 4], [3, 4]]) });
  lines.push({ cls: 'court-rim', points: mirror(arcPoints(BASKET[0], BASKET[1], 0.75, 0, Math.PI * 2, 12)) });
  return lines;
}

// Every line of the court as { cls, points: [[x, y]...] } in data coordinates.
export function courtLines(play) {
  const full = isFullCourt(play);
  const w = COURT_WIDTH / 2;
  const length = full ? FULL_LENGTH : HALF_LENGTH;
  const lines = [];
  lines.push({ cls: 'court-edge', points: [[-w, 0], [w, 0], [w, length], [-w, length], [-w, 0]] });
  lines.push(...endLines((y) => y));
  if (full) lines.push(...endLines((y) => FULL_LENGTH - y));
  // The half-court line and the center circle (the half toward the offense's end in half court).
  lines.push({ cls: 'court-line', points: [[-w, HALF_LENGTH], [w, HALF_LENGTH]] });
  const lo = full ? 0 : Math.PI;
  lines.push({ cls: 'court-line', points: arcPoints(0, HALF_LENGTH, CIRCLE_R, lo, Math.PI * 2) });
  return lines;
}
