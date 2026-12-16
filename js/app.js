// Coach Games app shell: sport switch, bottom bar, level list, Read and Call plays,
// Review, Glossary and Progress, for both sports. The rules live in pure modules; this file is the screens.
import { h, fill, setInert } from './dom.js';
import { T } from './text.js';
import { createBoard, createCourtBoard } from './board.js';
import {
  loadProgress, saveProgress, setClockSetting, resetSport, STORAGE_KEY, SPORTS,
} from './progress.js';
import { LEVELS, levelPlays, levelStats, isLevelOpen, percentRight, withOpenedLevels } from './levels.js';
import { prepareChoices, answerAt, resolveAnswer } from './answering.js';
import { hintMode, clockApplies, clockRemaining, shouldWarn, createPauseTracker, CLOCK_SECONDS } from './harder.js';
import { reviewQueue, reviewCount } from './review.js';
import { nextCallPlay, lastCall, replayedCall as replayedCallOf } from './order.js';
import { linkTerms, termsIn, searchGlossary } from './glossary.js';
import { APP_VERSION } from './version.js';
import { watchForUpdate } from './update.js';

const root = document.getElementById('app');

// localStorage can throw (private mode, blocked): fall back to memory for this visit.
function getStorage() {
  try {
    const st = window.localStorage;
    st.getItem(STORAGE_KEY);
    return st;
  } catch {
    const mem = new Map();
    return { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v) };
  }
}

const storage = getStorage();
const state = {
  sport: 'football',
  tab: 'play',
  datas: {}, // sport -> its data, once loaded
  byIds: {}, // sport -> Map(play id -> play)
  failed: {}, // sport -> true when its data would not load
  progress: loadProgress(storage),
  view: { name: 'home' },
  notice: '',
  storageOk: true,
  board: null,
  stopClock: null,
  closeSheet: null,
  glossaryQuery: '',
  resetArmed: false,
  applyUpdate: null, // set when a new version is waiting
};

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// The data of the sport on screen (null until it loads) and its plays by id.
const dataNow = () => state.datas[state.sport] || null;
const byIdNow = () => state.byIds[state.sport] || new Map();

function answersFor() {
  return state.progress.sports[state.sport].answers;
}

function reviewFor() {
  return state.progress.sports[state.sport].review || {};
}

function openedFor() {
  return state.progress.sports[state.sport].opened || [];
}

// A level is open by the unlock rule, or because it opened earlier (decision D18).
function levelIsOpen(level) {
  return isLevelOpen(dataNow().plays, answersFor(), level, undefined, openedFor());
}

function save() {
  if (!saveProgress(storage, state.progress)) state.storageOk = false;
}

function goHome(notice = '') {
  state.view = { name: 'home' };
  state.notice = notice;
  state.resetArmed = false;
}

// ---------- glossary terms inside play text ----------

