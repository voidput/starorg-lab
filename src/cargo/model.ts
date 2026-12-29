// Cargo grids (cargo.html): the grids of a ship in cells, the boxes that go in them, where each box sits, the
// floor plan the page draws, and the page state with its link. Pure (tests/cargo.test.ts).
// Data: public/cargo(-ptu).json (scripts/build_cargo.py). One cell is 1.25 m, the side of a 1 SCU box.

export type Vec3 = [number, number, number];
/** a cargo grid of a ship: `d` = cells wide (x), long (y) and high (z); `c` = how many of it the ship has;
 * `max` / `min` = the largest and smallest item its record lists, in cells (min only when above one cell) */
export interface Grid { n: string; d: Vec3; c: number; max?: Vec3; min?: Vec3 }
/** `bb` = the ship's bounding box in metres (x, y, z as its record gives them) */
export interface Ship { id: string; name: string; role: string; scu: number; grids: Grid[]; bb?: Vec3; mods?: Mod[]; qd?: number[]; qdn?: string }
/** a module a ship can swap in for more cargo: `p` = the bay it goes in, `n` = its name, `scu` = what its grids add */
export interface Mod { p: string; n: string; scu: number; grids: Grid[] }
/** the game's auto-loading rules: base seconds to load and unload, base fee in aUEC, and per box size
 * `[seconds to load, seconds to unload, aUEC]` */
export interface Loading { load: number; unload: number; fee: number; box: Record<string, [number, number, number]> }
/** a landing pad size of the game: `s` = the largest ship it takes in metres (wide, long, high); `l` = the letter
 * the star map's hangar and pad amenities use for it (the two smallest have none) */
export interface Pad { n: string; s: Vec3; l?: string }
/** a place whose star map record lists a cargo service: `fe` freight elevator, `ld` loading dock, `dk` docking;
 * `at` = the body or station it is at; `land` = its hangars and pads as listed */
export interface Place { n: string; sys: string; at?: string; fe?: 1; ld?: 1; dk?: 1; land?: string[] }
export type Service = "fe" | "ld" | "dk";
export interface CargoData { channel: string; build: string; cell: number; ships: Ship[]; loading?: Loading; pads?: Pad[]; places?: Place[]; drive?: { n: string; v: number[] } }

/** box sizes in SCU, small to large: the order of every count list */
export const SIZES = [1, 2, 4, 8, 16, 24, 32] as const;
export type Size = (typeof SIZES)[number];
export type Counts = number[];
/** a box in cells: short side, long side, height */
export const BOX: Record<Size, Vec3> = { 1: [1, 1, 1], 2: [1, 2, 1], 4: [2, 2, 1], 8: [2, 2, 2], 16: [2, 4, 2], 24: [2, 6, 2], 32: [2, 8, 2] };

export const MAX_VEHICLES = 6;
export const MAX_COUNT = 9999;
export const LS_KEY = "lab:cargo:v1";
export const DEFAULT_SHIP = "DRAK_Caterpillar";

const zero = (): Counts => SIZES.map(() => 0);

export const MAX_MODS = 8;
/** the modules chosen, as the ship has them: known ones only, in order, one a bay (the first chosen keeps it) */
export function modsOf(ship: Ship, picks: readonly number[] | undefined): number[] {
  const mods = Array.isArray(ship.mods) ? ship.mods : [], bays = new Set<string>(), out: number[] = [];
  for (const i of Array.isArray(picks) ? picks : []) {
    const m = mods[i];
    if (!m || out.includes(i) || bays.has(m.p)) continue;
    bays.add(m.p);
    out.push(i);
  }
  return out.sort((a, b) => a - b);
}
/** the ship with those modules in: their grids after its own, their SCU added */
export function fitted(ship: Ship, picks: readonly number[] | undefined): Ship {
  const on = modsOf(ship, picks).map((i) => ship.mods![i]);
  if (!on.length) return ship;
  // a grid that does not name its bay ("Lift") gets the module's name
  const named = (m: Mod, g: Grid) => (g.n.toLowerCase().includes(m.p.split(" ")[0].toLowerCase()) ? g.n : `${m.n} module ${g.n.toLowerCase()}`);
  const grids = on.flatMap((m) => m.grids.map((g) => ({ ...g, n: named(m, g) })));
  return { ...ship, grids: [...ship.grids, ...grids], scu: ship.scu + on.reduce((a, m) => a + m.scu, 0) };
}
/** the modules that give the most cargo: the largest of each bay */
export function bestMods(ship: Ship): number[] {
  const best = new Map<string, number>();
  (Array.isArray(ship.mods) ? ship.mods : []).forEach((m, i) => { const b = best.get(m.p); if (b === undefined || m.scu > ship.mods![b].scu) best.set(m.p, i); });
  return [...best.values()].sort((a, b) => a - b);
}
/** "1.2" <-> [1, 2]: the modules of a link */
export const modsText = (picks: readonly number[]) => picks.join(".");
export function parseMods(v: unknown): number[] {
  const list = Array.isArray(v) ? v : typeof v === "string" && v ? v.split(".").map(Number) : [];
  return [...new Set(list.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < 64))].slice(0, MAX_MODS);
}
export const scuOf = (counts: Counts) => SIZES.reduce((a, s, i) => a + s * (counts[i] || 0), 0);

