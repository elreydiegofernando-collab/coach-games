// Coach Games app shell: sport switch, bottom bar, level list, Read and Call plays,
// Review, Glossary and Progress, for both sports. The rules live in pure modules; this file is the screens.
import { h, fill, setInert } from './dom.js';
import { T } from './text.js';
import { createBoard, createCourtBoard } from './board.js';
import { lessonScreen } from './lessonscreen.js';
import { drawScreen } from './drawscreen.js';
import { eyeScreen } from './eyescreen.js';
import { drawTargets, isBetterDraw, nextDrawPlay } from './drawit.js';
import { defenderJobs, eyeSubjects, pickEyePlay } from './eyes.js';
import { lessonsForLevel, lessonStatus, lessonCounts, lessonAfter, nextAfterRun } from './lessons.js';
import {
  loadProgress, saveProgress, setClockSetting, resetSport, setRapidBest, setDaily, setDailyBoth, setLessonDone, setDrawBest, STORAGE_KEY, SPORTS,
} from './progress.js';
import { LEVELS, levelPlays, levelStats, isLevelOpen, percentRight, withOpenedLevels } from './levels.js';
import { prepareChoices, answerAt, resolveAnswer } from './answering.js';
import { hintMode, clockApplies, clockRemaining, shouldWarn, createPauseTracker, CLOCK_SECONDS } from './harder.js';
import { reviewQueue, reviewCount } from './review.js';
import { nextCallPlay, usesAdaptiveOrder, lastCall, replayedCall as replayedCallOf } from './order.js';
import { linkTerms, termsIn, searchGlossary } from './glossary.js';
import { familyStats, weakestFamily, practiceSet, MIN_ANSWERED, PRACTICE_MAX } from './families.js';
import {
  pickLooks, openPlays, rapidChoices, rapidResult, isNewBest, RAPID_LOOKS, RAPID_SECONDS, FEEDBACK_MS,
} from './rapid.js';
import { localDateKey, dailyFive, dailyPlays, completeDaily, shownStreak, doneToday } from './daily.js';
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
  lessons: {}, // sport -> its lessons (a list; empty if the lessons file would not load)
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

const lessonsNow = () => state.lessons[state.sport] || [];
const lessonsDone = () => state.progress.sports[state.sport].lessons || [];
const lessonById = (id) => lessonsNow().find((l) => l.id === id);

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
            restoreSport(state.view);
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

// Puts the right play at ids[index]. On levels 2 to 5 a Call play is chosen by the adaptive
// order (it attacks the call the person made last); everything else stays in order.
function arrangeAt(view, index) {
  // A Daily five that mixes both sports shows each play under its own sport.
  if (Array.isArray(view.sports) && view.sports[index]) state.sport = view.sports[index];
  const ids = [...view.ids];
  const here = byIdNow().get(ids[index]);
  if (usesAdaptiveOrder(view, here)) {
    const remaining = ids.slice(index).map((id) => byIdNow().get(id)).filter((p) => p && p.mode === 'call');
    const pick = nextCallPlay(remaining, answersFor(), lastCall(dataNow().plays, answersFor()));
    if (pick) {
      const at = ids.indexOf(pick.id);
      [ids[index], ids[at]] = [ids[at], ids[index]];
    }
  }
  return { ...view, ids, index };
}

// A mixed-sport run changes state.sport play by play; this puts the person's own sport back.
function restoreSport(view) {
  if (view && view.homeSport) state.sport = view.homeSport;
}

function startRun(view, index) {
  state.notice = '';
  if (Array.isArray(view.sports) && !view.homeSport) view = { ...view, homeSport: state.sport };
  state.view = arrangeAt(view, index);
  render();
}

// ---------- lessons (V7 Learn) ----------

