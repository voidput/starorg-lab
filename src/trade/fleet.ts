// The ships a player has, read from RSI+ (the StarOrg family's extension for the RSI site) and matched to the Lab's
// cargo ships. Two ways in: a fleet file (HangarXPLOR's JSON, which RSI+, FleetYards and FleetView files share the
// names of), and a link RSI+ opens with the names after the "#", which no server sees. Only ship names and codes are
// read: pledges, prices, insurance and nicknames in a file are ignored. Pure: tests/trade.test.ts.

export const FLEET_KEY = "lab:trade:fleet:v1", MAX_FLEET = 60;
/** a file or a link longer than this many ships is cut */
const MAX_ROWS = 1000;
const ID = /^[A-Za-z0-9_.-]{1,80}$/;
/** ids of a saved list: `{ ships: [...] }`, or the list itself */
export function cleanFleet(v: unknown): string[] {
  const list = Array.isArray(v) ? v : (v as { ships?: unknown } | null)?.ships;
  return Array.isArray(list) ? [...new Set(list.filter((x): x is string => typeof x === "string" && ID.test(x)))].slice(0, MAX_FLEET) : [];
}

export interface Owned { name: string; code: string }
const text = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 80) : "");
/** the ships of a fleet file, or undefined when it is not one */
export function readFleet(raw: unknown): Owned[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: Owned[] = [];
  for (const r of raw.slice(0, MAX_ROWS) as Record<string, unknown>[]) {
    if (!r || typeof r !== "object") continue;
    const kind = text(r.entity_type) || text(r.type);
    if (kind && kind !== "ship") continue;
    const name = text(r.name), code = text(r.ship_code);
    if (name || code) out.push({ name, code });
  }
  return out.length ? out : undefined;
}
/** "#ships=Hull%20B,Caterpillar": the ships RSI+ sends in the part of a link that stays in the browser */
export function fleetOfHash(hash: string): Owned[] | undefined {
  const v = new URLSearchParams(hash.replace(/^#/, "")).get("ships");
  const names = v ? v.split(",").map(text).filter(Boolean).slice(0, MAX_ROWS) : [];
  return names.length ? names.map((name) => ({ name, code: "" })) : undefined;
}

const plain = (s: string) => s.normalize("NFD").replace(/[^A-Za-z0-9]/g, "").toLowerCase();
/** a name without what one side writes and the other leaves out: "Mk IV", "Starlifter", a paint's edition, a snub aboard */
const loose = (s: string) => plain(s.replace(/\bBest In Show Edition.*$|\bw\/.*$|\b(?:Carbon|Talus)\b/gi, "").replace(/\bMk\s*(?:[IVX]+|\d+)\b/gi, "").replace(/\b(?:Starlifter|Edition)\b/gi, ""));
/** names the RSI site and the game write differently: RSI's -> the game's */
const ALSO: Record<string, string> = { "600iexplorer": "600i", mpuv1c: "mpuvcargo", retaliatorbomber: "retaliator", mercury: "mercurystarrunner", herculesstarliftera2: "a2herculesstarlifter", herculesstarlifterc2: "c2herculesstarlifter", herculesstarlifterm2: "m2herculesstarlifter" };

/** Lab ship ids of the ships owned, each once, and the names with no cargo ship here (no hold, not in the game yet, or unknown) */
export function matchFleet(owned: Owned[], ships: { id: string; name: string }[]): { ids: string[]; rest: string[] } {
  const exact = new Map<string, string>(), near = new Map<string, string>();
  const put = (m: Map<string, string>, k: string, id: string) => { if (k && !m.has(k)) m.set(k, id); };
  for (const s of ships) {
    const bare = s.name.replace(/^\S+\s+/, "");
    put(exact, plain(s.id), s.id); put(exact, plain(s.name), s.id); put(exact, plain(bare), s.id);
    put(near, loose(s.name), s.id); put(near, loose(bare), s.id);
  }
  const ids = new Set<string>(), rest = new Set<string>();
  for (const o of owned) {
    const name = plain(o.name), id = exact.get(name) ?? exact.get(plain(o.code)) ?? exact.get(ALSO[name] ?? "") ?? near.get(loose(o.name));
    if (id) ids.add(id); else rest.add(o.name || o.code);
  }
  return { ids: [...ids].slice(0, MAX_FLEET), rest: [...rest] };
}
