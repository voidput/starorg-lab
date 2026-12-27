// Surface sites the star map does not list: public/map-sites.json, baked by scripts/build_map_sites.py from each
// body's object container. Nyx I: sectors > clusters > locations > tiles. Stanton and Pyro bodies: a flat list of
// code-named locations (caves, bunkers, derelicts, outposts), shown by kind.
// Merged into the map index as ordinary places that turn with the body, so the globe, search, details and
// links work on them like on any outpost. Pure (tests/map_sites.test.ts).
import type { Index, Kind, Loc, SystemId, Vec3 } from "./data.ts";
import { componentSlots, type LootMeta, type SiteLoot } from "./loot.ts";

/** systems that have a body in map-sites.json: the file is only fetched while one of them is open */
export const SITE_SYSTEMS: SystemId[] = ["Nyx", "Stanton", "Pyro"];
/** systems whose sites are wanted in the system view too (named settlements to search for); the others (caves,
 * bunkers and derelicts with no name of their own) are fetched when one of their surfaces is opened */
export const SITE_EAGER: SystemId[] = ["Nyx"];

export interface SiteCat {
  id: string;
  label: string;
  /** one of them, for a tag */
  one: string;
  /** drawn unless switched on (hundreds of near-identical markers) */
  def: boolean;
  kind: Kind;
  /** CSS colour variable */
  color: string;
}

export const SITE_CATS: SiteCat[] = [
  { id: "hab", label: "Habitation", one: "Habitation", def: true, kind: "outpost", color: "--color-chart-4" },
  { id: "logistics", label: "Logistics", one: "Logistics site", def: true, kind: "outpost", color: "--color-chart-1" },
  { id: "mining", label: "Extraction", one: "Extraction site", def: true, kind: "outpost", color: "--color-chart-10" },
  { id: "farm", label: "Farming", one: "Farm", def: true, kind: "outpost", color: "--color-nominal" },
  { id: "construction", label: "Construction", one: "Construction site", def: true, kind: "outpost", color: "--color-chart-7" },
  { id: "science", label: "Research", one: "Research site", def: true, kind: "outpost", color: "--color-chart-6" },
  { id: "survey", label: "Survey", one: "Survey site", def: true, kind: "outpost", color: "--color-chart-2" },
  { id: "security", label: "Security posts", one: "Security post", def: true, kind: "outpost", color: "--color-info" },
  { id: "compound", label: "Compounds", one: "Compound", def: true, kind: "outpost", color: "--color-critical" },
  { id: "cache", label: "Outlaw stashes", one: "Outlaw stash", def: true, kind: "outpost", color: "--color-warning" },
  { id: "outpost", label: "Outposts", one: "Outpost", def: true, kind: "outpost", color: "--color-chart-4" },
  { id: "bunker", label: "Bunkers", one: "Bunker", def: true, kind: "outpost", color: "--color-info" },
  { id: "derelict", label: "Derelicts", one: "Derelict", def: true, kind: "poi", color: "--color-chart-7" },
  { id: "facility", label: "Facilities", one: "Facility", def: true, kind: "outpost", color: "--color-chart-6" },
  { id: "fob", label: "Abandoned bases", one: "Abandoned base", def: true, kind: "poi", color: "--color-chart-9" },
  { id: "platform", label: "Platforms", one: "Platform", def: true, kind: "poi", color: "--color-chart-2" },
  { id: "cave", label: "Caves", one: "Cave", def: true, kind: "poi", color: "--color-chart-8" },
  { id: "terraformer", label: "Terraformers", one: "Terraformer", def: true, kind: "poi", color: "--color-chart-9" },
  { id: "graveyard", label: "Ship graveyards", one: "Ship graveyard", def: true, kind: "poi", color: "--color-chart-8" },
  { id: "memorial", label: "Memorial", one: "Memorial", def: true, kind: "poi", color: "--color-chart-8" },
  { id: "meteorite", label: "Meteorite sites", one: "Meteorite site", def: false, kind: "poi", color: "--color-muted" },
  { id: "camp", label: "Campsites", one: "Campsite", def: false, kind: "poi", color: "--color-muted" },
  { id: "probe", label: "Probes", one: "Probe", def: false, kind: "poi", color: "--color-muted" },
  { id: "empty", label: "Unoccupied", one: "Unoccupied territory", def: false, kind: "poi", color: "--color-muted" },
];
export const SITE_CAT: Record<string, SiteCat> = Object.fromEntries(SITE_CATS.map((c) => [c.id, c]));
export const DEFAULT_SITE_CATS = SITE_CATS.filter((c) => c.def).map((c) => c.id);
const OTHER: SiteCat = { id: "other", label: "Other", one: "Site", def: true, kind: "poi", color: "--color-fg" };
export const catOf = (id: string): SiteCat => SITE_CAT[id] ?? OTHER;

