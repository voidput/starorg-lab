// Map page data: the baked public/map.json (scripts/build_map.py) and an index over it.
// Pure (no DOM, no React) so node tests can import it.

export type Vec3 = [number, number, number];
export type SystemId = "Stanton" | "Pyro" | "Nyx";
export const SYSTEMS: SystemId[] = ["Stanton", "Pyro", "Nyx"];

/** location kinds the baker writes (scripts/build_map.py kind_of) */
export type Kind = "star" | "planet" | "moon" | "station" | "comm" | "lz" | "outpost" | "poi" | "lagrange" | "pocket" | "jump" | "gateway" | "asteroid" | "belt";

export interface BodyInfo {
  radius: number;
  g?: number;
  rot?: number;
  atmo?: { h: number; p: number; T: number; qAlt?: number };
}

export interface Loc {
  id: string;
  /** display name */
  n: string;
  k: Kind;
  s: SystemId;
  /** parent location id (nearest kept ancestor) */
  p?: string;
  /** system-frame position, metres */
  pos?: Vec3;
  /** position in the frame of the body it turns with (tw), metres */
  loc?: Vec3;
  tw?: string;
  /** star map size (a radius on planets and moons) */
  r: number;
  /** quantum arrival radius, metres */
  q?: number;
  /** quantum obstruction radius (stars, planets, moons), metres */
  ob?: number;
  /** hidden on the in-game star map */
  h?: 1;
  arm?: number;
  mon?: number;
  jam?: number;
  jur?: string;
  aff?: string;
  rot?: number;
  /** indexes into MapData.amenities */
  am?: number[];
  /** index into MapData.descs */
  d?: number;
  body?: BodyInfo;
  /** belts: ring radius about the star, metres, read off a mission marker (ringFrom) */
  ring?: number;
  ringFrom?: string;
  /** read from the body's own container, not the star map (mergePlaces): what it is, its size class, the region
   *  and cluster it belongs to, and the width in metres of each landing pad it is built with */
  gen?: 1;
  what?: string;
  sz?: string;
  sec?: string;
  cl?: string;
  pads?: number[];
}

/** places the star map has no position for but the body's container does (public/terrain/places.json, Nyx I's
 *  settlements): added to the raw map data as places turning with their body. Returns how many were added. */
export function mergePlaces(raw: unknown, places: unknown): number {
  const D = raw as Partial<MapData> | null, P = places as { bodies?: Record<string, unknown> } | null;
  if (!D || !Array.isArray(D.locations) || !P || !P.bodies || typeof P.bodies !== "object") return 0;
  const have = new Set(D.locations.map((l) => l?.id));
  let n = 0;
  for (const [bodyId, list] of Object.entries(P.bodies)) {
    const b = D.locations.find((l) => l?.id === bodyId && (l.k === "planet" || l.k === "moon"));
    if (!b || !Array.isArray(list)) continue;
    for (const e of list as Partial<Loc>[]) {
      if (!e || typeof e.id !== "string" || typeof e.n !== "string" || have.has(e.id) || !isVec(e.loc)) continue;
      have.add(e.id);
      D.locations.push({
        id: e.id, n: e.n, k: e.k === "outpost" ? "outpost" : "poi", s: b.s, p: b.id, tw: b.id, loc: e.loc, r: 0, gen: 1,
        ...(typeof (e as { t?: unknown }).t === "string" ? { what: (e as { t: string }).t } : {}),
        ...(typeof e.sz === "string" ? { sz: e.sz } : {}), ...(typeof e.sec === "string" ? { sec: e.sec } : {}), ...(typeof e.cl === "string" ? { cl: e.cl } : {}),
        ...(Array.isArray(e.pads) && e.pads.every((p) => typeof p === "number") && e.pads.length ? { pads: e.pads } : {}),
      });
      n++;
    }
  }
  return n;
}

/** "2 landing pads: 60 m, 80 m" */
export const padsLabel = (pads: number[]) => `${pads.length} landing pad${pads.length === 1 ? "" : "s"}: ${[...new Set(pads)].map((p) => `${p} m`).join(", ")}`;

export type MineKind = "ship" | "vehicle" | "hand";
export interface MineRow {
  kind: MineKind;
  dep: string;
  /** [ore key, min %, max %] */
  ores: [string, number, number][];
  tier?: string;
  share?: number;
  sig?: number;
}
export interface Provider {
  key: string;
  place: string;
  src?: string;
  s?: SystemId;
  /** map location the provider is drawn on */
  at?: string;
  rows: MineRow[];
}
export interface Mining {
  ores: Record<string, { n: string; full: string }>;
  providers: Provider[];
  spots: Record<string, { place: string; share: number }[]>;
}

export interface Terminal {
  id: number;
  n: string;
  /** UEX terminal type: commodity, commodity_raw, refinery, item, fuel, vehicle_rent, vehicle_buy */
  t: string;
  s: string;
  shop?: string;
  at?: string;
  /** not available on LIVE (UEX flag) */
  off?: 1;
}
export interface Uex {
  fetched?: string;
  source?: string;
  channel: string;
  terminals: Terminal[];
  unplaced: number;
}

export interface MapData {
  channel: string;
  build: string;
  extracted?: string;
  systems: { id: SystemId; gal: number[] }[];
  locations: Loc[];
  descs: string[];
  amenities: string[];
  mining: Mining;
  uex: Uex | null;
}

