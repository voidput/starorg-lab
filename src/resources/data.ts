// Mining and resources data (public/resources(-ptu).json from scripts/build_resources.py) and the page's pure parts:
// list rows, search, filters, sorts, labels and the links in and out. The rules are the StarOrg Codex app's
// (its Commodities screen, Mining and Commodities tabs). No DOM: node tests import this. Guide:
// docs/mining-and-resources.md.
import { normalizePlanets, type Planet } from "./planets.ts";

/** [shown value, estimated share of rolls (null: not known), first roll, last roll] */
export type Step = [shown: number, share: number | null, start: number, end: number];

/** a quality curve: the base one (`loc` null) or a place override (`loc` "Pyro System") */
export interface Curve {
  loc: string | null;
  min: number | null; max: number | null; mean: number | null; sd: number | null;
  /** estimated share of rolls at 700 or more */
  high: number | null;
  steps: Step[];
  /** minerals only: places that roll this override */
  places?: number;
}

export type Grade = "easy" | "medium" | "hard";
export interface Difficulty { g: Grade; p: number; of: number; missing?: string[] }
export interface Physics {
  ore: string; res: number | null; inst: number | null; mid: number | null; rand: number | null; thin: number | null;
  boom: number | null; d: Difficulty | null;
}
export type CurveSource = "base" | "override" | "unknown";
export interface Place {
  ore: string; loc: string; place: string; sys: string | null; rock: string; kind: string | null; tier: string | null;
  sig: number | null; share: number | null; min: number | null; max: number | null;
  /** quality scales of the rock's parts holding the ore */
  qs: number[];
  /** the other ores of the rock */
  with: string[];
  /** index into the mineral's curves (-1: none) */
  c: number;
  src: CurveSource;
  /** index into the mineral's elements (-1: no physics record) */
  el: number;
}
export interface Spot { area: string; rock: string; share: number | null; configs: string[]; place?: string }
export interface Ref { id: string; name: string }
export interface Mineral {
  id: string; name: string; res: string | null; refined: Ref | null; ores: string[];
  /** ore keys of the Map page's mining tab */
  map: string[];
  kinds: string[]; tier: string | null; curves: Curve[]; elements: Physics[]; places: Place[]; spots: Spot[];
}
export interface CargoItem { name: string; cls: string; kind?: string | null; scu?: number | null }
export interface Resource {
  id: string; name: string; group: string; sub?: string; desc?: string; density?: number; refined?: Ref; rawFrom?: Ref[];
  curves?: Curve[]; tier?: string; vol?: number; decay?: number; cargo?: CargoItem[];
  /** blueprints whose recipe names it */
  bps?: number;
  /** the mineral that is it, or that refines into it */
  mineral?: string;
}
export interface Damage { configs: string[]; minSpeed: number | null; grace: number | null; boom: number | null; rMin: number | null; rMax: number | null }
export interface Method { name: string; speed: string | null; quality: string | null; yield: string | null; cost: string | null; time: string | null; ranks: (number | null)[] }
export interface ResourcesData {
  channel: string; build: string | null; extracted?: string;
  counts: { minerals: number; places: number; spots: number; resources: number; physics: boolean; refining: boolean };
  minerals: Mineral[]; resources: Resource[]; damage: Damage[]; methods: Method[];
  /** what spawns on each body and belt, by biome (planets.ts); absent in files baked before it */
  planets?: Planet[];
  /** game build the biome rules were read from */
  areasBuild?: string | null;
}

export function isResourcesData(j: unknown): j is ResourcesData {
  const d = j as ResourcesData | null;
  return !!d && typeof d === "object" && Array.isArray(d.minerals) && Array.isArray(d.resources) && !!d.counts && typeof d.counts === "object";
}

// ---------------------------------------------------------------- loading: every field the page reads checked

