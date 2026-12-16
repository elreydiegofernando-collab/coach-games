// The lesson screen for the three steps that run on the board: See it, Spot it and What if.
// (Try it and Prove it reuse the play screen in app.js, so their answers are recorded like any other.)
// Every line of text shows with its own moment: one line at a time, never a page.
import { h, fill } from './dom.js';
import { T } from './text.js';
import { LESSON_STEP_NAMES, jobOf, isRightSpot, stepFraction } from './lessons.js';

// ctx:
//   lesson, step           the lesson and which of 'see', 'spot', 'whatif' to show
//   playById(id)           a play from the data, or undefined
//   makeBoard(play, opts)  a board for that play (opts.onMark makes each mark a button)
//   reduced()              true when the person asked for less motion
//   setBoard(board)        tells the app which board is live, so a screen change stops it
//   setCleanup(fn)         registers a cleanup the app runs on the next screen change
//   goStep(step)           moves to 'spot', 'whatif'
//   goTry()                starts the Try it plays
//   leave()                back to the levels
export function lessonScreen(ctx) {
  const { lesson, step } = ctx;
  const n = LESSON_STEP_NAMES.indexOf(step) + 1;
  const line = h('p', { class: 'lesson-line', role: 'status', 'aria-live': 'polite' });
  const job = h('p', { class: 'lesson-job', role: 'status', 'aria-live': 'polite' });
  const boardBox = h('div', { class: 'board' });
  const controls = h('div', { class: 'lesson-controls' });
  let board = null;
  let current = null; // the play on the board

  const onResize = () => board && board.fitHits();
  window.addEventListener('resize', onResize);
  ctx.setCleanup(() => {
    window.removeEventListener('resize', onResize);
    if (board) board.stop();
  });

  // The job of a tapped player: the note of his action in this play.
  function jobText(m) {
    const note = current ? jobOf(current, m.id) : null;
    return { note, text: note ? T.lessonJob(m.role, m.id, note) : T.lessonNoJob(m.role, m.id) };
  }

  let onMark = (m) => { job.textContent = jobText(m).text; };

  function put(play) {
    if (board) board.stop();
    current = play;
    board = ctx.makeBoard(play, { onMark: (m) => onMark(m) });
    ctx.setBoard(board);
    fill(boardBox, board.el);
    // The tap areas are sized from the drawing once it has a size on the page.
    requestAnimationFrame(() => board && board.fitHits());
    return board;
  }

  const stepButton = (label, onclick, primary = true) =>
    h('button', { type: 'button', class: `btn ${primary ? 'primary' : ''}`.trim(), onclick }, label);

  // ---------- See it ----------
  function seeIt() {
    const steps = lesson.see.steps;
    const play = ctx.playById(lesson.see.playId);
    put(play);
    let i = 0;
    let at = 0;
    let moving = false;
    const next = stepButton(T.lessonNext, () => {
      if (moving) return;
      if (i + 1 >= steps.length) ctx.goStep('spot');
      else go(i + 1);
    });
    function go(to) {
      i = to;
      const st = steps[i];
      const f = stepFraction(st);
      job.textContent = '';
      line.textContent = '';
      board.ring(st.highlight);
      moving = true;
      board.runBetween(at, f, {
        reduced: ctx.reduced(),
        onDone: () => {
          moving = false;
          line.textContent = st.line;
        },
      });
      at = f;
      next.textContent = i + 1 >= steps.length ? T.lessonToSpot : T.lessonNext;
    }
    go(0);
    fill(controls, h('p', { class: 'muted lesson-hint' }, T.lessonTapHint), next);
  }

  // ---------- Spot it ----------
  function spotIt() {
    const spot = lesson.spot;
    const play = ctx.playById(spot.playId);
    put(play);
    let solved = false;
    const forward = stepButton(T.lessonToWhatIf, () => ctx.goStep('whatif'));
    forward.hidden = true;
    const show = stepButton(T.spotShow, () => {
      board.ring(spot.answers);
      line.textContent = T.spotShown(spot.why);
      solved = true;
      show.hidden = true;
      forward.hidden = false;
    }, false);
    onMark = (m) => {
      if (solved) {
        job.textContent = jobText(m).text;
        return;
      }
      if (isRightSpot(spot, m.id)) {
        solved = true;
        board.ring(spot.answers);
        line.textContent = T.spotRight(spot.why);
        show.hidden = true;
        forward.hidden = false;
        return;
      }
      const { note } = jobText(m);
      line.textContent = note ? T.spotWrong(m.role, m.id, note) : T.spotWrongNoJob(m.role, m.id);
    };
    line.textContent = spot.question;
    fill(controls, show, forward);
  }

  // ---------- What if ----------
  function whatIf() {
    put(ctx.playById(lesson.spot.playId));
    const forward = stepButton(T.lessonToTry, () => ctx.goTry());
    forward.hidden = true;
    const buttons = lesson.whatIf.map((opt, i) =>
      h('button', {
        type: 'button',
        class: 'choice',
        onclick: () => {
          const play = ctx.playById(opt.playId);
          if (!play) return;
          put(play);
          board.run({ reduced: ctx.reduced() });
          line.textContent = opt.takeaway;
          job.textContent = '';
          buttons.forEach((b, k) => b.setAttribute('aria-pressed', k === i ? 'true' : 'false'));
          forward.hidden = false;
        },
        'aria-pressed': 'false',
      }, opt.label)
    );
    line.textContent = T.whatIfPick;
    fill(controls, h('div', { class: 'choices', role: 'group', 'aria-label': T.whatIfPick }, ...buttons), forward);
  }

  if (step === 'spot') spotIt();
  else if (step === 'whatif') whatIf();
  else seeIt();

  return h(
    'div',
    { class: 'screen play lesson' },
    h(
      'div',
      { class: 'play-top' },
      h('button', { type: 'button', class: 'btn link', onclick: () => ctx.leave() }, T.lessonLeave),
      h('span', { class: 'chip' }, T.lessonChip(n, T.lessonSteps[n - 1]))
    ),
    h('h2', { class: 'play-title', 'data-focus': true, tabindex: -1 }, lesson.concept),
    h('div', { class: 'board-sticky' }, boardBox, line, job),
    controls
  );
}