/** what a site carries beyond a place: on Loc.site */
export interface SiteInfo {
  /** body it stands on (a map location id) */
  body: string;
  /** category id (SITE_CATS) */
  c: string;
  /** cluster / region indexes into the body's SiteBody */
  cl?: number;
  reg?: number;
  /** a hub: the centre of its cluster */
  hub?: 1;
  /** guild hall tiles */
  gh?: number;
  /** armistice: the location carries green zone flags (no weapons, melee, takedowns or self-destruct) */
  az?: boolean;
  /** biggest landing pad, metres */
  pad?: number;
  /** template size: xs, s, m, l, xl */
  sz?: string;
  /** outlaw stashes: who holds it */
  fac?: string;
  /** no name of its own (Probe, Campsite, ...) */
  g?: 1;
  /** tiles, flat: [tile kind index, east m, north m, yaw deg (0..89), ...] */
  t?: number[];
  /** loot slots, holder and contracts (map-site-loot.json), once that file is in */
  loot?: SiteLoot;
}

export interface Region { n: string; /** biome word of the sector template: forest, desert, beach, ... */ b: string; loc: Vec3 }
export interface Cluster { k: string; n?: string; r?: number; loc: Vec3 }
export interface SiteBody {
  regions: Region[];
  clusters: Cluster[];
  /** tile kinds: [kind, nominal size in metres] */
  tiles: [string, number][];
}
export interface SitesMeta { build: string; channel: string; extracted?: string; bodies: Map<string, SiteBody>; /** build of the loot file */ lootBuild?: string }

interface RawSite { id?: unknown; n?: unknown; c?: unknown; cl?: unknown; hub?: unknown; gh?: unknown; az?: unknown; pad?: unknown; sz?: unknown; fac?: unknown; g?: unknown; loc?: unknown; t?: unknown }

const isVec = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number" && isFinite(x));
const SITE_ID = /^s:[A-Za-z0-9_]+:[0-9a-f]{6,32}$/;
/** a place id that comes from map-sites.json (kept across a reload until that file is in) */
export const isSiteId = (id: string) => SITE_ID.test(id);
export const siteId = (body: string, id: string) => `s:${body}:${id}`;

/**
 * The index plus the sites of every body in `raw` that this map has. Returns a new index (the base is reused when
 * the channel is switched back); `ix` itself when the file holds nothing usable. Malformed sites are dropped.
 */
export function withSites(ix: Index, raw: unknown, loot: LootMeta | null = null): Index {
  const R = (raw && typeof raw === "object" ? raw : {}) as { build?: unknown; channel?: unknown; extracted?: unknown; bodies?: unknown };
  const bodies = R.bodies && typeof R.bodies === "object" ? (R.bodies as Record<string, unknown>) : {};
  const meta: SitesMeta = { build: typeof R.build === "string" ? R.build : "", channel: typeof R.channel === "string" ? R.channel : "", extracted: typeof R.extracted === "string" ? R.extracted : undefined, bodies: new Map(), lootBuild: loot ? `${loot.channel.toUpperCase()} ${loot.build}` : undefined };
  const add: Loc[] = [];
  for (const [bid, v] of Object.entries(bodies)) {
    const body = ix.byId.get(bid);
    if (!body || (body.k !== "planet" && body.k !== "moon") || !v || typeof v !== "object") continue;
    const b = v as { regions?: unknown; clusters?: unknown; tiles?: unknown; sites?: unknown };
    const regions = (Array.isArray(b.regions) ? b.regions : []).filter((r): r is Region => !!r && typeof r.n === "string" && isVec(r.loc)).map((r) => ({ ...r, b: typeof r.b === "string" ? r.b : "" }));
    // clusters are referred to by index: keep the slots, blank the bad ones
    const clusters: Cluster[] = (Array.isArray(b.clusters) ? b.clusters : []).map((c) => (c && isVec(c.loc) ? { k: typeof c.k === "string" ? c.k : "", n: typeof c.n === "string" ? c.n : undefined, r: Number.isInteger(c.r) && regions[c.r] ? c.r : undefined, loc: c.loc } : { k: "", loc: [0, 0, 0] as Vec3 }));
    const tiles = (Array.isArray(b.tiles) ? b.tiles : []).filter((t): t is [string, number] => Array.isArray(t) && typeof t[0] === "string" && typeof t[1] === "number");
    meta.bodies.set(bid, { regions, clusters, tiles });
    for (const s of (Array.isArray(b.sites) ? b.sites : []) as RawSite[]) {
      if (!s || typeof s.id !== "string" || typeof s.n !== "string" || typeof s.c !== "string" || !isVec(s.loc)) continue;
      const id = siteId(bid, s.id);
      if (!isSiteId(id) || ix.byId.has(id)) continue;
      const cl = typeof s.cl === "number" && clusters[s.cl] ? s.cl : undefined;
      const t = Array.isArray(s.t) && s.t.length % 4 === 0 && s.t.every((x, i) => Number.isFinite(x) && (i % 4 !== 0 || !!tiles[x as number])) ? (s.t as number[]) : undefined;
      const site: SiteInfo = { body: bid, c: s.c };
      if (cl !== undefined) { site.cl = cl; if (clusters[cl].r !== undefined) site.reg = clusters[cl].r; }
      if (s.hub) site.hub = 1;
      if (typeof s.gh === "number" && s.gh > 0) site.gh = s.gh;
      if (s.az) site.az = true;
      if (typeof s.pad === "number" && s.pad > 0) site.pad = s.pad;
      if (typeof s.sz === "string") site.sz = s.sz;
      if (typeof s.fac === "string") site.fac = s.fac;
      if (s.g) site.g = 1;
      if (t?.length) site.t = t;
      const sl = loot?.bodies.get(bid)?.sites.get(s.id);
      if (sl) site.loot = sl;
      add.push({ id, n: s.n, k: catOf(s.c).kind, s: body.s, p: bid, loc: s.loc, tw: bid, r: 1, site });
    }
  }
  if (!meta.bodies.size) return ix;
  const locations = [...ix.D.locations, ...add];
  const byId = new Map(ix.byId), world = new Map(ix.world), bySystem = new Map([...ix.bySystem].map(([k, v]) => [k, [...v]]));
  for (const l of add) {
    byId.set(l.id, l);
    bySystem.get(l.s)?.push(l);
    const b = ix.world.get(l.tw!);
    if (b && l.loc) world.set(l.id, [b[0] + l.loc[0], b[1] + l.loc[1], b[2] + l.loc[2]]);
  }
  // sites are not listed as the body's children (1,700 rows under "Inside / around"): the details panel sums them up
  return { ...ix, D: { ...ix.D, locations }, byId, world, bySystem, sites: meta };
}

