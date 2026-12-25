// Missions page, pure part: one decoded view per baked row (public/missions*.json) with its search text, the filters
// with their chip counts, sort fields, variant sets (contracts that differ only by system / variant folded into one
// entry), group-by keys, prerequisite chains with their steps, the ladder (contracts by standing needed) and the card
// rows. Index, odds and cross-links come from ../contracts/data.ts. No DOM, no React: tests/missions_state.test.ts
// runs it in node.
import {
  addedOf, awardRank, factionSlug, hasAce, fold, minRep, missionFactions, missionGiver, missionTitle, missionType, needsStanding, poolAwards,
  repGain, rowVersion, standingLabel, systemMask, systemsOf, versionMatches, versionsOf, words, type Added, type AwardClass, type HasKind, type MissionIndex, type MissionRow,
  type MissionsData, type SortDir, type SystemName, type VersionFile,
} from "../contracts/data.ts";
import { standingNeeded } from "../contracts/extras.ts";
import { readableRecord, readableScope } from "../contracts/names.ts";
import { countBy, groupBy, type ListGroup, type ListItem } from "../ui/listing.ts";
import { sortByKeys, sortKeysFor, type SortValue } from "../ui/sort.ts";
import { dirNum, type GroupKey, type MissionsState, type SortKey } from "./state.ts";

export interface MissionView {
  /** row index in d.rows */
  i: number;
  id: string;
  title: string;
  /** no title in the files: `title` is a readable form of the record name (names.ts readableRecord), shown as derived */
  untitled: boolean;
  /** record name */
  record: string;
  giver: string | null;
  typeKey: string | null;
  type: string | null;
  sys: SystemName[];
  sysMask: number;
  /** own place names */
  places: string[];
  /** 0 lawful, 1 illegal, null not stated */
  law: 0 | 1 | null;
  /** stated payout, its stated maximum, currency when not aUEC */
  pay: number | null;
  payMax: number | null;
  /** the larger of the two when above 0 (what payout sorts and filters on), else null */
  payTop: number | null;
  cur: string | null;
  /** calculated reward: no amount in the files */
  calc: boolean;
  /** sum of positive reputation on success, and one line per entry for the cell title */
  rep: number;
  repTitle: string;
  /** the positive entries one by one, guild entries first: who gets it, in which scope, how much */
  repParts: RepPart[];
  /** the guild it pays reputation with (name without "Guild": "Mercenary") and its URL value; null = none */
  guild: string | null;
  guildKey: string | null;
  /** reputation paid to the guild, and to everyone else (the company); null = none */
  guildRep: number | null;
  ownRep: number | null;
  /** pays both a guild and a company, and the two amounts differ */
  repDiffers: boolean;
  /** when the files first had it (null: broker entry, or not in the first-seen index) */
  added: Added | null;
  /** reputation on success is calculated (no amount in the files) */
  crep: boolean;
  /** lowest reputation a standing rule asks for, and that standing's name */
  minRep: number | null;
  standing: string | null;
  /** a standing above 0 is needed (data.ts needsStanding) */
  needsRep: boolean;
  /** the ladder the standing needed belongs to (faction + scope of that rule) and its name; null when none */
  track: string | null;
  trackLabel: string | null;
  /** faction names and URL slugs the row needs or pays reputation with, reputation paid first */
  factions: string[];
  factionSlugs: string[];
  /** distinct blueprints the pools hold; surest award class among them */
  bps: number;
  best: AwardClass | null;
  items: number;
  /** difficulty for sorting: mean of the four stated digits, else the broker difficulty; null = none stated */
  diff: number | null;
  /** the four difficulty digits as the files give them (DIFFICULTY order), null when none is above 0 */
  df: number[] | null;
  /** time to complete as the files give it (unit not stated) */
  ttc: number | null;
  /** generator respawn time as the files give it (unit not stated); null = none stated (broker entries) */
  respawn: number | null;
  s: MissionRow["s"];
  unreleased: boolean;
  /** prerequisite chain id (-1 = not in a chain) and step in it (0 = first) */
  chain: number;
  step: number;
  /** what must match for two contracts of the same title, giver and type to fold into one variant set: the standing
   *  needed (scale, reputation, name), the reputation paid, the blueprints, items, completion tags needed / barred and
   *  the chain step. So a folded set differs only by system, place, record or payout (the row shows a payout range). */
  vsig: string;
  /** folded search text, space padded: title, record, giver, factions, type, places, systems, blueprints, items */
  hay: string;
  /** first seen in ("new") or changed in ("changed") the build of the file; null otherwise or without a history */
  ver: "new" | "changed" | null;
  /** an ace pilot flies in a hostile group it spawns (false also when the file has no spawn data: MissionsData.spawns) */
  ace: boolean;
}

export const fmtInt = (n: number) => Math.round(n).toLocaleString("en-US");
/** "8,000 aUEC", "8,000 MER" */
export const fmtMoney = (n: number, cur?: string | null) => `${fmtInt(n)} ${cur || "aUEC"}`;
/** a number as the files give it (2 decimals at most), thousands separated */
export const fmtNum = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
/** "12k", "1.2M" for tight cells */
export const fmtShort = (n: number) => (n >= 1e6 ? `${fmtNum(Math.round(n / 1e5) / 10)}M` : n >= 1e4 ? `${fmtNum(Math.round(n / 100) / 10)}k` : fmtInt(n));

export const factionName = (d: MissionsData, f: number) => (f < 0 ? "no faction stated" : d.factions[f]?.[1] ?? d.factions[f]?.[0] ?? `faction ${f}`);
/** a reputation scope as words (names.ts readableScope), leaving out a part that repeats faction `f` */
export const scopeName = (d: MissionsData, sc: number, f = -1) => (d.scopes[sc] !== undefined ? readableScope(d.scopes[sc], f >= 0 ? factionName(d, f) : null) : `scope ${sc}`);

