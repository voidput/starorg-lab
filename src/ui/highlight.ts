// Search highlight, pure: cut a text into plain and matching pieces for a query's words, folded the way the
// contract search folds them (src/contracts/data.ts fold: accents off, lower case, any other sign a space), so
// "seve" marks "Sève". No DOM: tests/listing.test.ts runs it. Guide: docs/ui-kit.md. The <Highlight> component renders the pieces.

/** one character folded: accents off, lower case, anything but a-z / 0-9 a space (may be several letters: "ß") */
function foldChar(ch: string): string {
  const f = ch.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, " ");
  return f || " ";
}

/** the query's search words, folded */
export function queryWords(q: string): string[] {
  return [...q].map(foldChar).join("").split(" ").filter(Boolean);
}

export interface HighlightPart { t: string; hit: boolean }

/** where the words of `query` hit in `text`: [start, end) ranges in `text` (UTF-16 offsets), sorted, overlapping or
 *  touching hits merged. Case, accents and punctuation ignored ("seve" hits "Sève", "p4 ar" hits "P4-AR"). */
export function matchRanges(text: string, query: string): [number, number][] {
  const ws = queryWords(query);
  if (!ws.length || !text) return [];
  // folded text with, per folded char, where its source char starts and ends in `text`
  let low = "";
  const from: number[] = [], to: number[] = [];
  let i = 0;
  for (const ch of text) {
    for (const c of foldChar(ch)) { low += c; from.push(i); to.push(i + ch.length); }
    i += ch.length;
  }
  const spans: [number, number][] = [];
  for (const w of ws) for (let k = low.indexOf(w); k >= 0; k = low.indexOf(w, k + w.length)) spans.push([from[k], to[k + w.length - 1]]);
  spans.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: [number, number][] = [];
  for (const s of spans) {
    const last = merged[merged.length - 1];
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
    else merged.push([s[0], s[1]]);
  }
  return merged;
}

/** every word of `query` is somewhere in `text` (same folding as matchRanges); an empty query matches */
export function matchesQuery(text: string, query: string): boolean {
  const ws = queryWords(query);
  if (!ws.length) return true;
  const low = [...(text ?? "")].map(foldChar).join("");
  return ws.every((w) => low.includes(w));
}

/** `text` in plain and hit pieces for the words of `query`; one plain piece when none hit */
export function highlightParts(text: string, query: string): HighlightPart[] {
  const ranges = matchRanges(text, query);
  if (!ranges.length) return [{ t: text, hit: false }];
  const out: HighlightPart[] = [];
  let at = 0;
  for (const [a, b] of ranges) {
    if (a > at) out.push({ t: text.slice(at, a), hit: false });
    out.push({ t: text.slice(a, b), hit: true });
    at = b;
  }
  if (at < text.length) out.push({ t: text.slice(at), hit: false });
  return out;
}