export const siteBody = (ix: Index, bodyId: string): SiteBody | undefined => ix.sites?.bodies.get(bodyId);
export const regionOf = (ix: Index, l: Loc): Region | undefined => (l.site?.reg !== undefined ? siteBody(ix, l.site.body)?.regions[l.site.reg] : undefined);
export const clusterOf = (ix: Index, l: Loc): Cluster | undefined => (l.site?.cl !== undefined ? siteBody(ix, l.site.body)?.clusters[l.site.cl] : undefined);

/** the sites of a body, name order */
export const sitesOn = (ix: Index, bodyId: string): Loc[] => (ix.sites?.bodies.has(bodyId) ? ix.D.locations.filter((l) => l.site?.body === bodyId) : []);

/** sites sharing a cluster with `l` (itself left out), hubs first */
export function clusterMates(ix: Index, l: Loc): Loc[] {
  if (l.site?.cl === undefined) return [];
  return ix.D.locations.filter((x) => x.site?.body === l.site!.body && x.site.cl === l.site!.cl && x.id !== l.id)
    .sort((a, b) => Number(!!b.site!.hub) - Number(!!a.site!.hub) || Number(!!a.site!.g) - Number(!!b.site!.g) || a.n.localeCompare(b.n));
}

export interface Tile { kind: string; size: number; e: number; n: number; yaw: number }

const TILE_LABEL: Record<string, string> = {
  guildhall: "Guild hall", landing_pad: "Landing pad", habitation: "Habitation", depot: "Depot", storage: "Storage", logistics: "Logistics", turret: "Turret",
  watchtower: "Watchtower", cover: "Cover", perimeter: "Perimeter", scrap: "Scrap", maintenance: "Maintenance", compound: "Compound", extraction: "Extraction",
  agriculture: "Agriculture", communications: "Communications", surveyance: "Surveyance", campsite: "Campsite", meteorite: "Meteorite", cave_rock: "Cave (rock)",
  cave_sand: "Cave (sand)", creature_quasi: "Creature nest (quasi grazer)", missingperson: "Missing person spot", game_logic: "Mission area", easteregg_nyx1_memorial: "Memorial",
};
export const tileLabel = (kind: string) => TILE_LABEL[kind] ?? kind.replace(/_/g, " ");
/** CSS colour variable per tile kind; small clutter tiles stay muted */
const TILE_COLOR: Record<string, string> = {
  guildhall: "--color-warning", landing_pad: "--color-chart-2", habitation: "--color-chart-4", depot: "--color-chart-1", storage: "--color-chart-1", logistics: "--color-chart-1",
  turret: "--color-critical", watchtower: "--color-critical", compound: "--color-critical", extraction: "--color-chart-10", agriculture: "--color-nominal",
  communications: "--color-chart-6", surveyance: "--color-chart-6", maintenance: "--color-chart-7", cave_rock: "--color-chart-8", cave_sand: "--color-chart-8",
  meteorite: "--color-chart-8", creature_quasi: "--color-chart-9", campsite: "--color-chart-7", easteregg_nyx1_memorial: "--color-chart-8",
};
export const tileColor = (kind: string) => TILE_COLOR[kind] ?? "--color-muted";
/** ground clutter and markers: drawn thin, never labelled */
export const MINOR_TILES = new Set(["cover", "perimeter", "scrap", "game_logic", "missingperson"]);

