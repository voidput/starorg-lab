// RRR calculator (rrr.html): what a carrier's hold has to carry to repair, rearm and refuel a fleet, and how many
// full services a hold covers. Data: public/rrr(-ptu).json (scripts/build_rrr.py). Pure: tests/rrr.test.ts.

export interface RrrRules {
  service: string;
  commodity: string;
  /** hull health one unit of the repair commodity restores (game data: commodityToHitPoints) */
  hpPerUnit: number;
  decoysPerScu: number;
  noisePerScu: number;
  /** SCU of one missile by size (item storage volume) */
  missileScu: Record<string, number>;
}
export interface Carrier { id: string; name: string; cargo: number; landed?: boolean; hostile?: boolean }
export interface RrrShip {
  id: string; name: string; size?: number | null; role?: string;
  /** health of all hull parts */
  hp: number;
  /** bounding box in metres: width, length, height (0 = the files give none) */
  dim?: [number, number, number];
  /** hydrogen and quantum fuel tanks, SCU */
  fuel: number; qt: number;
  decoys: number; noise: number; decoyScu: number; noiseScu: number;
  /** [size, count, SCU of all of them] */
  missiles: [number, number, number][];
  /** ballistic gun rounds and the SCU they convert to, all ammunition sizes together */
  rounds: number; roundsScu: number;
  /** the same per "Ship Ammunition - Size N" commodity: [size, rounds, SCU of all of them]. Absent in old bakes. */
  ammo?: [number, number, number][];
}
export interface RrrData { channel: string; build: string; rules: RrrRules; carriers: Carrier[]; ships: RrrShip[] }

/** the game states health per unit of RMC, not the unit: SCU or the 1/100 SCU the hand canisters count in */
export type RmcUnit = "scu" | "cscu";
export interface Knobs {
  /** share of hull health missing, of fuel burned and of ordnance spent when a ship comes in: 0..1 */
  dmg: number; fuel: number; ord: number;
  /** how many times each ship of the fleet is serviced */
  services: number;
  unit: RmcUnit;
  /** missiles of each of MISSILE_SIZES in the hold: a flat stock, the same count of every size */
  mis: number;
}

export type LineKey = "rmc" | "fuel" | "qt" | "decoys" | "noise" | "rounds" | `m${number}` | `a${number}`;
export interface Line {
  key: LineKey;
  label: string;
  /** pieces (missiles, rounds, RMC units) or SCU for the fuels */
  qty: number;
  unit: string;
  scu: number;
  /** how the SCU figure is reached: game data, or a model choice */
  kind: "data" | "model";
}

/** the missile sizes the hold stocks. A model: what a ship flies with is the pilot's choice, not its stock racks,
 * so the page carries an even stock of the sizes fighters and small craft use instead of reading stock loadouts. */
export const MISSILE_SIZES = [1, 2, 3, 4];
export const DEFAULT_MIS = 8, MAX_MIS = 999;

/** "Ship Ammunition - Size N" commodities a line can stand for (the files use 1 to 7 today) */
export const AMMO_SIZES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const ammoLabel = (size: number) => `Ballistic ammo S${size}`;
const isAmmo = (key: string) => /^a\d+$/.test(key);

export const isFighter = (role: string | undefined) => /fighter|interceptor/i.test(role ?? "");
/** share of the carrier's own bounding box, per axis, a ship may take up and still count as fitting inside.
 * A model: the game files give no hangar size. A quarter keeps snubs and light craft in and other big ships out. */
export const FIT_SHARE = 0.25;
/** the ship's box fits in FIT_SHARE of the carrier's on every axis (false when either box is missing) */
export function fitsIn(s: RrrShip, carrier: RrrShip | undefined): boolean {
  const a = s.dim, b = carrier?.dim;
  if (!Array.isArray(a) || !Array.isArray(b) || a.some((x) => !(x > 0)) || b.some((x) => !(x > 0))) return false;
  return a.every((x, i) => x <= b[i] * FIT_SHARE);
}
/** ships offered for a carrier's fleet: fighters, and whatever fits inside it; never the carrier itself */
export const serviceable = (s: RrrShip, carrier: RrrShip | undefined) => s.id !== carrier?.id && (isFighter(s.role) || fitsIn(s, carrier));

const num = (v: unknown) => (typeof v === "number" && isFinite(v) && v > 0 ? v : 0);
export const fleetOf = (d: RrrData, fleet: [string, number][]) => {
  const by = new Map(d.ships.map((s) => [s.id, s]));
  return fleet.flatMap(([id, n]) => { const s = by.get(id); return s && n > 0 ? [{ s, n }] : []; });
};

