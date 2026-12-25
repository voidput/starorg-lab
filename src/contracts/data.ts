// Missions and blueprints: the baked shapes (public/missions*.json, public/blueprints*.json from
// scripts/build_contracts.py) and the pure helpers both pages share: text match, systems, award odds, joins both
// ways, filters, sort, paging, cross-links. No DOM, no React: node tests import this file directly.

// ---------------------------------------------------------------- baked shapes

export type SystemName = "Stanton" | "Pyro" | "Nyx";
/** c = contract, l = legacy contract merged with its broker entry, b = broker entry no contract points at */
export type MissionSource = "c" | "l" | "b";
/** [record, name, where the name comes from] */
export type FactionEntry = [record: string, name: string, src: "game" | "contractor" | "record"];
/** [display name | null, minimum reputation | null, record short name] */
export type StandingEntry = [name: string | null, minRep: number | null, record: string];
/** [name, system bit mask] */
export type PlaceEntry = [name: string, sys: number];
/** [class name, display name | null] */
export type ItemEntry = [cls: string, name: string | null];

/** [role, wave, pilot skill | -1, ace]: see MissionRow.sw */
export type SpawnGroup = [role: string, wave: number, skill: number, ace: 0 | 1];

/** a hostile group flies an ace pilot (Ace Interceptor helmet with the Ace Interceptor suit or a Sol-III piece) */
export const hasAce = (r: Pick<MissionRow, "sw">): boolean => !!r.sw?.some((g) => g[0] === "Hostile" && g[3] === 1);

export interface MissionRow {
  /** record GUID, lower case; the URL key (`m`) */
  id: string;
  /** record name (debugName; broker entry short name for `b`) */
  k: string;
  s: MissionSource;
  /** indices into titles / descs / givers / types / gens */
  t?: number; d?: number; g?: number; ty?: number; gn?: number;
  /** 1 illegal, 0 lawful, absent = not stated */
  il?: 0 | 1;
  /** notForRelease / workInProgress (legacy: on either record) */
  nr?: 1;
  /** system bit mask over own places and subcontract places; absent = no place stated */
  sy?: number;
  /** places indices, own places only */
  pl?: number[];
  /** stated payout, stated maximum, currency when not UEC */
  rw?: number; rwm?: number; cur?: string;
  /** calculated reward: no amount in the files */
  calc?: 1;
  /** buy-in */
  buy?: number;
  /** reputation on success: [faction, scope, amount] */
  rep?: [f: number, sc: number, amount: number][];
  /** calculated reputation on success: [faction, scope]; the files carry no amount */
  crep?: [f: number, sc: number][];
  /** standing rules: [faction | -1 (none stated: the scope says what it is), scope, lo standing | -1, hi standing | -1, mode]
   *  (mode: see RQ_MODE) */
  rq?: [f: number, sc: number, lo: number, hi: number, mode: 0 | 1 | 2 | 3][];
  /** crime stat window [min, max] */
  cs?: [number | null, number | null];
  /** completion tags needed: [tag indices, count] = a tag total of `count`; each granting contract adds its own
   *  `giv` count per completion */
  pre?: [tags: number[], count: number][];
  /** completion tags that must be absent */
  ex?: number[];
  /** completion tags granted on success: [tag, count] */
  giv?: [tag: number, count: number][];
  /** broker chain: rows the files list under chain.requires, and under chain.associated (same chain, self left out) */
  ch?: number[];
  as?: number[];
  /** blueprint pools: [pool, chance, 1 = on an outcome slot other than success] */
  bp?: ([pool: number, chance: number] | [pool: number, chance: number, oc: 1])[];
  /** item rewards: [item, amount, choice group (-1 always), weighting in the group (0 none), 1 = other outcome] */
  it?: ([item: number, amount: number, choice: number, w: number] | [item: number, amount: number, choice: number, w: number, oc: 1])[];
  /** scenario progress: [scenario, points] */
  sp?: [scenario: string, points: number | null][];
  /** difficulty digits: mechanical skill, mental load, risk of loss, game knowledge (0 = none stated) */
  df?: [number, number, number, number];
  /** broker difficulty */
  dl?: number;
  /** time to complete, personal cooldown (unit not stated; values fit minutes) */
  ttc?: number; cd?: number;
  /** variation of the personal cooldown, when above 0 (how it applies is not stated) */
  cdv?: number;
  /** generator respawn [time, variation] and offer lifetime [time, variation], as the records state them */
  rs?: [time: number, variation: number];
  lt?: [time: number, variation: number];
  /** can be accepted again: bit 1 after abandoning, bit 2 after failing; absent = neither */
  ra?: 1 | 2 | 3;
  /** cooldown after abandoning [time, variation], only when it can be accepted again after abandoning */
  ab?: [time: number, variation: number];
  once?: 1;
  /** 0 = cannot be shared */
  sh?: 0;
  /** max players per instance when not 1 */
  mp?: number;
  /** number of subcontracts */
  sub?: number;
  /** ship groups it spawns: [role ("Hostile", "Target", …), wave, pilot skill | -1 none stated, 1 = an ace pilot flies in
   *  it]; only when the file was baked with game-mission-spawns.json (MissionsData.spawns) */
  sw?: SpawnGroup[];
  /** first seen in `seen.builds[fs]` (absent: broker entry, or newer than the first-seen index); 1 = no LIVE build has had it */
  fs?: number; pt?: 1;
  /** changes between snapshots: see Versioned */
  vc?: VersionChange[];
}

/** the builds records were first seen in (scripts/build_contracts.py add_first_seen, from sc-gamedata-dumps
 *  first-seen.json), in version order. `base` = the oldest build the index has for this file: a record first seen
 *  there was added at or before it. `baseV` = the game version to name for that ("4.10"). */
export interface SeenInfo { builds: [build: string, version: string, channel: string][]; base: number; baseV: string }

/** when a record was added, for display */
export interface Added {
  /** "5.0", or "≤ 4.10" for a record already in the oldest build */
  label: string;
  /** the game version it was added in; null = at or before the oldest build (no "added in" can be said) */
  version: string | null;
  build: string;
  channel: string;
  ptuOnly: boolean;
  /** sort order: the index into seen.builds */
  order: number;
}

export function addedOf(seen: SeenInfo | undefined, r: { fs?: number; pt?: 1 }): Added | null {
  const b = seen && r.fs !== undefined ? seen.builds[r.fs] : undefined;
  if (!seen || !b) return null;
  const baseline = r.fs === seen.base;
  return { label: baseline ? `≤ ${seen.baseV || b[1]}` : b[1], version: baseline ? null : b[1], build: b[0], channel: b[2], ptuOnly: !!r.pt, order: r.fs! };
}

