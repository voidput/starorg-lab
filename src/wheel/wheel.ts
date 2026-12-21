// Quick wheel (wheel.html): the pure parts, no DOM (node tests import this). Ported from the SC-ORG-BOT Quick Wheel
// page: a list of names, a prize, three modes, a winners log. Here: the fair pick (crypto, no modulo bias), the
// rotation that lands the pointer on the picked slice, the mode rules (removeOne keeps duplicate names), parsing
// typed or pasted names, the saved list and the share link (in the URL fragment, never sent to the web host), the
// slice geometry the SVG draws. Guide: docs/quick-wheel.md.

export type Mode = "spin-to-win" | "elimination" | "round-robin";
export const MODES: readonly Mode[] = ["spin-to-win", "elimination", "round-robin"];
export const MODE_LABEL: Record<Mode, string> = { "spin-to-win": "Spin to win", elimination: "Elimination", "round-robin": "Round robin" };

/** most names on the wheel (still readable at 60 on a phone) */
export const MAX_NAMES = 60;
/** longest name and prize kept */
export const NAME_MAX = 40;
export const PRIZE_MAX = 60;
/** longest query string the share link may be; a longer name list is left out of the link (see toLink) */
export const LINK_MAX = 6000;
/** how long a winner stays on the wheel before elimination / round robin takes it off (ms) */
export const REMOVE_DELAY = 1500;
/** shown when nothing is saved and the link names nobody */
export const SAMPLE_NAMES: readonly string[] = ["Alpha", "Bravo", "Charlie", "Delta", "Echo"];

// ---------------------------------------------------------------- the pick

/** one uniform 32-bit integer from the browser's (or node's) crypto */
export function cryptoU32(): number {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return a[0];
}

/** a uniform integer in [0, n): rejection sampling, so no value is favoured (no modulo bias). `next` gives uniform
 *  32-bit integers (crypto by default; tests pass a fixed sequence). */
export function randomBelow(n: number, next: () => number = cryptoU32): number {
  if (!Number.isInteger(n) || n < 1 || n > 2 ** 32) throw new RangeError(`randomBelow: bad n ${n}`);
  // the largest multiple of n that fits in 2^32: draws at or above it are thrown away
  const limit = 2 ** 32 - (2 ** 32 % n);
  for (;;) {
    const x = next() >>> 0;
    if (x < limit) return x % n;
  }
}

export interface SpinPlan {
  /** the picked slice, decided before the wheel moves */
  index: number;
  /** the wheel's rotation (degrees, clockwise) when it stops: the pointer at the top sits inside slice `index` */
  to: number;
}

/** slices start at the top (12 o'clock) and run clockwise; slice i covers [i, i + 1) × 360 / n degrees */
export const sliceDeg = (n: number) => 360 / n;
const mod = (a: number, m: number) => ((a % m) + m) % m;

/** the slice under the pointer (top) when the wheel is turned `rotation` degrees clockwise */
export function sliceAt(rotation: number, n: number): number {
  if (n < 1) return -1;
  const a = mod(-rotation, 360);
  return Math.min(n - 1, Math.floor(a / sliceDeg(n)));
}

/** the stop rotation that brings slice `index` under the pointer: `turns` whole turns past `from`, then on to a point
 *  in the slice. `offset` in [-0.5, 0.5] moves the stop off the slice centre (kept 15 % away from either edge). */
export function stopRotation(from: number, index: number, n: number, turns: number, offset = 0): number {
  const s = sliceDeg(n);
  const at = (index + 0.5 + Math.max(-0.5, Math.min(0.5, offset)) * 0.7) * s; // wheel angle that should end on top
  const want = mod(-at, 360);
  const delta = mod(want - from, 360);
  return from + Math.max(0, Math.floor(turns)) * 360 + delta;
}