type Loose = Record<string, unknown>;
const obj = (v: unknown): v is Loose => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === "string" && v !== "";
const numOr = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strs = (v: unknown): string[] => arr(v).filter(str);
const nums = (v: unknown): number[] => arr(v).filter((x): x is number => typeof x === "number" && Number.isFinite(x));
const intOr = (v: unknown, def: number): number => (Number.isInteger(v) ? (v as number) : def);
const refOf = (v: unknown): Ref | null => (obj(v) && str(v.id) && str(v.name) ? { id: v.id, name: v.name } : null);
function curveOf_(v: Loose): Curve {
  return {
    loc: str(v.loc) ? v.loc : null, min: numOr(v.min), max: numOr(v.max), mean: numOr(v.mean), sd: numOr(v.sd), high: numOr(v.high),
    steps: arr(v.steps).filter((s): s is Step => Array.isArray(s) && s.length >= 4 && typeof s[0] === "number" && (s[1] === null || typeof s[1] === "number") && typeof s[2] === "number" && typeof s[3] === "number"),
    ...(typeof v.places === "number" ? { places: v.places } : {}),
  };
}
const curves = (v: unknown): Curve[] => arr(v).filter(obj).map(curveOf_);
function physics(v: Loose): Physics {
  const d = obj(v.d) && (v.d.g === "easy" || v.d.g === "medium" || v.d.g === "hard") && typeof v.d.p === "number" && typeof v.d.of === "number"
    ? { g: v.d.g as Grade, p: v.d.p, of: v.d.of, ...(Array.isArray(v.d.missing) ? { missing: strs(v.d.missing) } : {}) } : null;
  return { ore: v.ore as string, res: numOr(v.res), inst: numOr(v.inst), mid: numOr(v.mid), rand: numOr(v.rand), thin: numOr(v.thin), boom: numOr(v.boom), d };
}
function place(v: Loose): Place {
  return {
    ore: typeof v.ore === "string" ? v.ore : "", loc: v.loc as string, place: typeof v.place === "string" ? v.place : "", sys: str(v.sys) ? v.sys : null,
    rock: typeof v.rock === "string" ? v.rock : "", kind: str(v.kind) ? v.kind : null, tier: str(v.tier) ? v.tier : null,
    sig: numOr(v.sig), share: numOr(v.share), min: numOr(v.min), max: numOr(v.max), qs: nums(v.qs), with: strs(v.with),
    c: intOr(v.c, -1), src: v.src === "override" || v.src === "unknown" ? v.src : "base", el: intOr(v.el, -1),
  };
}

/** a baked file as the page reads it: minerals and resources missing their id or name dropped, every list the page
 *  maps over made a list, wrong-typed numbers nulled, the counts filled from the lists when absent. null when it is
 *  not mining and resources data at all. A partly broken file then shows what is sound instead of a blank page. */
