// Boards: draw the field (football) or the court (basketball) and the players as SVG, and run the
// play animation. Both sports share one assemble() so the marks, trails and timing are the same code.
import { s } from './dom.js';
import { boardGeometry, boardMarks, partialPath, pointAlong, ease } from './geometry.js';
import { T } from './text.js';
import { LABEL_R, placeLabels } from './labels.js';
import { courtGeometry, courtLines } from './court.js';
import { ballPlan, ballPosition, ballOffset, BALL_R } from './ball.js';
import { hitRadius, fittedHitRadius, stepDurationMs } from './lessons.js';

export const ANIMATION_MS = 3000;

function fmt(n) {
  return Math.round(n * 10) / 10;
}

// place = { anchor, dx, dy } for a labeled mark, or undefined for a mark drawn without a label.
function drawMark(mark, place) {
  const r = LABEL_R;
  const shape =
    mark.side === 'offense'
      ? s('circle', { r, class: 'mark-shape' })
      : s('path', { d: `M${-r} ${-r}L${r} ${r}M${r} ${-r}L${-r} ${r}`, class: 'mark-shape' });
  const label = place
    ? s('text', { class: 'mark-label', x: place.dx, y: place.dy, 'text-anchor': place.anchor }, mark.id)
    : null;
  return s('g', { class: `mark mark-${mark.side}`, 'data-id': mark.id, 'data-side': mark.side }, shape, label);
}