/** pick a slice with crypto and plan the spin to it: 5 to 8 turns, a stop somewhere inside the slice */
export function planSpin(from: number, n: number, next: () => number = cryptoU32): SpinPlan {
  const index = randomBelow(n, next);
  const turns = 5 + randomBelow(4, next);
  const offset = randomBelow(1001, next) / 1000 - 0.5;
  return { index, to: stopRotation(from, index, n, turns, offset) };
}

/** ease-out cubic: fast start, slow stop */
export const easeOut = (t: number) => 1 - (1 - Math.max(0, Math.min(1, t))) ** 3;

// ---------------------------------------------------------------- names

// control, zero-width space, direction marks and overrides; U+200C / U+200D (zero-width non-joiner / joiner) stay:
// emoji sequences and Persian / Indic names need them
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g;

const squeeze = (v: string) => v.replace(CONTROL, " ").replace(/\s+/g, " ").trim();

/** one name as kept: control and direction characters out, spaces collapsed, at most NAME_MAX characters */
export function cleanName(v: unknown, max = NAME_MAX): string {
  if (typeof v !== "string") return "";
  return [...squeeze(v)].slice(0, max).join("").trim();
}

/** typed or pasted text splits into names on these: line breaks, tabs, commas, semicolons */
export const NAME_SEPARATORS = /[\r\n\t,;]/;

/** typed or pasted text -> names (blanks dropped) and how many were longer than NAME_MAX and got cut */
export function parseNamesInfo(text: string): { names: string[]; cut: number } {
  if (typeof text !== "string") return { names: [], cut: 0 };
  const parts = text.split(/[\r\n\t,;]+/);
  return { names: parts.map((x) => cleanName(x)).filter(Boolean), cut: parts.filter((x) => [...squeeze(x)].length > NAME_MAX).length };
}

/** typed or pasted text -> names: one per line, or separated by commas, semicolons or tabs; blanks dropped */
export const parseNames = (text: string): string[] => parseNamesInfo(text).names;

/** `list` without one `name`: the one at `hint` when it is still there, else the first match. Never every match, so
 *  duplicate names survive. */
export function removeOne(list: readonly string[], name: string, hint?: number): string[] {
  const at = hint !== undefined && list[hint] === name ? hint : list.indexOf(name);
  return at < 0 ? [...list] : list.filter((_, i) => i !== at);
}

// ---------------------------------------------------------------- the round

export interface Round {
  /** the list the player keeps (saved, in the link) */
  names: string[];
  /** who is on the wheel now (round robin and elimination take winners off) */
  wheel: string[];
  mode: Mode;
  /** round robin: who has won this round */
  won: string[];
}

export const newRound = (names: readonly string[], mode: Mode = "spin-to-win"): Round => ({ names: [...names], wheel: [...names], mode, won: [] });

/** add names to the list and the wheel, up to MAX_NAMES; `dropped` = how many did not fit */
export function addNames(r: Round, add: readonly string[]): { round: Round; added: number; dropped: number } {
  const clean = add.map((x) => cleanName(x)).filter(Boolean);
  const room = Math.max(0, MAX_NAMES - r.names.length);
  const take = clean.slice(0, room);
  return { round: { ...r, names: [...r.names, ...take], wheel: [...r.wheel, ...take] }, added: take.length, dropped: clean.length - take.length };
}

/** remove the name at `index` of the list. An entry still on the wheel (onWheelFlags) takes one entry of that name
 *  off the wheel; one already off it (round robin: won) takes one off the won count instead, so the other, unspent
 *  entry of a name entered twice stays on the wheel. */
export function removeAt(r: Round, index: number): Round {
  const name = r.names[index];
  if (name === undefined) return r;
  const names = r.names.filter((_, i) => i !== index);
  return onWheelFlags(r.names, r.wheel)[index]
    ? { ...r, names, wheel: removeOne(r.wheel, name) }
    : { ...r, names, won: removeOne(r.won, name) };
}

/** the wheel full again from the list, a new round */
export const refill = (r: Round): Round => ({ ...r, wheel: [...r.names], won: [] });