/** supply lines for ONE service of every ship in the fleet (state.services multiplies them in `plan`) */
export function linesFor(d: RrrData, fleet: [string, number][], k: Pick<Knobs, "dmg" | "fuel" | "ord" | "unit">): Line[] {
  const ships = fleetOf(d, fleet), r = d.rules;
  const sum = (f: (s: RrrShip) => number) => ships.reduce((a, { s, n }) => a + n * f(s), 0);
  const units = r.hpPerUnit > 0 ? (sum((s) => num(s.hp)) * k.dmg) / r.hpPerUnit : 0;
  const out: Line[] = [
    { key: "rmc", label: `Hull repair (${r.commodity})`, qty: units, unit: k.unit === "scu" ? "SCU" : "cSCU", scu: units * (k.unit === "scu" ? 1 : 0.01), kind: "model" },
    { key: "fuel", label: "Hydrogen fuel", qty: sum((s) => num(s.fuel)) * k.fuel, unit: "SCU", scu: sum((s) => num(s.fuel)) * k.fuel, kind: "model" },
    { key: "qt", label: "Quantum fuel", qty: sum((s) => num(s.qt)) * k.fuel, unit: "SCU", scu: sum((s) => num(s.qt)) * k.fuel, kind: "model" },
    { key: "decoys", label: "Decoys (flares)", qty: sum((s) => num(s.decoys)) * k.ord, unit: "rounds", scu: sum((s) => num(s.decoyScu)) * k.ord, kind: "data" },
    { key: "noise", label: "Noise", qty: sum((s) => num(s.noise)) * k.ord, unit: "rounds", scu: sum((s) => num(s.noiseScu)) * k.ord, kind: "data" },
  ];
  // ballistic rounds: one line per ammunition commodity; ships of a bake without the split go on one "rounds" line
  const ammo = new Map<number, { n: number; scu: number }>();
  let restN = 0, restScu = 0;
  for (const { s, n } of ships) {
    if (!Array.isArray(s.ammo)) { restN += n * num(s.rounds) * k.ord; restScu += n * num(s.roundsScu) * k.ord; continue; }
    for (const [size, count, scu] of s.ammo) {
      if (!AMMO_SIZES.includes(size)) continue;
      const cur = ammo.get(size) ?? { n: 0, scu: 0 };
      cur.n += n * num(count) * k.ord;
      cur.scu += n * num(scu) * k.ord;
      ammo.set(size, cur);
    }
  }
  for (const [size, v] of [...ammo].sort((a, b) => a[0] - b[0])) out.push({ key: `a${size}`, label: ammoLabel(size), qty: v.n, unit: "rounds", scu: v.scu, kind: "data" });
  out.push({ key: "rounds", label: "Ballistic rounds", qty: restN, unit: "rounds", scu: restScu, kind: "data" });
  return out.filter((l) => l.qty > 0 || l.key === "rmc" || l.key === "fuel" || l.key === "qt");
}

/** the missile stock: `each` of every size in MISSILE_SIZES the files give a volume for. Not per service. */
export function missileLines(r: RrrRules, each: number): Line[] {
  const n = Math.min(MAX_MIS, Math.max(0, Math.round(num(each))));
  if (!n) return [];
  return MISSILE_SIZES.flatMap((z) => { const v = num(r.missileScu?.[String(z)]); return v ? [{ key: `m${z}` as LineKey, label: `Missiles S${z}`, qty: n, unit: "missiles", scu: n * v, kind: "model" as const }] : []; });
}

export interface Plan {
  /** lines for all the services asked for */
  lines: (Line & { share: number })[];
  /** SCU of one service of the fleet, of the missile stock, and of everything */
  once: number; stock: number; total: number;
  capacity: number;
  /** capacity - total: negative = does not fit */
  free: number;
  /** whole services of the fleet the hold covers beside the missile stock (Infinity for an empty fleet) */
  covers: number;
}
export function plan(d: RrrData, fleet: [string, number][], k: Knobs, capacity: number): Plan {
  const n = Math.max(1, Math.round(k.services));
  const one = linesFor(d, fleet, k), once = one.reduce((a, l) => a + l.scu, 0);
  const mis = fleetOf(d, fleet).length ? missileLines(d.rules, k.mis) : [], stock = mis.reduce((a, l) => a + l.scu, 0), total = once * n + stock;
  const share = (x: number) => (capacity > 0 ? x / capacity : 0);
  const rounds = one.findIndex((l) => l.key === "rounds" || isAmmo(l.key)), at = rounds < 0 ? one.length : rounds;
  const lines = one.map((l) => ({ ...l, qty: l.qty * n, scu: l.scu * n, share: share(l.scu * n) }));
  lines.splice(at, 0, ...mis.map((l) => ({ ...l, share: share(l.scu) })));
  return { lines, once, stock, total, capacity, free: capacity - total, covers: once > 0 ? Math.max(0, Math.floor((capacity - stock) / once + 1e-9)) : Infinity };
}