function openSheet(entry, trigger) {
  if (state.closeSheet) state.closeSheet(false);
  const closeBtn = h('button', { type: 'button', class: 'btn primary', onclick: () => close(true) }, T.sheetClose);
  // The page behind the sheet cannot be tapped, tabbed to or read while the sheet is open.
  const behind = [...root.children];
  const sheet = h(
    'div',
    { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': entry.term },
    h('h3', { class: 'sheet-term' }, entry.term),
    h('p', { class: 'sheet-plain' }, entry.plain),
    closeBtn
  );
  const backdrop = h('div', { class: 'sheet-backdrop', onclick: (e) => { if (e.target === backdrop) close(true); } }, sheet);
  const onKey = (e) => {
    if (e.key === 'Escape') close(true);
    // The sheet has one button, so Tab and Shift+Tab stay on it and never reach the page behind.
    if (e.key === 'Tab') {
      e.preventDefault();
      closeBtn.focus({ preventScroll: true });
    }
  };
  function close(giveFocusBack) {
    document.removeEventListener('keydown', onKey);
    setInert(behind, false);
    backdrop.remove();
    state.closeSheet = null;
    if (giveFocusBack && trigger && trigger.isConnected) trigger.focus({ preventScroll: true });
  }
  document.addEventListener('keydown', onKey);
  setInert(behind, true);
  state.closeSheet = close;
  document.body.append(backdrop);
  closeBtn.focus({ preventScroll: true });
}

// Play text as nodes, with glossary terms as buttons that open the sheet.
function linked(text) {
  const glossary = dataNow() ? dataNow().glossary : [];
  return linkTerms(text, glossary).map((piece) =>
    piece.entry
      ? h(
          'button',
          {
            type: 'button',
            class: 'term',
            'aria-label': T.termButtonLabel(piece.entry.term),
            onclick: (e) => openSheet(piece.entry, e.currentTarget),
          },
          piece.text
        )
      : piece.text
  );
}

// A "Words in this text" row: one full-size button per term linked in the text, in order.
let termsRowCount = 0; // makes each row's label id unique
function termsRow(text) {
  const glossary = dataNow() ? dataNow().glossary : [];
  const entries = termsIn(text, glossary);
  if (entries.length === 0) return null;
  termsRowCount += 1;
  const labelId = `terms-row-label-${termsRowCount}`;
  return h(
    'div',
    { class: 'terms-row', role: 'group', 'aria-labelledby': labelId },
    h('span', { class: 'terms-row-label', id: labelId }, T.wordsInText),
    ...entries.map((entry) =>
      h(
        'button',
        {
          type: 'button',
          class: 'term-chip',
          'aria-label': T.termButtonLabel(entry.term),
          onclick: (e) => openSheet(entry, e.currentTarget),
        },
        entry.term
      )
    )
  );
}

// ---------- frame: header, main, bottom bar ----------

function header() {
  const seg = h(
    'div',
    { class: 'seg', role: 'group', 'aria-label': T.sportSwitchLabel },
    ...Object.keys(T.sports).map((key) =>
      h(
        'button',
        {
          type: 'button',
          class: 'seg-btn',
          'aria-pressed': state.sport === key ? 'true' : 'false',
          onclick: () => {
            if (state.sport === key) return;
            state.sport = key;
            goHome();
            render();
          },
        },
        T.sports[key]
      )
    )
  );
  return h('header', { class: 'top' }, h('h1', { class: 'app-name' }, T.appName), seg);
}

function nav() {
  const waiting = dataNow() ? reviewCount(dataNow().plays, reviewFor()) : 0;
  return h(
    'nav',
    { class: 'bar', 'aria-label': T.navLabel },
    ...Object.keys(T.tabs).map((key) => {
      const withCount = key === 'review' && waiting > 0;
      return h(
        'button',
        {
          type: 'button',
          class: 'bar-btn',
          'aria-current': (state.tab === key || (key === 'progress' && state.tab === 'about')) ? 'page' : false,
          'aria-label': withCount ? T.reviewTabLabel(waiting) : false,
          onclick: () => {
            state.tab = key;
            goHome();
            render();
          },
        },
        withCount ? `${T.tabs[key]} (${waiting})` : T.tabs[key]
      );
    })
  );
}

// ---------- starting a run of plays ----------

// Puts the right play at ids[index]. On levels 2 and 3 a Call play is chosen by the adaptive
// order (it attacks the call the person made last); everything else stays in order.
function arrangeAt(view, index) {
  const ids = [...view.ids];
  const here = byIdNow().get(ids[index]);
  if (view.source === 'level' && view.level >= 2 && here && here.mode === 'call') {
    const remaining = ids.slice(index).map((id) => byIdNow().get(id)).filter((p) => p && p.mode === 'call');
    const pick = nextCallPlay(remaining, answersFor(), lastCall(dataNow().plays, answersFor()));
    if (pick) {
      const at = ids.indexOf(pick.id);
      [ids[index], ids[at]] = [ids[at], ids[index]];
    }
  }
  return { ...view, ids, index };
}

function startRun(view, index) {
  state.notice = '';
  state.view = arrangeAt(view, index);
  render();
}

// ---------- level list ----------

function levelCard(level) {
  const plays = dataNow().plays;
  const answers = answersFor();
  const names = T.levelNames[state.sport];
  const stats = levelStats(plays, answers, level);
  const open = levelIsOpen(level);
  const card = h('section', { class: `card level ${open ? 'is-open' : 'is-locked'}` });
  card.append(
    h(
      'div',
      { class: 'level-head' },
      h('h2', { class: 'level-name' }, names[level]),
      h('span', { class: 'chip' }, open ? T.levelOpen : T.levelLocked)
    )
  );
  if (stats.total === 0) {
    card.append(h('p', { class: 'muted' }, T.noPlaysYet));
    return card;
  }
  if (!open) {
    const prev = levelStats(plays, answers, level - 1);
    card.append(h('p', { class: 'muted' }, T.unlockRule(level - 1, prev.total, prev.needed)));
    return card;
  }
  card.append(h('p', { class: 'muted' }, T.levelProgress(stats.answered, stats.total, stats.right)));
  const list = levelPlays(plays, level);
  let start = list.findIndex((p) => !answers[p.id]);
  let label = T.levelContinue;
  if (stats.answered === 0) label = T.levelStart;
  if (start === -1) {
    start = 0;
    label = T.levelAgain;
  }
  card.append(
    h(
      'button',
      {
        type: 'button',
        class: 'btn primary',
        'aria-label': `${label}, ${names[level]}`,
        onclick: () => startRun({ name: 'play', source: 'level', level, ids: list.map((p) => p.id) }, start),
      },
      label
    )
  );
  return card;
}

function levelsScreen() {
  const wrap = h('div', { class: 'screen' });
  wrap.append(h('h2', { class: 'screen-title', 'data-focus': true, tabindex: -1 }, T.playIntro));
  wrap.append(h('p', { class: 'muted' }, T.playIntroBody[state.sport]));
  if (state.notice) wrap.append(h('p', { class: 'notice', role: 'status' }, state.notice));
  for (const level of LEVELS) wrap.append(levelCard(level));
  return wrap;
}

// ---------- one play (Read or Call) ----------

function playScreen() {
  const v = state.view;
  const data = dataNow();
  const sport = state.sport;
  const play = byIdNow().get(v.ids[v.index]);
  // Football plays name a formation and a look; basketball plays carry their own players.
  const formation = play && data.formations ? data.formations.find((f) => f.id === play.formationId) : null;
  const look = play && data.looks ? data.looks.find((l) => l.id === play.lookId) : null;
  const playable = play && (sport === 'basketball' ? Array.isArray(play.offense) && Array.isArray(play.defense) : formation && look);
  if (!playable) {
    // No play to show (bad index, or data that does not match): back to the list.
    goHome(T.noPlayToShow);
    return mainContent();
  }
  const fromReview = v.source === 'review';
  const board = sport === 'basketball' ? createCourtBoard(play) : createBoard(play, formation, look);
  state.board = board;
  let answered = false;
  let nextWasOpen = true;
  let hinted = false;

  const prepared = prepareChoices(play); // shuffled once per play screen
  const replayedCall = play.mode === 'call' ? replayedCallOf(play) || null : null;

  const status = h('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
  const phase = h('p', { class: 'phase muted' }, T.beforeSnap[sport]);
  const replayBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn secondary',
      hidden: true,
      'aria-label': replayedCall ? T.replayOfLabel(replayedCall) : T.replayLabel,
      onclick: () => board.run({ reduced: reducedMotion() }),
    },
    T.replay
  );

  // Hints: level 1 shows the tells; level 2 hides them behind a Hint button; level 3 has none.
  const mode = hintMode(play);
  const hasTells = Array.isArray(play.tells) && play.tells.length > 0;
  const tells =
    mode !== 'none' && hasTells
      ? h('section', { class: 'tells', hidden: mode === 'button' }, h('h3', null, T.lookFor), h('ul', null, ...play.tells.map((t) => h('li', null, t))))
      : null;
  const hintBtn =
    mode === 'button' && tells
      ? h(
          'button',
          {
            type: 'button',
            class: 'btn secondary hint-btn',
            'aria-label': T.hintLabel,
            onclick: () => {
              hinted = true;
              tells.hidden = false;
              hintBtn.hidden = true;
              tells.querySelector('h3').focus({ preventScroll: true });
            },
          },
          T.hint
        )
      : null;
  if (tells && mode === 'button') tells.querySelector('h3').setAttribute('tabindex', '-1');

  // Play clock (level 3 Read plays, unless the Settings switch is off).
  const timed = clockApplies(play, state.progress.settings);
  const clockEl = timed ? h('p', { class: 'clock', 'aria-hidden': 'true' }, T.clockLabel(CLOCK_SECONDS)) : null;
  let timer = 0;
  // The clock pauses while the page is hidden and resumes with the same time left.
  const pause = createPauseTracker(document.hidden, Date.now());
  function onVisibility() {
    pause.change(document.hidden, Date.now());
  }
  function stopClock() {
    if (timer) clearInterval(timer);
    timer = 0;
    document.removeEventListener('visibilitychange', onVisibility);
    state.stopClock = null;
  }

  const feedback = h('section', { class: 'feedback', hidden: true });
  const choiceButtons = prepared.order.map((orig, pos) =>
    h('button', { type: 'button', class: 'choice', onclick: () => answer(pos) }, prepared.choices[orig].text)
  );
  const choices = h('div', { class: 'choices', role: 'group', 'aria-label': T.chooseOne }, ...choiceButtons);

  function answer(pos) {
    if (answered) return;
    const r = answerAt(prepared, play, pos);
    reveal({ index: r.index, correct: r.correct, timedOut: false });
  }

  function reveal({ index, correct, timedOut }) {
    if (answered) return;
    answered = true;
    stopClock();
    // Was the next level already open before this answer? (Only a first opening is announced.)
    nextWasOpen = nextLevelWasOpen(v.level);
    state.progress = resolveAnswer(state.progress, sport, play, { index, correct, hinted, timedOut, fromReview }, Date.now(), data.plays);
    save();
    status.textContent = timedOut ? T.timeUpSpoken : correct ? T.rightSpoken : T.wrongSpoken;

    const results = h(
      'ul',
      { class: 'results' },
      ...prepared.order.map((idx) => {
        const c = prepared.choices[idx];
        return h(
          'li',
          { class: `result ${c.correct ? 'result-right' : 'result-wrong'}${idx === index ? ' is-picked' : ''}` },
          h(
            'p',
            { class: 'result-head' },
            h('strong', null, c.text),
            h('span', { class: 'tag' }, c.correct ? T.marked.right : T.marked.wrong),
            idx === index ? h('span', { class: 'tag tag-yours' }, T.marked.yours) : null
          ),
          h('p', { class: 'why has-terms' }, ...linked(c.why)),
          termsRow(c.why)
        );
      })
    );
    const last = v.index + 1 >= v.ids.length;
    const verdictText = timedOut ? T.timeUp : correct ? T.right : T.wrong;
    const goodCalls = play.choices.filter((c) => c.correct).length;
    fill(feedback,
      h('h3', { class: `verdict ${correct ? 'verdict-right' : 'verdict-wrong'}`, tabindex: -1, 'data-verdict': true }, verdictText),
      timedOut ? h('p', { class: 'notice' }, T.timeUpNote) : null,
      hinted ? h('p', { class: 'muted' }, T.hintUsed) : null,
      play.mode === 'call' && goodCalls > 1 ? h('p', { class: 'muted' }, T.anotherGoodCall) : null,
      h('h4', null, T.explainHeading),
      h('p', { class: 'has-terms' }, ...linked(play.explain)),
      termsRow(play.explain),
      play.disagreement ? h('p', { class: 'disagree' }, h('strong', null, `${T.coachesDisagree}. `), play.disagreement) : null,
      h('h4', null, T.whyHeading),
      results,
      state.storageOk ? null : h('p', { class: 'notice' }, T.storageWarning),
      h(
        'button',
        {
          type: 'button',
          class: 'btn primary',
          onclick: () => {
            board.stop();
            if (!last) {
              state.view = arrangeAt(v, v.index + 1);
            } else if (fromReview) {
              goHome(T.reviewDone(reviewCount(data.plays, reviewFor())));
            } else {
              finishLevel(v.level, nextWasOpen);
            }
            render();
          },
        },
        last ? (fromReview ? T.finishReview : T.finishLevel) : T.next
      )
    );
    // On a timeout the feedback card already says time was up, so nothing replaces the buttons.
    if (timedOut) choices.remove();
    else choices.replaceWith(h('p', { class: 'muted answered-note' }, `${T.yourAnswer} ${prepared.choices[index].text}`));
    if (tells) tells.hidden = true;
    if (hintBtn) hintBtn.hidden = true;
    if (clockEl) clockEl.hidden = true;
    feedback.hidden = false;
    replayBtn.hidden = false;
    phase.textContent = replayedCall ? T.replayOf(replayedCall) : T.afterSnap;
    board.run({ reduced: reducedMotion() });
    const verdict = feedback.querySelector('[data-verdict]');
    verdict.focus({ preventScroll: true });
    // The board is pinned at the top, so bring the verdict into view without moving the board.
    verdict.scrollIntoView({ block: 'nearest' });
  }

  if (timed) {
    const startedAt = Date.now();
    let shown = CLOCK_SECONDS;
    document.addEventListener('visibilitychange', onVisibility);
    timer = setInterval(() => {
      if (pause.paused) return;
      const r = clockRemaining(startedAt, Date.now(), CLOCK_SECONDS, pause.hiddenMs);
      if (r.seconds !== shown) {
        if (shouldWarn(shown, r.seconds)) status.textContent = T.clockWarn;
        shown = r.seconds;
        clockEl.textContent = T.clockLabel(shown);
        clockEl.classList.toggle('clock-low', shown <= 5);
      }
      if (r.expired) reveal({ index: null, correct: false, timedOut: true });
    }, 250);
    state.stopClock = stopClock;
  }

  const chipText = fromReview
    ? `${T.reviewShort} · ${T.playCounter(v.index + 1, v.ids.length)}`
    : `${T.levelShort[play.level]} · ${T.modeNames[play.mode]} · ${T.playCounter(v.index + 1, v.ids.length)}`;
  const situation =
    play.mode === 'call'
      ? h('div', { class: 'situation-card' }, h('p', { class: 'situation' }, play.situation), formation ? h('p', { class: 'muted' }, T.formationLine(formation.name)) : null)
      : h('p', { class: 'situation' }, play.situation);
  const proRules = play.rules === 'pro' ? h('p', { class: 'pro-rules' }, h('strong', null, T.proRules)) : null;

  return h(
    'div',
    { class: 'screen play' },
    h(
      'div',
      { class: 'play-top' },
      h(
        'button',
        {
          type: 'button',
          class: 'btn link',
          onclick: () => {
            board.stop();
            stopClock();
            goHome();
            render();
          },
        },
        fromReview ? T.reviewShort : T.back
      ),
      h('span', { class: 'chip' }, chipText)
    ),
    h('h2', { class: 'play-title', 'data-focus': true, tabindex: -1 }, play.title),
    h(
      'div',
      { class: 'board-sticky' },
      h('div', { class: 'board' }, board.el),
      h('div', { class: 'board-row' }, phase, clockEl, replayBtn)
    ),
    situation,
    proRules,
    h('p', { class: 'question' }, play.question),
    hintBtn,
    tells,
    choices,
    feedback,
    status
  );
}