export function normalizeResourcesData(j: unknown): ResourcesData | null {
  if (!isResourcesData(j)) return null;
  const minerals: Mineral[] = j.minerals.filter((m): m is Loose & Mineral => obj(m) && str(m.id) && str(m.name)).map((m) => ({
    ...m, id: m.id, name: m.name, res: str(m.res) ? m.res : null, refined: refOf(m.refined), ores: strs(m.ores), map: strs(m.map), kinds: strs(m.kinds),
    tier: str(m.tier) ? m.tier : null, curves: curves(m.curves), elements: arr(m.elements).filter((e): e is Loose => obj(e) && str(e.ore)).map(physics),
    places: arr(m.places).filter((p): p is Loose => obj(p) && str(p.loc)).map(place),
    spots: arr(m.spots).filter((x): x is Loose => obj(x) && str(x.area)).map((x) => ({ area: x.area as string, rock: typeof x.rock === "string" ? x.rock : "", share: numOr(x.share), configs: strs(x.configs), ...(str(x.place) ? { place: x.place } : {}) })),
  }));
  const resources: Resource[] = j.resources.filter((r): r is Loose & Resource => obj(r) && str(r.id) && str(r.name)).map((r) => {
    const refined = refOf(r.refined);
    return {
      ...r, id: r.id, name: r.name, group: typeof r.group === "string" ? r.group : "", sub: typeof r.sub === "string" ? r.sub : undefined,
      desc: typeof r.desc === "string" ? r.desc : undefined, density: numOr(r.density) ?? undefined, refined: refined ?? undefined,
      rawFrom: Array.isArray(r.rawFrom) ? arr(r.rawFrom).map(refOf).filter((x): x is Ref => !!x) : undefined,
      curves: Array.isArray(r.curves) ? curves(r.curves) : undefined, tier: str(r.tier) ? r.tier : undefined,
      vol: numOr(r.vol) ?? undefined, decay: numOr(r.decay) ?? undefined, bps: numOr(r.bps) ?? undefined, mineral: str(r.mineral) ? r.mineral : undefined,
      cargo: Array.isArray(r.cargo) ? arr(r.cargo).filter((c): c is Loose => obj(c) && str(c.name) && str(c.cls)).map((c) => ({ name: c.name as string, cls: c.cls as string, kind: str(c.kind) ? c.kind : null, scu: numOr(c.scu) })) : undefined,
    };
  });
  const c = j.counts as unknown as Loose;
  const count = (k: string, def: number) => (typeof c[k] === "number" && Number.isFinite(c[k]) ? (c[k] as number) : def);
  return {
    ...j, channel: typeof j.channel === "string" ? j.channel : "", build: str(j.build) ? j.build : null, minerals, resources,
    planets: normalizePlanets(j.planets), areasBuild: str(j.areasBuild) ? j.areasBuild : null,
    counts: {
      minerals: count("minerals", minerals.length), places: count("places", minerals.reduce((a, m) => a + m.places.length, 0)),
      spots: count("spots", minerals.reduce((a, m) => a + m.spots.length, 0)), resources: count("resources", resources.length),
      physics: c.physics === true, refining: c.refining === true,
    },
    damage: arr(j.damage).filter(obj).map((g) => ({ configs: strs(g.configs), minSpeed: numOr(g.minSpeed), grace: numOr(g.grace), boom: numOr(g.boom), rMin: numOr(g.rMin), rMax: numOr(g.rMax) })),
    methods: arr(j.methods).filter((m): m is Loose => obj(m) && str(m.name)).map((m) => ({
      name: m.name as string, speed: str(m.speed) ? m.speed : null, quality: str(m.quality) ? m.quality : null, yield: str(m.yield) ? m.yield : null,
      cost: str(m.cost) ? m.cost : null, time: str(m.time) ? m.time : null, ranks: arr(m.ranks).map(numOr),
    })),
  };
}

// ---------------------------------------------------------------- labels

export const KINDS = [
  { id: "hand", label: "Hand", hint: "Mined on foot with a multi-tool" },
  { id: "vehicle", label: "ROC", hint: "Mined with a ground vehicle (ROC, ROC-DS)" },
  { id: "ship", label: "Ship", hint: "Mined with a ship's mining laser" },
] as const;
export type Kind = (typeof KINDS)[number]["id"];
export const KIND_IDS = KINDS.map((k) => k.id) as string[];
export const kindLabel = (k: string | null | undefined): string => KINDS.find((x) => x.id === k)?.label ?? "–";

export const SYSTEMS = ["Stanton", "Pyro", "Nyx"] as const;
export const GRADE_LABEL: Record<Grade, string> = { easy: "Easy", medium: "Medium", hard: "Hard" };
const GRADE_RANK: Record<Grade, number> = { easy: 0, medium: 1, hard: 2 };
/** the quality a roll counts as high from */
export const HIGH = 700;

const num = (v: number, digits: number) => Number(v.toFixed(digits)).toLocaleString("en-US");
export const numText = (v: number | null | undefined, digits = 2): string => (v === null || v === undefined || !Number.isFinite(v) ? "–" : num(v, digits));
/** a share 0..1 as "18 %", "0.4 %", "< 0.1 %"; a dash when unknown */
export function pctText(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "–";
  const p = v * 100;
  return p === 0 ? "0 %" : p < 0.1 ? "< 0.1 %" : `${p < 10 ? num(p, 1) : Math.round(p)} %`;
}
/** "501–1000" of a curve; a dash when unknown */
export const rangeText = (c: Curve | null | undefined): string => (c && c.min !== null && c.max !== null ? `${c.min}–${c.max}` : "–");
/** "501–1000, mean 500 ± 150" */
export function curveText(c: Curve | null | undefined): string {
  if (!c) return "–";
  const spread = c.mean !== null ? `, mean ${numText(c.mean, 0)}${c.sd !== null ? ` ± ${numText(c.sd, 0)}` : ""}` : "";
  return `${rangeText(c)}${spread}`;
}
/** "20–45 %" of a rock's ore share */
export function shareText(min: number | null, max: number | null): string {
  if (min === null && max === null) return "–";
  const f = (v: number | null) => (v === null ? "?" : num(v, 2));
  return `${f(min)}–${f(max)} %`;
}
/** "Hurston · Stanton", "Lagrange A" (system not known) */
export function placeName(p: Pick<Place, "place" | "loc" | "sys">): string {
  const name = p.place || p.loc;
  return p.sys && p.sys.toLowerCase() !== name.toLowerCase() ? `${name} · ${p.sys}` : name;
}
/** "resistance 0.95 · instability 1,000 · window thinness 2.3 → 6 of 6 points" */
export function difficultyText(e: Physics): string {
  if (!e.d) return "not known";
  const parts = [e.res !== null ? `resistance ${numText(e.res, 3)}` : null, e.inst !== null ? `instability ${numText(e.inst, 3)}` : null,
    e.thin !== null ? `window thinness ${numText(e.thin, 3)}` : null].filter(Boolean);
  const missing = e.d.missing?.length ? ` (not known: ${e.d.missing.join(", ")})` : "";
  return `${parts.join(" · ")} → ${e.d.p} of ${e.d.of} points${missing}`;
}
/** a spot's slot preset as words: "v3slotpreset_harvestable_battagliaintro" -> "battagliaintro" */
export const spotName = (s: Spot): string => s.place || s.area.replace(/^v\d+slotpreset_/i, "").replace(/^harvestable_/i, "").replace(/_/g, " ");