// The lessons of a level with a done mark on each. They are suggested before the plays and never block them.
function lessonsBlock(level) {
  const lessons = lessonsForLevel(lessonsNow(), level);
  if (lessons.length === 0) return null;
  const done = lessonsDone();
  const counts = lessonCounts(lessons, done);
  return h(
    'div',
    { class: 'lessons' },
    h('h3', { class: 'lessons-title' }, T.lessonsTitle),
    h('p', { class: 'muted' }, T.lessonsCount(counts.done, counts.total)),
    counts.done === 0 ? h('p', { class: 'muted' }, T.lessonsSuggest) : null,
    h(
      'ul',
      { class: 'lesson-list' },
      ...lessons.map((lesson) => {
        const status = lessonStatus(lessons, done, lesson);
        const label = T.lessonStatus[status];
        return h(
          'li',
          null,
          h(
            'button',
            {
              type: 'button',
              class: `lesson-row is-${status}`,
              'aria-disabled': status === 'locked' ? 'true' : false,
              'aria-label': T.lessonButtonLabel(lesson.concept, label),
              onclick: () => { if (status !== 'locked') startLesson(lesson); },
            },
            h('span', { class: 'lesson-name' }, lesson.concept),
            h('span', { class: 'tag' }, status === 'done' ? `\u2713 ${label}` : label)
          )
        );
      })
    )
  );
}

function startLesson(lesson) {
  state.notice = '';
  state.view = { name: 'lesson', lessonId: lesson.id, step: 'see' };
  render();
}

// Try it: the lesson's three practice plays on the normal play screen (same scoring, saved as normal answers).
function startTry(lesson) {
  const ids = lesson.tryIt.filter((id) => byIdNow().has(id));
  if (ids.length === 0) return startProve(lesson);
  startRun({ name: 'play', source: 'lesson', stage: 'try', lessonId: lesson.id, level: lesson.level, ids }, 0);
}

function startProve(lesson) {
  if (!byIdNow().has(lesson.proveIt)) return goHome(T.lessonLost);
  startRun({ name: 'play', source: 'lesson', stage: 'prove', lessonId: lesson.id, level: lesson.level, ids: [lesson.proveIt] }, 0);
}

// The end of a Try it run goes on to Prove it; the end of Prove it marks the lesson done when it was right.
function finishLessonRun(view) {
  const lesson = lessonById(view.lessonId);
  if (!lesson) {
    goHome(T.lessonLost);
    return;
  }
  const { action } = nextAfterRun(view, answersFor(), lesson);
  if (action === 'prove') {
    if (!byIdNow().has(lesson.proveIt)) return goHome(T.lessonLost);
    state.view = arrangeAt({ name: 'play', source: 'lesson', stage: 'prove', lessonId: lesson.id, level: lesson.level, ids: [lesson.proveIt] }, 0);
    return;
  }
  if (action !== 'done') {
    goHome(T.lessonProveMissed(lesson.concept));
    return;
  }
  state.progress = setLessonDone(state.progress, state.sport, lesson.id);
  save();
  const next = lessonAfter(lessonsNow(), lesson);
  goHome(next ? T.lessonDoneNext(lesson.concept, next.concept) : T.lessonDoneLast(lesson.concept));
}

function lessonView() {
  const v = state.view;
  const lesson = lessonById(v.lessonId);
  const ids = lesson ? [lesson.see.playId, lesson.spot.playId, ...lesson.whatIf.map((o) => o.playId), ...lesson.tryIt, lesson.proveIt] : [];
  if (!lesson || !ids.every((id) => byIdNow().has(id) && drawable(byIdNow().get(id)))) {
    goHome(T.lessonLost);
    return mainContent();
  }
  return lessonScreen({
    lesson,
    step: v.step,
    playById: (id) => byIdNow().get(id),
    makeBoard: (play, opts) => boardFor(play, opts),
    reduced: reducedMotion,
    setBoard: (b) => { state.board = b; },
    setCleanup: (fn) => { state.stopClock = () => { state.stopClock = null; fn(); }; },
    goStep: (step) => { state.view = { ...v, step }; render(); },
    goTry: () => startTry(lesson),
    leave: () => { goHome(); render(); },
  });
}

// ---------- Draw it and Player's-eye (V6) ----------

// A play's defense as marks ({ id, role, x, y, side }), without building a board.
function defendersOf(play) {
  const rows = state.sport === 'basketball'
    ? play.defense
    : (dataNow().looks.find((l) => l.id === play.lookId) || {}).players;
  return (rows || []).map((p) => ({ id: p.id, role: p.role, x: p.x, y: p.y, side: 'defense' }));
}