// The pieces that differ by sport:
//  width, height   the drawing size
//  project(x, y)   data coordinates to drawing units
//  decor           SVG nodes for the field or court lines
//  marks           [{ id, role, side, x, y }] for every player
//  label           the screen reader label
//  ball            a ballPlan, or null when the sport draws no ball
// opts.onMark(mark) makes every mark a real button (role, label, 44 px tap area) that calls it when tapped
// or when Enter or Space is pressed, and gives each mark a ring that ring(ids) can switch on. Without
// opts.onMark the board is drawn exactly as before.
function assemble(play, view, opts = {}) {
  const interactive = typeof opts.onMark === 'function';
  const { project, marks, ball } = view;
  const svg = s('svg', {
    class: 'board-svg',
    viewBox: `0 0 ${fmt(view.width)} ${fmt(view.height)}`,
    role: interactive ? 'group' : 'img',
    'aria-label': view.label,
    preserveAspectRatio: 'xMidYMid meet',
  });
  svg.append(s('rect', { class: 'field-bg', x: 0, y: 0, width: fmt(view.width), height: fmt(view.height) }));
  svg.append(...view.decor);

  // A pass or shot the ball plan turns into the ball's flight is not also a walk by the player.
  const flightAction = ball && ball.flight ? ball.flight.action : null;
  const actions = [
    ...(play.offenseActions || []).map((a) => ({ ...a, side: 'offense', orig: a })),
    ...(play.defenseActions || []).map((a) => ({ ...a, side: 'defense', orig: a })),
  ].filter((a) => Array.isArray(a.path) && a.path.length >= 2 && a.orig !== flightAction);

  const trailBase = (a) => `trail trail-${a.side}`; // a trail's own classes; spotlight adds is-focus on top
  const trailLayer = s('g', { class: 'trails' });
  const trails = actions.map((a) => {
    const el = s('polyline', { class: trailBase(a), points: '', 'data-player': a.side === 'defense' ? a.player : false });
    trailLayer.append(el);
    return el;
  });
  svg.append(trailLayer);

  const markLayer = s('g', { class: 'marks' });
  const markEls = new Map();
  const hitEls = [];
  const ringEls = [];
  const inUnits = marks.map((m) => { const [x, y] = project(m.x, m.y); return { ...m, x, y }; });
  const places = placeLabels(inUnits);
  const ballAt = ball ? ballOffset(inUnits, places, ball.holder) : null;
  const at = (x, y) => {
    const [px, py] = project(x, y);
    return `translate(${fmt(px)} ${fmt(py)})`;
  };
  marks.forEach((m, i) => {
    const el = drawMark(m, places.get(i));
    el.setAttribute('transform', at(m.x, m.y));
    if (interactive) {
      const ringEl = s('circle', { class: 'mark-ring', r: LABEL_R * 2.4, 'data-ring': m.id });
      const hit = s('circle', { class: 'mark-hit', r: hitRadius(view.width) });
      el.append(ringEl, hit);
      ringEls.push(ringEl);
      hitEls.push(hit);
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-label', T.markLabel(m.role, m.id));
      el.addEventListener('click', () => opts.onMark(m));
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          opts.onMark(m);
        }
      });
    }
    markLayer.append(el);
    markEls.set(`${m.side}:${m.id}`, el);
  });
  svg.append(markLayer);

  // The ball sits just above the player who has it.
  let ballEl = null;
  if (ball) {
    ballEl = s(
      'g',
      { class: 'ball', 'data-ball': ball.holder },
      s('circle', { r: BALL_R, class: 'ball-shape' }),
      s('path', { d: `M${-BALL_R} 0H${BALL_R}M0 ${-BALL_R}V${BALL_R}`, class: 'ball-seam' })
    );
    svg.append(ballEl);
  }

  const toPx = (pt) => {
    const [px, py] = project(pt[0], pt[1]);
    return `${fmt(px)},${fmt(py)}`;
  };
  const spotOf = new Map(marks.map((m) => [`${m.side}:${m.id}`, [m.x, m.y]]));
  // The live spot of an offensive player: the last action that moves him, else his starting spot.
  const markAt = (id, f) => {
    let spot = spotOf.get(`offense:${id}`);
    for (const a of actions) if (a.side === 'offense' && a.player === id) spot = pointAlong(a.path, f);
    return spot;
  };
  function placeBall(f) {
    if (!ballEl) return;
    const [x, y] = ballPosition(ball, f, markAt);
    const [px, py] = project(x, y);
    ballEl.setAttribute('transform', `translate(${fmt(px + ballAt.dx)} ${fmt(py + ballAt.dy)})`);
  }
  placeBall(0);
  let raf = 0;

  function setProgress(f) {
    actions.forEach((a, i) => {
      trails[i].setAttribute('points', f > 0 ? partialPath(a.path, f).map(toPx).join(' ') : '');
      const el = markEls.get(`${a.side}:${a.player}`);
      if (el) {
        const p = pointAlong(a.path, f);
        el.setAttribute('transform', at(p[0], p[1]));
      }
    });
    placeBall(f);
  }

  // Back to the spots before the snap, no trails.
  function reset() {
    stop();
    for (const m of marks) markEls.get(`${m.side}:${m.id}`).setAttribute('transform', at(m.x, m.y));
    trails.forEach((t) => t.setAttribute('points', ''));
    placeBall(0);
  }

  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  // Runs every path at once over about 3 seconds. With reduced motion, jumps to the end.
  function run({ reduced, onDone } = {}) {
    stop();
    if (reduced) {
      setProgress(1);
      if (onDone) onDone();
      return;
    }
    setProgress(0);
    let start = null;
    const frame = (now) => {
      if (start === null) start = now;
      const t = (now - start) / ANIMATION_MS;
      setProgress(ease(t));
      if (t < 1) raf = requestAnimationFrame(frame);
      else {
        raf = 0;
        setProgress(1);
        if (onDone) onDone();
      }
    };
    raf = requestAnimationFrame(frame);
  }

  // Rings the marks with these ids and clears every other ring (only on an interactive board).
  // Marks named in keyIds get a dashed ring instead, so a person's own player and his key look different.
  function ring(ids, keyIds) {
    const on = new Set(ids || []);
    const keys = new Set(keyIds || []);
    ringEls.forEach((r) => {
      const id = r.getAttribute('data-ring');
      r.setAttribute('class', keys.has(id) ? 'mark-ring is-on is-key' : on.has(id) ? 'mark-ring is-on' : 'mark-ring');
    });
  }

  // Sizes each tap area from the board as it is really drawn, so it stays 44 px across (a no-op without a layout).
  function fitHits() {
    if (!interactive || typeof svg.getBoundingClientRect !== 'function') return;
    const box = svg.getBoundingClientRect();
    const r = fittedHitRadius(box.width, box.height, view.width, view.height);
    hitEls.forEach((c) => c.setAttribute('r', r));
  }

  // Puts one mark at a spot in data coordinates (Draw it). Nothing else on the board moves.
  function moveMark(side, id, x, y) {
    const el = markEls.get(`${side}:${id}`);
    if (el) el.setAttribute('transform', at(x, y));
  }

  // A group on top of the marks for a screen's own drawing (Draw it's guesses). Made only when asked for.
  function addLayer(cls) {
    const layer = s('g', { class: cls });
    svg.append(layer);
    return layer;
  }

  // Player's-eye: dims every other mark and path so the run is seen from one defender's side. spotlight(null) clears it.
  function spotlight(id) {
    svg.setAttribute('class', id ? 'board-svg has-focus' : 'board-svg');
    for (const [key, el] of markEls) {
      const mine = id && key === `defense:${id}`;
      el.setAttribute('class', `mark mark-${el.getAttribute('data-side')}${mine ? ' is-focus' : ''}`);
    }
    trails.forEach((tr, i) => {
      const mine = id && tr.getAttribute('data-player') === id;
      tr.setAttribute('class', `${trailBase(actions[i])}${mine ? ' is-focus' : ''}`);
    });
  }

  // Moves the paths from one fraction to another (0 is before the snap, 1 is the end) and stops there.
  // Reduced motion, or no distance, jumps. onDone runs when the board has arrived.
  function runBetween(from, to, { reduced, onDone } = {}) {
    stop();
    if (reduced || from === to) {
      setProgress(to);
      if (onDone) onDone();
      return;
    }
    setProgress(from);
    const duration = stepDurationMs(from, to, ANIMATION_MS);
    let start = null;
    const frame = (now) => {
      if (start === null) start = now;
      const t = Math.min(1, (now - start) / duration);
      setProgress(from + (to - from) * ease(t));
      if (t < 1) raf = requestAnimationFrame(frame);
      else {
        raf = 0;
        setProgress(to);
        if (onDone) onDone();
      }
    };
    raf = requestAnimationFrame(frame);
  }

  return {
    el: svg,
    setProgress,
    reset,
    run,
    runBetween,
    ring,
    fitHits,
    stop,
    marks,
    project,
    width: view.width,
    height: view.height,
    moveMark,
    addLayer,
    spotlight,
    counts: {
      offense: marks.filter((m) => m.side === 'offense').length,
      defense: marks.filter((m) => m.side === 'defense').length,
    },
  };
}