// True when there is no next level, or it was open already.
function nextLevelWasOpen(level) {
  const next = level + 1;
  return !LEVELS.includes(next) || levelIsOpen(next);
}

function finishLevel(level, nextWasOpen = true) {
  const plays = dataNow().plays;
  const stats = levelStats(plays, answersFor(), level);
  let msg = T.levelDone(stats.right, stats.total);
  const next = level + 1;
  if (!nextWasOpen && LEVELS.includes(next) && levelIsOpen(next)) msg += ` ${T.levelOpened(next)}`;
  goHome(msg);
}

// ---------- Review ----------

function reviewScreen() {
  const plays = dataNow().plays;
  const review = reviewFor();
  const queue = reviewQueue(plays, review);
  const wrap = h('div', { class: 'screen' });
  wrap.append(h('h2', { class: 'screen-title', 'data-focus': true, tabindex: -1 }, T.reviewTitle));
  wrap.append(h('p', { class: 'muted' }, T.reviewIntro));
  if (state.notice) wrap.append(h('p', { class: 'notice', role: 'status' }, state.notice));
  if (queue.length === 0) {
    wrap.append(h('p', { class: 'card' }, T.reviewEmpty));
    return wrap;
  }
  const inBox = (n) => queue.filter((p) => review[p.id] === n).length;
  wrap.append(
    h(
      'section',
      { class: 'card' },
      h('p', { class: 'review-count' }, h('strong', null, T.reviewCount(queue.length))),
      h('p', { class: 'muted' }, T.reviewBoxes(inBox(1), inBox(2), inBox(3))),
      h(
        'button',
        {
          type: 'button',
          class: 'btn primary',
          onclick: () => startRun({ name: 'play', source: 'review', ids: queue.map((p) => p.id) }, 0),
        },
        T.reviewStart
      )
    )
  );
  return wrap;
}