/** one sentence for a detail panel */
export function addedText(a: Added): string {
  if (a.version === null) return `At or before ${a.label.slice(2)}: already in the oldest published build (${a.build})`;
  return `Added in ${a.version}: first seen in build ${a.build}${a.channel ? ` (${a.channel})` : ""}${a.ptuOnly ? ", not on LIVE yet" : ""}`;
}

/** the versions records were added in, newest first, each with its row count (the "Added in" filter) */
export function addedVersions(seen: SeenInfo | undefined, rows: readonly { fs?: number; pt?: 1 }[]): { value: string; label: string; n: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) { const a = addedOf(seen, r); if (a?.version) { m.set(a.version, (m.get(a.version) ?? 0) + 1) } }
  const order = (v: string) => Math.max(...(seen?.builds ?? []).map((b, i) => (b[1] === v ? i : -1)));
  return [...m].map(([value, n]) => ({ value, label: value, n })).sort((a, b) => order(b.value) - order(a.value));
}

export interface MissionPool {
  /** pool record name */
  n: string;
  /** sum of weights */
  w: number;
  /** [blueprint id, blueprint name, weight] */
  b: [id: string, name: string, weight: number][];
}

export interface MissionsData {
  channel: string; build: string; extracted?: string;
  /** first-seen builds of the rows (absent when baked without the index) */
  seen?: SeenInfo;
  /** the dump's note when its localisation is limited (no description text, fewer titles) */
  redacted?: string;
  /** game versions (absent in files baked before them): the build table and the records gone since */
  versions?: Versions;
  removed?: RemovedEntry[];
  counts: { contracts: number; legacy: number; broker: number; released: number; payout: number; calculated: number; untitled: number };
  /** present when baked with spawn data: contracts with spawn groups, and with an ace in a hostile group. Absent = this
   *  build's spawns were not read, so no row can be called ace or not */
  spawns?: { contracts: number; ace: number };
  titles: string[]; descs: string[]; givers: string[];
  /** [key, label] */
  types: [key: string, label: string][];
  gens: string[];
  factions: FactionEntry[];
  scopes: string[];
  standings: StandingEntry[];
  places: PlaceEntry[];
  items: ItemEntry[];
  /** same order (and indices) as BlueprintsData.pools of the same channel */
  pools: MissionPool[];
  /** per completion tag: indices of the rows whose `giv` grants it */
  tags: number[][];
  rows: MissionRow[];
}

export type BlueprintKind = "ship-component" | "ship-weapon" | "fps-weapon" | "fps-ammo" | "armor" | "mission-item" | "other";

export interface BlueprintRow {
  /** record GUID, lower case; URL key (`bp`) and owned-list key */
  id: string;
  /** record short name */
  k: string;
  /** name */
  n: string;
  /** the blueprint states no display name: `n` is the crafted item's name or the record name */
  nn?: 1;
  kd: BlueprintKind;
  /** types index */
  ty?: number;
  /** armour class */
  cl?: "Light" | "Medium" | "Heavy";
  sz?: number;
  gr?: number;
  /** makers index */
  mf?: number;
  /** craft time, seconds */
  ct?: number;
  /** recipe: [slot, material, quantity (SCU for a resource, units for an item), minimum quality (0 none)] */
  r: [slot: number, mat: number, qty: number, minQ: number][];
  /** crafted quality: [recipe row, props index, curves index]: what the quality of that row's material changes */
  q?: [row: number, prop: number, curve: number][];
  /** choose this many of the slots */
  pick?: number;
  /** irregular recipe tree: entries sharing a slot are alternatives */
  rx?: 1;
  /** other sources of the crafted item: 1 loot, 2 worn by an NPC, 4 Wikelo trade, 8 contract item award */
  alt?: number;
  /** as MissionRow.fs / pt / vc */
  fs?: number; pt?: 1;
  vc?: VersionChange[];
}

export interface BlueprintPool {
  n: string;
  w: number;
  /** [row index, weight] */
  b: [row: number, weight: number][];
}

export interface BlueprintMission {
  /** same id as the MissionRow */
  id: string;
  k: string;
  /** title, null when the game builds it at run time */
  t: string | null;
  /** BlueprintsData.givers index */
  g?: number;
  sy?: number;
  il?: 0 | 1;
  nr?: 1;
  /** [pool, chance, oc?] as MissionRow.bp */
  p: ([pool: number, chance: number] | [pool: number, chance: number, oc: 1])[];
}

export type QualityCurve = [kind: 0 | 1, ranges: [from: number, to: number, atFrom: number, atTo: number][]];

export interface BlueprintsData {
  channel: string; build: string; extracted?: string;
  /** first-seen builds of the rows (absent when baked without the index) */
  seen?: SeenInfo;
  /** awarded: a released contract can award it; awardedUnreleased: only unreleased contracts can */
  counts: { blueprints: number; awarded: number; awardedUnreleased?: number; pools: number; missions: number; obtain: boolean };
  types: string[];
  /** [code, name] */
  makers: [code: string, name: string][];
  slots: string[];
  /** [name, 0 resource | 1 item, key] */
  mats: [name: string, kind: 0 | 1, key: string][];
  /** stats crafting quality changes: [property key, name] (absent in files baked before crafted quality) */
  props?: [key: string, name: string][];
  /** how a stat follows quality: [0 factor (multiplies the stat) | 1 additive (added to it), [first quality, last
   *  quality, value at first, value at last][]] */
  curves?: QualityCurve[];
  givers: string[];
  pools: BlueprintPool[];
  missions: BlueprintMission[];
  rows: BlueprintRow[];
  versions?: Versions;
  removed?: RemovedEntry[];
}

/** rq modes */
export const RQ_MODE = { own: 0, required: 1, excluded: 2, above: 3 } as const;

// ---------------------------------------------------------------- guards

const isObj = (j: unknown): j is Record<string, unknown> => !!j && typeof j === "object" && !Array.isArray(j);
const arrays = (j: Record<string, unknown>, keys: string[]) => keys.every((k) => Array.isArray(j[k]));

export function isMissionsData(j: unknown): j is MissionsData {
  return isObj(j) && typeof j.build === "string" && isObj(j.counts)
    && arrays(j, ["titles", "descs", "givers", "types", "gens", "factions", "scopes", "standings", "places", "items", "pools", "tags", "rows"]);
}

export function isBlueprintsData(j: unknown): j is BlueprintsData {
  return isObj(j) && typeof j.build === "string" && isObj(j.counts)
    && arrays(j, ["types", "makers", "slots", "mats", "givers", "pools", "missions", "rows"]);
}

// ---------------------------------------------------------------- text