/** a row's title: the files' title, else a readable form of its record name (`untitled`) */
export function viewTitle(d: MissionsData, r: MissionRow): { text: string; untitled: boolean } {
  const t = missionTitle(d, r);
  return t.untitled ? { text: readableRecord(r.k, missionGiver(d, r)), untitled: true } : t;
}

/** distinct item display names (class name when none) */
function itemNames(d: MissionsData, r: MissionRow): string[] {
  return [...new Set((r.it ?? []).map((x) => d.items[x[0]]?.[1] ?? d.items[x[0]]?.[0] ?? ""))].filter(Boolean);
}

/** blueprint names the row's pools hold */
function poolNames(d: MissionsData, r: MissionRow): string[] {
  const s = new Set<string>();
  for (const [p] of r.bp ?? []) for (const b of d.pools[p]?.b ?? []) s.add(b[1]);
  return [...s];
}

/** the standing rule extras.ts standingNeeded reads (own window first, else required / above; lowest reputation) */
function standingRule(d: MissionsData, r: MissionRow): NonNullable<MissionRow["rq"]>[number] | null {
  const rules = r.rq ?? [];
  const own = rules.filter((x) => x[4] === 0 && x[2] >= 0);
  const use = own.length ? own : rules.filter((x) => (x[4] === 1 || x[4] === 3) && x[2] >= 0);
  if (!use.length) return null;
  const rep = (x: (typeof use)[number]) => d.standings[x[2]]?.[1] ?? Infinity;
  return use.reduce((a, x) => (rep(x) < rep(a) ? x : a));
}

function difficulty(r: MissionRow): number | null {
  const df = (r.df ?? []).filter((x) => x > 0);
  if (df.length) return Math.round((df.reduce((a, x) => a + x, 0) / df.length) * 10) / 10;
  return r.dl ?? null;
}

export interface RepPart { name: string; scope: string; amount: number; guild: boolean }
/** the scope the files give guild reputation */
const GUILD_SCOPE = "Guild";
/** a guild's short name: its record after "Guild_", else its name without the word */
const guildShort = (d: MissionsData, f: number) => {
  const rec = d.factions[f]?.[0] ?? "", m = /Guild_([A-Za-z0-9]+)$/.exec(rec);
  return (m ? m[1].replace(/([a-z])([A-Z])/g, "$1 $2") : factionName(d, f).replace(/\bGuild\b/gi, "").trim()) || factionName(d, f);
};
export const guildKeyOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** one row decoded; `chain` gives its chain id and step (buildModel), else -1 / 0 */
export function viewOf(ix: MissionIndex, i: number, chain?: Chains): MissionView {
  const d = ix.d, r = d.rows[i];
  const t = viewTitle(d, r);
  const ty = missionType(d, r);
  const awards = poolAwards(d, r).flatMap((p) => p.awards.map((a) => a.award));
  const best = awards.length ? awards.reduce((a, x) => (awardRank(x) < awardRank(a) ? x : a)).cls : null;
  const pos = (r.rep ?? []).filter((x) => x[2] !== 0);
  const fs = missionFactions(r);
  const factions = fs.map((f) => factionName(d, f));
  const gain = pos.filter((x) => x[2] > 0);
  const isGuild = (x: (typeof gain)[number]) => d.scopes[x[1]] === GUILD_SCOPE;
  const repParts: RepPart[] = [...gain.filter(isGuild), ...gain.filter((x) => !isGuild(x))]
    .map((x) => ({ name: factionName(d, x[0]), scope: scopeName(d, x[1], x[0]), amount: x[2], guild: isGuild(x) }));
  const gFirst = gain.find(isGuild);
  const guild = gFirst ? guildShort(d, gFirst[0]) : null;
  const sum = (g: boolean) => { const l = repParts.filter((p) => p.guild === g); return l.length ? l.reduce((a, p) => a + p.amount, 0) : null; };
  const guildRep = sum(true), ownRep = sum(false);
  const places = (r.pl ?? []).map((p) => d.places[p]?.[0]).filter((x): x is string => !!x);
  const giver = missionGiver(d, r);
  const sys = systemsOf(r.sy);
  const top = Math.max(r.rw ?? 0, r.rwm ?? 0);
  const rule = standingRule(d, r);
  const scope = rule ? scopeName(d, rule[1], rule[0]) : "";
  return {
    i, id: r.id, title: t.text, untitled: t.untitled, record: r.k,
    giver, typeKey: ty?.[0] ?? null, type: ty?.[1] ?? null,
    sys, sysMask: r.sy ?? 0, places,
    law: r.il === 0 || r.il === 1 ? r.il : null,
    pay: r.rw ?? null, payMax: r.rwm && r.rwm > 0 ? r.rwm : null, payTop: top > 0 ? top : null, cur: r.cur ?? null, calc: !!r.calc,
    rep: repGain(r),
    repTitle: [...pos.map(([f, sc, a]) => `${factionName(d, f)} (${scopeName(d, sc, f)}): ${a > 0 ? "+" : ""}${fmtInt(a)}`),
      ...(r.crep ?? []).map(([f, sc]) => `${factionName(d, f)} (${scopeName(d, sc, f)}): calculated, no amount in the files`)].join("\n"),
    crep: !!r.crep?.length,
    added: addedOf(d.seen, r),
    repParts, guild, guildKey: guild ? guildKeyOf(guild) : null, guildRep, ownRep, repDiffers: guildRep !== null && ownRep !== null && guildRep !== ownRep,
    minRep: minRep(d, r), standing: standingNeeded(d, r), needsRep: needsStanding(d, r),
    track: rule ? `${rule[0]}|${rule[1]}` : null,
    trackLabel: rule ? (rule[0] >= 0 ? `${factionName(d, rule[0])}${scope && d.scopes[rule[1]] !== "FactionReputation" ? ` · ${scope}` : ""}` : `${scope} (no faction stated)`) : null,
    factions, factionSlugs: fs.map((f) => factionSlug(d.factions[f]?.[0] ?? "")).filter(Boolean),
    bps: ix.bpIds[i]?.length ?? 0, best,
    items: r.it?.length ?? 0,
    diff: difficulty(r), df: r.df && r.df.some((x) => x > 0) ? [...r.df] : null, ttc: r.ttc ?? null, respawn: r.rs ? r.rs[0] : null,
    s: r.s, unreleased: !!r.nr,
    chain: chain?.id[i] ?? -1, step: chain?.step[i] ?? 0,
    vsig: JSON.stringify([
      rule ? `${rule[0]}|${rule[1]}` : null, minRep(d, r), standingNeeded(d, r), r.rep ?? null, r.crep ?? null,
      [...(ix.bpIds[i] ?? [])].sort(), (r.it ?? []).map((x) => `${x[0]}:${x[1]}:${x[2]}`).sort(), r.pre ?? null, r.ex ?? null,
      chain?.id[i] ?? -1, chain?.step[i] ?? 0, hasAce(r),
    ]),
    hay: ` ${fold([t.text, r.k, giver ?? "", ...factions, ty?.[1] ?? "", ...places, ...sys, ...poolNames(d, r), ...itemNames(d, r)].join(" "))} `,
    ver: rowVersion(d.seen, d.build, versionsOf(d), r),
    ace: hasAce(r),
  };
}