/** supply lines whose amount aboard the pilot sets by hand, in SCU (missiles use Knobs.mis) */
const BASE_KEYS = ["rmc", "fuel", "qt", "decoys", "noise"] as const;
type BaseKey = (typeof BASE_KEYS)[number];
/** "rounds" is the one ballistic line of a bake without the per-size split, and of loads saved before it */
export type LoadKey = BaseKey | `a${number}` | "rounds";
export const LOAD_KEYS: readonly LoadKey[] = [...BASE_KEYS, ...AMMO_SIZES.map((z) => `a${z}` as const), "rounds"];
export type Load = Partial<Record<LoadKey, number>>;
export const MAX_LOAD = 1e6;
const BASE_LABEL: Record<BaseKey | "rounds", string> = { rmc: "Hull repair", fuel: "Hydrogen fuel", qt: "Quantum fuel", decoys: "Decoys (flares)", noise: "Noise", rounds: "Ballistic rounds" };
const loadLabel = (key: LoadKey) => (isAmmo(key) ? ammoLabel(Number(key.slice(1))) : BASE_LABEL[key as BaseKey | "rounds"]);
export function cleanLoad(v: unknown): Load {
  const out: Load = {};
  if (!v || typeof v !== "object") return out;
  for (const key of LOAD_KEYS) { const n = Number((v as Record<string, unknown>)[key]); if (Number.isFinite(n) && n > 0) out[key] = Math.min(MAX_LOAD, Math.round(n * 100) / 100); }
  return out;
}
export interface OwnLine extends Line {
  /** SCU one service of the fleet takes of this line (0: the fleet uses none, or a missile line) */
  need: number;
  /** services of the fleet this line lasts: scu / need. null when the fleet takes none of it */
  lasts: number | null;
  share: number;
}
export interface OwnPlan {
  lines: OwnLine[];
  total: number; capacity: number; free: number;
  /** whole services the load covers: the least over the lines the fleet draws on (Infinity: no fleet, or it draws on nothing) */
  covers: number;
  /** the line that runs out first, null when nothing is drawn on */
  first: LineKey | null;
}
/** a load set by hand: `load` SCU of each supply line plus the missile stock, and how many services of the fleet it lasts */
export function ownPlan(d: RrrData, fleet: [string, number][], k: Knobs, load: Load, capacity: number): OwnPlan {
  const r = d.rules, need = new Map(linesFor(d, fleet, k).map((l) => [l.key, l]));
  const share = (x: number) => (capacity > 0 ? x / capacity : 0);
  // a ballistic line shows when the fleet draws on that size or some of it is aboard; the other lines always
  const lines: OwnLine[] = LOAD_KEYS.filter((key) => (!isAmmo(key) && key !== "rounds") || need.has(key) || num(load[key]) > 0).map((key) => {
    const s = num(load[key]), n = need.get(key), per = n && n.scu > 0 ? n.qty / n.scu : key === "rmc" ? (k.unit === "scu" ? 1 : 100) : key === "decoys" ? num(r.decoysPerScu) : key === "noise" ? num(r.noisePerScu) : key === "rounds" || isAmmo(key) ? 0 : 1;
    const unit = key === "rmc" ? (k.unit === "scu" ? "SCU" : "cSCU") : key === "fuel" || key === "qt" ? "SCU" : "rounds";
    return { key, label: key === "rmc" ? `${BASE_LABEL.rmc} (${r.commodity})` : loadLabel(key), qty: s * per, unit, scu: s, kind: key === "rmc" || key === "fuel" || key === "qt" ? "model" as const : "data" as const, need: n?.scu ?? 0, lasts: n && n.scu > 0 ? s / n.scu : null, share: share(s) };
  });
  lines.push(...missileLines(r, k.mis).map((l) => ({ ...l, need: 0, lasts: null, share: share(l.scu) })));
  const total = lines.reduce((a, l) => a + l.scu, 0);
  let covers = Infinity, first: LineKey | null = null;
  for (const l of lines) if (l.lasts != null && l.lasts < covers) { covers = l.lasts; first = l.key; }
  return { lines, total, capacity, free: capacity - total, covers: isFinite(covers) ? Math.floor(covers + 1e-9) : Infinity, first };
}
/** cargo box sizes the game sells commodities in, SCU */
export const BOX_SIZES = [32, 24, 16, 8, 4, 2, 1];
/** 8 by default: a box that is partly used up can vanish with what is left in it, so small boxes lose less */
export const BOX_CAPS = [8, 16, 24, 32], DEFAULT_BOX = 8;
/** the fewest boxes for `v` SCU (rounded up to a whole SCU) with none larger than `cap`: [size, count], largest first.
 * A model: which sizes a grid takes and a shop sells differs by ship and terminal. */