/** switching mode starts over from the whole list (a round robin half done is not carried into another mode) */
export const setMode = (r: Round, mode: Mode): Round => (mode === r.mode ? r : { ...refill(r), mode });

/** the slice at `index` won: round robin counts it at once; what leaves the wheel leaves later (afterWin) */
export function landed(r: Round, index: number): { winner: string; round: Round } | null {
  const winner = r.wheel[index];
  if (winner === undefined) return null;
  return { winner, round: r.mode === "round-robin" ? { ...r, won: [...r.won, winner] } : r };
}

/** once the winner has been seen: elimination takes them off the wheel and the list, round robin off the wheel;
 *  one entry only, so a name entered twice keeps its other entry */
export function afterWin(r: Round, winner: string, index: number): Round {
  if (r.mode === "spin-to-win") return r;
  const wheel = removeOne(r.wheel, winner, index);
  return r.mode === "elimination" ? { ...r, wheel, names: removeOne(r.names, winner) } : { ...r, wheel };
}

/** the mode leaves something to wait for after a win */
export const removesWinner = (m: Mode) => m !== "spin-to-win";

/** why Spin is off ("" when the wheel has 2 or more entries). `played`: a spin has been made (the log is not empty),
 *  so one name left in elimination is the last one standing rather than a list too short to start. */
export function whyNoSpin(r: Round, played: boolean): string {
  const { names, wheel, mode } = r;
  if (wheel.length >= 2) return "";
  if (mode === "elimination" && wheel.length === 1 && played) return `${wheel[0]} is the last one standing.`;
  if (names.length < 2) return "Add at least 2 names to spin.";
  if (mode === "round-robin") {
    return wheel.length === 1 ? `${wheel[0]} is the last one left this round. Next round puts everyone back.`
      : "Everyone has won this round. Next round puts everyone back.";
  }
  return "Refill the wheel to spin again.";
}

// ---------------------------------------------------------------- slices

/** the SVG wheel: centre (viewBox units), rim radius */
export const WHEEL_C = 200, WHEEL_R = 188;

/** the point `r` from the centre at `deg` degrees clockwise from the top (SVG y runs down) */
export function slicePoint(deg: number, r: number, c = WHEEL_C): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [c + r * Math.sin(a), c - r * Math.cos(a)];
}

const fmt = ([x, y]: [number, number]) => `${x.toFixed(2)} ${y.toFixed(2)}`;

/** SVG path of slice i of n: from the centre to the rim at i × 360/n, clockwise along the rim to (i + 1) × 360/n */
export function slicePath(i: number, n: number, c = WHEEL_C, r = WHEEL_R): string {
  if (n === 1) return `M ${c} ${c - r} A ${r} ${r} 0 1 1 ${c - 0.01} ${c - r} Z`;
  const s = sliceDeg(n);
  return `M ${c} ${c} L ${fmt(slicePoint(i * s, r, c))} A ${r} ${r} 0 ${s > 180 ? 1 : 0} 1 ${fmt(slicePoint((i + 1) * s, r, c))} Z`;
}

/** chart colour (1..10) of slice i of n: neighbours differ, the last never matches the first */
export function sliceColor(i: number, n: number): number {
  const c = (i % 10) + 1;
  // the last slice touches slice 0 (colour 1) and slice n-2 (colour 10): 2 differs from both
  return n > 1 && i === n - 1 && c === 1 ? 2 : c;
}

/** a slice label: font size (viewBox units) from the slice's height, text cut to the room between hub and rim */
export function labelFor(name: string, n: number, radius = 190, hub = 46): { text: string; size: number } {
  const rText = radius * 0.72;
  const size = Math.max(8, Math.min(18, (0.72 * 2 * Math.PI * rText) / Math.max(1, n)));
  const room = radius - hub - 22;
  const maxChars = Math.max(3, Math.floor(room / (size * 0.62)));
  const chars = [...name];
  return { text: chars.length > maxChars ? `${chars.slice(0, maxChars - 1).join("")}…` : name, size: Math.round(size * 10) / 10 };
}