/** what a search matched when the title and giver do not hold every word: the first blueprint, item, place, faction,
 *  type or record name holding a missing word ("via Karna Rifle"); null when title and giver hold them all */
export function matchVia(ix: MissionIndex, v: MissionView, q: string): string | null {
  const ws = words(q);
  if (!ws.length) return null;
  const seen = ` ${fold(`${v.title} ${v.giver ?? ""}`)} `;
  const miss = ws.filter((w) => !seen.includes(w));
  if (!miss.length) return null;
  const d = ix.d, r = d.rows[v.i];
  if (!r) return null;
  for (const name of [...poolNames(d, r), ...itemNames(d, r), ...v.places, ...v.factions, v.type ?? "", ...v.sys, v.record]) {
    if (name && miss.some((w) => ` ${fold(name)} `.includes(w))) return name;
  }
  return null;
}

// ---------------------------------------------------------------- chains

export interface Chains {
  /** per row: chain id, -1 when the row is in no chain (needs nothing, unlocks nothing, no broker chain) */
  id: Int32Array;
  /** per row: step in its chain, 0 = needs nothing in the chain (the longest path of prerequisites before it) */
  step: Int32Array;
  /** per chain id: its rows and the first step's title (the chain's name) */
  list: { id: number; rows: number[]; label: string }[];
}

/** prerequisite chains: rows linked by completion tags (needs / unlocks) and broker chains (requires, associated)
 *  form one chain; a step is the longest run of prerequisites before a row (cycles stop counting) */
export function buildChains(ix: MissionIndex): Chains {
  const d = ix.d, n = Array.isArray(d.rows) ? d.rows.length : 0;
  const p = new Int32Array(n).map((_, i) => i);
  const find = (x: number): number => { while (p[x] !== x) { p[x] = p[p[x]]; x = p[x]; } return x; };
  const join = (a: number, b: number) => { if (a < 0 || b < 0 || a >= n || b >= n) return; a = find(a); b = find(b); if (a !== b) p[a] = b; };
  // edges prerequisite -> row (for steps)
  const into: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    const r = d.rows[i];
    const pre = new Set<number>();
    for (const gs of ix.needs[i] ?? []) for (const g of gs) pre.add(g);
    for (const g of r.ch ?? []) pre.add(g);
    pre.delete(i);
    for (const g of pre) { if (g >= 0 && g < n) { into[i].push(g); join(i, g); } }
    for (const g of r.as ?? []) join(i, g);
  }
  // steps: Kahn over the edges, longest path; rows on a cycle keep the step reached before it
  const out: number[][] = Array.from({ length: n }, () => []);
  const indeg = new Int32Array(n);
  for (let i = 0; i < n; i++) for (const g of into[i]) { out[g].push(i); indeg[i]++; }
  const step = new Int32Array(n);
  const queue: number[] = [];
  for (let i = 0; i < n; i++) if (!indeg[i]) queue.push(i);
  for (let k = 0; k < queue.length; k++) {
    const g = queue[k];
    for (const i of out[g]) { if (step[g] + 1 > step[i]) step[i] = step[g] + 1; if (--indeg[i] === 0) queue.push(i); }
  }
  // chains: components with more than one row
  const members = new Map<number, number[]>();
  for (let i = 0; i < n; i++) { const c = find(i); const l = members.get(c); if (l) l.push(i); else members.set(c, [i]); }
  const id = new Int32Array(n).fill(-1);
  const list: Chains["list"] = [];
  for (const rows of members.values()) {
    if (rows.length < 2) continue;
    const cid = list.length;
    for (const i of rows) id[i] = cid;
    // the chain's name: a first-step row, titled and released if one is, the one unlocking most
    const firsts = rows.filter((i) => step[i] === 0);
    const score = (i: number) => (d.rows[i].t !== undefined ? 4 : 0) + (d.rows[i].nr ? 0 : 2) + (d.rows[i].s !== "b" ? 1 : 0);
    const head = (firsts.length ? firsts : rows).reduce((a, i) => (score(i) > score(a) || (score(i) === score(a) && (out[i].length > out[a].length)) ? i : a));
    list.push({ id: cid, rows, label: viewTitle(d, d.rows[head]).text });
  }
  return { id, step, list };
}