// ---------------------------------------------------------------- a place's quality

export const curveOf = (m: Mineral, p: Place): Curve | null => (p.c >= 0 ? m.curves[p.c] ?? null : null);
/** every quality scale of the row is 1: its share compares with the others' */
export const fullScale = (p: Place): boolean => p.qs.every((x) => x === 1);
/** a known curve at full scale */
export const trusted = (p: Place): boolean => fullScale(p) && p.src !== "unknown";
/** the two highest shown steps of a curve, highest last, and their share together */
export function topSteps(c: Curve | null): { top: Step[]; share: number | null } {
  const top = c ? c.steps.slice(-2) : [];
  return { top, share: top.length && top.every((s) => s[1] !== null) ? top.reduce((a, s) => a + (s[1] as number), 0) : null };
}
/** "Pyro System override", "same as base", or not known */
export const curveSource = (m: Mineral, p: Place): string =>
  p.src === "override" ? `${curveOf(m, p)?.loc ?? "place"} override` : p.src === "unknown" ? "not known: system not known, an override may apply" : "same as base";
/** "quality scale ×0.49: effect not known, share may be lower"; null at full scale */
export const scaleNote = (p: Place): string | null =>
  (fullScale(p) ? null : `quality scale ${p.qs.filter((s) => s !== 1).map((s) => `×${s}`).join(", ")}: effect not known, share may be lower`);
export const physicsOf = (m: Mineral, p: Place): Physics | null => (p.el >= 0 ? m.elements[p.el] ?? null : null);

export type PlaceSort = "common" | "quality";
/** places most common first (the baked order: by kind, then spawn weight), or best quality first: trusted places
 *  before the others, then the high-roll chance, the top two steps' share and the curve's mean */
export function sortPlaces(m: Mineral, by: PlaceSort): Place[] {
  const list = Array.isArray(m.places) ? m.places : [];
  if (by === "common") return list;
  const key = (p: Place) => { const c = curveOf(m, p); return [c?.high ?? -1, topSteps(c).share ?? -1, c?.mean ?? -1]; };
  return list.map((p, i) => ({ p, i, k: key(p) }))
    .sort((a, b) => Number(trusted(b.p)) - Number(trusted(a.p)) || b.k[0] - a.k[0] || b.k[1] - a.k[1] || b.k[2] - a.k[2] || a.i - b.i)
    .map((x) => x.p);
}

// ---------------------------------------------------------------- list rows

export interface MineralRow {
  i: number; id: string; name: string; refined: string; kinds: string[]; tier: string; places: number; spots: number;
  systems: string[];
  /** best place's estimated share of rolls at 700 or more (of the trusted places when there are any) */
  bestHigh: number | null;
  /** bestHigh comes from a place with a quality scale below 1 or a curve not known */
  uncertain: boolean;
  difficulty: Grade | null;
  hasOverride: boolean;
  hay: string;
}