/** one grid of a ship as it stands on the floor: a ship with four of a grid has four bays */
export interface Bay { grid: Grid; label: string; d: Vec3 }
export function baysOf(ship: Ship): Bay[] {
  return ship.grids.flatMap((g) => Array.from({ length: Math.max(1, g.c) }, (_, i) => ({ grid: g, d: g.d, label: g.c > 1 ? `${g.n} ${i + 1}` : g.n })));
}

const asc = (v: Vec3) => [...v].sort((a, b) => a - b);
/** does the grid's record list a box of this size: its three sides against the record's largest and smallest item,
 * each sorted, so the box may lie any way round */
export function listed(grid: Grid, size: Size): boolean {
  const b = asc(BOX[size]);
  if (grid.max && asc(grid.max).some((m, i) => b[i] > m + 1e-6)) return false;
  if (grid.min && asc(grid.min).some((m, i) => b[i] < m - 1e-6)) return false;
  return true;
}

/** a box in a bay: its corner cell and its size in cells along the bay's x, y and z */
export interface Placed { bay: number; size: Size; x: number; y: number; z: number; w: number; l: number; h: number }
export interface Packing {
  boxes: Placed[];
  /** boxes in the grids, by size */
  placed: Counts;
  /** boxes asked for that found no room, by size */
  left: Counts;
  scu: number;
}
export interface PackOptions {
  /** boxes to load by size; left out = as many as fit */
  counts?: Counts | null;
  /** after `counts`, fill what is free with the largest boxes that fit */
  fill?: boolean;
  /** keep to the box sizes each grid's record lists */
  limit?: boolean;
}

/**
 * Put boxes in a ship's grids, largest size first, bay by bay in the ship's order. A box stands on the floor or on
 * boxes (every cell under it is taken), keeps its height, and lies along the bay or across it. Within a bay the
 * first free place is taken, lowest layer first.
 */
export function pack(ship: Ship, opts: PackOptions = {}): Packing {
  const bays = baysOf(ship);
  const occ = bays.map((b) => new Uint8Array(b.d[0] * b.d[1] * b.d[2]));
  const boxes: Placed[] = [], placed = zero(), left = zero();
  const run = (want: Counts | null) => {
    for (let si = SIZES.length - 1; si >= 0; si--) {
      const size = SIZES[si];
      let need = want ? Math.max(0, Math.floor(want[si] || 0)) : Infinity;
      for (let bi = 0; bi < bays.length && need > 0; bi++) {
        if (opts.limit && !listed(bays[bi].grid, size)) continue;
        const n = fillBay(bays[bi].d, occ[bi], size, need, bi, boxes);
        need -= n;
        placed[si] += n;
      }
      if (want && need > 0) left[si] += need;
    }
  };
  if (opts.counts) run(opts.counts);
  if (!opts.counts || opts.fill) run(null);
  return { boxes, placed, left, scu: scuOf(placed) };
}

