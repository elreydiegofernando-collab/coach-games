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
  return places;
}

export { boxFor as labelBox };