/** lower case, accents and punctuation off, single spaces */
export function fold(s: string): string {
  return s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** search words of a query */
export function words(q: string): string[] {
  return fold(q).split(" ").filter(Boolean);
}

/** every word is in the haystack (haystack folded here unless it already is) */
export function matches(haystack: string, ws: string[]): boolean {
  if (!ws.length) return true;
  const h = ` ${fold(haystack)} `;
  return ws.every((w) => h.includes(w));
}

// ---------------------------------------------------------------- systems

export const SYSTEMS: SystemName[] = ["Stanton", "Pyro", "Nyx"];
export const SYSTEM_BIT: Record<SystemName, number> = { Stanton: 1, Pyro: 2, Nyx: 4 };

export function systemsOf(mask: number | undefined): SystemName[] {
  return SYSTEMS.filter((s) => ((mask ?? 0) & SYSTEM_BIT[s]) !== 0);
}

/** unknown names are ignored */
export function systemMask(names: readonly string[]): number {
  return names.reduce((m, n) => m | (SYSTEM_BIT[n as SystemName] ?? 0), 0);
}

// ---------------------------------------------------------------- awards

export type AwardClass = "sure" | "pool" | "chance" | "other";
export interface Award {
  cls: AwardClass;
  /** chance the pool is awarded (0..1) */
  chance: number;
  /** weight / pool weight (0..1) */
  share: number;
  /** blueprints in the pool */
  size: number;
}

/** other on a non-success outcome slot; sure = pool at 100 % holding only this blueprint; pool = at 100 %, one of several */
export function award(chance: number, weight: number, poolWeight: number, size: number, oc?: number): Award {
  const share = poolWeight > 0 ? weight / poolWeight : 0;
  const cls: AwardClass = oc ? "other" : chance >= 1 && size === 1 ? "sure" : chance >= 1 ? "pool" : "chance";
  return { cls, chance, share, size };
}

const AWARD_RANK: Record<AwardClass, number> = { sure: 0, pool: 1, chance: 2, other: 3 };
export const awardRank = (a: Award): number => AWARD_RANK[a.cls];

/** probability per completion, assuming one draw per award (the files do not state it) */
export const awardOdds = (a: Award): number => (a.cls === "other" ? 0 : a.chance * a.share);

const pct = (x: number) => `${Number((x * 100).toFixed(x * 100 < 10 ? 1 : 0))} %`;
function shareText(share: number): string {
  if (share >= 1) return "";
  const inv = 1 / share;
  return Math.abs(inv - Math.round(inv)) < 1e-6 ? `1 of ${Math.round(inv)}` : pct(share);
}

/** "Guaranteed", "1 of 13", "25 % x 1 of 6", "other outcome" */
export function oddsText(a: Award): string {
  if (a.cls === "other") return "other outcome";
  if (a.cls === "sure") return "Guaranteed";
  const sh = shareText(a.share);
  if (a.chance >= 1) return sh || "Guaranteed";
  return sh ? `${pct(a.chance)} x ${sh}` : pct(a.chance);
}

// ---------------------------------------------------------------- cross-links

function href(page: string, p: Record<string, string | undefined>, order: string[]): string {
  const q = new URLSearchParams();
  for (const k of order) {
    const v = p[k];
    if (!v || (k === "channel" && v === "live")) continue;
    q.set(k, v);
  }
  const s = q.toString();
  return `./${page}${s ? `?${s}` : ""}`;
}

/** link into missions.html: `bp` filters to contracts awarding that blueprint (several ids joined by a comma:
 *  any of them), `m` opens a contract */
export function missionsHref(p: { m?: string; bp?: string; giver?: string; dev?: string; channel?: string }): string {
  return href("missions.html", p, ["giver", "bp", "dev", "m", "channel"]);
}

/** link into blueprints.html: `m` filters to a contract's blueprints, `bp` opens a blueprint */
export function blueprintsHref(p: { bp?: string; m?: string; giver?: string; channel?: string }): string {
  return href("blueprints.html", p, ["giver", "m", "bp", "channel"]);
}

// ---------------------------------------------------------------- missions: decode

/** title, or the record name when the game builds the title at run time (`untitled`) */
export function missionTitle(d: MissionsData, r: MissionRow): { text: string; untitled: boolean } {
  return r.t !== undefined && d.titles[r.t] !== undefined ? { text: d.titles[r.t], untitled: false } : { text: r.k, untitled: true };
}

export const missionGiver = (d: MissionsData, r: MissionRow): string | null => (r.g !== undefined ? d.givers[r.g] ?? null : null);
export const missionType = (d: MissionsData, r: MissionRow): [string, string] | null => (r.ty !== undefined ? d.types[r.ty] ?? null : null);

/** faction record without "FactionReputation_": the URL value */
export const factionSlug = (record: string): string => record.replace(/^FactionReputation_/, "");

/** faction indices the row needs (rq, any mode) or pays reputation to */
export function missionFactions(r: MissionRow): number[] {
  const s = new Set<number>();
  for (const x of r.rep ?? []) s.add(x[0]);
  for (const x of r.rq ?? []) if (x[0] >= 0) s.add(x[0]);
  for (const x of r.crep ?? []) s.add(x[0]);
  return [...s];
}

/** reputation on success: a stated amount or a calculated one */
export const givesRep = (r: MissionRow): boolean => repGain(r) > 0 || !!r.crep?.length;

/** a payout amount above 0 is stated (fixed reward or its maximum) */
export const statesPay = (r: MissionRow): boolean => Math.max(r.rw ?? 0, r.rwm ?? 0) > 0;

/** sum of positive reputation amounts on success */
export const repGain = (r: MissionRow): number => (r.rep ?? []).reduce((a, x) => a + (x[2] > 0 ? x[2] : 0), 0);

/** lowest reputation the row's standing rules ask for (mode 0, else 1/3); null = no such rule */
export function minRep(d: MissionsData, r: MissionRow): number | null {
  const rules = r.rq ?? [];
  const pick = rules.filter((x) => x[4] === 0 && x[2] >= 0);
  const use = pick.length ? pick : rules.filter((x) => (x[4] === 1 || x[4] === 3) && x[2] >= 0);
  const reps = use.map((x) => d.standings[x[2]]?.[1]).filter((v): v is number => typeof v === "number");
  return reps.length ? Math.min(...reps) : null;
}

/** the row needs standing above 0 (a rule of mode 0/1/3 whose lower bound is above 0 or unknown; 3 = strictly above) */
export function needsStanding(d: MissionsData, r: MissionRow): boolean {
  return (r.rq ?? []).some((x) => {
    if (x[4] === 2 || x[2] < 0) return false;
    const rep = d.standings[x[2]]?.[1];
    return rep == null || rep > 0 || (x[4] === 3 && rep >= 0);
  });
}

/** "Jr. Contractor" / "Jr. Contractor to Elite Contractor" / "above Neutral" / "not Jr. Contractor to Elite Contractor" */
export function standingLabel(d: MissionsData, lo: number, hi: number, mode: number): string {
  const nm = (i: number) => (i < 0 ? "" : d.standings[i]?.[0] ?? d.standings[i]?.[2] ?? "");
  const a = nm(lo), b = nm(hi);
  const win = a && b ? (a === b ? a : `${a} to ${b}`) : a ? `${a} or higher` : b ? `${b} or lower` : "any";
  if (mode === 3) return `above ${a || "any"}`;
  if (mode === 2) return `not ${win}`;
  return win;
}

/** distinct blueprint ids the row's pools hold */
export function missionBlueprintIds(d: MissionsData, r: MissionRow): string[] {
  const s = new Set<string>();
  for (const [p] of r.bp ?? []) for (const b of d.pools[p]?.b ?? []) s.add(b[0]);
  return [...s];
}

/** per pool of the row: its blueprints with their Award, surest first */
export function poolAwards(d: MissionsData, r: MissionRow): { pool: MissionPool; chance: number; oc: boolean; awards: { id: string; name: string; award: Award }[] }[] {
  return (r.bp ?? []).flatMap((x) => {
    const pool = d.pools[x[0]];
    if (!pool) return [];
    const oc = x.length > 2;
    const awards = pool.b.map(([id, name, w]) => ({ id, name, award: award(x[1], w, pool.w, pool.b.length, oc ? 1 : 0) }))
      .sort((a, b) => b.award.share - a.award.share || a.name.localeCompare(b.name));
    return [{ pool, chance: x[1], oc, awards }];
  });
}

/** text searched by the q filter: title, giver, record name */
export const missionSearchText = (d: MissionsData, r: MissionRow): string =>
  [missionTitle(d, r).text, missionGiver(d, r) ?? "", r.k].join(" ");

// ---------------------------------------------------------------- missions: index (joins)

export interface MissionIndex {
  d: MissionsData;
  /** row id -> row index */
  byId: Map<string, number>;
  /** per row: distinct blueprint ids it can award */
  bpIds: string[][];
  /** blueprint id -> rows whose pools hold it */
  byBlueprint: Map<string, number[]>;
  /** per row, per `pre` entry: rows that grant any of its tags */
  needs: number[][][];
  /** per row: rows whose `pre` lists a tag this row grants, or whose broker chain requires this row */
  unlocks: number[][];
}

export function indexMissions(d: MissionsData): MissionIndex {
  const rows = Array.isArray(d.rows) ? d.rows : [];
  const byId = new Map<string, number>();
  const byBlueprint = new Map<string, number[]>();
  const bpIds = rows.map((r, i) => {
    byId.set(r.id, i);
    const ids = missionBlueprintIds(d, r);
    for (const b of ids) { const l = byBlueprint.get(b); if (l) l.push(i); else byBlueprint.set(b, [i]); }
    return ids;
  });
  const tags = Array.isArray(d.tags) ? d.tags : [];
  const needs = rows.map((r) => (r.pre ?? []).map(([ts]) => [...new Set(ts.flatMap((t) => tags[t] ?? []))]));
  const unlocks: Set<number>[] = rows.map(() => new Set());
  rows.forEach((r, i) => needs[i].forEach((gs) => gs.forEach((g) => { if (g !== i) unlocks[g].add(i); })));
  rows.forEach((r, i) => (r.ch ?? []).forEach((g) => { if (g !== i && unlocks[g]) unlocks[g].add(i); }));
  return { d, byId, bpIds, byBlueprint, needs, unlocks: unlocks.map((s) => [...s]) };
}

// ---------------------------------------------------------------- missions: filter

export type HasKind = "bp" | "item" | "rep";
export interface MissionFilter {
  q: string;
  /** giver name, exact */
  giver: string;
  /** faction record or its slug (without FactionReputation_) */
  faction: string;
  /** type key */
  type: string;
  /** any of; empty = all */
  sys: SystemName[];
  law: "" | "lawful" | "illegal";
  /** minimum stated payout (implies stated payout only); 0 = off */
  pay: number;
  /** stated payout only */
  paid: boolean;
  /** no standing above 0 needed */
  norep: boolean;
  /** all must hold */
  has: HasKind[];
  /** c = c + l, b = broker entries, all */
  src: "c" | "b" | "all";
  /** include unreleased */
  dev: boolean;
  /** blueprint id: rows whose pools hold it */
  bp: string;
}

export const MISSION_FILTER: MissionFilter = {
  q: "", giver: "", faction: "", type: "", sys: [], law: "", pay: 0, paid: false, norep: false, has: [], src: "c", dev: false, bp: "",
};

/** does one row pass (ix.bpIds gives the blueprint join) */
export function missionMatches(ix: MissionIndex, i: number, f: MissionFilter, ws: string[] = words(f.q)): boolean {
  const d = ix.d, r = d.rows[i];
  if (!r) return false;
  if (f.src === "c" ? r.s === "b" : f.src === "b" ? r.s !== "b" : false) return false;
  if (!f.dev && r.nr) return false;
  if (f.giver && missionGiver(d, r) !== f.giver) return false;
  if (f.type && missionType(d, r)?.[0] !== f.type) return false;
  if (f.faction) {
    const want = factionSlug(f.faction);
    if (!missionFactions(r).some((x) => factionSlug(d.factions[x]?.[0] ?? "") === want)) return false;
  }
  if (f.sys.length && !((r.sy ?? 0) & systemMask(f.sys))) return false;
  if (f.law === "lawful" && r.il !== 0) return false;
  if (f.law === "illegal" && r.il !== 1) return false;
  if ((f.paid || f.pay > 0) && !statesPay(r)) return false;
  if (f.pay > 0 && Math.max(r.rw ?? 0, r.rwm ?? 0) < f.pay) return false;
  if (f.norep && needsStanding(d, r)) return false;
  for (const h of f.has) {
    if (h === "bp" && !r.bp?.length) return false;
    if (h === "item" && !r.it?.length) return false;
    if (h === "rep" && !givesRep(r)) return false;
  }
  if (f.bp && !f.bp.split(",").some((b) => ix.bpIds[i]?.includes(b))) return false;
  return matches(missionSearchText(d, r), ws);
}

/** row indices passing the filter, in file order */
export function filterMissions(ix: MissionIndex, f: MissionFilter): number[] {
  const ws = words(f.q);
  const out: number[] = [];
  for (let i = 0; i < ix.d.rows.length; i++) if (missionMatches(ix, i, f, ws)) out.push(i);
  return out;
}

// ---------------------------------------------------------------- blueprints: decode

export const KINDS: { id: BlueprintKind; label: string }[] = [
  { id: "ship-component", label: "Ship component" },
  { id: "ship-weapon", label: "Ship weapon" },
  { id: "fps-weapon", label: "FPS weapon" },
  { id: "armor", label: "Armor" },
  { id: "fps-ammo", label: "FPS ammo" },
  { id: "mission-item", label: "Mission item" },
  { id: "other", label: "Other" },
];
export const kindLabel = (k: string): string => KINDS.find((x) => x.id === k)?.label ?? k;

export const ALT_SOURCES: { bit: number; label: string }[] = [
  { bit: 1, label: "Loot" }, { bit: 2, label: "Worn by NPCs" }, { bit: 4, label: "Wikelo trade" }, { bit: 8, label: "Contract item reward" },
];
export const altSources = (mask: number | undefined): string[] => ALT_SOURCES.filter((a) => ((mask ?? 0) & a.bit) !== 0).map((a) => a.label);

const qtyText = (d: BlueprintsData, mat: number, qty: number) =>
  d.mats[mat]?.[1] === 1 ? `x${qty}` : `${qty} SCU`;

/** "Iron 1.2 SCU · Corundum 1.9 SCU · Glacosite x170" */
export function recipeText(d: BlueprintsData, r: BlueprintRow): string {
  return (r.r ?? []).map(([, m, q]) => `${d.mats[m]?.[0] ?? "?"} ${qtyText(d, m, q)}`).join(" · ");
}

/** 780 -> "13 min", 90 -> "1 min 30 s", 4000 -> "1 h 6 min 40 s" */
export function craftTime(seconds: number | undefined): string {
  if (seconds == null) return "";
  const s = Math.round(seconds), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return [h ? `${h} h` : "", m ? `${m} min` : "", x || (!h && !m) ? `${x} s` : ""].filter(Boolean).join(" ");
}

export const blueprintSearchText = (d: BlueprintsData, r: BlueprintRow): string =>
  [r.n, r.k, ...(r.r ?? []).map(([, m]) => d.mats[m]?.[0] ?? "")].join(" ");

// ---------------------------------------------------------------- blueprints: index (joins)

export interface BlueprintSource { mission: number; pool: number; award: Award; /** unreleased contract */ dev: boolean }
export interface BlueprintIndex {
  d: BlueprintsData;
  /** blueprint id -> row index */
  byId: Map<string, number>;
  /** mission id -> missions[] index */
  missionById: Map<string, number>;
  /** per row: contracts that can award it, released first, then surest, then title */
  sources: BlueprintSource[][];
  /** per row: the released contracts' sources only (what counts, filters and the award tag read) */
  live: BlueprintSource[][];
  /** per missions[] entry: distinct row indices its pools hold */
  missionRows: number[][];
  /** per row: givers (BlueprintsData.givers indices) of its released sources */
  givers: number[][];
}

export function indexBlueprints(d: BlueprintsData): BlueprintIndex {
  const rows = Array.isArray(d.rows) ? d.rows : [];
  const missions = Array.isArray(d.missions) ? d.missions : [];
  const byId = new Map(rows.map((r, i) => [r.id, i] as [string, number]));
  const missionById = new Map(missions.map((m, i) => [m.id, i] as [string, number]));
  const sources: BlueprintSource[][] = rows.map(() => []);
  const missionRows = missions.map((m, mi) => {
    const held = new Set<number>();
    for (const x of m.p) {
      const pool = d.pools[x[0]];
      if (!pool) continue;
      for (const [ri, w] of pool.b) {
        held.add(ri);
        sources[ri]?.push({ mission: mi, pool: x[0], award: award(x[1], w, pool.w, pool.b.length, x.length > 2 ? 1 : 0), dev: !!m.nr });
      }
    }
    return [...held];
  });
  const title = (i: number) => missions[i]?.t ?? missions[i]?.k ?? "";
  for (const s of sources) s.sort((a, b) => Number(a.dev) - Number(b.dev) || awardRank(a.award) - awardRank(b.award) || awardOdds(b.award) - awardOdds(a.award) || title(a.mission).localeCompare(title(b.mission)));
  const live = sources.map((s) => s.filter((x) => !x.dev));
  const givers = live.map((s) => [...new Set(s.map((x) => missions[x.mission]?.g).filter((g): g is number => g !== undefined))]);
  return { d, byId, missionById, sources, live, missionRows, givers };
}

/** the surest award a row has from any released contract, null when none */
export const bestAward = (ix: BlueprintIndex, i: number): Award | null => ix.live[i]?.[0]?.award ?? null;

// ---------------------------------------------------------------- blueprints: filter

export interface BlueprintFilter {
  q: string;
  /** any of; empty = all */
  kind: BlueprintKind[];
  /** type label */
  type: string;
  /** any of */
  size: number[];
  /** maker code */
  mfr: string;
  /** material name */
  mat: string;
  /** mission = some released contract awards it, none = no released contract does */
  from: "" | "mission" | "none";
  /** giver name: blueprints its contracts award */
  giver: string;
  own: "" | "owned" | "missing";
  /** mission id: blueprints that contract's pools hold */
  m: string;
}

export const BLUEPRINT_FILTER: BlueprintFilter = { q: "", kind: [], type: "", size: [], mfr: "", mat: "", from: "", giver: "", own: "", m: "" };

export function blueprintMatches(ix: BlueprintIndex, i: number, f: BlueprintFilter, owned: ReadonlySet<string>, ws: string[] = words(f.q)): boolean {
  const d = ix.d, r = d.rows[i];
  if (!r) return false;
  if (f.kind.length && !f.kind.includes(r.kd)) return false;
  if (f.type && (r.ty === undefined || d.types[r.ty] !== f.type)) return false;
  if (f.size.length && (r.sz === undefined || !f.size.includes(r.sz))) return false;
  if (f.mfr && (r.mf === undefined || d.makers[r.mf]?.[0] !== f.mfr)) return false;
  if (f.mat && !(r.r ?? []).some(([, m]) => d.mats[m]?.[0] === f.mat)) return false;
  const src = ix.live[i] ?? [];
  if (f.from === "mission" && !src.length) return false;
  if (f.from === "none" && src.length) return false;
  if (f.giver) {
    const g = d.givers.indexOf(f.giver);
    if (g < 0 || !ix.givers[i]?.includes(g)) return false;
  }
  if (f.own === "owned" && !owned.has(r.id)) return false;
  if (f.own === "missing" && owned.has(r.id)) return false;
  if (f.m) {
    const mi = ix.missionById.get(f.m);
    if (mi === undefined || !ix.missionRows[mi]?.includes(i)) return false;
  }
  return matches(blueprintSearchText(d, r), ws);
}

export function filterBlueprints(ix: BlueprintIndex, f: BlueprintFilter, owned: ReadonlySet<string> = new Set()): number[] {
  const ws = words(f.q);
  const out: number[] = [];
  for (let i = 0; i < ix.d.rows.length; i++) if (blueprintMatches(ix, i, f, owned, ws)) out.push(i);
  return out;
}

// ---------------------------------------------------------------- sort, page

export type SortDir = "asc" | "desc";
type SortVal = string | number | null | undefined;

/** stable sort by a key; empty values (null, undefined, "", NaN) last in both directions */
export function sortBy<T>(rows: readonly T[], key: (r: T) => SortVal, dir: SortDir = "asc"): T[] {
  const sign = dir === "desc" ? -1 : 1;
  const empty = (v: SortVal) => v == null || v === "" || (typeof v === "number" && Number.isNaN(v));
  return rows
    .map((r, i) => ({ r, i, v: key(r) }))
    .sort((a, b) => {
      const ea = empty(a.v), eb = empty(b.v);
      if (ea || eb) return ea === eb ? a.i - b.i : ea ? 1 : -1;
      const c = typeof a.v === "number" && typeof b.v === "number" ? a.v - b.v : String(a.v).localeCompare(String(b.v), undefined, { numeric: true, sensitivity: "base" });
      return c ? c * sign : a.i - b.i;
    })
    .map((x) => x.r);
}

/** first `limit` rows and whether more are left */
export function pageOf<T>(rows: readonly T[], limit: number): { rows: T[]; more: number } {
  const n = Math.max(0, Math.floor(limit));
  return { rows: rows.slice(0, n), more: Math.max(0, rows.length - n) };
}

// ---------------------------------------------------------------- crafted quality

/** the value of a quality curve at one quality: linear inside the range holding it; null outside every range */
export function curveAt(c: QualityCurve | undefined, quality: number): number | null {
  for (const [from, to, a, b] of Array.isArray(c?.[1]) ? c[1] : []) {
    if (quality >= from && quality <= to) return to > from ? a + ((b - a) * (quality - from)) / (to - from) : a;
  }
  return null;
}

/** "×0.85" / "-15 %" for a factor, "+2" for an additive value */
export function curveValueText(kind: 0 | 1, v: number | null): string {
  if (v === null) return "–";
  if (kind === 1) return `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(Number(v.toFixed(2)))}`;
  const p = Number(((v - 1) * 100).toFixed(1));
  return `${p > 0 ? "+" : p < 0 ? "−" : "±"}${Math.abs(p)} %`;
}

/** a curve as its tiers: steps ("Q0–249 −2 · Q250–499 −1") or slopes ("Q0 −15 % → Q1000 +15 %") */
export function curveTiers(c: QualityCurve): string {
  const [kind, ranges] = c;
  const flat = ranges.every(([, , a, b]) => a === b);
  if (flat) return ranges.map(([from, to, a]) => `Q${from}–${to} ${curveValueText(kind, a)}`).join(" · ");
  const pts: string[] = [];
  ranges.forEach(([from, to, a, b], i) => {
    const prev = ranges[i - 1];
    // a range that starts where the last one ended, at the same value, continues the line
    if (!prev || prev[3] !== a || from - prev[1] > 1) pts.push(`Q${from} ${curveValueText(kind, a)}`);
    pts.push(`Q${to} ${curveValueText(kind, b)}`);
  });
  return pts.join(" → ");
}

export interface CraftStat {
  /** recipe row */
  row: number; slot: string; mat: string; prop: string; name: string; curve: QualityCurve;
}
/** what the quality of each recipe material changes on the crafted item, in recipe order */
export function craftStats(d: BlueprintsData, r: BlueprintRow): CraftStat[] {
  const out: CraftStat[] = [];
  for (const [row, pi, ci] of Array.isArray(r.q) ? r.q : []) {
    const rec = r.r[row], prop = d.props?.[pi], curve = d.curves?.[ci];
    if (!rec || !prop || !curve) continue;
    out.push({ row, slot: d.slots[rec[0]] ?? "", mat: d.mats[rec[1]]?.[0] ?? "", prop: prop[0], name: prop[1], curve });
  }
  return out;
}

export interface CraftTotal { prop: string; name: string; kind: 0 | 1; value: number | null; slots: number }
/** every stat at one quality per recipe row (`qOf(row)`), slots on the same stat combined: factors multiplied,
 *  additive values summed (the page's reading: the files do not say how slots combine) */
export function craftTotals(stats: readonly CraftStat[], qOf: (row: number) => number): CraftTotal[] {
  const by = new Map<string, CraftTotal>();
  for (const s of stats) {
    const kind = s.curve[0], v = curveAt(s.curve, qOf(s.row)), key = `${s.prop}|${kind}`;
    const t = by.get(key);
    if (!t) by.set(key, { prop: s.prop, name: s.name, kind, value: v, slots: 1 });
    else { t.slots++; t.value = t.value === null || v === null ? null : kind === 1 ? t.value + v : t.value * v; }
  }
  return [...by.values()];
}

// ---------------------------------------------------------------- game versions
// Two sources, one feature:
// - ADDED IN: the first-seen index of sc-gamedata-dumps (file `seen`, row `fs` / `pt`; addedOf above). The only place
//   the pages say when a record was added: the Added column, the "Added in" filter, the "New in this build" chip and
//   Compare's Added list all read it.
// - CHANGES and REMOVED: the snapshot history (scripts/version_history.py): file `versions` (its own build table: the
//   builds sc-gamedata has snapshots of, not every patch), row `vc` (builds where it changed, as one-letter codes over
//   a normalised set of fields) and `removed`. Each kind of record (contracts, broker entries, blueprints) is in its own
//   set of snapshots (`has`): between two snapshots of its kind nothing is known about a record, so a change is only
//   placed between two snapshots of its kind, and Compare leaves a kind's changes out when From or To has none of it.
// The two tables hold build strings of the same form ("5.0.205.33738"): they are compared by version (cmpBuild),
// never by index.

/** the snapshot build table of a baked file */
export interface Versions {
  /** builds, oldest first (numeric order); rows' vc and removed entries index into it */
  builds: string[];
  /** per source (missions: c / l / b, blueprints: bp): the first build holding that kind of record */
  first: Record<string, number>;
  /** per source: the builds with a snapshot of that kind of record (absent in older files: every build from `first`) */
  has?: Record<string, number[]>;
  /** builds whose changes were not looked for (baked without snapshots: carried over) */
  unchecked?: number[];
  /** the build of this file */
  last: number;
  /** the LIVE / PTU build of the files when the file was baked */
  live?: string | null;
  ptu?: string | null;
  /** read from the snapshots, or carried over from the previous bake (no snapshots there: no new changes found) */
  from?: "snapshots" | "carried";
}
/** a record an earlier snapshot holds and a later one does not: [id, name as its files gave it, first snapshot holding
 *  it, last seen, gone in, source, back in]. No `back`: this build lacks it too (not a row). With `back`: a gap, missing
 *  from the snapshots of its kind from `gone` up to `back`, where it is in the files again (a row). */
export type RemovedEntry = [id: string, name: string, first: number, last: number, gone: number, src?: string, back?: number];
/** [build index, change codes] */
export type VersionChange = [build: number, codes: string];
/** what a row carries for its game versions: fs / pt from the first-seen index, vc from the snapshots */
export interface Versioned { id: string; s?: string; fs?: number; pt?: 1; vc?: VersionChange[] }

/** change codes -> words (missions file: contracts, legacy contracts and broker entries share them) */
export const MISSION_CHANGES: Record<string, string> = {
  T: "title", Y: "type", W: "reward", P: "reputation reward", S: "standing needed", L: "legality", N: "release state",
  C: "time to complete", G: "giver", B: "blueprint rewards",
};
export const BLUEPRINT_CHANGES: Record<string, string> = { M: "materials", A: "amounts", Q: "minimum quality", T: "craft time", P: "crafted item", R: "reward pools" };
/** what a source's snapshots are called ("no contracts snapshot at …") */
export const SOURCE_NOUN: Record<string, string> = { c: "contracts", l: "contracts", b: "broker entries", bp: "blueprints" };

const isInt = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x);

