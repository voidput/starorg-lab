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
  const sizes = new Map<number, { n: number; scu: number }>();
  for (const { s, n } of ships) for (const m of Array.isArray(s.missiles) ? s.missiles : []) {
    const [size, count, scu] = m;
    const cur = sizes.get(size) ?? { n: 0, scu: 0 };
    cur.n += n * num(count) * k.ord;
    cur.scu += n * (num(scu) || num(count) * num(r.missileScu?.[String(size)])) * k.ord;
    sizes.set(size, cur);
  }
  for (const [size, v] of [...sizes].sort((a, b) => a[0] - b[0])) out.push({ key: `m${size}`, label: `Missiles S${size}`, qty: v.n, unit: "missiles", scu: v.scu, kind: "model" });
  // ballistic rounds: one line per ammunition commodity; ships of a bake without the split go on one "rounds" line
  const ammo = new Map<number, { n: number; scu: number }>();
  let restN = 0, restScu = 0;
  for (const { s, n } of ships) {
    if (!Array.isArray(s.ammo)) { restN += n * num(s.rounds) * k.ord; restScu += n * num(s.roundsScu) * k.ord; continue; }
    for (const [size, count, scu] of s.ammo) {
      const cur = ammo.get(size) ?? { n: 0, scu: 0 };
      cur.n += n * num(count) * k.ord;
      cur.scu += n * num(scu) * k.ord;
      ammo.set(size, cur);
    }
  }
  for (const [size, v] of [...ammo].sort((a, b) => a[0] - b[0])) out.push({ key: `a${size}`, label: `Ballistic ammo S${size}`, qty: v.n, unit: "rounds", scu: v.scu, kind: "data" });
  out.push({ key: "rounds", label: "Ballistic rounds", qty: restN, unit: "rounds", scu: restScu, kind: "data" });
  return out.filter((l) => l.qty > 0 || l.key === "rmc" || l.key === "fuel" || l.key === "qt");
}

export interface Plan {
  /** lines for all the services asked for */
  lines: (Line & { share: number })[];
  /** SCU of one service of the fleet, and of all of them */
  once: number; total: number;
  capacity: number;
  /** capacity - total: negative = does not fit */
  free: number;
  /** whole services of the fleet the hold covers (Infinity for an empty fleet) */
  covers: number;
}
export function plan(d: RrrData, fleet: [string, number][], k: Knobs, capacity: number): Plan {
  const n = Math.max(1, Math.round(k.services));
  const one = linesFor(d, fleet, k), once = one.reduce((a, l) => a + l.scu, 0), total = once * n;
  return {
    lines: one.map((l) => ({ ...l, qty: l.qty * n, scu: l.scu * n, share: capacity > 0 ? (l.scu * n) / capacity : 0 })),
    once, total, capacity, free: capacity - total, covers: once > 0 ? Math.floor(capacity / once + 1e-9) : Infinity,
  };
}

/** what one SCU of hold holds, per supply line */
export function yields(r: RrrRules, unit: RmcUnit): { label: string; per: number; unit: string; kind: "data" | "model" }[] {
  return [
    { label: `${r.commodity} (hull repair)`, per: r.hpPerUnit * (unit === "scu" ? 1 : 100), unit: "hull health", kind: "model" as const },
    { label: "Decoys (flares)", per: r.decoysPerScu, unit: "rounds", kind: "data" as const },
    { label: "Noise", per: r.noisePerScu, unit: "rounds", kind: "data" as const },
    ...Object.entries(r.missileScu ?? {}).map(([s, v]) => [Number(s), v] as const).filter(([s, v]) => s > 0 && v > 0).sort((a, b) => a[0] - b[0])
      .map(([s, v]) => ({ label: `Missiles S${s}`, per: 1 / v, unit: "missiles", kind: "model" as const })),
  ];
}

// ---- view state (URL) ----
export const LS_KEY = "lab:rrr:v1";
export interface RrrState extends Knobs { channel: string; carrier: string; /** hold override, SCU; null = the carrier's own */ cap: number | null; fleet: [string, number][] }
export const DEFAULT: RrrState = { channel: "live", carrier: "", cap: null, fleet: [], dmg: 0.5, fuel: 1, ord: 1, services: 1, unit: "scu" };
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
  const cap = Number(q.get("cap")), n = Number(q.get("n"));
  const fleet = q.has("fleet") ? cleanFleet((q.get("fleet") ?? "").split(",").filter(Boolean).map((p) => { const i = p.lastIndexOf(":"); return i < 0 ? [p, 1] : [p.slice(0, i), Number(p.slice(i + 1))]; })) : cleanFleet(saved.fleet);
  return {
    channel: q.get("channel") || DEFAULT.channel,
    carrier: q.get("carrier") || (typeof saved.carrier === "string" ? saved.carrier : "") || DEFAULT.carrier,
    cap: q.has("cap") && Number.isFinite(cap) && cap > 0 ? Math.min(1e6, cap) : null,
    fleet,
    dmg: pct(q, "dmg", DEFAULT.dmg), fuel: pct(q, "fuel", DEFAULT.fuel), ord: pct(q, "ord", DEFAULT.ord),
    services: q.has("n") && Number.isFinite(n) ? Math.min(MAX_SERVICES, Math.max(1, Math.round(n))) : DEFAULT.services,
    unit: q.get("unit") === "cscu" ? "cscu" : DEFAULT.unit,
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
  return q.toString().replace(/%2C/g, ",").replace(/%3A/g, ":");
}

/** SCU with the precision a hold is read at: "0.25", "12.4", "1,374" */
export const scu = (v: number) => (!isFinite(v) ? "∞" : Math.abs(v) >= 100 ? Math.round(v).toLocaleString("en-US") : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));