export function boxesFor(v: number, cap = BOX_SIZES[0]): [number, number][] {
  const sizes = BOX_SIZES.filter((z) => z <= cap), n = Math.min(MAX_LOAD, Math.ceil(num(v) - 1e-9));
  if (!n || !sizes.length) return [];
  // the largest box as often as it goes while leaving a tail small enough to search, then the fewest boxes for the tail
  const big = sizes[0], lead = Math.max(0, Math.floor((n - 4 * big) / big)), tail = n - lead * big;
  const best: number[] = [0], pick: number[] = [0];
  for (let i = 1; i <= tail; i++) { best[i] = Infinity; for (const z of sizes) if (z <= i && best[i - z] + 1 < best[i]) { best[i] = best[i - z] + 1; pick[i] = z; } }
  const count = new Map<number, number>(lead ? [[big, lead]] : []);
  for (let i = tail; i > 0; i -= pick[i]) count.set(pick[i], (count.get(pick[i]) ?? 0) + 1);
  return [...count].sort((a, b) => b[0] - a[0]);
}
/** missile sizes small enough to go in a cargo box (a model: not measured in game); larger ones ride loose */
export const CRATE_MISSILES = [1, 2];
/** boxes for one line of a load: [] for a line that is not boxed (missiles above CRATE_MISSILES, nothing aboard) */
export const lineBoxes = (l: Pick<Line, "key" | "scu">, cap?: number): [number, number][] => (/^m\d+$/.test(l.key) && !CRATE_MISSILES.includes(Number(l.key.slice(1))) ? [] : boxesFor(l.scu, cap));
export const boxText = (b: [number, number][]) => b.map(([z, c]) => `${c} × ${z}`).join(" + ");

/** the load one plan asks for, as a hand-set load: every line rounded up to a whole SCU */
export const loadOf = (p: Plan): Load => cleanLoad(Object.fromEntries(p.lines.filter((l) => (LOAD_KEYS as readonly string[]).includes(l.key)).map((l) => [l.key, Math.ceil(l.scu - 1e-9)])));

/** what one SCU of hold holds, per supply line */
export function yields(r: RrrRules, unit: RmcUnit): { label: string; per: number; unit: string; kind: "data" | "model" }[] {
  return [
    { label: `${r.commodity} (hull repair)`, per: r.hpPerUnit * (unit === "scu" ? 1 : 100), unit: "hull health", kind: "model" as const },
    { label: "Decoys (flares)", per: r.decoysPerScu, unit: "rounds", kind: "data" as const },
    { label: "Noise", per: r.noisePerScu, unit: "rounds", kind: "data" as const },
    ...Object.entries(r.missileScu ?? {}).map(([s, v]) => [Number(s), v] as const).filter(([s, v]) => MISSILE_SIZES.includes(s) && v > 0).sort((a, b) => a[0] - b[0])
      .map(([s, v]) => ({ label: `Missiles S${s}`, per: 1 / v, unit: "missiles", kind: "model" as const })),
  ];
}

// ---- view state (URL) ----
export const LS_KEY = "lab:rrr:v1";
export interface RrrState extends Knobs { channel: string; carrier: string; /** hold override, SCU; null = the carrier's own */ cap: number | null; fleet: [string, number][]; /** offer every ship for the fleet, not only fighters and ships that fit in the carrier */ all: boolean; /** the load is set by hand (`load`), not worked out from the fleet */ own: boolean; load: Load; /** the largest cargo box to pack the load in, SCU */ box: number }
export const DEFAULT: RrrState = { channel: "live", carrier: "", cap: null, fleet: [], dmg: 0.5, fuel: 1, ord: 1, services: 1, unit: "scu", mis: DEFAULT_MIS, all: false, own: false, load: {}, box: DEFAULT_BOX };
export const MAX_FLEET = 24, MAX_COUNT = 99, MAX_SERVICES = 50;
export interface Saved { carrier?: string; fleet?: [string, number][]; load?: Load }

