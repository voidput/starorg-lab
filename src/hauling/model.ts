// Hauling route (hauling.html): contracts and their deliveries, reading a contract out of the text of a screenshot,
// and what is kept in the browser. Ported from the StarOrg portal's cargo optimizer (its server-side text parser and
// page state). Pure (no DOM): tests/hauling.test.ts. The route itself: ./route.ts.

export interface Delivery { id: string; pickup: string; dropoff: string; scu: number; resource: string }
export interface Contract { id: string; reward: number; deliveries: Delivery[]; /** the screenshot it was read from */ source?: string }
export interface HaulShip { id: string; name: string; cargo: number }
export interface HaulData { channel: string; build: string; ships: HaulShip[]; commodities: string[] }

/** a misread number can be any size: no real payout nears a billion aUEC, no single delivery 100,000 SCU */
export const MAX_REWARD = 1_000_000_000, MAX_SCU = 100_000;
export const MAX_CONTRACTS = 60, MAX_DELIVERIES = 40, MAX_NAME = 120;
export const DEFAULT_CAPACITY = 696;

let seq = 0;
/** a short id, unique within the page */
export const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(seq++).toString(36)}`;

const clean = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
const capWords = (s: string) => clean(s).split(" ").map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w)).join(" ");
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** drop the punctuation a reader leaves at the end of a name ("Everus Harbor." -> "Everus Harbor") */
export function stripTail(s: string): string {
  let end = s.length;
  while (end > 0 && !/[A-Za-z0-9\- ]/.test(s[end - 1])) end--;
  return s.slice(0, end).trim();
}

/** likeness of two strings, 0..1: shared letter pairs (Dice). Enough to tell "Evarus Harbar" is Everus Harbor. */
export function likeness(a: string, b: string): number {
  // the reader's look-alikes count as one letter ("Areal8" is Area18, not Area04)
  const ocr = (s: string) => squash(s).replace(/[il]/g, "1").replace(/o/g, "0");
  const x = ocr(a), y = ocr(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return 0;
  const pairs = new Map<string, number>();
  for (let i = 0; i < x.length - 1; i++) { const p = x.slice(i, i + 2); pairs.set(p, (pairs.get(p) ?? 0) + 1); }
  let hit = 0;
  for (let i = 0; i < y.length - 1; i++) { const p = y.slice(i, i + 2), n = pairs.get(p) ?? 0; if (n > 0) { hit++; pairs.set(p, n - 1); } }
  return (2 * hit) / (x.length + y.length - 2);
}

/**
 * The place a read chunk of text names: the first known name inside it, else the most alike known name (at least
 * `min` alike), else the chunk itself with the reader's trailing junk removed. "" for nothing.
 */
export function matchPlace(chunk: string, names: readonly string[], min = 0.6): string {
  const raw = clean(chunk);
  if (!raw || raw.toLowerCase() === "unknown") return "";
  const sq = squash(raw);
  // the name read first ("Area18 above ArcCorp" is Area18), the longest of those starting there ("Port Tressler", not "Tressler")
  let best = "", at = Infinity, len = 0;
  for (const n of names) {
    const q = squash(n), i = q.length >= 4 ? sq.indexOf(q) : -1;
    if (i >= 0 && (i < at || (i === at && q.length > len))) { best = n; at = i; len = q.length; }
  }
  if (best) return best;
  let top = 0;
  for (const n of names) { const s = likeness(raw, n); if (s > top) { top = s; best = n; } }
  return top >= min ? best : stripTail(raw);
}

/** the commodity a read chunk names: a known one when the letters match (the reader's "lodine" is Iodine), else the chunk tidied */
export function matchResource(chunk: string, commodities: readonly string[]): string {
  const sq = squash(chunk);
  if (!sq) return "";
  if (sq === "lodine" || sq === "iodine") return commodities.find((c) => squash(c) === "iodine") ?? "Iodine";
  for (const c of commodities) if (squash(c) === sq) return c;
  let best = "", top = 0;
  for (const c of commodities) { const s = likeness(chunk, c); if (s > top) { top = s; best = c; } }
  return top >= 0.8 ? best : capWords(stripTail(clean(chunk)));
}

/** the reader's O for a 0 in a number ("1O,OOO", "O/12"); an O that starts or sits in a word ("Of") stays */
export function fixZeros(text: string): string {
  let t = text.replace(/(?<![a-z])[Oo](?=\s*[\\/|]\s*\d)/gi, "0"), prev = "";
  // a pass per O of a run ("1OO"): each turns the O right after a digit
  for (let i = 0; i < 8 && t !== prev; i++) { prev = t; t = t.replace(/(?<=\d[,.]?)[Oo](?![a-np-z])/gi, "0"); }
  return t;
}

/** the payout in the text of a contract screen, 0 when none is found or it is beyond any real one */
export function readReward(raw: string): number {
  const text = fixZeros(raw.slice(0, 20_000));
  const digits = (s: string) => Number(s.replace(/\D/g, "")) || 0;
  let reward = 0;
  // past a currency sign however it reads ("¤", "a", ": ¤", or a digit before a grouped number: the portal's "8 45,250");
  // the number is whole thousands groups or plain digits, so "45,250 1h 20m" is not glued to the 1, nor "12 SCU" below
  const m = /Reward\s*(?:(?:[^\s\d]\s*){1,2}|\d\s+(?=\d{1,3}(?:[ ,.]\d{3})+(?!\d)))?(\d{1,3}(?:[ ,.]\d{3})+(?!\d)|\d+)/i.exec(text);
  if (m) reward = digits(m[1]);
  if (!reward) {
    const top = /[=@+a-z]\s*(\d[\d\s,]{3,8})(?:$|[^0-9])/i.exec(text.slice(0, 150));
    if (top) reward = digits(top[1]);
  }
  if (!reward || reward < 1000) {
    const k = /(?:SMALL|MEDIUM|LARGE|EXTRA)[\s\S]{0,30}?(\d{2,3})\s*k/i.exec(text);
    if (k) reward = Number(k[1]) * 1000;
  }
  return reward > MAX_REWARD ? 0 : reward;
}

// the portal's patterns, plus: spaces around the slash of "0 / 12", the words that end a place matched whole ("at", not
// the start of "Atlas"; "on" of "Area18 on ArcCorp", so a misread name is still matched alone), every hauler rank
const END = String.raw`(?:\s+(?:at|above|on|TRAINEE|ROOKIE|JUNIOR|MEMBER|EXPERIENCED|SENIOR|MASTER|COVALEX)\b|$)`;
const DELIVER = new RegExp(String.raw`Deliver\s+(?:\d+\s*[\\/]\s*)?(\d{1,7})\d*\s*SCU\s+of\s+(.*?\S)\s+to\s+(.*?\S)` + END, "i");
const COLLECT = new RegExp(String.raw`Collect\s+(.*?\S)\s+from\s+(.*?\S)` + END, "i");
/** a line longer than this is not a contract line (and the patterns stay fast on junk) */
const MAX_LINE = 400;

/**
 * The contract in the text read off a contract screenshot: one delivery per "Deliver n SCU of ... to ..." line, its
 * pickup the "Collect ... from ..." line of the same commodity (the k-th Deliver of a commodity takes its k-th Collect,
 * the last one when there are fewer), else the Collect line before it when the lines interleave, else the Collect in
 * the same place in order (a contract with one pickup and several drop-offs repeats the pickup). Names are matched to
 * the known places and commodities. null when the text holds no delivery line.
 */
export function parseContract(raw: string, places: readonly string[], commodities: readonly string[], source?: string): Contract | null {
  // a "|" is a column edge the reader saw, except between the numbers of "0|12 SCU", where it is the slash
  const text = fixZeros(raw.slice(0, 20_000)).replace(/(\d)\s*\|\s*(?=\d)/g, "$1/");
  const lines: string[] = [];
  for (const l of text.split(/[\r\n\u2028\u2029|]/)) {
    const t = l.trim().slice(0, MAX_LINE);
    if (!t) continue;
    // a line the panel wrapped right after "to" / "of" / "from" goes on with the next one
    if (lines.length && /\b(?:to|of|from)$/i.test(lines[lines.length - 1])) lines[lines.length - 1] = `${lines[lines.length - 1]} ${t}`.slice(0, MAX_LINE);
    else lines.push(t);
  }
  const collects: { what: string; from: string; line: number }[] = [], drops: { scu: number; what: string; to: string; line: number }[] = [];
  lines.forEach((line, i) => {
    const d = DELIVER.exec(line);
    if (d) { drops.push({ scu: Math.min(Number(d[1]) || 1, MAX_SCU), what: d[2].trim(), to: d[3].trim(), line: i }); return; }
    const p = COLLECT.exec(line);
    if (p) collects.push({ what: p[1].trim(), from: p[2].trim(), line: i });
  });
  // no "Deliver" line, no contract (the portal made one of the pickups alone, with nowhere to take them)
  if (!drops.length) return null;
  const interleaved = collects.some((c) => c.line > drops[0].line);
  const sameWhat = (a: string, b: string) => !!squash(a) && (squash(a) === squash(b) || likeness(a, b) >= 0.8);
  const seen = new Map<string, number>();
  let all = "";
  const deliveries: Delivery[] = [];
  drops.slice(0, MAX_DELIVERIES).forEach((d, i) => {
    const mine = collects.filter((c) => sameWhat(c.what, d.what));
    const k = seen.get(squash(d.what)) ?? 0;
    seen.set(squash(d.what), k + 1);
    const before = collects.filter((c) => c.line < d.line).at(-1);
    const c = mine.length ? mine[Math.min(k, mine.length - 1)] : interleaved && before ? before : collects[Math.min(i, collects.length - 1)];
    let r = d.what || c?.what || "";
    if (!r) { all ||= squash(text); r = commodities.find((x) => squash(x).length >= 4 && all.includes(squash(x))) ?? ""; }
    deliveries.push({ id: newId("d"), pickup: matchPlace(c?.from ?? "", places), dropoff: matchPlace(d.to, places), scu: Math.max(1, d.scu), resource: matchResource(r, commodities) });
  });
  return { id: newId("c"), reward: readReward(text), deliveries, ...(source ? { source: clean(source) } : {}) };
}

// ---- untrusted input: an imported file, what an older build left in the browser ----
const str = (v: unknown) => (typeof v === "string" ? clean(v) : "");
const int = (v: unknown, max: number) => (typeof v === "number" && isFinite(v) ? Math.min(max, Math.max(0, Math.round(v))) : 0);

/** the rows of a contracts file: a bare list (the portal's export) or { contracts: [...] } */
export const contractRows = (v: unknown): unknown[] =>
  Array.isArray(v) ? v : v && typeof v === "object" && Array.isArray((v as { contracts?: unknown }).contracts) ? (v as { contracts: unknown[] }).contracts : [];

/** contracts out of anything: rows of the wrong shape are dropped, numbers clamped, ids made unique (also against
 *  `used`, the ids of a list these join) */
export function cleanContracts(v: unknown, used: Iterable<string> = []): Contract[] {
  const list = contractRows(v);
  const out: Contract[] = [], ids = new Set<string>(used);
  const uid = (want: unknown, prefix: string) => { let id = typeof want === "string" && /^[\w-]{1,40}$/.test(want) && !ids.has(want) ? want : newId(prefix); while (ids.has(id)) id = newId(prefix); ids.add(id); return id; };
  for (const c of list) {
    if (out.length >= MAX_CONTRACTS) break;
    if (!c || typeof c !== "object") continue;
    const x = c as Record<string, unknown>;
    const deliveries: Delivery[] = [];
    for (const d of Array.isArray(x.deliveries) ? x.deliveries : []) {
      if (deliveries.length >= MAX_DELIVERIES) break;
      if (!d || typeof d !== "object") continue;
      const y = d as Record<string, unknown>;
      deliveries.push({ id: uid(y.id, "d"), pickup: str(y.pickup), dropoff: str(y.dropoff), scu: Math.max(1, int(y.scu, MAX_SCU)), resource: str(y.resource) });
    }
    if (!deliveries.length) continue;
    const src = str(x.source ?? x.source_file);
    out.push({ id: uid(x.id, "c"), reward: int(x.reward, MAX_REWARD), deliveries, ...(src ? { source: src } : {}) });
  }
  return out;
}

// ---- what the browser keeps ----
export const LS_KEY = "lab:hauling:v1";
export interface HaulState {
  contracts: Contract[];
  /** ship picked for its cargo grid ("" = none) and the SCU the route may carry */
  ship: string; capacity: number;
  /** where the run starts ("" = at the first pickup) */
  start: string;
  /** stop only at places with a loading dock */
  dock: boolean;
  /** route steps ticked off, as "contract/delivery/action" */
  done: string[];
}
export const DEFAULT: HaulState = { contracts: [], ship: "", capacity: DEFAULT_CAPACITY, start: "", dock: false, done: [] };

export function cleanState(v: unknown): HaulState {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const cap = int(x.capacity, 1e6);
  return {
    contracts: cleanContracts(x.contracts),
    ship: typeof x.ship === "string" && /^[\w-]{1,80}$/.test(x.ship) ? x.ship : "",
    capacity: cap > 0 ? cap : DEFAULT_CAPACITY,
    start: str(x.start),
    dock: x.dock === true,
    done: (Array.isArray(x.done) ? x.done : []).filter((s): s is string => typeof s === "string" && s.length < 120).slice(0, 2000),
  };
}

export const scuFmt = (v: number) => v.toLocaleString("en-US");
export const auec = (v: number) => (v > 0 ? `${Math.round(v).toLocaleString("en-US")} aUEC` : "—");
/** metres as "12.4 Gm" / "640 Mm" / "38 km" */
export const fmtDist = (m: number) => (!isFinite(m) || m <= 0 ? "—" : m >= 1e9 ? `${(m / 1e9).toFixed(m >= 1e10 ? 1 : 2)} Gm` : m >= 1e6 ? `${(m / 1e6).toFixed(m >= 1e8 ? 0 : 1)} Mm` : `${Math.max(1, Math.round(m / 1000))} km`);