const canDraw = (play) => drawable(play) && drawTargets(play, defendersOf(play)).length > 0;
const canEye = (play) => drawable(play) && eyeSubjects(defenderJobs(play, defendersOf(play))).length > 0;
const openPlaysNow = () => dataNow().plays.filter((p) => levelIsOpen(p.level));
const drawBestFor = () => state.progress.sports[state.sport].draw || {};

function startDraw(play, back = null) {
  state.notice = '';
  state.view = { name: 'draw', playId: play.id, back };
  render();
}

function startEye(play, back = null) {
  state.notice = '';
  state.view = { name: 'eye', playId: play.id, back };
  render();
}

function leaveExtra(back) {
  if (back) back.run();
  else goHome();
  render();
}

function drawView() {
  const v = state.view;
  const play = byIdNow().get(v.playId);
  if (!play || !canDraw(play)) {
    goHome(T.drawLost);
    return mainContent();
  }
  const candidates = () => openPlaysNow().filter(canDraw);
  return drawScreen({
    play,
    sport: state.sport,
    makeBoard: (p, opts) => boardFor(p, opts),
    reduced: reducedMotion,
    setBoard: (b) => { state.board = b; },
    setCleanup: (fn) => { state.stopClock = () => { state.stopClock = null; fn(); }; },
    saveScore: (score) => {
      const prev = drawBestFor()[play.id] || null;
      state.progress = setDrawBest(state.progress, state.sport, play.id, score);
      save();
      return { newBest: isBetterDraw(prev, score), best: drawBestFor()[play.id] || null };
    },
    chip: v.back ? T.drawShort : T.drawChip(play.id),
    leaveLabel: v.back ? v.back.label : T.back,
    leave: () => leaveExtra(v.back),
    nextPlay: () => (v.back ? null : nextDrawPlay(candidates(), drawBestFor(), play.id)),
    goNext: (next) => startDraw(next, null),
  });
}