// ---------- Glossary ----------

function glossaryScreen() {
  const glossary = dataNow().glossary;
  const list = h('ul', { class: 'glossary-list' });
  const empty = h('p', { class: 'muted', hidden: true }, T.glossaryNone);
  function draw() {
    const found = searchGlossary(glossary, state.glossaryQuery);
    fill(list, ...found.map((g) => h('li', { class: 'glossary-item' }, h('strong', null, g.term), h('p', { class: 'why' }, g.plain))));
    empty.hidden = found.length > 0;
  }
  const input = h('input', {
    type: 'search',
    class: 'search',
    'aria-label': T.glossarySearch,
    placeholder: T.glossarySearch,
    value: state.glossaryQuery,
    oninput: (e) => {
      state.glossaryQuery = e.target.value;
      draw();
    },
  });
  draw();
  return h(
    'div',
    { class: 'screen' },
    h('h2', { class: 'screen-title', 'data-focus': true, tabindex: -1 }, T.glossaryTitle),
    h('p', { class: 'muted' }, T.glossaryIntro),
    input,
    empty,
    list
  );
}

// ---------- Progress ----------

function progressScreen() {
  const plays = dataNow().plays;
  const answers = answersFor();
  const wrap = h('div', { class: 'screen' });
  wrap.append(h('h2', { class: 'screen-title', 'data-focus': true, tabindex: -1 }, T.progressTitle));
  if (state.notice) wrap.append(h('p', { class: 'notice', role: 'status' }, state.notice));
  for (const level of LEVELS) {
    const stats = levelStats(plays, answers, level);
    if (stats.total === 0) continue;
    wrap.append(
      h(
        'section',
        { class: 'card' },
        h('h3', { class: 'level-name' }, T.levelNames[state.sport][level]),
        h('p', { class: 'muted' }, T.progressLevel(stats.answered, stats.total, percentRight(stats)))
      )
    );
  }
  wrap.append(h('p', { class: 'card' }, T.progressReview(reviewCount(plays, reviewFor()))));

  const clockOn = state.progress.settings.clock !== false;
  wrap.append(
    h(
      'section',
      { class: 'card' },
      h('h3', { class: 'level-name' }, T.settingsTitle),
      h(
        'button',
        {
          type: 'button',
          class: 'btn switch',
          role: 'switch',
          'aria-checked': clockOn ? 'true' : 'false',
          onclick: () => {
            state.progress = setClockSetting(state.progress, !clockOn);
            save();
            render();
          },
        },
        `${T.clockSwitch}: ${clockOn ? T.clockOn : T.clockOff}`
      )
    )
  );

  const reset = h('section', { class: 'card' }, h('h3', { class: 'level-name' }, T.resetTitle));
  if (!state.resetArmed) {
    reset.append(
      h('button', { type: 'button', class: 'btn', onclick: () => { state.resetArmed = true; state.notice = ''; render(); } }, T.resetButton)
    );
  } else {
    reset.append(
      h('p', { class: 'notice', role: 'alert' }, T.resetAsk(state.sport)),
      h(
        'div',
        { class: 'btn-row' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn danger',
            onclick: () => {
              state.progress = resetSport(state.progress, state.sport);
              save();
              goHome(T.resetDone(state.sport));
              render();
            },
          },
          T.resetYes
        ),
        h('button', { type: 'button', class: 'btn', onclick: () => { state.resetArmed = false; render(); } }, T.resetNo)
      )
    );
  }
  wrap.append(reset);
  wrap.append(h('button', { type: 'button', class: 'btn', onclick: () => { state.tab = 'about'; render(); } }, T.aboutButton));
  return wrap;
}

