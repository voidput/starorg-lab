// Mining and resources page, the Calculator's "Read a scan screenshot": the pure half. The text a screenshot of the
// ship's scan panel gives (from tesseract.js, run in the browser by ScanReader.tsx) -> mass, resistance %,
// instability and the composition rows, each ore name matched to a mineral of the page. Nothing here guesses a
// number: a value that is missing or out of range is left empty and named in `problems`, for the player to fill.
// Also the image clean-up (grey, light-on-dark turned dark-on-light, contrast stretch) as plain array maths.
// No DOM: node tests (tests/scan.test.ts) import this. OCR text is untrusted input: no regex here can backtrack
// badly (single-pass splits and short bounded patterns only), and lines and tokens are capped.

export type ScanField = "mass" | "res" | "inst";
/** a mineral the names can match: its id, display name ("Agricium (Ore)") and whether ships mine it */
export interface ScanCandidate { id: string; name: string; ship: boolean }
export interface ScanRow {
  /** the name as read ("AGRlCIUM (ORE)") */
  raw: string;
  /** share in percent, null when unread or out of range */
  pct: number | null;
  /** the matched mineral, null when nothing matched closely enough */
  id: string | null;
  name: string | null;
  /** 0..1, how close the read name is to the match (1 = exact after clean-up) */
  score: number;
  /** "INERT MATERIALS" */
  inert: boolean;
}
export interface ScanRead {
  mass: number | null;
  res: number | null;
  inst: number | null;
  rows: ScanRow[];
  /** what was read for a field that was then left empty (out of range): shown beside the empty field */
  rejected: Partial<Record<ScanField, string>>;
  problems: string[];
}

/** bounds a read value must sit in, else it is left empty (not clamped). Mass: the game's rocks run from a few
 *  hundred kg to a few million; resistance is a percent; instability stays well under 10 000 on any rock seen. */
export const BOUNDS: Record<ScanField, [lo: number, hi: number]> = { mass: [1, 1e8], res: [0, 100], inst: [0, 10000] };
/** the shares should add up to 100 % within this many points (the panel rounds each to 2 decimals) */
export const TOTAL_SLACK = 2;
/** a read name must be at least this close (normalised Levenshtein) to a mineral's name to count as it */
export const MATCH_MIN = 0.8;
const MAX_LINES = 200, MAX_LINE = 200, MAX_ROWS = 8;

const LABELS: Record<ScanField | "comp", string> = { mass: "MASS", res: "RESISTANCE", inst: "INSTABILITY", comp: "COMPOSITION" };
const INERT = "INERTMATERIALS";
/** other names players and the bot use for a mineral (SC-ORG-BOT mining_calc.py aliases) and the refined spelling */
const ALIASES: Record<string, string> = { ALUMINIUM: "ALUMINUM", BERADON: "BERADOM", CARANITE: "CARINITE", QUANTANIUM: "QUANTAINIUM" };

// ---------------------------------------------------------------- tokens

/** a digit misread as a letter, inside a number: "2O" -> "20", "l2.45" -> "12.45", "8S" -> "85" */
const TO_DIGIT: Record<string, string> = { O: "0", o: "0", Q: "0", D: "0", I: "1", l: "1", i: "1", "|": "1", "!": "1", S: "5", s: "5", B: "8", Z: "2", z: "2" };
/** a letter misread as a digit, inside a word: "MA55" -> "MASS", "RES1STANCE" -> "RESISTANCE" */
const TO_LETTER: Record<string, string> = { "0": "O", "1": "I", "5": "S", "4": "A", "8": "B", "|": "I", "!": "I", "$": "S" };
const isDigit = (c: string) => c >= "0" && c <= "9";

/** a token as a number, or null when it is not one. Accepts the OCR slips above inside the token, a "%" (or its
 *  usual misreads "°/o", "o/o") at the end, "," as a thousands mark before exactly 3 digits and otherwise as the
 *  decimal mark. Needs at least half its characters to be real digits, so a word ("SOIL") is never a number. */