function eyeView() {
  const v = state.view;
  const play = byIdNow().get(v.playId);
  if (!play || !canEye(play)) {
    goHome(T.eyeNone);
    return mainContent();
  }
  return eyeScreen({
    play,
    makeBoard: (p, opts) => boardFor(p, opts),
    reduced: reducedMotion,
    setBoard: (b) => { state.board = b; },
    setCleanup: (fn) => { state.stopClock = () => { state.stopClock = null; fn(); }; },
    chip: T.eyeChip,
    leaveLabel: v.back ? v.back.label : T.back,
    leave: () => leaveExtra(v.back),
    nextPlay: () => (v.back ? null : pickEyePlay(openPlaysNow().filter(canEye), play.id, Math.random())),
    goNext: (next) => startEye(next, null),
  });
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
  const lessons = lessonsBlock(level);
  if (lessons) card.append(lessons);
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

// ---------- quick games: Rapid reads, Weak spot, Daily five ----------

const familyName = (family) => (T.families[state.sport] && T.families[state.sport][family]) || family;

function startPractice(family) {
  // Only plays from levels the person has opened.
  const open = dataNow().plays.filter((p) => levelIsOpen(p.level));
  const ids = practiceSet(open, answersFor(), family).map((p) => p.id);
  if (ids.length === 0) return;
  startRun({ name: 'play', source: 'practice', family, ids }, 0);
}

// The sports the Daily five draws from: the one shown, or both when the setting says so
// (and both have loaded).
function dailySports() {
  const both = state.progress.settings.dailyBoth === true && SPORTS.every((s) => state.datas[s]);
  return both ? [...SPORTS] : [state.sport];
}

function startDaily() {
  const dateKey = localDateKey(new Date());
  const sports = dailySports();
  const entries = [];
  for (const sport of sports) for (const p of dailyPlays(state.datas[sport].plays)) entries.push({ sport, id: p.id });
  const five = dailyFive(entries, dateKey);
  if (five.length === 0) {
    state.notice = T.dailyUnavailable;
    render();
    return;
  }
  startRun({ name: 'play', source: 'daily', dateKey, ids: five.map((e) => e.id), sports: five.map((e) => e.sport) }, 0);
}

function weakSpotCard(headingTag) {
  const stats = familyStats(dataNow().plays, answersFor());
  const weakest = weakestFamily(stats);
  const card = h('section', { class: 'card quick' });
  card.append(h(headingTag, { class: 'level-name' }, T.weakTitle));
  if (!weakest) {
    card.append(h('p', { class: 'muted' }, T.weakNone(MIN_ANSWERED)));
    return card;
  }
  const name = familyName(weakest.family);
  if (weakest.percent >= 100) {
    card.append(h('p', { class: 'muted' }, T.weakNothing));
    return card;
  }
  card.append(
    h('p', { class: 'muted' }, T.weakWeakest(name, weakest.percent)),
    h(
      'button',
      {
        type: 'button',
        class: 'btn primary',
        'aria-label': T.weakStartLabel(name, PRACTICE_MAX),
        onclick: () => startPractice(weakest.family),
      },
      T.weakStart(name)
    )
  );
  return card;
}

function drawCard() {
  const plays = openPlaysNow().filter(canDraw);
  const best = drawBestFor();
  const done = plays.filter((p) => best[p.id]).length;
  const first = nextDrawPlay(plays, best);
  return h(
    'div',
    { class: 'card quick' },
    h('h4', { class: 'level-name' }, T.drawTitle),
    h('p', { class: 'muted' }, T.drawBlurb),
    first ? h('p', { class: 'muted' }, T.drawCount(done, plays.length)) : h('p', { class: 'muted' }, T.drawNone),
    first ? h('button', { type: 'button', class: 'btn primary', onclick: () => startDraw(first) }, T.drawStart) : null
  );
}

function eyeCard() {
  const plays = openPlaysNow().filter(canEye);
  return h(
    'div',
    { class: 'card quick' },
    h('h4', { class: 'level-name' }, T.eyeTitle),
    h('p', { class: 'muted' }, T.eyeBlurb),
    plays.length === 0 ? h('p', { class: 'muted' }, T.eyeNone) : null,
    plays.length > 0 ? h('button', { type: 'button', class: 'btn primary', onclick: () => startEye(pickEyePlay(plays, null, Math.random())) }, T.eyeStart) : null
  );
}

function quickGames() {
  const sport = state.sport;
  const best = state.progress.sports[sport].rapid.best;
  const today = localDateKey(new Date());
  const daily = state.progress.daily;
  const wrap = h('section', { class: 'quick-games', 'aria-label': T.quickTitle });
  wrap.append(h('h3', { class: 'level-name quick-title' }, T.quickTitle));
  wrap.append(
    h(
      'div',
      { class: 'card quick' },
      h('h4', { class: 'level-name' }, T.rapidTitle),
      h('p', { class: 'muted' }, T.rapidBlurb(RAPID_LOOKS, RAPID_SECONDS)),
      h('p', { class: 'muted' }, best ? T.rapidBest(best.score, best.right, best.looks) : T.rapidNoBest),
      h('button', { type: 'button', class: 'btn primary', onclick: () => startRapid() }, T.rapidStart)
    ),
    h(
      'div',
      { class: 'card quick' },
      h('h4', { class: 'level-name' }, T.dailyTitle),
      h('p', { class: 'muted' }, T.dailyBlurb),
      h('p', { class: 'muted' }, T.dailyStreak(shownStreak(daily, today))),
      doneToday(daily, today) ? h('p', { class: 'muted' }, T.dailyDone) : null,
      h('button', { type: 'button', class: 'btn primary', onclick: () => startDaily() }, doneToday(daily, today) ? T.dailyAgain : T.dailyStart)
    ),
    weakSpotCard('h4'),
    drawCard(),
    eyeCard()
  );
  return wrap;
}

function levelsScreen() {
  const wrap = h('div', { class: 'screen' });
  wrap.append(h('h2', { class: 'screen-title', 'data-focus': true, tabindex: -1 }, T.playIntro));
  wrap.append(h('p', { class: 'muted' }, T.playIntroBody[state.sport]));
  if (state.notice) wrap.append(h('p', { class: 'notice', role: 'status' }, state.notice));
  wrap.append(quickGames());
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

  // Hints: level 1 shows the tells; level 2 hides them behind a Hint button; level 3 and up have none.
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

  // Play clock (level 3, 4 and 5 Read plays, unless the Settings switch is off).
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
    // What the Next button does, so Draw it and Player's-eye can send the person on to it when they finish.
    function advance() {
      board.stop();
      if (!last) {
        state.view = arrangeAt(v, v.index + 1);
      } else if (fromReview) {
        goHome(T.reviewDone(reviewCount(data.plays, reviewFor())));
      } else if (v.source === 'lesson') {
        finishLessonRun(v);
      } else if (v.source === 'practice' || v.source === 'daily') {
        finishQuickRun(v);
      } else {
        finishLevel(v.level, nextWasOpen);
      }
    }
    const goFurther = [];
    if (canDraw(play)) goFurther.push(h('button', { type: 'button', class: 'btn', onclick: () => startDraw(play, { label: T.afterContinue, run: advance }) }, T.drawTitle));
    if (canEye(play)) goFurther.push(h('button', { type: 'button', class: 'btn', onclick: () => startEye(play, { label: T.afterContinue, run: advance }) }, T.eyeTitle));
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
      goFurther.length > 0 ? h('div', { class: 'btn-row after-row', role: 'group', 'aria-label': T.afterPlayTitle }, ...goFurther) : null,
      h(
        'button',
        {
          type: 'button',
          class: 'btn primary',
          onclick: () => {
            advance();
            render();
          },
        },
        last ? (fromReview ? T.finishReview : v.source === 'lesson' ? (v.stage === 'try' ? T.lessonToProve : T.lessonFinish) : v.source === 'practice' || v.source === 'daily' ? T.finishRun : T.finishLevel) : T.next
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

  const counter = T.playCounter(v.index + 1, v.ids.length);
  let chipText = `${T.levelShort[play.level]} · ${T.modeNames[play.mode]} · ${counter}`;
  if (fromReview) chipText = `${T.reviewShort} · ${counter}`;
  else if (v.source === 'practice') chipText = `${T.practiceShort} · ${familyName(v.family)} · ${counter}`;
  else if (v.source === 'daily') chipText = `${T.dailyShort} · ${counter}`;
  else if (v.source === 'lesson') {
    const lesson = lessonById(v.lessonId);
    chipText = T.lessonPlayChip(T.lessonSteps[v.stage === 'prove' ? 4 : 3], lesson ? lesson.concept : '', counter);
  }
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
            restoreSport(v);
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

// The end of a practice set or a Daily five: a Daily five counts toward the streak (once a day).
function finishQuickRun(view) {
  restoreSport(view);
  const right = view.ids.filter((id, i) => {
    const sport = Array.isArray(view.sports) ? view.sports[i] : state.sport;
    const a = state.progress.sports[sport].answers[id];
    return Boolean(a && a.correct);
  }).length;
  if (view.source === 'daily') {
    state.progress = setDaily(state.progress, completeDaily(state.progress.daily, view.dateKey));
    save();
    goHome(T.dailyFinished(right, view.ids.length, state.progress.daily.streak));
  } else {
    goHome(T.weakDone(right, view.ids.length));
  }
}

// ---------- Rapid reads ----------

function startRapid() {
  state.notice = '';
  state.view = { name: 'rapid' };
  render();
}

// A play the board can draw (the data names a formation and a look, or has its own players).
function drawable(play) {
  const data = dataNow();
  if (state.sport === 'basketball') return Array.isArray(play.offense) && Array.isArray(play.defense);
  return Boolean(data.formations && data.looks &&
    data.formations.find((f) => f.id === play.formationId) && data.looks.find((l) => l.id === play.lookId));
}

function boardFor(play, opts) {
  if (state.sport === 'basketball') return createCourtBoard(play, opts);
  const data = dataNow();
  return createBoard(play, data.formations.find((f) => f.id === play.formationId), data.looks.find((l) => l.id === play.lookId), opts);
}

// 10 looks in 60 seconds. Each look shows the pre-snap board and the play's own choices; right or
// wrong shows briefly, then the next look. A look still waiting when time runs out counts as missed.
// Rapid reads does not touch the level answers or the Review pile; it keeps its own best score.
function rapidScreen() {
  const sport = state.sport;
  // Only plays from levels the person has opened.
  const looks = pickLooks(openPlays(dataNow().plays.filter(drawable), levelIsOpen));
  if (looks.length === 0) {
    goHome(T.rapidNotEnough);
    return mainContent();
  }
  const outcomes = [];
  let index = 0;
  let locked = false;
  let finished = false;
  let board = null;
  let timer = 0;
  let nextTimer = 0;
  const startedAt = Date.now();
  const pause = createPauseTracker(document.hidden, startedAt);
  const onVisibility = () => pause.change(document.hidden, Date.now());
  const secondsLeft = () => clockRemaining(startedAt, Date.now(), RAPID_SECONDS, pause.hiddenMs);

  const body = h('div', { class: 'rapid-body' });
  const status = h('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
  const clockEl = h('p', { class: 'clock', 'aria-hidden': 'true' }, T.rapidTime(RAPID_SECONDS));

  function cleanup() {
    if (timer) clearInterval(timer);
    if (nextTimer) clearTimeout(nextTimer);
    timer = 0;
    nextTimer = 0;
    document.removeEventListener('visibilitychange', onVisibility);
    if (board) board.stop();
    state.stopClock = null;
  }

  function leave() {
    cleanup();
    goHome();
    render();
  }

  function finish() {
    if (finished) return;
    finished = true;
    const left = secondsLeft();
    cleanup();
    const result = rapidResult(outcomes, looks.length, left.expired ? 0 : left.seconds);
    const prev = state.progress.sports[sport].rapid.best;
    const newBest = isNewBest(prev, result.score);
    if (newBest) {
      state.progress = setRapidBest(state.progress, sport, { score: result.score, right: result.right, looks: result.looks });
      save();
    }
    const best = state.progress.sports[sport].rapid.best;
    const title = h('h2', { class: 'screen-title', tabindex: -1, 'data-focus': true }, T.rapidDoneTitle);
    fill(
      body,
      title,
      h('p', { class: 'notice', role: 'status' }, left.expired ? T.rapidTimeUp : T.rapidAllDone),
      h('p', { class: 'rapid-score' }, h('strong', null, T.rapidScoreLine(result.score))),
      h('p', null, T.rapidRightLine(result.right, result.looks)),
      left.expired ? null : h('p', { class: 'muted' }, T.rapidSecondsLine(left.seconds)),
      newBest ? h('p', { class: 'notice' }, T.rapidNewBest) : null,
      best ? h('p', { class: 'muted' }, T.rapidBest(best.score, best.right, best.looks)) : null,
      state.storageOk ? null : h('p', { class: 'notice' }, T.storageWarning),
      h('div', { class: 'btn-row' },
        h('button', { type: 'button', class: 'btn primary', onclick: () => startRapid() }, T.rapidAgain),
        h('button', { type: 'button', class: 'btn', onclick: leave }, T.back))
    );
    window.scrollTo(0, 0);
    title.focus({ preventScroll: true });
  }

  function showLook() {
    const play = looks[index];
    const prepared = rapidChoices(play);
    if (board) board.stop();
    board = boardFor(play);
    state.board = board;
    // The shared label holds the play title and situation; Rapid keeps it neutral.
    board.el.setAttribute('aria-label', T.rapidBoardLabel(T.beforeSnap[sport]));
    const choiceButtons = prepared.order.map((orig, pos) =>
      h('button', { type: 'button', class: 'choice', onclick: () => answer(pos) }, prepared.choices[orig].text)
    );
    const choices = h('div', { class: 'choices', role: 'group', 'aria-label': T.chooseOne }, ...choiceButtons);
    const question = h('p', { class: 'question', tabindex: -1 }, play.question);
    const situation = h('p', { class: 'situation' }, play.situation);
    fill(
      body,
      h('div', { class: 'play-top' },
        h('button', { type: 'button', class: 'btn link', onclick: leave }, T.rapidLeave),
        h('span', { class: 'chip' }, T.rapidLook(index + 1, looks.length))),
      h('div', { class: 'board-sticky' },
        h('div', { class: 'board' }, board.el),
        h('div', { class: 'board-row' }, h('p', { class: 'phase muted' }, T.beforeSnap[sport]), clockEl)),
      situation,
      question,
      choices
    );
    question.focus({ preventScroll: true });

    function answer(pos) {
      if (locked || finished) return;
      locked = true;
      const r = answerAt(prepared, play, pos);
      outcomes.push(r.correct);
      const rightText = play.choices.filter((c) => c.correct).map((c) => c.text).join(' / ');
      status.textContent = r.correct ? T.rapidRightSpoken : T.rapidMissSpoken(rightText);
      choices.replaceWith(
        h('p', { class: `verdict ${r.correct ? 'verdict-right' : 'verdict-wrong'}` }, r.correct ? T.rapidRight : T.rapidMiss(rightText))
      );
      nextTimer = setTimeout(() => {
        nextTimer = 0;
        if (finished) return;
        if (index + 1 >= looks.length || secondsLeft().expired) {
          finish();
          return;
        }
        index += 1;
        locked = false;
        showLook();
      }, FEEDBACK_MS);
    }
  }

  document.addEventListener('visibilitychange', onVisibility);
  timer = setInterval(() => {
    if (pause.paused || finished) return;
    const r = secondsLeft();
    clockEl.textContent = T.rapidTime(r.seconds);
    clockEl.classList.toggle('clock-low', r.seconds <= 5);
    if (r.expired && !locked) finish();
  }, 250);
  state.stopClock = cleanup;
  showLook();
  return h('div', { class: 'screen play rapid' }, body, status);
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

  const stats = familyStats(plays, answers);
  if (stats.length > 0) {
    wrap.append(
      h(
        'section',
        { class: 'card' },
        h('h3', { class: 'level-name' }, T.weakAccuracyTitle),
        h('ul', { class: 'family-list' },
          ...stats.map((f) => h('li', null, T.weakFamilyLine(familyName(f.family), f.answered, f.total, f.percent))))
      )
    );
  }
  wrap.append(weakSpotCard('h3'));

  const clockOn = state.progress.settings.clock !== false;
  const mixOn = state.progress.settings.dailyBoth === true;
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
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'btn switch',
          role: 'switch',
          'aria-checked': mixOn ? 'true' : 'false',
          onclick: () => {
            state.progress = setDailyBoth(state.progress, !mixOn);
            save();
            render();
          },
        },
        `${T.dailyMixSwitch}: ${mixOn ? T.dailyMixOn : T.dailyMixOff}`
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
          h('ul', { class: 'about-list' }, ...LEVELS.map((n) => h('li', null, T.levelNames[key][n])))))),
    h('section', { class: 'card' }, h('h3', { class: 'level-name' }, T.quickTitle),
      h('ul', { class: 'about-list' }, ...[...T.aboutQuick, ...T.aboutDraw].map((line) => h('li', null, line)))),
    h('section', { class: 'card' }, h('h3', { class: 'level-name' }, T.aboutLessonsTitle), h('p', { class: 'about-text' }, T.aboutLessons)),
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
  if (state.view.name === 'lesson') return lessonView();
  if (state.view.name === 'draw') return drawView();
  if (state.view.name === 'eye') return eyeView();
  if (state.view.name === 'rapid') return rapidScreen();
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
    return;
  }
  // The lessons are their own file: if they will not load, the plays still work and no lessons show.
  try {
    const res = await fetch(`data/lessons-${sport}.json`);
    if (!res.ok) throw new Error(String(res.status));
    const lessons = await res.json();
    state.lessons[sport] = Array.isArray(lessons.lessons) ? lessons.lessons : [];
  } catch {
    state.lessons[sport] = [];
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
