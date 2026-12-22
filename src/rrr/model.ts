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
  /** ballistic gun rounds and the SCU they convert to */
  rounds: number; roundsScu: number;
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

export type LineKey = "rmc" | "fuel" | "qt" | "decoys" | "noise" | "rounds" | `m${number}`;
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
  out.push({ key: "rounds", label: "Ballistic rounds", qty: sum((s) => num(s.rounds)) * k.ord, unit: "rounds", scu: sum((s) => num(s.roundsScu)) * k.ord, kind: "data" });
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
  const rounds = one.findIndex((l) => l.key === "rounds"), at = rounds < 0 ? one.length : rounds;
  const lines = one.map((l) => ({ ...l, qty: l.qty * n, scu: l.scu * n, share: share(l.scu * n) }));
  lines.splice(at, 0, ...mis.map((l) => ({ ...l, share: share(l.scu) })));
  return { lines, once, stock, total, capacity, free: capacity - total, covers: once > 0 ? Math.max(0, Math.floor((capacity - stock) / once + 1e-9)) : Infinity };
}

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
export interface RrrState extends Knobs { channel: string; carrier: string; /** hold override, SCU; null = the carrier's own */ cap: number | null; fleet: [string, number][]; /** offer every ship for the fleet, not only fighters and ships that fit in the carrier */ all: boolean }
export const DEFAULT: RrrState = { channel: "live", carrier: "", cap: null, fleet: [], dmg: 0.5, fuel: 1, ord: 1, services: 1, unit: "scu", mis: DEFAULT_MIS, all: false };
export const MAX_FLEET = 24, MAX_COUNT = 99, MAX_SERVICES = 50;
export interface Saved { carrier?: string; fleet?: [string, number][] }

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
  return q.toString().replace(/%2C/g, ",").replace(/%3A/g, ":");
}

/** SCU with the precision a hold is read at: "0.25", "12.4", "1,374" */
export const scu = (v: number) => (!isFinite(v) ? "∞" : Math.abs(v) >= 100 ? Math.round(v).toLocaleString("en-US") : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));