/** place up to `need` boxes of one size in one bay; returns how many went in */
function fillBay(d: Vec3, occ: Uint8Array, size: Size, need: number, bay: number, out: Placed[]): number {
  const [X, Y, Z] = d, [s, lg, h] = BOX[size];
  const at = (x: number, y: number, z: number) => x + X * (y + Y * z);
  // along the bay first, then across it; a square box has one way round
  const ways: [number, number][] = s === lg ? [[s, lg]] : [[s, lg], [lg, s]];
  const free = (x: number, y: number, z: number, w: number, l: number) => {
    if (x + w > X || y + l > Y || z + h > Z) return false;
    for (let dz = 0; dz < h; dz++) for (let dy = 0; dy < l; dy++) for (let dx = 0; dx < w; dx++) if (occ[at(x + dx, y + dy, z + dz)]) return false;
    if (z > 0) for (let dy = 0; dy < l; dy++) for (let dx = 0; dx < w; dx++) if (!occ[at(x + dx, y + dy, z - 1)]) return false;
    return true;
  };
  let n = 0;
  // one pass: a box only makes room above itself, which the pass has yet to reach
  for (let z = 0; z + h <= Z && n < need; z++) for (let y = 0; y < Y && n < need; y++) for (let x = 0; x < X && n < need; x++) {
    if (occ[at(x, y, z)]) continue;
    const way = ways.find(([w, l]) => free(x, y, z, w, l));
    if (!way) continue;
    const [w, l] = way;
    for (let dz = 0; dz < h; dz++) for (let dy = 0; dy < l; dy++) for (let dx = 0; dx < w; dx++) occ[at(x + dx, y + dy, z + dz)] = 1;
    out.push({ bay, size, x, y, z, w, l, h });
    n++;
  }
  return n;
}

/** the largest box size that goes in the ship at all, 0 when none does */
export function largestBox(ship: Ship, limit = false): Size | 0 {
  const bays = baysOf(ship);
  for (let si = SIZES.length - 1; si >= 0; si--) {
    const size = SIZES[si], [s, lg, h] = BOX[size];
    if (bays.some((b) => (!limit || listed(b.grid, size)) && h <= b.d[2] && ((s <= b.d[0] && lg <= b.d[1]) || (lg <= b.d[0] && s <= b.d[1])))) return size;
  }
  return 0;
}

/** does keeping to the records' box sizes change what a full load of this ship is */
export function limitMatters(ship: Ship): boolean {
  const a = pack(ship).placed, b = pack(ship, { limit: true }).placed;
  return a.some((n, i) => n !== b[i]);
}

/** where a bay stands on the floor, in cells from the ship's near left corner */
export interface Spot { x: number; y: number }
export interface Plan { spots: Spot[]; w: number; l: number }
/** gap between bays, in cells */
export const BAY_GAP = 1;

/**
 * Floor plan of a ship's bays: side by side in the ship's order, a new row when a row is full. The rows are as wide
 * as makes the whole plan about 1.6 times wider than deep. Where a grid sits in the real ship is not in the data.
 */
export function planOf(bays: Bay[]): Plan {
  if (!bays.length) return { spots: [], w: 0, l: 0 };
  const area = bays.reduce((a, b) => a + (b.d[0] + BAY_GAP) * (b.d[1] + BAY_GAP), 0);
  const rowW = Math.max(...bays.map((b) => b.d[0]), Math.ceil(Math.sqrt(area * 1.6)));
  const spots: Spot[] = [];
  let x = 0, y = 0, rowL = 0, w = 0;
  for (const b of bays) {
    if (x > 0 && x + b.d[0] > rowW) { x = 0; y += rowL + BAY_GAP; rowL = 0; }
    spots.push({ x, y });
    x += b.d[0];
    w = Math.max(w, x);
    x += BAY_GAP;
    rowL = Math.max(rowL, b.d[1]);
  }
  return { spots, w, l: y + rowL };
}

// ---- loading and landing ----

export interface AutoLoad { boxes: number; load: number; unload: number; fee: number }
/**
 * Auto-loading these boxes: the rules' base value plus their value per box. The records give the base and the
 * per-box values; that they add up this way is the page's reading. Null without rules or without boxes.
 */
export function autoLoad(counts: Counts, rules?: Loading | null): AutoLoad | null {
  const boxes = SIZES.reduce((a, _, i) => a + (counts[i] || 0), 0);
  if (!rules || !boxes) return null;
  const out: AutoLoad = { boxes, load: rules.load, unload: rules.unload, fee: rules.fee };
  for (let i = 0; i < SIZES.length; i++) {
    const n = counts[i] || 0, row = rules.box[String(SIZES[i])];
    if (!n) continue;
    if (!row) return null;
    out.load += n * row[0];
    out.unload += n * row[1];
    out.fee += n * row[2];
  }
  return out;
}

/**
 * The smallest landing pad size that holds the ship's bounding box: width, length and height as the record gives
 * them, except that a record whose longest side is z has its length there (the Caterpillar). Null when it is larger
 * than the largest size, undefined when the ship has no box or there are no sizes.
 */
