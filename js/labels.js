// Which board marks get a text label, and where it goes. Pure functions, no DOM.
// The rules are data (roles and ids), not sport names, so basketball reuses them.

// A mark is NOT labeled when its data says noLabel, its id is listed, or its role matches
// one of these patterns: the five offensive linemen and the down linemen.
export const NO_LABEL_IDS = [];
export const NO_LABEL_ROLES = [
  /^(left|right) (tackle|guard)$/i,
  /^center$/i,
  /^(defensive end|defensive tackle|nose tackle)\b/i,
];

export function isLabeled(mark) {
  if (!mark) return false;
  if (mark.noLabel === true) return false;
  if (NO_LABEL_IDS.includes(mark.id)) return false;
  const role = String(mark.role || '');
  return !NO_LABEL_ROLES.some((re) => re.test(role));
}

export const LABEL_R = 5; // mark radius in drawing units
const CHAR_W = 6.4; // width of one bold 10 px letter, a little generous
const TEXT_H = 10;

function boxFor(mark, place) {
  const w = String(mark.id).length * CHAR_W;
  let x0;
  if (place.anchor === 'start') x0 = mark.x + place.dx;
  else if (place.anchor === 'end') x0 = mark.x + place.dx - w;
  else x0 = mark.x + place.dx - w / 2;
  const base = mark.y + place.dy;
  return { x0, x1: x0 + w, y0: base - TEXT_H * 0.8, y1: base + 2 };
}

export function boxesOverlap(a, b) {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

// True when a label box touches another mark's circle (any mark, labeled or not).
export function coversMark(box, mark) {
  const nx = Math.max(box.x0, Math.min(mark.x, box.x1));
  const ny = Math.max(box.y0, Math.min(mark.y, box.y1));
  return (nx - mark.x) ** 2 + (ny - mark.y) ** 2 < LABEL_R * LABEL_R;
}

function defaultPlace(mark) {
  return { anchor: 'middle', dx: 0, dy: mark.side === 'offense' ? LABEL_R + 8 : -(LABEL_R + 3) };
}

// marks: [{ id, role, side, x, y }] with x and y in drawing units.
// Returns Map(index in marks -> { anchor, dx, dy }) for labeled marks only. Labels that would
// run into a neighbor's label go to the left or right side of their own mark.
export function placeLabels(marks) {
  const places = new Map();
  const order = [];
  marks.forEach((m, i) => {
    if (isLabeled(m)) {
      places.set(i, defaultPlace(m));
      order.push(i);
    }
  });
  order.sort((a, b) => marks[a].x - marks[b].x || a - b);
  const moved = new Set();
  const sideLeft = { anchor: 'end', dx: -(LABEL_R + 3), dy: 3 };
  const sideRight = { anchor: 'start', dx: LABEL_R + 3, dy: 3 };
  for (let a = 0; a < order.length; a++) {
    for (let b = a + 1; b < order.length; b++) {
      const i = order[a];
      const j = order[b];
      if (!boxesOverlap(boxFor(marks[i], places.get(i)), boxFor(marks[j], places.get(j)))) continue;
      if (!moved.has(i)) {
        places.set(i, sideLeft);
        moved.add(i);
      }
      if (!moved.has(j)) {
        places.set(j, sideRight);
        moved.add(j);
      }
    }
  }
  repairOverlaps(marks, places, order);
  return places;
}

// Tight clusters (for example a goal line look with five defenders inside 4 yards) can still
// overlap after the side moves. Try more places for a label, nearest first, until it clears every
// other label and every other mark. Gives up on a label with no free place and leaves it where it is.
function candidatePlaces(mark) {
  const up = mark.side === 'offense' ? 1 : -1; // the default side: down for O's, up for X's
  const near = LABEL_R + 3;
  return [
    defaultPlace(mark),
    { anchor: 'end', dx: -near, dy: 3 },
    { anchor: 'start', dx: near, dy: 3 },
    { anchor: 'middle', dx: 0, dy: -up * (LABEL_R + 8) },
    { anchor: 'end', dx: -near, dy: 3 + up * 10 },
    { anchor: 'start', dx: near, dy: 3 + up * 10 },
    { anchor: 'end', dx: -near, dy: 3 - up * 10 },
    { anchor: 'start', dx: near, dy: 3 - up * 10 },
    { anchor: 'middle', dx: 0, dy: up * (LABEL_R + 20) },
    { anchor: 'middle', dx: 0, dy: -up * (LABEL_R + 18) },
  ];
}

function repairOverlaps(marks, places, order) {
  const clears = (i, place) => {
    const box = boxFor(marks[i], place);
    return order.every((j) => j === i || !boxesOverlap(box, boxFor(marks[j], places.get(j)))) &&
      marks.every((m, k) => k === i || !coversMark(box, m));
  };
  for (let round = 0; round < 6; round++) {
    let changed = false;
    for (const i of order) {
      const box = boxFor(marks[i], places.get(i));
      const hit = order.some((j) => j !== i && boxesOverlap(box, boxFor(marks[j], places.get(j)))) ||
        marks.some((m, k) => k !== i && coversMark(box, m));
      if (!hit) continue;
      const free = candidatePlaces(marks[i]).find((p) => clears(i, p));
      if (free) {
        places.set(i, free);
        changed = true;
      }
    }
    if (!changed) break;
  }
}

export { boxFor as labelBox };