// Football: returns { el, setProgress(f), reset(), run(), stop(), counts }.
export function createBoard(play, formation, look, opts) {
  const g = boardGeometry(play, formation, look);
  const { offense, defense } = boardMarks(formation, look);

  const lines = s('g', { class: 'field-lines' });
  for (const y of g.yardLines) {
    lines.append(s('line', { class: 'yard-line', x1: 0, x2: fmt(g.width), y1: fmt(g.sy(y)), y2: fmt(g.sy(y)) }));
  }
  for (const y of g.ticks) {
    for (const hx of [g.hashLeft, g.hashRight]) {
      lines.append(
        s('line', {
          class: 'hash-tick',
          x1: fmt(g.sx(hx) - 3),
          x2: fmt(g.sx(hx) + 3),
          y1: fmt(g.sy(y)),
          y2: fmt(g.sy(y)),
        })
      );
    }
  }
  for (const sl of [g.leftSideline, g.rightSideline]) {
    lines.append(s('line', { class: 'sideline', x1: fmt(g.sx(sl)), x2: fmt(g.sx(sl)), y1: 0, y2: fmt(g.height) }));
  }
  lines.append(s('line', { class: 'los', x1: 0, x2: fmt(g.width), y1: fmt(g.sy(0)), y2: fmt(g.sy(0)) }));

  return assemble(play, {
    width: g.width,
    height: g.height,
    project: (x, y) => [g.sx(x), g.sy(y)],
    decor: [lines],
    marks: [...offense, ...defense],
    label: T.boardLabel(play.title, play.situation),
    ball: null,
  }, opts);
}

// Every basketball mark before the play: 5 O's then 5 X's.
export function courtMarks(play) {
  return [
    ...play.offense.map((p) => ({ id: p.id, role: p.role, x: p.x, y: p.y, side: 'offense' })),
    ...play.defense.map((p) => ({ id: p.id, role: p.role, x: p.x, y: p.y, side: 'defense' })),
  ];
}

// Basketball: half court, or the full court on its side when the play goes past half court.
export function createCourtBoard(play, opts) {
  const g = courtGeometry(play);
  const lines = s('g', { class: 'court-lines' });
  for (const ln of courtLines(play)) {
    const pts = ln.points.map(([x, y]) => {
      const [px, py] = g.project(x, y);
      return `${fmt(px)},${fmt(py)}`;
    });
    lines.append(s('polyline', { class: ln.cls, points: pts.join(' ') }));
  }
  return assemble(play, {
    width: g.width,
    height: g.height,
    project: g.project,
    decor: [lines],
    marks: courtMarks(play),
    label: T.courtLabel(play.title, play.situation, play.ballWith, g.full),
    ball: ballPlan(play),
  }, opts);
}