/** a build string as numbers, for ordering ("4.10.201.48085" < "5.0.202.46035"); not a number part reads 0 */
export const vkey = (b: string): number[] => (b || "0").split(/[.-]/).map((x) => (/^\d+$/.test(x) ? Number(x) : 0));
/** order of two build strings: < 0 when a is older */
export function cmpBuild(a: string, b: string): number {
  const x = vkey(a), y = vkey(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d; }
  return 0;
}

/** the file's snapshot build table when it has a usable one, else null (a file baked before the history) */
export function versionsOf(d: { versions?: unknown }): Versions | null {
  const v = d.versions as Versions | undefined;
  if (!isObj(v) || !Array.isArray(v.builds) || !v.builds.length || !v.builds.every((b) => typeof b === "string")) return null;
  if (!isInt(v.last) || v.last < 0 || v.last >= v.builds.length || !isObj(v.first)) return null;
  return v;
}

/** removed entries that resolve against the build table */
export function removedOf(d: { removed?: unknown }, v: Versions | null): RemovedEntry[] {
  if (!v || !Array.isArray(d.removed)) return [];
  const ok = (i: unknown) => isInt(i) && i >= 0 && i < v.builds.length;
  return (d.removed as unknown[]).filter((r): r is RemovedEntry => Array.isArray(r) && typeof r[0] === "string" && typeof r[1] === "string" && ok(r[2]) && ok(r[3]) && ok(r[4])
    && (r[5] === undefined || typeof r[5] === "string") && (r[6] === undefined || ok(r[6])));
}

