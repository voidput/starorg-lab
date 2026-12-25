// The player's position, shared by map.html and snares.html: one fix in sessionStorage (`lab:me:v1`, gone when the tab
// closes), copied to localStorage only when the player ticks "remember". Never in the query string; an opt-in share
// link carries it in the hash (`#me=x,y,z,<system>`, rounded to 100 m), optionally with the moment it was read
// (`&met=<ms since epoch>`: a point on a turning body is placed by the turn at that moment, not at the click). Pure parts are node-tested (tests/position_store.test.ts);
// `positionStore` is the page singleton (subscribe / get / set), with no DOM access at import time.
import type { Vec3 } from "./parse.ts";

export const KEY = "lab:me:v1";
/** calibrated turns of planets / moons: `{ [body id]: { deg, t } }`, same storage rules as the fix */
export const TURNS_KEY = "lab:me-turns:v1";
/** the "remember on this device" choice itself (localStorage, "1" when ticked) */
export const REMEMBER_KEY = "lab:me-remember:v1";
/** a fix older than this is marked stale (model choice) */
export const STALE_MS = 10 * 60 * 1000;
/** share links round the position to this many metres (model choice) */
export const SHARE_ROUND = 100;
/** a link's reading time (`met=`) is believed only this far back; older, or ahead of the clock, it is the open time */
export const LINK_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type Source = "pasted" | "link";
export interface Fix {
  /** star system the position is read in (not in the paste: the page's system, or picked) */
  sys: string;
  /** metres, system frame */
  pos: Vec3;
  /** when it was taken, ms since epoch */
  t: number;
  src: Source;
  /** game data channel the page showed when it was taken */
  channel: string;
}
/** a body's turn, degrees from the baked instant, as it was at `t` */
export interface TurnFix { deg: number; t: number }
export type Turns = Record<string, TurnFix>;

const isVec = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number" && Number.isFinite(x));

/** stored JSON -> a fix, or undefined when anything is missing / malformed */
export function parseFix(raw: unknown): Fix | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  if (typeof o.sys !== "string" || !o.sys || o.sys.length > 40 || !isVec(o.pos) || typeof o.t !== "number" || !Number.isFinite(o.t)) return undefined;
  const src: Source = o.src === "link" ? "link" : "pasted";
  return { sys: o.sys, pos: [o.pos[0], o.pos[1], o.pos[2]], t: o.t, src, channel: typeof o.channel === "string" && /^[a-z0-9-]{1,16}$/.test(o.channel) ? o.channel : "live" };
}

export function parseTurns(raw: unknown): Turns {
  const out: Turns = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    const o = v as Partial<TurnFix> | null;
    if (id.length <= 80 && o && typeof o.deg === "number" && Number.isFinite(o.deg) && typeof o.t === "number" && Number.isFinite(o.t)) out[id] = { deg: o.deg, t: o.t };
  }
  return out;
}

export const ageMs = (fix: Fix, now: number) => Math.max(0, now - fix.t);
export const isStale = (fix: Fix, now: number) => ageMs(fix, now) > STALE_MS;

/** "just now", "3 min ago", "2 h 5 min ago" */
export function fmtAge(ms: number): string {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  return `${Math.floor(m / 60)} h ${m % 60} min ago`;
}

// ---- share link (hash only) ----

const round = (v: number) => Math.round(v / SHARE_ROUND) * SHARE_ROUND;
/** "x,y,z" rounded to SHARE_ROUND metres, then ",<system>" when one is given */
const SYS_RE = /^[A-Za-z][A-Za-z0-9 -]{0,39}$/;
export const encodeMe = (pos: Vec3, sys?: string) => pos.map((v) => String(round(v) || 0)).join(",") + (sys && SYS_RE.test(sys) ? `,${sys}` : "");

/** the `me=` position (and its system, when the link names one, and the `met=` reading time, when given) in a hash
 * ("#a=1&me=1,2,3,Stanton&met=1798226000000"), or undefined */
export function decodeMe(hash: string): { pos: Vec3; sys?: string; t?: number } | undefined {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  const v = q.get("me");
  if (!v || v.length > 120) return undefined;
  const parts = v.split(",");
  const sys = parts.length === 4 && SYS_RE.test(parts[3]) ? parts[3] : undefined;
  if (parts.length !== 3 && !sys) return undefined;
  const n = parts.slice(0, 3).map((x) => (x.trim() ? Number(x) : NaN));
  const met = q.get("met");
  const t = met && /^\d{10,16}$/.test(met) ? Number(met) : undefined;
  return n.every(Number.isFinite) ? { pos: [n[0], n[1], n[2]], ...(sys ? { sys } : {}), ...(t !== undefined ? { t } : {}) } : undefined;
}

