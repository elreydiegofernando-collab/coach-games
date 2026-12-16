// Glossary helpers. Pure functions, no DOM.

export function sortedGlossary(glossary) {
  return [...glossary].sort((a, b) => a.term.localeCompare(b.term, 'en', { sensitivity: 'base' }));
}

// Entries whose term or plain meaning contains the search words (case-insensitive).
export function searchGlossary(glossary, query) {
  const q = String(query || '').trim().toLowerCase();
  const list = sortedGlossary(glossary);
  if (!q) return list;
  return list.filter((g) => g.term.toLowerCase().includes(q) || g.plain.toLowerCase().includes(q));
}

const isWordChar = (ch) => ch !== undefined && ch !== '' && /[A-Za-z0-9]/.test(ch);

// Splits text into pieces: { text } for plain text, { text, entry } for a glossary term.
// Terms match whole words only, case-insensitive, longest term first, each term once per text.
export function linkTerms(text, glossary) {
  const src = String(text || '');
  const lower = src.toLowerCase();
  const terms = [...glossary]
    .filter((g) => g.term)
    .sort((a, b) => b.term.length - a.term.length);
  const claimed = []; // { start, end, entry }
  const free = (start, end) => claimed.every((c) => end <= c.start || start >= c.end);
  for (const entry of terms) {
    const needle = entry.term.toLowerCase();
    let from = 0;
    while (from <= lower.length - needle.length) {
      const at = lower.indexOf(needle, from);
      if (at === -1) break;
      const end = at + needle.length;
      const okBefore = !isWordChar(src[at - 1]) || !isWordChar(needle[0]);
      const okAfter = !isWordChar(src[end]) || !isWordChar(needle[needle.length - 1]);
      if (okBefore && okAfter && free(at, end)) {
        claimed.push({ start: at, end, entry });
        break;
      }
      from = at + 1;
    }
  }
  claimed.sort((a, b) => a.start - b.start);
  const out = [];
  let pos = 0;
  for (const c of claimed) {
    if (c.start > pos) out.push({ text: src.slice(pos, c.start) });
    out.push({ text: src.slice(c.start, c.end), entry: c.entry });
    pos = c.end;
  }
  if (pos < src.length) out.push({ text: src.slice(pos) });
  return out;
}

// The glossary entries linked in a text, in the order they appear (each once).
export function termsIn(text, glossary) {
  return linkTerms(text, glossary).filter((piece) => piece.entry).map((piece) => piece.entry);
}
