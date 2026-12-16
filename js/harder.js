// "Harder as you go" rules (decision D8). Pure functions, no DOM.

export const CLOCK_SECONDS = 15;
export const CLOCK_WARN_AT = 5;

// 'show' = the tells are on screen (level 1); 'button' = behind a Hint button (level 2);
// 'none' = no hint at all (level 3 and up).
export function hintMode(play) {
  if (play.level <= 1) return 'show';
  if (play.level === 2) return 'button';
  return 'none';
}

// Level 2 to 5 Read plays add their wrong extra choices.
export function usesExtraChoices(play) {
  return play.mode === 'read' && play.level >= 2;
}

// The play clock runs on level 3, 4 and 5 Read plays, unless the Settings switch turned it off.
export function clockApplies(play, settings) {
  return play.mode === 'read' && play.level >= 3 && !(settings && settings.clock === false);
}

// Whole seconds left (rounded up, so "1" shows until the very end) and whether time is up.
// hiddenMs is the time the page spent hidden since the start; it does not use up the clock.
export function clockRemaining(startedAt, now, seconds = CLOCK_SECONDS, hiddenMs = 0) {
  const left = seconds - (now - startedAt - Math.max(0, hiddenMs)) / 1000;
  return { seconds: Math.max(0, Math.ceil(left)), expired: left <= 0 };
}

// True the first time the display crosses down to the warning second.
export function shouldWarn(previousSeconds, currentSeconds, warnAt = CLOCK_WARN_AT) {
  return previousSeconds > warnAt && currentSeconds <= warnAt && currentSeconds > 0;
}

// Adds one hidden spell (hiddenSince to now) to the hidden time so far. A bad or future start adds nothing.
export function addHiddenSpell(hiddenMs, hiddenSince, now) {
  const spell = Number.isFinite(hiddenSince) && now > hiddenSince ? now - hiddenSince : 0;
  return Math.max(0, hiddenMs || 0) + spell;
}

// Tracks hidden time for the play clock. Call change(isHidden, now) on every visibility event.
// Repeated "hidden" or repeated "visible" events do nothing extra.
export function createPauseTracker(startHidden = false, now = 0) {
  let total = 0;
  let since = startHidden ? now : null;
  return {
    change(isHidden, at) {
      if (isHidden) {
        if (since === null) since = at;
      } else if (since !== null) {
        total = addHiddenSpell(total, since, at);
        since = null;
      }
    },
    get paused() {
      return since !== null;
    },
    get hiddenMs() {
      return total;
    },
  };
}