/** the builds with a snapshot of a source, oldest first: `has` when the file has it, else every build from `first` */
export function snapsOf(v: Versions | null, src: string): number[] {
  if (!v) return [];
  const h = v.has?.[src];
  if (Array.isArray(h) && h.every(isInt)) return h;
  const f = v.first[src];
  return isInt(f) ? v.builds.map((_, i) => i).filter((i) => i >= f) : [];
}

/** a source has a snapshot at build index b */
export const hasSnap = (v: Versions | null, src: string, b: number): boolean => snapsOf(v, src).includes(b);

/** the sources of `srcs` (as nouns, deduplicated) that have no snapshot at build index b */
export function nounsWithout(v: Versions | null, srcs: readonly string[], b: number): string[] {
  return [...new Set(srcs.filter((s) => !hasSnap(v, s, b)).map((s) => SOURCE_NOUN[s] ?? s))];
}

/** builds in (lo, hi] whose changes were not looked for (a bake without snapshots) */
export function uncheckedIn(v: Versions | null, lo: number, hi: number): number[] {
  return v && Array.isArray(v.unchecked) ? v.unchecked.filter((i) => isInt(i) && i > lo && i <= hi) : [];
}

/** a row's gaps: the removed entries with a back-in build for its id */
export const gapsOf = (removed: readonly RemovedEntry[], id: string): RemovedEntry[] => removed.filter((x) => x[0] === id && x[6] !== undefined);