export function numberOf(token: string): { v: number; pct: boolean } | null {
  let t = token.trim().slice(0, 24);
  let pct = false;
  for (const end of ["°/o", "o/o", "%"]) if (t.endsWith(end)) { t = t.slice(0, -end.length); pct = true; break; }
  t = t.replace(/^[:=~]+/, "").replace(/[:;,.]+$/, "");
  if (!t) return null;
  const real = [...t].filter(isDigit).length;
  if (real === 0 || real * 2 < t.replace(/[.,-]/g, "").length) return null;
  let s = "";
  for (const c of t) s += isDigit(c) || c === "." || c === "," || c === "-" ? c : TO_DIGIT[c] ?? "?";
  if (s.includes("?") || s.lastIndexOf("-") > 0) return null;
  // thousands: "12,345" / "1,234,567"; else a decimal comma "31,45"
  s = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const v = Number(s);
  return Number.isFinite(v) ? { v, pct } : null;
}

/** letters only, uppercase, with digit-for-letter slips undone: "AGRlCIUM (0RE)" -> "AGRICIUMORE" */
export function lettersOf(s: string): string {
  let out = "";
  for (const c of s.slice(0, MAX_LINE)) {
    const u = c.toUpperCase();
    if (u >= "A" && u <= "Z") out += u;
    else if (TO_LETTER[c]) out += TO_LETTER[c];
  }
  return out;
}

/** a mineral or read name reduced to its core: "Agricium (Ore)" / "AGRICIUM (0RE)" -> "AGRICIUM", "Raw Ice" ->
 *  "ICE", "Hephaestanite (R)" -> "HEPHAESTANITE", "Aluminium" -> "ALUMINUM" */