/** the fix time for a link: its reading time when it has a believable one, else `now` */
export const linkTime = (t: number | undefined, now: number) =>
  t !== undefined && Number.isFinite(t) && t <= now + 60_000 && now - t <= LINK_MAX_AGE_MS ? Math.min(t, now) : now;

/** the hash with `me=` (and its `met=`) removed ("" when nothing is left) */
export function withoutMe(hash: string): string {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  q.delete("me");
  q.delete("met");
  const s = q.toString();
  return s ? `#${s}` : "";
}

/** `href` with `me=` (and `met=` when `t` is given) set in its hash (query untouched: the query is sent to the host,
 * the hash is not) */
export function withMe(href: string, pos: Vec3, sys?: string, t?: number): string {
  const i = href.indexOf("#");
  const base = i < 0 ? href : href.slice(0, i);
  const hash = withoutMe(i < 0 ? "" : href.slice(i)).replace(/^#/, "");
  const met = t !== undefined && Number.isFinite(t) && t > 0 ? `&met=${Math.round(t)}` : "";
  return `${base}#${hash ? `${hash}&` : ""}me=${encodeMe(pos, sys)}${met}`;
}

// ---- storage ----

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const readJson = (s: Store | undefined, key: string): unknown => {
  try { const v = s?.getItem(key); return v ? JSON.parse(v) : undefined; } catch { return undefined; }
};
const writeJson = (s: Store | undefined, key: string, v: unknown) => {
  try { if (v === undefined) s?.removeItem(key); else s?.setItem(key, JSON.stringify(v)); } catch { /* storage blocked */ }
};

export interface PositionState { fix?: Fix; turns: Turns; remember: boolean }

/** a store over a session and a local storage (either may be missing or throw: then it lives in memory only) */
export function createStore(session?: Store, local?: Store) {
  // a remembered copy in localStorage wins only when the tab has none of its own
  const localFix = parseFix(readJson(local, KEY));
  let flag: string | null | undefined;
  try { flag = local?.getItem(REMEMBER_KEY); } catch { flag = undefined; }
  // the stored choice; older copies without it count as ticked when they hold a remembered fix or turn
  const remember = flag === "1" || !!localFix || Object.keys(parseTurns(readJson(local, TURNS_KEY))).length > 0;
  let state: PositionState = {
    fix: parseFix(readJson(session, KEY)) ?? localFix,
    turns: { ...parseTurns(readJson(local, TURNS_KEY)), ...parseTurns(readJson(session, TURNS_KEY)) },
    remember,
  };
  const subs = new Set<() => void>();
  const save = () => {
    writeJson(session, KEY, state.fix);
    writeJson(session, TURNS_KEY, Object.keys(state.turns).length ? state.turns : undefined);
    writeJson(local, KEY, state.remember ? state.fix : undefined);
    writeJson(local, TURNS_KEY, state.remember && Object.keys(state.turns).length ? state.turns : undefined);
    try { if (state.remember) local?.setItem(REMEMBER_KEY, "1"); else local?.removeItem(REMEMBER_KEY); } catch { /* storage blocked */ }
  };
  const commit = (next: PositionState) => { state = next; save(); for (const f of subs) f(); };
  return {
    get: () => state,
    subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
    setFix: (fix: Fix | undefined) => commit({ ...state, fix }),
    /** a new system for the fix on hand (the paste carried none) */
    setSys: (sys: string) => { if (state.fix && state.fix.sys !== sys) commit({ ...state, fix: { ...state.fix, sys } }); },
    setTurn: (body: string, turn: TurnFix | undefined) => {
      const turns = { ...state.turns };
      if (turn) turns[body] = turn; else delete turns[body];
      commit({ ...state, turns });
    },
    setRemember: (remember: boolean) => commit({ ...state, remember }),
    /** forget the fix and every calibrated turn */
    clear: () => commit({ ...state, fix: undefined, turns: {} }),
  };
}
export type PositionStore = ReturnType<typeof createStore>;

const safe = (get: () => Storage): Store | undefined => { try { return get(); } catch { return undefined; } };
let single: PositionStore | undefined;
/** the page's store, over window.sessionStorage / localStorage (created on first use) */
export function positionStore(): PositionStore {
  single ??= createStore(safe(() => window.sessionStorage), safe(() => window.localStorage));
  return single;
}