/** the build index a build string has in the table, -1 when it has none */
export const buildIndex = (v: Versions | null, build: string): number => (v ? v.builds.indexOf(build) : -1);

/** change codes -> words, unknown codes as they are */
export const changeWords = (codes: string, names: Record<string, string>): string[] => [...codes].map((c) => names[c] ?? c);

/** a row's changes, oldest first: build and what changed */
export function changesOf(v: Versions | null, r: Versioned, names: Record<string, string>): { build: number; label: string; what: string[] }[] {
  if (!v || !Array.isArray(r.vc)) return [];
  return r.vc.filter((x) => Array.isArray(x) && isInt(x[0]) && x[0] >= 0 && x[0] < v.builds.length && typeof x[1] === "string")
    .map(([b, c]) => ({ build: b, label: v.builds[b], what: changeWords(c, names) }));
}

/** "Changed in 5.0.203.55743 (reputation reward, standing needed), 5.0.205.26720 (release state)"; null when none */
export function changedText(v: Versions | null, r: Versioned, names: Record<string, string>): string | null {
  const ch = changesOf(v, r, names);
  return ch.length ? `Changed in ${ch.map((c) => `${c.label} (${c.what.join(", ")})`).join(", ")}` : null;
}

/** the first-seen index says the row was first seen in `build`, the build of the file (not the index's oldest build,
 *  where "first seen" means "at or before") */