export function mineralRows(d: ResourcesData): MineralRow[] {
  return (Array.isArray(d.minerals) ? d.minerals : []).map((m, i) => {
    const best = (only: boolean) => {
      const v = m.places.filter((p) => !only || trusted(p)).map((p) => curveOf(m, p)?.high).filter((x): x is number => typeof x === "number");
      return v.length ? Math.max(...v) : null;
    };
    const t = best(true), u = best(false);
    const bestHigh = t ?? u ?? (!m.places.length && m.spots.length ? m.curves[0]?.high ?? null : null);
    const grades = [...m.places.map((p) => physicsOf(m, p)?.d?.g), ...(m.places.length ? [] : m.elements.map((e) => e.d?.g))].filter((g): g is Grade => !!g);
    const systems = SYSTEMS.filter((s) => m.places.some((p) => p.sys === s));
    return {
      i, id: m.id, name: m.name, refined: m.refined?.name ?? "", kinds: m.kinds, tier: m.tier ?? "", places: m.places.length, spots: m.spots.length,
      systems, bestHigh, uncertain: t === null && u !== null,
      difficulty: grades.length ? grades.reduce((a, g) => (GRADE_RANK[g] > GRADE_RANK[a] ? g : a)) : null,
      hasOverride: m.curves.some((c) => c.loc && (c.places ?? 0) > 0),
      hay: [m.name, m.id, m.refined?.name ?? "", m.tier ?? "", ...m.ores, ...new Set(m.places.map((p) => p.place)), ...systems].join(" "),
    };
  });
}

export interface ResourceRow {
  i: number; id: string; name: string; group: string; sub: string; raw: boolean; volatile: boolean; density: number | null;
  link: string; bps: number; mined: boolean; hay: string;
}

export function resourceRows(d: ResourcesData): ResourceRow[] {
  return (Array.isArray(d.resources) ? d.resources : []).map((r, i) => ({
    i, id: r.id, name: r.name, group: r.group, sub: r.sub ?? "", raw: !!r.refined, volatile: (r.vol ?? 0) > 0, density: r.density ?? null,
    link: r.refined ? `→ ${r.refined.name}` : r.rawFrom?.length ? `← ${r.rawFrom.map((x) => x.name).join(", ")}` : "",
    bps: r.bps ?? 0, mined: !!r.mineral,
    hay: [r.name, r.id, r.group, r.sub ?? "", r.refined?.name ?? "", ...(r.rawFrom ?? []).map((x) => x.name), ...(r.cargo ?? []).map((c) => c.name)].join(" "),
  }));
}