const pct = (q: URLSearchParams, key: string, def: number) => { const v = Number(q.get(key)); return q.has(key) && Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) / 100 : def; };
export function cleanFleet(v: unknown): [string, number][] {
  if (!Array.isArray(v)) return [];
  const out = new Map<string, number>();
  for (const e of v) {
    if (!Array.isArray(e) || typeof e[0] !== "string" || !/^[\w-]{1,80}$/.test(e[0])) continue;
    const n = Math.round(Number(e[1]));
    if (Number.isFinite(n) && n > 0) out.set(e[0], Math.min(MAX_COUNT, (out.get(e[0]) ?? 0) + n));
  }
  return [...out].slice(0, MAX_FLEET);
}
export function parseState(search: string, saved: Saved = {}): RrrState {
  const q = new URLSearchParams(search);
  const cap = Number(q.get("cap")), n = Number(q.get("n")), mis = Number(q.get("mis"));
  const fleet = q.has("fleet") ? cleanFleet((q.get("fleet") ?? "").split(",").filter(Boolean).map((p) => { const i = p.lastIndexOf(":"); return i < 0 ? [p, 1] : [p.slice(0, i), Number(p.slice(i + 1))]; })) : cleanFleet(saved.fleet);
  return {
    channel: q.get("channel") || DEFAULT.channel,
    carrier: q.get("carrier") || (typeof saved.carrier === "string" ? saved.carrier : "") || DEFAULT.carrier,
    cap: q.has("cap") && Number.isFinite(cap) && cap > 0 ? Math.min(1e6, cap) : null,
    fleet,
    dmg: pct(q, "dmg", DEFAULT.dmg), fuel: pct(q, "fuel", DEFAULT.fuel), ord: pct(q, "ord", DEFAULT.ord),
    services: q.has("n") && Number.isFinite(n) ? Math.min(MAX_SERVICES, Math.max(1, Math.round(n))) : DEFAULT.services,
    unit: q.get("unit") === "cscu" ? "cscu" : DEFAULT.unit,
    mis: q.has("mis") && Number.isFinite(mis) ? Math.min(MAX_MIS, Math.max(0, Math.round(mis))) : DEFAULT.mis,
    all: q.get("all") === "1",
    own: q.get("own") === "1",
    load: q.has("load") ? cleanLoad(Object.fromEntries((q.get("load") ?? "").split(",").map((p) => p.split(":")))) : cleanLoad(saved.load),
    box: BOX_CAPS.includes(Number(q.get("box"))) ? Number(q.get("box")) : DEFAULT.box,
  };
}
export function toQuery(st: RrrState): string {
  const q = new URLSearchParams(), p = (v: number) => String(Math.round(v * 100));
  if (st.channel !== "live") q.set("channel", st.channel);
  if (st.carrier) q.set("carrier", st.carrier);
  if (st.cap != null) q.set("cap", String(st.cap));
  if (st.fleet.length) q.set("fleet", st.fleet.map(([id, n]) => `${id}:${n}`).join(","));
  if (p(st.dmg) !== p(DEFAULT.dmg)) q.set("dmg", p(st.dmg));
  if (p(st.fuel) !== p(DEFAULT.fuel)) q.set("fuel", p(st.fuel));
  if (p(st.ord) !== p(DEFAULT.ord)) q.set("ord", p(st.ord));
  if (st.services !== DEFAULT.services) q.set("n", String(st.services));
  if (st.unit !== DEFAULT.unit) q.set("unit", st.unit);
  if (st.mis !== DEFAULT.mis) q.set("mis", String(st.mis));
  if (st.all) q.set("all", "1");
  if (st.own) q.set("own", "1");
  if (st.box !== DEFAULT.box) q.set("box", String(st.box));
  const load = LOAD_KEYS.flatMap((key) => (st.load[key] ? [`${key}:${st.load[key]}`] : []));
  if (load.length) q.set("load", load.join(","));
  return q.toString().replace(/%2C/g, ",").replace(/%3A/g, ":");
}

/** SCU with the precision a hold is read at: "0.25", "12.4", "1,374" */
export const scu = (v: number) => (!isFinite(v) ? "∞" : Math.abs(v) >= 100 ? Math.round(v).toLocaleString("en-US") : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));