// ---------- About ----------

function aboutScreen() {
  const wrap = h('div', { class: 'screen' });
  wrap.append(h('h2', { class: 'screen-title', 'data-focus': true, tabindex: -1 }, T.aboutTitle));
  wrap.append(
    h('section', { class: 'card' }, h('h3', { class: 'level-name' }, T.howToPlayTitle),
      h('ul', { class: 'about-list' }, ...T.howToPlay.map((line) => h('li', null, line)))),
    h('section', { class: 'card' }, h('h3', { class: 'level-name' }, T.aboutWhatTitle), h('p', { class: 'about-text' }, T.aboutWhat)),
    h('section', { class: 'card' }, h('h3', { class: 'level-name' }, T.aboutSportsTitle),
      ...Object.keys(T.sports).map((key) =>
        h('div', null, h('p', { class: 'about-text' }, h('strong', null, T.sports[key])),
          h('ul', { class: 'about-list' }, ...[1, 2, 3].map((n) => h('li', null, T.levelNames[key][n])))))),
    h('section', { class: 'card' }, h('h3', { class: 'level-name' }, T.aboutHarderTitle),
      h('ul', { class: 'about-list' }, ...T.aboutHarder.map((line) => h('li', null, line)))),
    h('section', { class: 'card' }, h('h3', { class: 'level-name' }, T.aboutCreditTitle), h('p', { class: 'about-text' }, T.aboutCredit)),
    h('p', { class: 'muted' }, T.aboutVersion(APP_VERSION)),
    h('button', { type: 'button', class: 'btn', onclick: () => { state.tab = 'progress'; render(); } }, T.aboutBack)
  );
  return wrap;
}