export function nameCore(s: string): string {
  // drop a bracketed tail first ("(ORE)", "(RAW)", "(R)", OCR'd as "(0RE", "[RAW]"), then the bare words
  const cut = s.search(/[([{]/);
  let x = lettersOf(cut > 0 ? s.slice(0, cut) : s);
  if (cut > 0) {
    const tail = lettersOf(s.slice(cut));
    if (tail && !["ORE", "RAW", "R"].includes(tail)) x += tail;
  }
  for (const p of ["RAW"]) if (x.startsWith(p) && x.length > p.length + 2) x = x.slice(p.length);
  for (const e of ["ORE", "RAW"]) if (x.endsWith(e) && x.length > e.length + 2) x = x.slice(0, -e.length);
  return ALIASES[x] ?? x;
}

/** Levenshtein distance (two rows; inputs are short names, capped at 40 characters) */
export function lev(a: string, b: string): number {
  a = a.slice(0, 40); b = b.slice(0, 40);
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
/** 1 - distance / longer length: 1 is the same, 0 nothing in common */
export const similarity = (a: string, b: string): number => (!a && !b ? 1 : 1 - lev(a, b) / Math.max(a.length, b.length));

/** the closest mineral to a read name, if it is at least MATCH_MIN close; ship-mined minerals win a tie (the scan
 *  panel is a ship's) */
export function matchOre(raw: string, cands: readonly ScanCandidate[]): { c: ScanCandidate; score: number } | null {
  const core = nameCore(raw);
  if (core.length < 3) return null;
  let best: { c: ScanCandidate; score: number } | null = null;
  for (const c of cands) {
    const score = similarity(core, nameCore(c.name));
    if (!best || score > best.score + 1e-9 || (Math.abs(score - best.score) < 1e-9 && c.ship && !best.c.ship)) best = { c, score };
  }
  return best && best.score >= MATCH_MIN ? best : null;
}

/** which label a word (or two words run together) is, if any: "MA55" -> mass, "RESlSTANCE:" -> res */
function labelOf(word: string): ScanField | "comp" | null {
  const w = lettersOf(word);
  if (w.length < 3) return null;
  let best: ScanField | "comp" | null = null, bestScore = 0;
  for (const [k, l] of Object.entries(LABELS) as [ScanField | "comp", string][]) {
    // short labels need to be closer: "MAS" is MASS, "MAP" is not
    const need = l.length <= 4 ? 0.74 : 0.75;
    const s = similarity(w, l);
    if (s >= need && s > bestScore) { best = k; bestScore = s; }
  }
  return best;
}

// ---------------------------------------------------------------- the panel

const fieldName: Record<ScanField, string> = { mass: "Mass", res: "Resistance", inst: "Instability" };
const fmt = (v: number) => String(Math.round(v * 100) / 100);

/** the first number among the words; for the mass, with its thousands split by spaces joined ("8 423", "1 204 330") */
function firstNumber(words: string[], k: ScanField): string {
  const i = words.findIndex((w) => numberOf(w));
  if (i < 0) return "";
  let tok = words[i];
  if (k === "mass") for (let j = i + 1; j < words.length && /^\d{3}$/.test(words[j]); j++) tok += words[j];
  return tok;
}

/** Read the scan panel's text. `cands` are the page's minerals (all of them; ship-mined ones win ties). */
export function parseScan(text: string, cands: readonly ScanCandidate[]): ScanRead {
  const out: ScanRead = { mass: null, res: null, inst: null, rows: [], rejected: {}, problems: [] };
  const lines = String(text ?? "").replace(/\r/g, "").split("\n").slice(0, MAX_LINES).map((l) => l.slice(0, MAX_LINE).trim()).filter(Boolean);
  const seen = new Set<ScanField>();
  /** a label waiting for its number on the next line (a layout with the value under the label) */
  let waiting: ScanField | null = null;

  const setField = (k: ScanField, n: { v: number; pct: boolean }, raw: string) => {
    if (seen.has(k)) return;
    seen.add(k);
    const [lo, hi] = BOUNDS[k];
    if (n.v < lo || n.v > hi) {
      out.rejected[k] = raw;
      out.problems.push(`${fieldName[k]} read as "${raw}": outside ${fmt(lo)}–${fmt(hi)}${k === "res" ? " %" : ""}, left empty.${k === "res" && n.v > 100 && raw.endsWith("9") ? " A % sign read as a 9 does this." : ""}`);
      return;
    }
    out[k] = n.v;
  };

  for (const line of lines) {
    const words = line.split(/[\s:]+/).filter(Boolean).slice(0, 24);
    // find labels in the line: one word, or two run together ("RESIS TANCE")
    const marks: { at: number; end: number; k: ScanField | "comp" }[] = [];
    for (let i = 0; i < words.length; i++) {
      if (numberOf(words[i])) continue;
      const one = labelOf(words[i]);
      const two = i + 1 < words.length && !numberOf(words[i + 1]) ? labelOf(words[i] + words[i + 1]) : null;
      if (two && (!one || lettersOf(words[i]).length < 4)) { marks.push({ at: i, end: i + 2, k: two }); i++; continue; }
      if (one) marks.push({ at: i, end: i + 1, k: one });
    }

    if (marks.length) {
      waiting = null;
      marks.forEach((m, j) => {
        const stop = j + 1 < marks.length ? marks[j + 1].at : words.length;
        if (m.k === "comp") return; // "COMPOSITION 12.34 SCU": the rock's SCU, not used
        const rest = words.slice(m.end, stop);
        const tok = firstNumber(rest, m.k);
        if (tok) setField(m.k, numberOf(tok)!, tok);
        else if (!seen.has(m.k)) waiting = m.k;
      });
      continue;
    }

    // a number alone under a label
    const nums = words.map((w) => ({ w, n: numberOf(w) })).filter((x) => x.n);
    const nameWords = words.filter((w) => !numberOf(w));
    if (waiting && nums.length && lettersOf(nameWords.join("")).length < 3) {
      const tok = firstNumber(words, waiting);
      setField(waiting, numberOf(tok)!, tok);
      waiting = null;
      continue;
    }
    waiting = null;

    // a composition row: a name and a share, either way round ("AGRICIUM (ORE) 12.45%", "12.45% AGRICIUM (ORE)").
    // The share is the token with a % sign when there is one (a row may carry another number, e.g. a quality), else
    // the last number; the name is the words before it, or after it when it comes first.
    if (!nums.length || out.rows.length >= MAX_ROWS) continue;
    const last = nums.find((x) => x.n!.pct) ?? nums[nums.length - 1];
    const at = words.indexOf(last.w);
    const before = words.slice(0, at).filter((w) => !numberOf(w));
    const nameText = (lettersOf(before.join("")).length >= 3 ? before : words.slice(at + 1).filter((w) => !numberOf(w))).join(" ");
    const core = lettersOf(nameText);
    if (core.length < 3) continue;
    const inert = similarity(nameCore(nameText), INERT) >= MATCH_MIN || core.startsWith("INERT");
    const m = inert ? null : matchOre(nameText, cands);
    // a line that names nothing known and has no % is not a row (a heading, a distance, the HUD around the panel)
    if (!inert && !m && !last.n!.pct) continue;
    const pct = last.n!.v >= 0 && last.n!.v <= 100 ? last.n!.v : null;
    if (pct === null) out.problems.push(`The share of ${nameText} read as "${last.w}": over 100 %, left empty.`);
    out.rows.push({ raw: nameText, pct, id: m?.c.id ?? null, name: inert ? "Inert materials" : m?.c.name ?? null, score: inert ? 1 : m?.score ?? 0, inert });
  }

  for (const k of ["mass", "res", "inst"] as ScanField[]) if (!seen.has(k)) out.problems.push(`${fieldName[k]}: not found.`);
  const unknown = out.rows.filter((r) => !r.inert && !r.id);
  if (unknown.length) out.problems.push(`No mineral matches ${unknown.map((r) => `"${r.raw}"`).join(", ")}: pick it yourself.`);
  if (out.rows.length && out.rows.every((r) => r.pct !== null)) {
    const sum = out.rows.reduce((a, r) => a + r.pct!, 0);
    if (Math.abs(sum - 100) > TOTAL_SLACK) out.problems.push(`The shares add up to ${fmt(sum)} %, not 100 %: a row may be missing or misread.`);
  }
  if (!out.rows.length && seen.size) out.problems.push("No composition rows found.");
  return out;
}

/** the composition the calculator takes ([mineral id, %]): matched, ship-mined, one per mineral, inert left out
 *  (the calculator counts the rest as inert) */
export function toComp(rows: readonly ScanRow[], cands: readonly ScanCandidate[]): [string, number][] {
  const out: [string, number][] = [];
  for (const r of rows) {
    if (r.inert || !r.id || r.pct === null || out.some((x) => x[0] === r.id)) continue;
    if (!cands.find((c) => c.id === r.id)?.ship) continue;
    out.push([r.id, r.pct]);
  }
  return out.slice(0, 6);
}

// ---------------------------------------------------------------- image clean-up (no canvas here: plain arrays)

/** RGBA pixels -> grey (Rec. 601 luma), turned to dark text on a light ground when the picture is mostly dark (the
 *  HUD is light text on a dark ground; the reader works best the other way round), then stretched so the 2nd..98th
 *  percentile spans 0..255. Returns the grey values and whether it was inverted. */
export function cleanPixels(rgba: Uint8ClampedArray | number[], n: number): { grey: Uint8ClampedArray; inverted: boolean } {
  const grey = new Uint8ClampedArray(n);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const v = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    grey[i] = v;
    sum += grey[i];
  }
  const inverted = n > 0 && sum / n < 128;
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < n; i++) {
    if (inverted) grey[i] = 255 - grey[i];
    hist[grey[i]]++;
  }
  const at = (q: number) => { let c = 0; for (let v = 0; v < 256; v++) { c += hist[v]; if (c >= q * n) return v; } return 255; };
  const lo = at(0.02), hi = at(0.98);
  if (hi - lo >= 8) for (let i = 0; i < n; i++) grey[i] = ((grey[i] - lo) * 255) / (hi - lo);
  return { grey, inverted };
}

/** how much to scale a picture before reading: small snips up (the HUD's letters are small), big screenshots kept */
export const scaleFor = (w: number): number => Math.max(1, Math.min(3, 1800 / Math.max(1, w)));