export function isNewIn(seen: SeenInfo | undefined, build: string, r: { fs?: number; pt?: 1 }): boolean {
  const a = addedOf(seen, r);
  return !!a && a.version !== null && a.build === build;
}

/** changed in the build of the file (the snapshot history) */
export const isChangedIn = (v: Versions | null, r: Versioned): boolean => !!v && (r.vc ?? []).some((x) => x[0] === v.last);

/** a row's tag: "new" (the first-seen index: first seen in the build of the file) / "changed" (the snapshots: changed
 *  in it) / null; new wins */
export function rowVersion(seen: SeenInfo | undefined, build: string, v: Versions | null, r: Versioned): "new" | "changed" | null {
  return isNewIn(seen, build, r) ? "new" : isChangedIn(v, r) ? "changed" : null;
}

/** game-version filter: new = first seen in the file's build (the first-seen index); changed = changed in vb (the
 *  snapshots). "Added in" is its own filter (`added`, a game version: addedVersions). */
export type VersionMode = "" | "new" | "changed";
export const VERSION_MODES: VersionMode[] = ["new", "changed"];
export interface VersionFilter { ver: VersionMode; vb: string }
/** what the filter reads from the file */
export interface VersionFile { seen?: SeenInfo; build: string; v: Versions | null }

/** does a row pass the game-version filter. No source for the mode (no index / no history, or a build the table
 *  lacks): nothing passes a set filter. */
