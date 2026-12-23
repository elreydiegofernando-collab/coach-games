// The Player's-eye screen (V6). The person is one defender: the board rings him and his key, the screen asks his job
// on this play (the right one from the play's own notes, plus up to 3 other defenders' jobs from the same play),
// then the play runs from his side. One line of text at a time. The rules are in eyes.js; this file is the screen.
import { h, fill } from './dom.js';
import { T } from './text.js';
import { defenderJobs, eyeSubjects, mostDifferent, nextSubject, keyOf, eyeChoices, sentence } from './eyes.js';

// ctx:
//   play                   the play
//   makeBoard(play, opts)  a board for it (opts.onMark makes every mark a button)
//   reduced()              true when the person asked for less motion
//   setBoard(board)        tells the app which board is live, so a screen change stops it
//   setCleanup(fn)         registers a cleanup the app runs on the next screen change
//   chip, leaveLabel, leave()
//   nextPlay()             another play, or null; goNext(play) opens it
export function eyeScreen(ctx) {
  const { play } = ctx;
  const line = h('p', { class: 'lesson-line', role: 'status', 'aria-live': 'polite' });
  const note = h('p', { class: 'lesson-job muted' });
  const boardBox = h('div', { class: 'board' });
  const controls = h('div', { class: 'lesson-controls' });
  const choiceBox = h('div', { class: 'lesson-controls' });
  let board = null;

  const onResize = () => board && board.fitHits();
  window.addEventListener('resize', onResize);
  ctx.setCleanup(() => {
    window.removeEventListener('resize', onResize);
    if (board) board.stop();
  });

  const btn = (label, onclick, primary = false) =>
    h('button', { type: 'button', class: primary ? 'btn primary' : 'btn', onclick }, label);

  function leaveRow(extra = []) {
    const next = ctx.nextPlay ? ctx.nextPlay() : null;
    return [
      ...extra,
      next ? btn(T.eyeNext, () => ctx.goNext(next)) : null,
      btn(ctx.leaveLabel, () => ctx.leave(), true),
    ];
  }

  function build(subjectId) {
    if (board) board.stop();
    board = ctx.makeBoard(play, { onMark: (m) => onMark(m) });
    ctx.setBoard(board);
    fill(boardBox, board.el);
    board.el.setAttribute('aria-label', T.eyeBoardLabel);
    requestAnimationFrame(() => board && board.fitHits());

    const jobs = defenderJobs(play, board.marks.filter((m) => m.side === 'defense'));
    const subjects = eyeSubjects(jobs);
    if (subjects.length === 0) {
      line.textContent = T.eyeNoOne;
      note.textContent = '';
      fill(choiceBox);
      fill(controls, ...leaveRow());
      return;
    }
    const subject = subjects.find((j) => j.id === subjectId) || mostDifferent(jobs);
    const offenseIds = board.marks.filter((m) => m.side === 'offense').map((m) => m.id);
    const key = keyOf(subject.job, offenseIds);
    board.spotlight(null);
    board.ring([subject.id], key ? [key] : []);
    line.textContent = T.eyeIntro(subject.role, subject.id);
    note.textContent = `${key ? T.eyeKey(key) : T.eyeNoKey} ${T.eyePickOther}`;

    const choices = eyeChoices(jobs, subject.id);
    let answered = false;
    const buttons = choices.map((c) =>
      h('button', {
        type: 'button',
        class: 'choice',
        onclick: () => {
          if (answered) return;
          answered = true;
          line.textContent = c.correct ? T.eyeRight(sentence(subject.job)) : T.eyeWrong(sentence(subject.job));
          note.textContent = `${T.yourAnswer} ${sentence(c.text)}`;
          fill(choiceBox);
          board.spotlight(subject.id);
          board.run({ reduced: ctx.reduced() });
          fill(
            controls,
            btn(T.eyeReplay, () => board.run({ reduced: ctx.reduced() })),
            btn(T.eyeAnother, () => build(nextSubject(jobs, subject.id).id)),
            ...leaveRow()
          );
        },
      }, sentence(c.text))
    );
    fill(choiceBox, h('div', { class: 'choices', role: 'group', 'aria-label': T.eyeChoices }, ...buttons));
    fill(controls, ...leaveRow());

    function onMark(m) {
      if (m.side !== 'defense') {
        line.textContent = T.eyePickOther;
        return;
      }
      if (!subjects.some((j) => j.id === m.id)) {
        line.textContent = T.eyeHolds(m.role, m.id);
        return;
      }
      build(m.id);
    }
  }

  build(null);

  return h(
    'div',
    { class: 'screen play eye' },
    h(
      'div',
      { class: 'play-top' },
      h('button', { type: 'button', class: 'btn link', onclick: () => ctx.leave() }, ctx.leaveLabel),
      h('span', { class: 'chip' }, ctx.chip)
    ),
    h('h2', { class: 'play-title', 'data-focus': true, tabindex: -1 }, play.title),
    h('div', { class: 'board-sticky' }, boardBox, line, note),
    choiceBox,
    controls
  );
}
