// The Draw it screen (V6). The pre-snap board: the person drags each defender (touch, mouse, or arrow keys) to
// where he thinks he ends up. Check scores how many are within the tolerance of their real end spot, then the real
// play runs over the drawing. One line of text at a time. The rules are in drawit.js; this file is the screen.
import { h, s, fill } from './dom.js';
import { T } from './text.js';
import { fittedHitRadius } from './lessons.js';
import { LABEL_R } from './labels.js';
import {
  toleranceFor, drawTargets, scoreDrawing, invertProject, clientToView, dataBounds, clampPoint, nearestPlayer,
  nudgePoint, popMove, pushMove, NUDGE_UNITS, NUDGE_BIG,
} from './drawit.js';

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const SLOP_PX = 6; // a finger or mouse must travel this far (screen pixels) before a picked defender moves
const fmt = (n) => Math.round(n * 10) / 10;

// ctx:
//   play, sport            the play to draw and its sport
//   makeBoard(play, opts)  a board for it (opts.onMark makes every mark a button)
//   reduced()              true when the person asked for less motion
//   setBoard(board)        tells the app which board is live, so a screen change stops it
//   setCleanup(fn)         registers a cleanup the app runs on the next screen change
//   saveScore(score)       saves a finished score; returns { newBest, best } (best is { right, total } or null)
//   chip                   the small label at the top right
//   leaveLabel, leave()    the button that goes back
//   nextPlay()             another play to draw, or null when there is none; goNext(play) opens it
export function drawScreen(ctx) {
  const { play, sport } = ctx;
  const tol = toleranceFor(sport);
  const [one, many] = T.drawUnits[sport];
  const unit = (n) => (n === 1 ? one : many);

  const line = h('p', { class: 'lesson-line', role: 'status', 'aria-live': 'polite' }, T.drawPick);
  const note = h('p', { class: 'lesson-job muted' }, T.drawKeys);
  const boardBox = h('div', { class: 'board board-draw' });
  const controls = h('div', { class: 'lesson-controls' });

  let board = null;
  let toData = null;
  let bounds = null;
  let targets = [];
  let scored = new Set();
  let guesses = new Map();
  let moves = [];
  let selected = null;
  let checked = false;
  let drag = null;
  let lastPointerAt = 0;
  let result = null;
  let warnedEmpty = false;

  const startOf = (id) => targets.find((t) => t.id === id).start;
  const posOf = (id) => guesses.get(id) || startOf(id);
  const roleOf = (id) => (board.marks.find((m) => m.side === 'defense' && m.id === id) || {}).role;

  const onResize = () => board && board.fitHits();
  window.addEventListener('resize', onResize);
  ctx.setCleanup(() => {
    window.removeEventListener('resize', onResize);
    if (board) board.stop();
  });

  function viewPoint(e) {
    const box = board.el.getBoundingClientRect();
    return clientToView(box, board.width, board.height, e.clientX, e.clientY);
  }

  function hitReach() {
    const box = board.el.getBoundingClientRect();
    return fittedHitRadius(box.width, box.height, board.width, board.height) * 1.5;
  }

  function select(id) {
    selected = id;
    board.ring([id]);
    line.textContent = T.drawPicked(roleOf(id), id);
  }

  function place(id, point) {
    const p = clampPoint(point, bounds);
    guesses.set(id, p);
    board.moveMark('defense', id, p[0], p[1]);
  }

  const movedCount = () => [...guesses.keys()].filter((id) => scored.has(id)).length;

  function onMark(m) {
    if (checked) return showResult(m.id);
    // A tap that a finger or mouse already handled through the pointer events is not handled twice.
    if (Date.now() - lastPointerAt < 500) return;
    if (m.side !== 'defense') {
      line.textContent = T.drawOffense;
      return;
    }
    if (!scored.has(m.id)) {
      line.textContent = T.drawStays(m.role, m.id);
      return;
    }
    select(m.id);
  }

  function showResult(id) {
    const r = result.results.find((x) => x.id === id);
    line.textContent = r
      ? T.drawPlayerLine(id, r.distance === null ? '?' : r.distance, tol, unit(tol), r.ok)
      : T.drawStays(roleOf(id), id);
  }

  // ---------- pointer (touch and mouse) ----------

  function onPointerDown(e) {
    if (checked || (typeof e.button === 'number' && e.button > 0)) return;
    const vp = viewPoint(e);
    if (!vp) return;
    const near = nearestPlayer(
      [...scored].map((id) => { const [x, y] = board.project(...posOf(id)); return { id, x, y }; }),
      vp,
      hitReach()
    );
    const id = near || selected;
    if (!id) return; // nobody to move: the click handler still answers
    lastPointerAt = Date.now();
    if (drag && e.pointerId !== drag.pointerId) return; // a second finger does not take over
    if (near) select(near);
    // Grabbing a player keeps the gap between the finger and him, and he does not move until the finger
    // travels past a small slop, so a plain tap only picks him. A tap on an empty spot places the picked player there.
    let grab = null;
    if (near) {
      const [px, py] = board.project(...posOf(id));
      grab = { offset: [px - vp[0], py - vp[1]], x: e.clientX, y: e.clientY, moved: false };
    }
    drag = { id, from: posOf(id), pointerId: e.pointerId, grab };
    if (typeof board.el.setPointerCapture === 'function' && e.pointerId !== undefined) {
      try { board.el.setPointerCapture(e.pointerId); } catch { /* a pointer that is already gone: nothing to hold */ }
    }
    if (!grab) place(id, toData(vp[0], vp[1]));
    e.preventDefault();
  }

  function onPointerMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const vp = viewPoint(e);
    if (!vp) return;
    const g = drag.grab;
    if (g) {
      if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < SLOP_PX) return;
      g.moved = true;
      place(drag.id, toData(vp[0] + g.offset[0], vp[1] + g.offset[1]));
    } else {
      place(drag.id, toData(vp[0], vp[1]));
    }
    e.preventDefault();
  }

  function onPointerEnd(e) {
    if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.pointerId)) return;
    lastPointerAt = Date.now();
    const to = posOf(drag.id);
    if (to[0] !== drag.from[0] || to[1] !== drag.from[1]) {
      moves = pushMove(moves, { id: drag.id, from: drag.from, to });
      line.textContent = T.drawMoved(drag.id, movedCount(), targets.length);
    }
    drag = null;
  }

  // ---------- keyboard ----------

  function onKey(e) {
    const dir = ARROWS[e.key];
    if (!dir || checked || !selected) return;
    e.preventDefault();
    const from = posOf(selected);
    const to = clampPoint(nudgePoint(board.project, toData, from, dir[0], dir[1], e.shiftKey ? NUDGE_BIG : NUDGE_UNITS), bounds);
    place(selected, to);
    moves = pushMove(moves, { id: selected, from, to });
    line.textContent = T.drawMoved(selected, movedCount(), targets.length);
  }

  // ---------- buttons ----------

  function undo() {
    if (checked) return;
    const { moves: rest, move } = popMove(moves);
    if (!move) {
      line.textContent = T.drawNothingToUndo;
      return;
    }
    moves = rest;
    if (move.from[0] === startOf(move.id)[0] && move.from[1] === startOf(move.id)[1]) guesses.delete(move.id);
    else guesses.set(move.id, move.from);
    board.moveMark('defense', move.id, move.from[0], move.from[1]);
    line.textContent = T.drawMoved(move.id, movedCount(), targets.length);
  }

  function reset() {
    if (checked) return;
    for (const id of guesses.keys()) board.moveMark('defense', id, startOf(id)[0], startOf(id)[1]);
    guesses = new Map();
    moves = [];
    selected = null;
    board.ring([]);
    line.textContent = T.drawWasReset;
  }

  const btn = (label, onclick, primary = false) =>
    h('button', { type: 'button', class: primary ? 'btn primary' : 'btn', onclick }, label);

  // Draws each guess over the board: a dashed line to the real end spot and a marker at the guess.
  function drawGuesses() {
    const layer = board.addLayer('guesses');
    for (const r of result.results) {
      const t = targets.find((x) => x.id === r.id);
      const g = posOf(r.id);
      const [gx, gy] = board.project(g[0], g[1]);
      const [ex, ey] = board.project(t.end[0], t.end[1]);
      layer.append(
        s('line', { class: `guess-line ${r.ok ? 'is-ok' : 'is-miss'}`, x1: fmt(gx), y1: fmt(gy), x2: fmt(ex), y2: fmt(ey) }),
        s('g', { class: `guess ${r.ok ? 'is-ok' : 'is-miss'}`, transform: `translate(${fmt(gx)} ${fmt(gy)})`, role: 'img', 'aria-label': T.drawGuessLabel(r.id, r.ok) },
          s('circle', { class: 'guess-shape', r: LABEL_R }),
          s('text', { class: 'guess-label', y: LABEL_R * 2.3, 'text-anchor': 'middle' }, r.id))
      );
    }
  }

  function check() {
    if (checked) return;
    // Nothing placed: say so once. A second press scores it as is (defenders never moved count as standing at their start).
    if (guesses.size === 0 && !warnedEmpty) {
      warnedEmpty = true;
      line.textContent = T.drawNothingPlaced;
      return;
    }
    checked = true;
    result = scoreDrawing(targets, guesses, tol);
    const saved = ctx.saveScore({ right: result.right, total: result.total });
    board.ring([]);
    drawGuesses();
    line.textContent = T.drawScore(result.right, result.total, tol, unit(tol));
    const best = saved && saved.best ? T.drawBest(saved.best.right, saved.best.total) : '';
    note.textContent = [saved && saved.newBest ? T.drawNewBest : '', best, T.drawTapForResult].filter(Boolean).join(' ');
    board.run({ reduced: ctx.reduced() });
    const next = ctx.nextPlay ? ctx.nextPlay() : null;
    fill(
      controls,
      btn(T.drawReplay, () => board.run({ reduced: ctx.reduced() })),
      btn(T.drawAgain, () => build()),
      next ? btn(T.drawNext, () => ctx.goNext(next), true) : null,
      btn(ctx.leaveLabel, () => ctx.leave(), !next)
    );
  }

  function build() {
    if (board) board.stop();
    checked = false;
    guesses = new Map();
    moves = [];
    selected = null;
    drag = null;
    result = null;
    warnedEmpty = false;
    board = ctx.makeBoard(play, { onMark });
    ctx.setBoard(board);
    const defenders = board.marks.filter((m) => m.side === 'defense');
    targets = drawTargets(play, defenders);
    scored = new Set(targets.map((t) => t.id));
    toData = invertProject(board.project);
    bounds = dataBounds(toData, board.width, board.height);
    const el = board.el;
    el.setAttribute('aria-label', T.drawBoardLabel);
    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', onPointerEnd);
    el.addEventListener('pointercancel', onPointerEnd);
    el.addEventListener('keydown', onKey);
    fill(boardBox, el);
    requestAnimationFrame(() => board && board.fitHits());
    line.textContent = T.drawPick;
    note.textContent = T.drawKeys;
    fill(
      controls,
      h('div', { class: 'btn-row draw-row' }, btn(T.drawUndo, undo), btn(T.drawReset, reset)),
      btn(T.drawCheck, check, true),
      btn(ctx.leaveLabel, () => ctx.leave())
    );
  }

  build();

  return h(
    'div',
    { class: 'screen play draw' },
    h(
      'div',
      { class: 'play-top' },
      h('button', { type: 'button', class: 'btn link', onclick: () => ctx.leave() }, ctx.leaveLabel),
      h('span', { class: 'chip' }, ctx.chip)
    ),
    h('h2', { class: 'play-title', 'data-focus': true, tabindex: -1 }, play.title),
    h('div', { class: 'board-sticky' }, boardBox, line, note),
    controls
  );
}