export interface Model { views: MissionView[]; chains: Chains }

/** one view per row, in file order (views[i] is row i), with the chains */
export function buildModel(ix: MissionIndex): Model {
  const chains = buildChains(ix);
  const rows = Array.isArray(ix.d.rows) ? ix.d.rows : [];
  return { views: rows.map((_, i) => viewOf(ix, i, chains)), chains };
}

/** views alone (tests, callers that need no chains) */
export const buildRows = (ix: MissionIndex): MissionView[] => buildModel(ix).views;

// ---------------------------------------------------------------- filters and chip counts

export type RewardKey = HasKind | "pay";
export const REWARDS: { id: RewardKey; label: string; help: string }[] = [
  { id: "bp", label: "Blueprints", help: "Awards at least one blueprint pool" },
  { id: "item", label: "Items", help: "Awards at least one item" },
  { id: "rep", label: "Reputation", help: "Gives reputation on success" },
  { id: "pay", label: "States a payout", help: "The files state an amount (most contracts use a calculated reward with no amount)" },
];

export function rewardsOf(v: MissionView): RewardKey[] {
  const out: RewardKey[] = [];
  if (v.bps > 0) out.push("bp");
  if (v.items > 0) out.push("item");
  if (v.rep > 0 || v.crep) out.push("rep");
  if (v.payTop !== null) out.push("pay");
  return out;
}

export type ViewFilter = Pick<MissionsState, "q" | "giver" | "faction" | "guild" | "added" | "type" | "sys" | "law" | "pay" | "paid" | "norep" | "maxrep" | "has" | "src" | "dev" | "bp">
  & Partial<Pick<MissionsState, "ver" | "vb" | "ace">>;

/** what the game-version filter reads from a file: its first-seen index, its build, its snapshot table */
export const versionFile = (d: MissionsData): VersionFile => ({ seen: d.seen, build: d.build, v: versionsOf(d) });

const passType = (v: MissionView, f: ViewFilter) => !f.type.length || (v.typeKey !== null && f.type.includes(v.typeKey));
const passSys = (v: MissionView, m: number) => !m || (v.sysMask & m) !== 0;
const passLaw = (v: MissionView, f: ViewFilter) => !f.law || (f.law === "lawful" ? v.law === 0 : v.law === 1);
const passAce = (v: MissionView, f: ViewFilter) => !f.ace || v.ace;
const passRew = (v: MissionView, f: ViewFilter) => {
  const has = rewardsOf(v);
  return f.has.every((h) => has.includes(h)) && (!f.paid || v.payTop !== null);
};

/** search, More filters and the blueprint link: everything but the chips */
function passBase(ix: MissionIndex, v: MissionView, f: ViewFilter, ws: string[]): boolean {
  if (f.src === "c" ? v.s === "b" : f.src === "b" ? v.s !== "b" : false) return false;
  if (!f.dev && v.unreleased) return false;
  if (f.giver && v.giver !== f.giver) return false;
  if (f.faction && !v.factionSlugs.includes(factionSlug(f.faction))) return false;
  if (f.guild && v.guildKey !== f.guild) return false;
  if (f.added && v.added?.version !== f.added) return false;
  if (f.pay > 0 && (v.payTop ?? 0) < f.pay) return false;
  if (f.norep && v.needsRep) return false;
  if (f.maxrep > 0 && v.minRep !== null && v.minRep > f.maxrep) return false;
  if (f.bp && !f.bp.split(",").some((b) => ix.bpIds[v.i]?.includes(b))) return false;
  for (const w of ws) if (!v.hay.includes(w)) return false;
  return true;
}

export interface Filtered {
  /** rows passing every filter, in file order */
  rows: MissionView[];
  /** chip counts: what each chip gives with the other chip groups applied (rewards: added to the picked ones; ver: the
   *  "New in this build" chip, with every other filter applied) */
  counts: { type: Map<string, number>; sys: Map<string, number>; law: Map<string, number>; rew: Map<string, number>; ver: Map<string, number>;
    /** the "Ace pilots" chip, with every other filter applied */
    ace: number };
}

export function filterViews(ix: MissionIndex, views: readonly MissionView[], f: ViewFilter): Filtered {
  const ws = words(f.q);
  const m = systemMask(f.sys);
  const base = (Array.isArray(views) ? views : []).filter((v) => passBase(ix, v, f, ws));
  const vfile = versionFile(ix.d), vf = { ver: f.ver ?? "", vb: f.vb ?? "" };
  const T = (v: MissionView) => passType(v, f), S = (v: MissionView) => passSys(v, m), L = (v: MissionView) => passLaw(v, f), R = (v: MissionView) => passRew(v, f);
  const V = (v: MissionView) => !vf.ver || versionMatches(vfile, ix.d.rows[v.i], vf);
  const A = (v: MissionView) => passAce(v, f);
  const all = base.filter((v) => T(v) && S(v) && L(v) && R(v) && V(v));
  const rows = all.filter(A);
  const notA = (p: (v: MissionView) => boolean) => (v: MissionView) => p(v) && A(v);
  return {
    rows,
    counts: {
      type: countBy(base.filter(notA((v) => S(v) && L(v) && R(v) && V(v))), (v) => v.typeKey),
      sys: countBy(base.filter(notA((v) => T(v) && L(v) && R(v) && V(v))), (v) => v.sys),
      law: countBy(base.filter(notA((v) => T(v) && S(v) && R(v) && V(v))), (v) => (v.law === 0 ? "lawful" : v.law === 1 ? "illegal" : null)),
      rew: countBy(rows, rewardsOf),
      ver: countBy(base.filter(notA((v) => T(v) && S(v) && L(v) && R(v))), (v) => (v.ver === "new" ? "new" : null)),
      ace: all.filter((v) => v.ace).length,
    },
  };
}