// ---------------------------------------------------------------- saved list and share link

export interface Saved { names: string[] | null; prize: string }

/** what localStorage held -> clean names (null when there was no list) and prize; anything odd dropped */
export function fromSaved(v: unknown): Saved {
  const o = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const names = Array.isArray(o.names) ? o.names.map((x) => cleanName(x)).filter(Boolean).slice(0, MAX_NAMES) : null;
  return { names, prize: cleanName(o.prize, PRIZE_MAX) };
}

export interface LinkState { names: string[] | null; prize: string; mode: Mode }

/** the link's part of the state: `n` (repeated, one per name), `p` the prize, `mode`, from a fragment ("#n=…") or an
 *  old-style query ("?n=…"). Bad values are dropped, the list is capped at MAX_NAMES names of NAME_MAX characters and
 *  the text read at 2 × LINK_MAX characters. */
export function parseLink(text: string): LinkState {
  const body = typeof text === "string" ? text.replace(/^[#?]/, "") : "";
  const q = new URLSearchParams(body.length > LINK_MAX * 2 ? body.slice(0, LINK_MAX * 2) : body);
  const raw = q.getAll("n").flatMap((x) => cleanName(x) || []);
  const mode = q.get("mode");
  return {
    names: raw.length ? raw.slice(0, MAX_NAMES) : null,
    prize: cleanName(q.get("p") ?? "", PRIZE_MAX),
    mode: MODES.includes(mode as Mode) ? (mode as Mode) : "spin-to-win",
  };
}

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** state -> query string, defaults left out (the sample names, no prize, spin to win). A name list that would push
 *  the query past LINK_MAX is left out whole (`names: false`): a cut list would lose names on reload. */
export function toLink(st: { names: readonly string[]; prize: string; mode: Mode }): { query: string; names: boolean } {
  const q = new URLSearchParams();
  if (st.mode !== "spin-to-win") q.set("mode", st.mode);
  const prize = cleanName(st.prize, PRIZE_MAX);
  if (prize) q.set("p", prize);
  const base = q.toString();
  const names = st.names.map((x) => cleanName(x)).filter(Boolean).slice(0, MAX_NAMES);
  if (!names.length || same(names, SAMPLE_NAMES)) return { query: base, names: true };
  for (const x of names) q.append("n", x);
  const full = q.toString();
  return full.length <= LINK_MAX ? { query: full, names: true } : { query: base, names: false };
}

/** the link state of a page address: the fragment when it holds any of n / p / mode, else the query (links made
 *  before the state moved to the fragment). The fragment never reaches the web host; the query does. */
export function linkFrom(search: string, hash: string): LinkState {
  const has = (t: string) => { const q = new URLSearchParams(t.replace(/^[#?]/, "")); return q.has("n") || q.has("p") || q.has("mode"); };
  return parseLink(has(hash) ? hash : has(search) ? search : "");
}

/** the query without the wheel's own keys (n, p, mode), "?…" or "": what stays in the address bar's query */
export function otherQuery(search: string): string {
  const q = new URLSearchParams(search.replace(/^\?/, ""));
  for (const k of ["n", "p", "mode"]) q.delete(k);
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** the list to start with: the link's, else the saved one, else the sample */
export const startNames = (link: string[] | null, saved: string[] | null): string[] => [...(link ?? saved ?? SAMPLE_NAMES)];

/** per list entry: is it still on the wheel? (duplicates counted one by one, in list order) */
export function onWheelFlags(names: readonly string[], wheel: readonly string[]): boolean[] {
  const left = new Map<string, number>();
  for (const w of wheel) left.set(w, (left.get(w) ?? 0) + 1);
  return names.map((x) => {
    const k = left.get(x) ?? 0;
    if (k > 0) left.set(x, k - 1);
    return k > 0;
  });
}