export function versionMatches(file: VersionFile, r: Versioned, f: VersionFilter): boolean {
  if (!f.ver) return true;
  if (f.ver === "new") return isNewIn(file.seen, file.build, r);
  const b = buildIndex(file.v, f.vb);
  return b >= 0 && (r.vc ?? []).some((x) => x[0] === b);
}

/** "New in 5.0.205.33738" / "Changed in X" */
export function versionFilterText(build: string, f: VersionFilter): string {
  return f.ver === "new" ? `New in ${build || "this build"}` : `Changed in ${f.vb}`;
}

export interface VersionDiff {
  /** rows the first-seen index has first seen after `from`, up to `to` (never a row of the index's oldest build) */
  added: number[];
  /** rows that existed at `from` and changed after it, up to `to` (snapshots), with the codes merged over the builds */
  changed: { row: number; codes: string }[];
  /** records that existed at `from` and were gone by `to` (snapshots) */
  removed: RemovedEntry[];
  /** rows missing from some snapshot up to `from` and back by `to`: [row, its gap entry]. Not "added": Added is the
   *  first-seen index's answer only */
  back: { row: number; gap: RemovedEntry }[];
  /** rows (that `keep` lets through, not in `added`) of a kind with no snapshot at `from` or at `to`, by source: their
   *  changes are not known for this range */
  left: Record<string, number>;
}

/** what changed between two builds of the snapshot table (from < to; swapped when given the other way). Added comes
 *  from the first-seen index (`seen`, each row's `fs`) only, compared with the two builds by version; changed, removed
 *  and gaps (back) from the snapshots. `keep` limits the rows (the page's other filters); `keepGone` limits removed records (not
 *  rows: the page matches their name only). */
export function versionDiff(v: Versions | null, seen: SeenInfo | undefined, rows: readonly Versioned[], removed: readonly RemovedEntry[], from: number, to: number,
  keep: (i: number) => boolean = () => true, keepGone: (x: RemovedEntry) => boolean = () => true): VersionDiff {
  const out: VersionDiff = { added: [], changed: [], removed: [], back: [], left: {} };
  if (!v || from === to || !isInt(from) || !isInt(to) || !v.builds[from] || !v.builds[to]) return out;
  if (from > to) [from, to] = [to, from];
  const lo = from, hi = to, loB = v.builds[lo], hiB = v.builds[hi];
  const both = new Map<string, boolean>();
  const comparable = (src: string) => {
    let b = both.get(src);
    if (b === undefined) both.set(src, (b = hasSnap(v, src, lo) && hasSnap(v, src, hi)));
    return b;
  };
  const list: readonly Versioned[] = Array.isArray(rows) ? rows : [];
  const rowOf = new Map<string, number>();
  list.forEach((r, i) => {
    if (!keep(i)) return;
    rowOf.set(r.id, i);
    const a = addedOf(seen, r);
    if (a && a.version !== null && cmpBuild(a.build, loB) > 0) {
      if (cmpBuild(a.build, hiB) <= 0) out.added.push(i);
      return; // first seen after `to`: not in this range
    }
    const src = r.s ?? "bp";
    if (!comparable(src)) { out.left[src] = (out.left[src] ?? 0) + 1; return; }
    const codes = (r.vc ?? []).filter((x) => x[0] > lo && x[0] <= hi).map((x) => x[1]).join("");
    if (codes) out.changed.push({ row: i, codes: [...new Set(codes)].join("") });
  });
  for (const x of Array.isArray(removed) ? removed : []) {
    const [id, , first, , gone, src, back] = x;
    if (src !== undefined && !comparable(src)) continue; // an older entry without a source: as before (no per-kind check)
    if (back !== undefined) {
      // a gap: a row. Absent at `from`, in the files at `to` again; or in at `from`, absent at `to`
      const i = rowOf.get(id);
      if (i === undefined) continue;
      if (gone <= lo && back > lo && back <= hi) out.back.push({ row: i, gap: x });
      else if (first <= lo && gone > lo && gone <= hi && back > hi && keepGone(x)) out.removed.push(x);
      continue;
    }
    // a record first seen after `from` and gone after `to` is not listed: its first build is the snapshots' (or a
    // carried guess), and "added in" is the first-seen index's answer only
    if (keepGone(x) && first <= lo && gone > lo && gone <= hi) out.removed.push(x);
  }
  return out;
}

// ---------------------------------------------------------------- game versions: page state

/** a build as the URL may carry it ("5.0.205.33738"); anything else is dropped */
export const BUILD_RE = /^\d{1,4}(?:\.\d{1,8}){1,4}$/;
export const buildParam = (v: unknown): string | undefined => (typeof v === "string" && BUILD_RE.test(v) ? v : undefined);
export const versionModeParam = (v: unknown): VersionMode | undefined =>
  v === "" ? "" : VERSION_MODES.includes(v as VersionMode) ? (v as VersionMode) : undefined;

/** the version parts of a page state */
export interface VersionState { ver: VersionMode; vb: string; vfrom: string; vto: string }

/** the patch that drops what this file lacks: a build its snapshot table does not have (a link from another bake),
 *  "changed" with no build left, "new" without a first-seen index (`seen`). {} when nothing is wrong. */
export function fixVersionState(st: VersionState, v: Versions | null, seen: boolean): Partial<VersionState> {
  const has = (b: string) => !!v && v.builds.includes(b);
  const p: Partial<VersionState> = {};
  if (st.vb && !has(st.vb)) p.vb = "";
  if (st.vfrom && !has(st.vfrom)) p.vfrom = "";
  if (st.vto && !has(st.vto)) p.vto = "";
  const vb = p.vb ?? st.vb;
  if (st.ver === "new" ? !seen : st.ver === "changed" && (!v || !vb)) { p.ver = ""; if (st.vb) p.vb = ""; }
  if (st.ver === "new" && st.vb) p.vb = "";
  return p;
}

/** Compare's two builds: `vto` or the file's build, `vfrom` or the build before `to`; null when the table has fewer
 *  than two builds */
export function compareRange(v: Versions | null, vfrom: string, vto: string): { from: number; to: number } | null {
  if (!v || v.builds.length < 2) return null;
  const ti = v.builds.indexOf(vto);
  const to = ti >= 0 ? ti : v.last;
  const fi = v.builds.indexOf(vfrom);
  const from = fi >= 0 ? fi : to > 0 ? to - 1 : 1;
  return { from, to };
}