/** givers, factions (URL slug) and types with their row counts, labels sorted. Counted over the rows the source /
 *  unreleased settings let through (`scope`), so a count is what picking the option can show; values with no such row
 *  are left out. */
export interface Facet { value: string; label: string; n: number }
/** the game versions the listed views were added in, newest first (the More filters "Added in" select) */
export function addedFacets(views: readonly MissionView[], scope: { src: MissionsState["src"]; dev: boolean } = { src: "all", dev: true }): Facet[] {
  const m = new Map<string, { n: number; order: number }>();
  for (const v of views) {
    if (!v.added?.version || (!scope.dev && v.unreleased) || (scope.src === "b" ? v.s !== "b" : scope.src === "c" ? v.s === "b" : false)) continue;
    const e = m.get(v.added.version) ?? { n: 0, order: 0 };
    e.n++; e.order = Math.max(e.order, v.added.order); m.set(v.added.version, e);
  }
  return [...m].sort((a, b) => b[1].order - a[1].order).map(([value, e]) => ({ value, label: value, n: e.n }));
}

/** the guilds the listed views pay reputation with, by name, each with its count (the More filters Guild select) */
export function guildFacets(views: readonly MissionView[], scope: { src: MissionsState["src"]; dev: boolean } = { src: "all", dev: true }): Facet[] {
  const m = new Map<string, Facet>();
  for (const v of views) {
    if (!v.guild || !v.guildKey || (!scope.dev && v.unreleased) || (scope.src === "b" ? v.s !== "b" : scope.src === "c" ? v.s === "b" : false)) continue;
    const f = m.get(v.guildKey) ?? { value: v.guildKey, label: v.guild, n: 0 };
    f.n++; m.set(v.guildKey, f);
  }
  return [...m.values()].sort((a, b) => a.label.localeCompare(b.label));
}

export function facets(d: MissionsData, scope: { src: MissionsState["src"]; dev: boolean } = { src: "all", dev: true }): { givers: Facet[]; factions: Facet[]; types: Facet[] } {
  const rows = (Array.isArray(d.rows) ? d.rows : []).filter((r) =>
    (scope.dev || !r.nr) && (scope.src === "all" || (scope.src === "b" ? r.s === "b" : r.s !== "b")));
  const g = new Map<number, number>(), f = new Map<number, number>(), t = new Map<number, number>();
  const bump = (m: Map<number, number>, k: number | undefined) => { if (k !== undefined) m.set(k, (m.get(k) ?? 0) + 1); };
  for (const r of rows) {
    bump(g, r.g); bump(t, r.ty);
    for (const x of missionFactions(r)) bump(f, x);
  }
  const by = (a: Facet, b: Facet) => a.label.localeCompare(b.label);
  const SRC: Record<string, string> = { contractor: " · name from contractor", record: " · name from record" };
  return {
    givers: [...g].map(([k, n]) => ({ value: d.givers[k], label: d.givers[k], n })).filter((x) => x.value).sort(by),
    factions: [...f].map(([k, n]) => {
      const e = d.factions[k];
      return { value: factionSlug(e?.[0] ?? ""), label: `${e?.[1] ?? e?.[0] ?? k}${SRC[e?.[2] ?? ""] ?? ""}`, n };
    }).filter((x) => x.value).sort(by),
    types: [...t].map(([k, n]) => ({ value: d.types[k]?.[0], label: d.types[k]?.[1] ?? d.types[k]?.[0], n })).filter((x) => x.value).sort(by),
  };
}

/** Type chips in order: the ones with contracts first (most first, then by name), the empty ones after them (by
 *  name; shown dimmed). `shown`: with `all` every chip, else the first `top` chips that have contracts plus any picked
 *  one, so the short row never spends a slot on an empty chip; `hidden` is how many the short row leaves out. */
export function typeChips<T extends { value: string; label: string; n: number }>(opts: readonly T[], picked: readonly string[], top: number, all: boolean): { order: T[]; shown: T[]; hidden: number } {
  const by = (a: T, b: T) => a.label.localeCompare(b.label);
  const order = [...opts.filter((o) => o.n > 0).sort((a, b) => b.n - a.n || by(a, b)), ...opts.filter((o) => !(o.n > 0)).sort(by)];
  const shown = all ? order : order.filter((o, k) => (k < top && o.n > 0) || picked.includes(o.value));
  return { order, shown, hidden: order.length - shown.length };
}

/** the facet list plus the current value when the list lacks it (a link from another build or another source
 *  setting), marked so the user sees which filter emptied the list */
export function withCurrent(list: Facet[], value: string, label = (v: string) => v): Facet[] {
  if (!value || list.some((f) => f.value === value)) return list;
  return [{ value, label: `${label(value)} (not in this view)`, n: 0 }, ...list];
}

/** blueprint id -> name, from the pools (for the "awards: <blueprint>" filter tag) */
export function blueprintNames(d: MissionsData): Map<string, string> {
  const m = new Map<string, string>();
  for (const p of Array.isArray(d.pools) ? d.pools : []) for (const [id, name] of p.b) if (!m.has(id)) m.set(id, name);
  return m;
}

// ---------------------------------------------------------------- sort

export const SORT_FIELDS: Record<SortKey, (v: MissionView) => SortValue> = {
  title: (v) => v.title,
  giver: (v) => v.giver,
  type: (v) => v.type,
  sys: (v) => (v.sysMask ? v.sys.join(" ") : null),
  law: (v) => (v.law === null ? null : v.law ? "illegal" : "lawful"),
  pay: (v) => v.payTop,
  rep: (v) => v.rep || null,
  guildrep: (v) => v.guildRep,
  ownrep: (v) => v.ownRep,
  added: (v) => v.added?.order ?? null,
  standing: (v) => v.minRep,
  bp: (v) => v.bps || null,
  items: (v) => v.items || null,
  diff: (v) => v.diff,
  time: (v) => v.ttc,
  respawn: (v) => v.respawn,
};