export function padOf(ship: Ship, pads?: Pad[] | null): Pad | null | undefined {
  if (!ship.bb || !Array.isArray(pads) || !pads.length) return undefined;
  const [x, y, z] = ship.bb, box: Vec3 = z > x && z > y ? [x, z, y] : [x, y, z];
  return pads.find((p) => box.every((side, i) => side <= p.s[i])) ?? null;
}

/** the one box size every grid of the ship lists (the Hull C: 32 SCU only), 0 when its grids take more than one */
export function onlySize(ship: Ship): Size | 0 {
  if (!ship.grids.length || !ship.grids.every((g) => g.min)) return 0;
  const fit = SIZES.filter((s) => ship.grids.every((g) => listed(g, s)));
  return fit.length === 1 ? fit[0] : 0;
}

/** "45 s", "6 min 12 s", "1 h 4 min" */
export function duration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  if (s < 3600) return s % 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s / 60} min`;
  const m = Math.round(s / 60);
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
}

export const SERVICE_LABEL: Record<Service, string> = { ld: "Loading dock", dk: "Docking", fe: "Freight elevator" };
/** the places with a service, of one system when given, in the data's order (system, then name) */
export function placesWith(places: Place[] | undefined, service: Service, system = ""): Place[] {
  return (Array.isArray(places) ? places : []).filter((p) => p[service] === 1 && (!system || p.sys === system));
}

// ---- page state ----

/** a ship on the floor: `counts` null = a full load, largest boxes first; `limit` = keep to the records' box sizes */
export interface Vehicle { id: string; counts: Counts | null; limit: boolean; mods?: number[] }
export interface CargoState { channel: string; vehicles: Vehicle[] }
export interface Saved { vehicles?: unknown }

const ID = /^[A-Za-z0-9_-]{1,80}$/;
export function cleanCounts(v: unknown): Counts | null {
  if (!Array.isArray(v) || v.length !== SIZES.length) return null;
  const out = v.map((n) => (typeof n === "number" && Number.isFinite(n) ? Math.min(MAX_COUNT, Math.max(0, Math.round(n))) : 0));
  return out;
}
export function cleanVehicles(v: unknown): Vehicle[] {
  if (!Array.isArray(v)) return [];
  const out: Vehicle[] = [];
  for (const r of v) {
    if (!r || typeof r !== "object") continue;
    const { id, counts, limit, mods } = r as Record<string, unknown>;
    if (typeof id !== "string" || !ID.test(id)) continue;
    const m = parseMods(mods);
    out.push({ id, counts: cleanCounts(counts), limit: limit === true, ...(m.length ? { mods: m } : {}) });
    if (out.length >= MAX_VEHICLES) break;
  }
  return out;
}

/** `v=ID,ID:1.0.0.0.0.18.0,ID::f,ID:::0` : a ship, a ship with its boxes by size, a ship kept to the records' sizes,
 *  a ship with its first module in (`0.1` = the first and the second) */
export function parseState(search: string, saved: Saved = {}): CargoState {
  const q = new URLSearchParams(search);
  const channel = q.get("channel") || "live";
  if (!q.has("v")) return { channel, vehicles: Array.isArray(saved.vehicles) ? cleanVehicles(saved.vehicles) : [{ id: DEFAULT_SHIP, counts: null, limit: false }] };
  const vehicles = cleanVehicles((q.get("v") ?? "").split(",").filter(Boolean).map((p) => {
    const [id, c = "", f = "", m = ""] = p.split(":");
    return { id, counts: c ? c.split(".").map(Number) : null, limit: f === "f", mods: m };
  }));
  return { channel, vehicles };
}
export function toQuery(st: CargoState): string {
  const q = new URLSearchParams();
  if (st.channel !== "live") q.set("channel", st.channel);
  q.set("v", st.vehicles.map((v) => [v.id, v.counts ? v.counts.join(".") : "", v.limit ? "f" : "", modsText(v.mods ?? [])].join(":").replace(/:+$/, "")).join(","));
  return q.toString().replace(/%2C/g, ",").replace(/%3A/g, ":");
}

/** "576" or "0.5": SCU as the game shows it */
export const scu = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
/** "2 × 32, 18 × 24, 4 × 1 SCU": a count list as text, largest first; "" when empty */
export function countsText(counts: Counts): string {
  const parts = SIZES.map((s, i) => [s, counts[i] || 0] as const).filter(([, n]) => n > 0).reverse().map(([s, n]) => `${n} × ${s}`);
  return parts.length ? `${parts.join(", ")} SCU` : "";
}