export function tilesOf(ix: Index, l: Loc): Tile[] {
  const t = l.site?.t, cat = l.site ? siteBody(ix, l.site.body)?.tiles : undefined;
  if (!t || !cat) return [];
  const out: Tile[] = [];
  for (let i = 0; i + 3 < t.length; i += 4) {
    const k = cat[t[i]];
    if (k) out.push({ kind: k[0], size: k[1], e: t[i + 1], n: t[i + 2], yaw: t[i + 3] });
  }
  return out;
}

/** site finders of the rail: a site matches by one of its tiles (`tile` = start of the tile kind), by its category, by the start of its name (`name`) or
 *  by what can be looted there (`comp`: ship component slots) */
export const SITE_FINDS: { id: string; label: string; tile?: string; cat?: string; name?: string; comp?: true; hint: string }[] = [
  { id: "comp", label: "Ship components", comp: true, hint: "sites with ship component loot" },
  { id: "lib", label: "Liberated sites", name: "Liberated ", hint: "sites the game names Liberated (compounds, outlaw stashes, construction sites)" },
  { id: "nest", label: "Creature nests", tile: "creature_", hint: "sites with a creature nest tile (quasi grazer)" },
  { id: "cave", label: "Caves", cat: "cave", hint: "cave entrances" },
  { id: "meteor", label: "Meteorite sites", cat: "meteorite", hint: "meteorite impact sites" },
  { id: "scrap", label: "Scrap", tile: "scrap", hint: "sites with a scrap tile" },
  { id: "missing", label: "Missing person", tile: "missingperson", hint: "sites with a missing-person tile" },
  { id: "turret", label: "Turrets", tile: "turret", hint: "sites with at least one turret tile" },
];
const kindCache = new WeakMap<Loc, Set<string>>();
/** tile kinds of a site */
export function siteKinds(ix: Index, l: Loc): Set<string> {
  let s = kindCache.get(l);
  if (!s) { s = new Set(tilesOf(ix, l).map((t) => t.kind)); kindCache.set(l, s); }
  return s;
}
/** does the site match the finder (unknown id: no) */
export function siteFinds(ix: Index, l: Loc, id: string): boolean {
  const f = SITE_FINDS.find((x) => x.id === id);
  if (!f || !l.site) return false;
  if (f.comp) return componentSlots(l.site.loot) > 0;
  if (f.cat) return l.site.c === f.cat;
  if (f.name) return l.n.startsWith(f.name);
  for (const k of siteKinds(ix, l)) if (k.startsWith(f.tile!)) return true;
  return false;
}

/** half-width (metres) of the square about the site that holds every tile */
export function siteExtent(tiles: Tile[]): number {
  let m = 0;
  for (const t of tiles) m = Math.max(m, Math.abs(t.e) + t.size * 0.71, Math.abs(t.n) + t.size * 0.71);
  return m;
}

/** tile kinds on a site, counted, the notable ones first: [{kind, size, n}] */
export function tileSummary(tiles: Tile[]): { kind: string; size: number; n: number }[] {
  const m = new Map<string, { kind: string; size: number; n: number }>();
  for (const t of tiles) {
    const k = `${t.kind}|${t.size}`;
    const cur = m.get(k);
    if (cur) cur.n++; else m.set(k, { kind: t.kind, size: t.size, n: 1 });
  }
  const rank = (k: string) => (k === "guildhall" ? 0 : k === "landing_pad" ? 1 : MINOR_TILES.has(k) ? 3 : 2);
  return [...m.values()].sort((a, b) => rank(a.kind) - rank(b.kind) || b.size - a.size || a.kind.localeCompare(b.kind));
}

/** label priority on the globe (lower first): hubs above landing-zone-less outposts, unnamed markers last */
export const sitePrio = (s: SiteInfo) => (s.gh ? 3.2 : s.hub ? 3.6 : s.g ? 12 : s.c === "terraformer" || s.c === "graveyard" ? 11 : s.sz === "xl" || s.sz === "l" ? 8 : 9.5);

/** shown in the system view too: the hubs, and the graveyards (they sit far above the planet) */
export const siteInSystemView = (s: SiteInfo) => !!s.hub || s.c === "graveyard";