/** the sort select (law and items sort only from old links and the table heads) */
export const SORT_OPTIONS: { value: SortKey; label: string; firstDir: 1 | -1 }[] = [
  { value: "title", label: "Contract", firstDir: 1 },
  { value: "giver", label: "Giver", firstDir: 1 },
  { value: "type", label: "Type", firstDir: 1 },
  { value: "sys", label: "System", firstDir: 1 },
  { value: "pay", label: "Payout", firstDir: -1 },
  { value: "rep", label: "Reputation", firstDir: -1 },
  { value: "guildrep", label: "Guild reputation", firstDir: -1 },
  { value: "ownrep", label: "Company reputation", firstDir: -1 },
  { value: "standing", label: "Standing needed", firstDir: 1 },
  { value: "bp", label: "Blueprints", firstDir: -1 },
  { value: "diff", label: "Difficulty", firstDir: 1 },
  { value: "time", label: "Est. time", firstDir: 1 },
  { value: "respawn", label: "Respawn", firstDir: 1 },
  { value: "added", label: "Added in", firstDir: -1 },
];
export const firstDirOf = (k: string): 1 | -1 => SORT_OPTIONS.find((o) => o.value === k)?.firstDir ?? (k === "items" ? -1 : 1);

/** views in display order: by one field (empty values last both ways), ties by title, then giver, then file order */
export function sortViews(views: readonly MissionView[], key: string, dir: SortDir): MissionView[] {
  const k = key in SORT_FIELDS ? key : "giver";
  return sortByKeys(views, sortKeysFor(SORT_FIELDS, { key: k, dir: dirNum(dir) }, ["title", "giver"]));
}

// ---------------------------------------------------------------- variant sets

/** a list entry: one contract, or a set of contracts that differ only by system, place, record or payout (same title,
 *  giver, type, standing needed, reputation, rewards and prerequisites: MissionView.vsig) */
export interface Entry {
  key: string;
  /** the first of the set in the current sort */
  v: MissionView;
  /** every contract of the set, in sort order (one for a plain row) */
  vars: MissionView[];
  /** the set's identity (null for a plain row that cannot fold) */
  vk: string | null;
}

/** what folds: same title, giver, type and everything a row shows as one value (vsig: standing, reputation,
 *  blueprints, items, prerequisites, chain step), and the group key, so a set never spans two groups. Untitled rows
 *  show their record name, which is unique: they never fold. */
export function variantKey(v: MissionView, extra = ""): string | null {
  if (v.untitled) return null;
  return `${v.title}\u0001${v.giver ?? ""}\u0001${v.typeKey ?? ""}\u0001${v.vsig}\u0001${extra}`;
}

/** sorted views -> entries, keeping the sort: a set sits where its first contract sorts */
export function toEntries(sorted: readonly MissionView[], foldVariants: boolean, extra?: (v: MissionView) => string): Entry[] {
  const out: Entry[] = [];
  const at = new Map<string, Entry>();
  for (const v of Array.isArray(sorted) ? sorted : []) {
    const vk = foldVariants ? variantKey(v, extra?.(v) ?? "") : null;
    const e = vk ? at.get(vk) : undefined;
    if (e) { e.vars.push(v); continue; }
    const n: Entry = { key: v.id, v, vars: [v], vk };
    if (vk) at.set(vk, n);
    out.push(n);
  }
  for (const e of out) if (e.vars.length > 1) e.key = `v:${e.vk}`;
  return out;
}

/** systems any contract of the entry is in */
export const entrySys = (e: Entry): SystemName[] => systemsOf(e.vars.reduce((m, v) => m | v.sysMask, 0));

/** stated payout range over the entry (null when none states one) */
export function entryPay(e: Entry): [number, number] | null {
  const ps = e.vars.map((v) => v.payTop).filter((x): x is number => x !== null);
  return ps.length ? [Math.min(...ps), Math.max(...ps)] : null;
}

const CLASS_RANK: Record<AwardClass, number> = { sure: 0, pool: 1, chance: 2, other: 3 };
/** the surest award class over the entry */
export function entryBest(e: Entry): AwardClass | null {
  let best: AwardClass | null = null;
  for (const v of e.vars) if (v.best && (!best || CLASS_RANK[v.best] < CLASS_RANK[best])) best = v.best;
  return best;
}

/** the spread of a number over a set's variants (those that state it): low, high and how many state it; null when
 *  none does */
export function varRange(vars: readonly MissionView[], f: (v: MissionView) => number | null | undefined): { lo: number; hi: number; n: number } | null {
  let lo = Infinity, hi = -Infinity, n = 0;
  for (const v of Array.isArray(vars) ? vars : []) {
    const x = f(v);
    if (x == null || !Number.isFinite(x)) continue;
    n++; lo = Math.min(lo, x); hi = Math.max(hi, x);
  }
  return n ? { lo, hi, n } : null;
}

/** "10–25" or "15" */
/** a timer as the files state it: "5 ± 2", or "5" when its variation is 0; 120 and up also in hours or days */
export const timerText = ([n, v]: readonly [number, number]): string => `${fmtNum(n)}${v > 0 ? ` ± ${fmtNum(v)}` : ""}`;
/** minutes of 2 hours and up in hours or days ("48 h", "7 d"), else null */
export const longSpan = (min: number): string | null => (min < 120 ? null : min % 1440 === 0 ? `${fmtNum(min / 1440)} d` : `${fmtNum(Math.round(min / 6) / 10)} h`);
export const rangeText = (r: { lo: number; hi: number }, fmt: (n: number) => string = fmtNum): string => (r.lo === r.hi ? fmt(r.lo) : `${fmt(r.lo)}–${fmt(r.hi)}`);