/** UEX item prices (public/map-uex.json): [item name, [[terminal id, buy, sell?], ...]] */
export interface UexItems {
  fetched?: string;
  source?: string;
  items: [string, [number, number, number?][]][];
}

export interface Index {
  D: MapData;
  byId: Map<string, Loc>;
  /** children by parent id, name order */
  kids: Map<string, Loc[]>;
  /** system-frame position of every place that has one (own position, or its body's + local) */
  world: Map<string, Vec3>;
  bySystem: Map<SystemId, Loc[]>;
  star: Map<SystemId, Loc>;
  /** mining providers by the location they are drawn on */
  minesAt: Map<string, Provider[]>;
  /** UEX terminals by location */
  termsAt: Map<string, Terminal[]>;
}

const isSys = (s: unknown): s is SystemId => s === "Stanton" || s === "Pyro" || s === "Nyx";
const isVec = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number" && isFinite(x));

/** raw JSON -> index. Drops malformed locations instead of throwing. */
export function indexMap(raw: unknown): Index {
  const D = (raw && typeof raw === "object" ? raw : {}) as MapData;
  const locs = (Array.isArray(D.locations) ? D.locations : []).filter((l): l is Loc => !!l && typeof l.id === "string" && typeof l.n === "string" && isSys(l.s));
  D.locations = locs;
  D.descs = Array.isArray(D.descs) ? D.descs : [];
  D.amenities = Array.isArray(D.amenities) ? D.amenities : [];
  // the star map lists some amenities twice on a place (two Vehicle Services kiosks): one flag each
  for (const l of locs) if (l.am) l.am = Array.isArray(l.am) ? [...new Set(l.am)] : undefined;
  D.mining = D.mining && typeof D.mining === "object" ? D.mining : { ores: {}, providers: [], spots: {} };
  if (!Array.isArray(D.mining.providers)) D.mining.providers = [];
  D.mining.ores ??= {};
  D.mining.spots ??= {};
  D.systems = (Array.isArray(D.systems) ? D.systems : []).filter((s) => isSys(s?.id));
  const byId = new Map(locs.map((l) => [l.id, l]));
  const kids = new Map<string, Loc[]>();
  const bySystem = new Map<SystemId, Loc[]>(SYSTEMS.map((s) => [s, []]));
  const star = new Map<SystemId, Loc>();
  for (const l of locs) {
    if (l.p) { if (!kids.has(l.p)) kids.set(l.p, []); kids.get(l.p)!.push(l); }
    bySystem.get(l.s)!.push(l);
    if (l.k === "star") star.set(l.s, l);
  }
  for (const v of kids.values()) v.sort((a, b) => a.n.localeCompare(b.n));
  const world = new Map<string, Vec3>();
  for (const l of locs) {
    if (isVec(l.pos)) world.set(l.id, l.pos);
  }
  for (const l of locs) {
    if (world.has(l.id) || !isVec(l.loc) || !l.tw) continue;
    const b = world.get(l.tw);
    if (b) world.set(l.id, [b[0] + l.loc[0], b[1] + l.loc[1], b[2] + l.loc[2]]);
  }
  const minesAt = new Map<string, Provider[]>();
  for (const p of D.mining.providers) {
    if (!p?.at || !Array.isArray(p.rows)) continue;
    if (!minesAt.has(p.at)) minesAt.set(p.at, []);
    minesAt.get(p.at)!.push(p);
  }
  const termsAt = new Map<string, Terminal[]>();
  for (const t of D.uex?.terminals ?? []) {
    if (!t?.at) continue;
    if (!termsAt.has(t.at)) termsAt.set(t.at, []);
    termsAt.get(t.at)!.push(t);
  }
  return { D, byId, kids, world, bySystem, star, minesAt, termsAt };
}

/** the place itself or its nearest ancestor with a position (where "fly to" goes for unplaced places) */
export function anchorOf(ix: Index, id: string): Loc | undefined {
  let l = ix.byId.get(id);
  for (let i = 0; l && i < 12; i++) {
    if (ix.world.has(l.id) || (l.k === "belt" && l.ring)) return l;
    l = l.p ? ix.byId.get(l.p) : undefined;
  }
  return undefined;
}

/** names from the system down to the parent: ["Stanton", "Hurston", "Arial"] */
export function pathOf(ix: Index, id: string): Loc[] {
  const out: Loc[] = [];
  let l = ix.byId.get(id);
  for (let i = 0; l?.p && i < 12; i++) {
    const p = ix.byId.get(l.p);
    if (!p) break;
    out.unshift(p);
    l = p;
  }
  return out;
}

/** the planet / moon a place sits on or under (itself when it is one) */
export function bodyOf(ix: Index, id: string): Loc | undefined {
  let l = ix.byId.get(id);
  for (let i = 0; l && i < 12; i++) {
    if (l.k === "planet" || l.k === "moon") return l;
    l = l.p ? ix.byId.get(l.p) : undefined;
  }
  return undefined;
}

/** name for lists where several places share a name ("RSI Event Platform"): "name · parent" */
export function labelOf(ix: Index, l: Loc): string {
  const p = l.p ? ix.byId.get(l.p) : undefined;
  if (l.gen && (l.cl || l.sec)) return `${l.n} · ${l.cl ?? l.sec}`;
  return p && p.k !== "star" ? `${l.n} · ${p.n}` : l.n;
}