// ---------- render ----------

function mainContent() {
  if (state.tab === 'about' && state.view.name !== 'play') return aboutScreen(); // needs no data
  if (state.failed[state.sport]) return h('p', { class: 'notice', role: 'alert' }, T.loadError);
  if (!dataNow()) return h('p', { class: 'muted' }, T.loading);
  if (state.view.name === 'play') return playScreen();
  if (state.tab === 'review') return reviewScreen();
  if (state.tab === 'glossary') return glossaryScreen();
  if (state.tab === 'progress') return progressScreen();
  return levelsScreen();
}

function updateBanner() {
  return state.applyUpdate
    ? h('button', { type: 'button', class: 'update-banner', onclick: () => state.applyUpdate() }, T.updateReady)
    : null;
}

function render() {
  if (state.board) state.board.stop();
  state.board = null;
  if (state.stopClock) state.stopClock();
  if (state.closeSheet) state.closeSheet(false);
  const main = h('main', { id: 'main', class: 'main' }, mainContent());
  fill(root, updateBanner(), header(), main, nav());
  window.scrollTo(0, 0);
  const target = main.querySelector('[data-focus]');
  if (target) target.focus({ preventScroll: true });
}

// Each sport's data is its own file; one failing to load does not stop the other.
async function loadSport(sport) {
  try {
    const res = await fetch(`data/${sport}.json`);
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    state.datas[sport] = data;
    state.byIds[sport] = new Map(data.plays.map((p) => [p.id, p]));
    // Saves from before the opened-levels record get it worked out from their answers (decision D18).
    state.progress = withOpenedLevels(state.progress, sport, data.plays);
  } catch {
    state.failed[sport] = true;
  }
}

async function start() {
  render();
  watchForUpdate((apply) => {
    state.applyUpdate = apply;
    // Add the banner only. A full render() here would rebuild a play in progress.
    if (!root.querySelector('.update-banner')) root.insertBefore(updateBanner(), root.firstChild);
  });
  await Promise.all(SPORTS.map(loadSport));
  render();
}

start();