/** per difficulty digit (DIFFICULTY order), its spread over the variants that state difficulty; null when none does */
export function diffRanges(vars: readonly MissionView[]): ({ lo: number; hi: number; n: number } | null)[] | null {
  const with_ = (Array.isArray(vars) ? vars : []).filter((v) => v.df);
  if (!with_.length) return null;
  return [0, 1, 2, 3].map((k) => varRange(with_, (v) => (v.df?.[k] ? v.df[k] : null)));
}

/** est. time and difficulty spread over a set's variants, when they differ (null: they agree, or a plain row) */
export function entrySpread(e: Entry): { ttc: { lo: number; hi: number; n: number } | null; diff: boolean } | null {
  if (e.vars.length < 2) return null;
  const t = varRange(e.vars, (v) => v.ttc);
  const ttcDiffers = !!t && (t.lo !== t.hi || t.n < e.vars.length);
  const sig = (v: MissionView) => (v.df ? v.df.join("/") : "");
  const diff = new Set(e.vars.map(sig)).size > 1;
  return ttcDiffers || diff ? { ttc: ttcDiffers ? t : null, diff } : null;
}

/** does the entry hold the contract `id` */
export const entryHas = (e: Entry, id: string) => e.vars.some((v) => v.id === id);

// ---------------------------------------------------------------- grouping

export const GROUP_OPTIONS: { value: GroupKey; label: string }[] = [
  { value: "", label: "None" },
  { value: "giver", label: "Giver" },
  { value: "type", label: "Type" },
  { value: "sys", label: "System" },
  { value: "faction", label: "Faction" },
  { value: "standing", label: "Standing needed" },
  { value: "chain", label: "Chain" },
];

const OTHER: Record<Exclude<GroupKey, "">, string> = {
  giver: "No giver stated", type: "No type stated", sys: "No place stated", faction: "No faction stated",
  standing: "No standing needed", chain: "Not in a chain",
};

/** the group a contract goes in; null = the "other" group */
export function groupKeyOf(mode: GroupKey, v: MissionView, chains?: Chains): { id: string; label: string } | null {
  switch (mode) {
    case "giver": return v.giver ? { id: v.giver, label: v.giver } : null;
    case "type": return v.typeKey ? { id: v.typeKey, label: v.type ?? v.typeKey } : null;
    case "sys": return v.sysMask ? { id: String(v.sysMask), label: v.sys.join(" + ") } : null;
    case "faction": return v.factionSlugs[0] ? { id: v.factionSlugs[0], label: v.factions[0] ?? v.factionSlugs[0] } : null;
    case "standing": return v.standing ? { id: `${v.minRep ?? ""}|${v.standing}`, label: v.standing } : null;
    case "chain": return v.chain >= 0 ? { id: String(v.chain), label: chains?.list[v.chain]?.label ?? `Chain ${v.chain + 1}` } : null;
    default: return null;
  }
}

/** extra variant-key part: a set must not span two groups */
export const groupExtra = (mode: GroupKey, chains?: Chains) => (v: MissionView) => (mode ? groupKeyOf(mode, v, chains)?.id ?? "_" : "");

export interface GroupStat {
  /** contracts (variants counted) */
  contracts: number;
  /** contracts that can award a blueprint */
  bp: number;
  /** stated payout range */
  pay: [number, number] | null;
  /** the standing's reputation (standing groups) */
  rep: number | null;
}

function groupStat(entries: readonly Entry[]): GroupStat {
  let contracts = 0, bp = 0, lo = Infinity, hi = -Infinity, rep: number | null = null;
  for (const e of entries) for (const v of e.vars) {
    contracts++;
    if (v.bps) bp++;
    if (v.payTop !== null) { lo = Math.min(lo, v.payTop); hi = Math.max(hi, v.payTop); }
    if (v.minRep !== null) rep = rep === null ? v.minRep : Math.min(rep, v.minRep);
  }
  return { contracts, bp, pay: hi >= lo ? [lo, hi] : null, rep };
}

const popcount = (n: number) => { let k = 0; for (let x = n; x; x &= x - 1) k++; return k; };
/** standing groups: by the reputation the id starts with */
const repOfId = (id: string) => { const n = Number(id.split("|")[0]); return Number.isFinite(n) && id.split("|")[0] !== "" ? n : Infinity; };

/** entries in groups (null = no grouping). Rows keep their order inside a group (sort first). */
export function groupEntries(entries: readonly Entry[], mode: GroupKey, chains?: Chains): ListGroup<Entry, GroupStat>[] | null {
  if (!mode) return null;
  const cmp = (a: { id: string; label: string }, b: { id: string; label: string }) => {
    if (mode === "sys") { const x = Number(a.id), y = Number(b.id); return popcount(x) - popcount(y) || x - y; }
    if (mode === "standing") return repOfId(a.id) - repOfId(b.id) || a.label.localeCompare(b.label);
    return a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: "base" });
  };
  return groupBy(entries, {
    key: (e) => groupKeyOf(mode, e.v, chains),
    order: cmp,
    other: { id: "_", label: OTHER[mode] },
    stat: groupStat,
  });
}

// ---------------------------------------------------------------- variant rows (table) and card rows

/** a table line: a contract or set, or (expanded) one variant of a set under it */
export interface TableRow { key: string; e: Entry; /** the variant shown on a child line */ child: MissionView | null }

/** flattened entries -> table lines, each expanded set followed by one line per variant */
export function withVariants<S>(items: readonly ListItem<Entry, S>[], expanded: ReadonlySet<string>): ListItem<TableRow, S>[] {
  const out: ListItem<TableRow, S>[] = [];
  for (const it of Array.isArray(items) ? items : []) {
    if (it.kind === "group") { out.push(it as unknown as ListItem<TableRow, S>); continue; }
    const e = it.row;
    out.push({ kind: "row", key: it.key, row: { key: it.key, e, child: null }, group: it.group });
    if (e.vars.length > 1 && expanded.has(e.key)) {
      for (const v of e.vars) out.push({ kind: "row", key: `${e.key}>${v.id}`, row: { key: `${e.key}>${v.id}`, e, child: v }, group: it.group });
    }
  }
  return out;
}

