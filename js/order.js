// Adaptive order of Call plays on levels 2 to 5. Pure functions, no DOM.
// The next Call play is the unplayed or least recently played one whose replayed call matches
// the call the person made last. If none matches, it is the next one in order. Never the same
// play twice in a row (unless it is the only one there is).

// The coverage or call name without the rest of the wording:
// "Cover 0, all-out pressure" -> "cover 0"; "Cover 4 (quarters)" -> "cover 4";
// "Cover 1 man" -> "cover 1"; "Simulated pressure with Cover 3 behind it" -> "simulated pressure".
export function callName(text) {
  let t = String(text || '').toLowerCase().trim();
  t = t.split(/,|\(|\swith\s/)[0].trim();
  t = t.replace(/\s+(man|zone)$/, '').trim();
  return t;
}

// The call a Call play replays.
export function replayedCall(play) {
  const c = play.choices && play.choices[play.replayOf];
  return c ? c.text : '';
}

// The call the person made on their most recent Call answer, with that play's id.
// answers: { [playId]: { picked, at } }. Returns null when there is none.
export function lastCall(plays, answers) {
  let best = null;
  for (const p of plays) {
    if (p.mode !== 'call') continue;
    const a = answers[p.id];
    if (!a || !Number.isInteger(a.picked) || !p.choices[a.picked]) continue;
    if (!best || a.at > best.at) best = { playId: p.id, text: p.choices[a.picked].text, at: a.at };
  }
  return best ? { playId: best.playId, text: best.text } : null;
}

// remaining: the Call plays still to play, in order. Returns one of them, or null if none.
// True when a play is picked by the adaptive Call order: a Call play on a level 2 or higher run.
export function usesAdaptiveOrder(view, play) {
  return !!(view && play && view.source === 'level' && view.level >= 2 && play.mode === 'call');
}

export function nextCallPlay(remaining, answers, last) {
  const pool = remaining.filter((p) => !last || p.id !== last.playId);
  const list = pool.length ? pool : remaining;
  if (!list.length) return null;
  const playedAt = (p) => (answers[p.id] ? answers[p.id].at : -Infinity);
  if (last && last.text) {
    const want = callName(last.text);
    const matches = list.filter((p) => callName(replayedCall(p)) === want);
    if (matches.length) {
      let best = matches[0];
      for (const p of matches) if (playedAt(p) < playedAt(best)) best = p;
      return best;
    }
  }
  return list[0];
}