/** case-insensitive: every word of the query is in the text */
export function matchesWords(text: string, query: string): boolean {
  const hay = text.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

export interface MineralFilter { q: string; kind: string[]; sys: string[] }
export const filterMinerals = (rows: MineralRow[], f: MineralFilter, skip: "" | "kind" | "sys" = ""): MineralRow[] =>
  rows.filter((r) => matchesWords(r.hay, f.q)
    && (skip === "kind" || !f.kind.length || f.kind.some((k) => r.kinds.includes(k)))
    && (skip === "sys" || !f.sys.length || f.sys.some((s) => r.systems.includes(s))));

export interface ResourceFilter { q: string; group: string[]; only: string[] }
/** the "only" chips of the Resources tab */
export const ONLY = [
  { id: "raw", label: "Raw", hint: "A raw form: it refines into something" },
  { id: "mined", label: "Mined", hint: "Mined, or refined from something mined" },
  { id: "bp", label: "In blueprints", hint: "A crafting blueprint's recipe names it" },
  { id: "volatile", label: "Volatile", hint: "Volatile cargo: it decays while carried and can explode" },
] as const;
export const ONLY_IDS = ONLY.map((o) => o.id) as string[];
const ONLY_TEST: Record<string, (r: ResourceRow) => boolean> = { raw: (r) => r.raw, mined: (r) => r.mined, bp: (r) => r.bps > 0, volatile: (r) => r.volatile };
export const hasOnly = (r: ResourceRow, id: string): boolean => ONLY_TEST[id]?.(r) ?? true;
export const filterResources = (rows: ResourceRow[], f: ResourceFilter, skip: "" | "group" | "only" = ""): ResourceRow[] =>
  rows.filter((r) => matchesWords(r.hay, f.q)
    && (skip === "group" || !f.group.length || f.group.includes(r.group))
    && (skip === "only" || f.only.every((o) => hasOnly(r, o))));

export const MINERAL_SORT: Record<string, (r: MineralRow) => number | string | null> = {
  name: (r) => r.name, kind: (r) => r.kinds.map(kindLabel).join(", "), tier: (r) => r.tier || null, places: (r) => r.places, spots: (r) => r.spots,
  // uncertain shares sort after the trusted ones whichever way
  high: (r) => (r.bestHigh === null ? null : r.uncertain ? r.bestHigh - 2 : r.bestHigh),
  diff: (r) => (r.difficulty ? GRADE_RANK[r.difficulty] : null), refined: (r) => r.refined || null,
};
export const RESOURCE_SORT: Record<string, (r: ResourceRow) => number | string | null> = {
  name: (r) => r.name, group: (r) => `${r.group} ${r.sub}`, density: (r) => r.density, link: (r) => r.link || null, bps: (r) => r.bps || null,
};

// ---------------------------------------------------------------- lookups and links

/** "harvestable_mineral_1h_hadanite", "MinableElement_FPS_Sadaryx", "quantainium_raw" -> the ore's core word */
export function oreCore(s: string): string {
  let x = (s.split(".").pop() ?? s).toLowerCase();
  for (const p of ["minableelement_groundvehicle_", "minableelement_fps_", "minableelement_", "mineablerock_groundvehicle_", "mineablerock_fps_", "harvestable_mineral_1h_", "harvestable_ore_1h_"]) {
    if (x.startsWith(p)) { x = x.slice(p.length); break; }
  }
  for (const e of ["_ore", "_raw"]) if (x.endsWith(e)) { x = x.slice(0, -e.length); break; }
  return x.replace(/[^a-z0-9]/g, "");
}

/** a mineral by its id, its resource, one of its ore keys or an ore's core word (so other pages can link by what
 *  they hold: a blueprint material key, a map ore key) */
export function findMineral(d: ResourcesData, id: string): Mineral | undefined {
  const x = id.trim().toLowerCase();
  if (!x) return undefined;
  const core = oreCore(x), ms = d.minerals;
  return ms.find((m) => m.id.toLowerCase() === x)
    ?? ms.find((m) => m.res?.toLowerCase() === x || m.ores.some((o) => o.toLowerCase() === x))
    ?? ms.find((m) => m.map.includes(core) || m.ores.some((o) => oreCore(o) === core))
    // "saldyniumore" (harvestable_ore_1h_saldyniumore)
    ?? (core.endsWith("ore") ? ms.find((m) => m.ores.some((o) => oreCore(o) === core.slice(0, -3))) : undefined);
}
export const findResource = (d: ResourcesData, id: string): Resource | undefined => {
  const x = id.trim().toLowerCase();
  return x ? d.resources.find((r) => r.id.toLowerCase() === x) : undefined;
};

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
/** link into resources.html: `m` opens a mineral on the Mining tab, `r` a resource on the Resources tab */
export const resourcesHref = (p: { m?: string; r?: string; channel?: string }): string => href("resources.html", { ...p, tab: p.r && !p.m ? "resources" : undefined }, ["tab", "m", "r", "channel"]);
/** the Map page's mining tab on one ore, in the star system given */
export const mapOreHref = (p: { ore: string; sys?: string; channel?: string }): string => `./map.html?channel=${p.channel || "live"}&sys=${p.sys || "Stanton"}&tab=mining&ore=${encodeURIComponent(p.ore)}`;
/** the Blueprints page filtered to recipes naming a material (its display name) */
export const blueprintsWithHref = (p: { mat: string; channel?: string }): string => href("blueprints.html", p, ["mat", "channel"]);

/** where a blueprint material ([name, 0 = resource | 1 = item, key]) is on this page: a resource by its record, a
 *  hand-mined item by its ore; null when the page has nothing on it (the caller has only the key, not the data) */
export function materialHref(mat: readonly [string, number, string] | undefined, channel?: string): string | null {
  if (!mat || !mat[2]) return null;
  if (mat[1] === 0) return resourcesHref({ r: mat[2], channel });
  return /^harvestable_(mineral|ore)_1h_/i.test(mat[2]) ? resourcesHref({ m: mat[2], channel }) : null;
}