export type CardItem<S> =
  | { kind: "group"; key: string; group: ListGroup<Entry, S>; folded: boolean }
  | { kind: "cards"; key: string; entries: Entry[] };

/** flattened entries -> rows of `per` cards (group heads stay their own line) */
export function cardRows<S>(items: readonly ListItem<Entry, S>[], per: number): CardItem<S>[] {
  const n = Math.max(1, Math.floor(per) || 1);
  const out: CardItem<S>[] = [];
  let run: Entry[] = [];
  const flush = () => { if (run.length) { out.push({ kind: "cards", key: `c:${run[0].key}`, entries: run }); run = []; } };
  for (const it of Array.isArray(items) ? items : []) {
    if (it.kind === "group") { flush(); out.push(it); continue; }
    run.push(it.row);
    if (run.length === n) flush();
  }
  flush();
  return out;
}

// ---------------------------------------------------------------- ladder

export interface Rung {
  id: string;
  /** standing name, null = no standing needed */
  name: string | null;
  rep: number | null;
  entries: Entry[];
  contracts: number;
}

/** entries by the standing they need, lowest first; "no standing needed" is the first rung */
export function ladderRungs(entries: readonly Entry[]): Rung[] {
  const gs = groupEntries(entries, "standing") ?? [];
  // the rung's reputation is its standing's (the group id), not the lowest over its rows
  const rungs = gs.map((g) => { const r = repOfId(g.id); return { id: g.id, name: g.id === "_" ? null : g.label, rep: g.id === "_" || !Number.isFinite(r) ? null : r, entries: g.rows, contracts: g.stat.contracts }; });
  return [...rungs.filter((r) => r.name === null), ...rungs.filter((r) => r.name !== null)];
}

export interface Track { id: string; label: string; rungs: Rung[]; contracts: number }

/** the ladder: contracts that need no standing, then one track per standing scale (faction + scope), each by rung */
export function ladderTracks(entries: readonly Entry[]): { open: Entry[]; tracks: Track[] } {
  const open: Entry[] = [];
  const by = new Map<string, Entry[]>();
  for (const e of entries) {
    if (!e.v.standing || !e.v.track) { open.push(e); continue; }
    const l = by.get(e.v.track);
    if (l) l.push(e); else by.set(e.v.track, [e]);
  }
  const tracks = [...by].map(([id, es]) => {
    const rungs = ladderRungs(es);
    return { id, label: es[0].v.trackLabel ?? id, rungs, contracts: rungs.reduce((a, r) => a + r.contracts, 0) };
  }).sort((a, b) => b.contracts - a.contracts || a.label.localeCompare(b.label));
  return { open, tracks };
}

/** the chains among `entries`, each with its steps (entries per step, first step first), longest chain first */
export interface ChainView { id: number; label: string; /** n = the step in the whole chain (1 = first) */ steps: { n: number; entries: Entry[] }[]; contracts: number }
export function chainSteps(entries: readonly Entry[], chains: Chains): ChainView[] {
  const by = new Map<number, Entry[]>();
  for (const e of entries) {
    if (e.v.chain < 0) continue;
    const l = by.get(e.v.chain);
    if (l) l.push(e); else by.set(e.v.chain, [e]);
  }
  return [...by].map(([id, es]) => {
    const steps = new Map<number, Entry[]>();
    for (const e of es) { const s = Math.min(...e.vars.map((v) => v.step)); const l = steps.get(s); if (l) l.push(e); else steps.set(s, [e]); }
    return {
      id, label: chains.list[id]?.label ?? `Chain ${id + 1}`,
      steps: [...steps].sort((a, b) => a[0] - b[0]).map(([n, l]) => ({ n: n + 1, entries: l })),
      contracts: es.reduce((a, e) => a + e.vars.length, 0),
    };
  }).sort((a, b) => b.contracts - a.contracts || a.label.localeCompare(b.label));
}

// ---------------------------------------------------------------- detail helpers

export const RQ_LABEL: Record<number, string> = { 0: "Contract window", 1: "Also required", 2: "Must not be", 3: "Above" };
export const DIFFICULTY = ["Mechanical skill", "Mental load", "Risk of loss", "Game knowledge"] as const;
export const SOURCE_LABEL: Record<MissionRow["s"], string> = { c: "Contract", l: "Legacy contract + broker entry", b: "Broker entry" };

/** award class -> the Blueprints page's words */
export const AWARD_LABEL: Record<AwardClass, string> = { sure: "Guaranteed", pool: "From a pool", chance: "By chance", other: "Other outcome" };

/** item rewards split into always-given entries and choice groups (in file order) */
export function itemGroups(r: MissionRow): { always: NonNullable<MissionRow["it"]>; groups: { choice: number; entries: NonNullable<MissionRow["it"]> }[] } {
  const it = r.it ?? [];
  const always = it.filter((x) => x[2] < 0);
  const groups: { choice: number; entries: NonNullable<MissionRow["it"]> }[] = [];
  for (const x of it) {
    if (x[2] < 0) continue;
    const g = groups.find((y) => y.choice === x[2]);
    if (g) g.entries.push(x); else groups.push({ choice: x[2], entries: [x] });
  }
  return { always, groups };
}

/** rows that grant a completion tag (data.tags), without `self` */
export const grantersOf = (d: MissionsData, tag: number, self = -1): number[] => (d.tags[tag] ?? []).filter((g) => g !== self);

export { standingLabel };
