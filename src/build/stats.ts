// Stat functions over a resolved build. Pure maths, no DOM. Every number is either game data copied from
// loadout*.json / ttk*.json or a model choice; the model choices (and their defaults) are listed in MODEL below so the
// pages that show them (workbench, stealth, ranking) tag them the same way.
// Phase 1 (stock viewer): every consumer runs at its full power request (the pip allocation is phase 4).
import { dmgTotal, onShip, type TtkGun, type Volley } from "../ttkmodel.ts";
import { itemOf, ttkGunOf, ttkMissileOf, type ChannelData, type Resolved, type Row } from "./resolve.ts";
import type { Item, PowerCat, Vec3 } from "./schema.ts";

/** The model choices the stat functions make, with the words the pages show next to the numbers. */
export const MODEL = {
  bands: "Power bands: the highest registered band starting at or under the segments given sets the item's output (0.7 / 0.85 / 1.0); under powerMin × power the item is off. Inference in the dataset docs.",
  fullPower: "Every consumer gets its full request (the pip allocation comes in a later phase), so each runs in its top band.",
  sumShields: "Shield pool = sum of the generators' MaxShieldHealth; regen = sum of MaxShieldRegen × band.",
  dps: "Burst = sum of the guns' listed DPS; sustained = sum of their sustained DPS with each energy gun's capacitor scaled by the weapon-pip share min(1, pips / draw) (community rule, as on Time to kill).",
  signature: "EM = sum of the powered items' EM × the armour's EM signal multiplier; IR likewise; CS = cross section per axis × the CS multiplier. That the game sums items and multiplies by armour is inference.",
  quantum: "Trip time: d/v + v/a when d > v²/a, else 2·√(d/a), a = stage-two acceleration (the dataset doc's estimate). Range = tank ÷ fuel requirement, a relative figure.",
  fit: "Fit rule: same category and the stock item's size (port limits are not in the data).",
} as const;

// ---------- power ----------
/** Segments an item asks for: its `power` (quantum drives ask in standard units: rounded up to whole segments). */
export const request = (it: Pick<Item, "power"> | undefined, cat?: string) => (it?.power == null ? 0 : cat === "qd" ? Math.ceil(it.power) : it.power);

/** Band modifier at `assigned` segments: 0 = off (under powerMin × power), else the highest registered band whose start
 *  is at or under the assignment; an item with no bands runs at 1 once it is on; an item that asks for nothing at 1. */
export function bandOf(it: Pick<Item, "power" | "powerMin" | "bands">, assigned: number): number {
  if (!it.power) return 1;
  // powerMin is a baked ratio (4 dp: 2/3 -> 0.6667), so compare against the minimum in segments rounded to 0.01
  const min = Math.round((it.powerMin ?? 0) * it.power * 100) / 100;
  if (assigned <= 0 || assigned < min - 1e-6) return 0;
  if (!it.bands?.length) return 1;
  let best: number | null = null, at = -Infinity;
  for (const b of it.bands) if (!b.unreg && b.start <= assigned + 1e-9 && b.start >= at) { at = b.start; best = b.mod; }
  return best ?? 0;
}

const CAT_POWER: Partial<Record<string, PowerCat>> = { shd: "shd", qd: "qd", rad: "rad", ls: "ls", cool: "cool" };
export interface PowerBudget {
  /** segments the powered plants make (Σ powerOutput) */
  supply: number;
  /** segments each category asks for at full request; thr = null (flight-controller power is not in the data) */
  req: Record<PowerCat, number | null>;
  /** Σ of the known requests */
  total: number;
}
/** Supply against requests. Weapons ask for the ship's WeaponGun pool (pips), not their own draw: the scale between
 *  segments and the standard units guns ask in is unknown. */
export function powerBudget(cd: ChannelData, r: Resolved): PowerBudget {
  const req: Record<PowerCat, number | null> = { wpn: r.ship.pools.WeaponGun ?? 0, thr: null, shd: 0, qd: 0, rad: 0, ls: 0, cool: 0 };
  let supply = 0;
  for (const x of r.rows) {
    if (!x.on) continue;
    const it = itemOf(cd.L, x.item);
    if (x.cat === "pp") supply += (it?.stats?.powerOutput ?? 0) * x.count;
    const pc = CAT_POWER[x.cat];
    if (pc) req[pc] = (req[pc] ?? 0) + request(it, x.cat) * x.count;
  }
  return { supply, req, total: Object.values(req).reduce<number>((a, v) => a + (v ?? 0), 0) };
}

/** segments given to one row: phase 1 = its full request (the model default) */
const assignedOf = (cd: ChannelData, x: Row) => request(itemOf(cd.L, x.item), x.cat);
const bandAt = (cd: ChannelData, x: Row) => { const it = itemOf(cd.L, x.item); return it ? bandOf(it, assignedOf(cd, x)) : 0; };

// ---------- defence ----------
export interface Defence { shield: number; regen: number; gens: number; faces: string | null; armor: number; hull: number | null; hullMin: number | null }
export function defence(cd: ChannelData, r: Resolved): Defence {
  let shield = 0, regen = 0, gens = 0;
  for (const x of r.rows) {
    if (x.cat !== "shd" || !x.on) continue;
    const it = itemOf(cd.L, x.item);
    if (!it) continue;
    gens += x.count;
    shield += (it.stats?.MaxShieldHealth ?? 0) * x.count;
    regen += (it.stats?.MaxShieldRegen ?? 0) * bandAt(cd, x) * x.count;
  }
  return { shield, regen, gens, faces: r.ship.shieldFaces ?? null, armor: r.ship.armor.health, hull: r.ship.hull.health ?? null, hullMin: r.ship.hull.vitalMin ?? null };
}

// ---------- offence ----------
export interface Offence { burst: number; sustained: number; guns: number; missiles: number; missileDmg: number; pips: number | null; draw: number; share: number; missing: string[] }
/** Guns run through TTK's weapon-power rule with the weapon pips of the allocation (phase 1: the full pool). */
export function offence(cd: ChannelData, r: Resolved, pips?: number): Offence {
  const missing: string[] = [];
  const vs: Volley[] = [];
  let missiles = 0, missileDmg = 0;
  for (const x of r.rows) {
    if (!x.on || !x.item) continue;
    if (x.cat === "gun") {
      const g = ttkGunOf(cd.T, x.item);
      if (!g) { missing.push(x.item); continue; }
      const have = vs.find((v) => v.gun.id === g.id);
      if (have) have.count += x.count; else vs.push({ gun: g, count: x.count });
    } else if (x.cat === "msl") {
      const m = ttkMissileOf(cd.T, x.item);
      if (!m) { missing.push(x.item); continue; }
      missiles += x.count;
      missileDmg += dmgTotal(m.dmg) * x.count;
    }
  }
  const t = cd.T?.ships.find((s) => s.id === r.ship.id);
  const p = pips ?? r.ship.pools.WeaponGun ?? null;
  const ship = t ? { ...t, guns: vs.map((v) => ({ id: v.gun.id, count: v.count })), ...(t.wpn && p != null ? { wpn: { ...t.wpn, pips: p } } : {}) } : undefined;
  const run = onShip(ship, cd.T?.guns ?? [], vs);
  const draw = vs.reduce((a, v) => a + (v.gun.power ?? 0) * v.count, 0);
  const sus = (g: TtkGun) => g.sustained ?? g.dps ?? 0;
  return {
    burst: vs.reduce((a, v) => a + (v.gun.dps ?? 0) * v.count, 0),
    sustained: run.reduce((a, v) => a + sus(v.gun) * v.count, 0),
    guns: vs.reduce((a, v) => a + v.count, 0), missiles, missileDmg, pips: p, draw,
    share: ship?.wpn && draw > 0 ? Math.min(1, (ship.wpn.pips / draw) * (ship.wpn.powerRatio ?? 1)) : 1, missing,
  };
}

// ---------- signature ----------
export interface SigOpts {
  /** scale each item's EM by its band modifier at the assigned power (off by default: not known to happen) */
  emWithPower?: boolean;
}
export interface Signature {
  em: number; ir: number; cs: Vec3 | null;
  /** before the armour multipliers */
  raw: { em: number; ir: number };
  /** per row: what each powered item adds before the multipliers (stealth's per-item audit) */
  items: { key: string; item: string; em: number; ir: number }[];
  /** byStateEstimate.Online minus the stock items: what the listed items do not explain (thruster EM), not in em / ir */
  unattributed: { em: number; ir: number } | null;
  mult: { em: number; ir: number; cs: number };
}
/** One signature function for every page (workbench totals, stealth per-item audit), same defaults everywhere. */
export function signature(cd: ChannelData, r: Resolved, opts: SigOpts = {}): Signature {
  const items: Signature["items"] = [];
  let em = 0, ir = 0;
  for (const x of r.rows) {
    if (!x.on || !x.item) continue;
    const it = itemOf(cd.L, x.item);
    if (!it) continue;
    const scale = opts.emWithPower ? bandAt(cd, x) : 1;
    const e = it.em * scale * x.count, i = it.ir * x.count;
    if (e || i) items.push({ key: x.key, item: x.item, em: e, ir: i });
    em += e; ir += i;
  }
  const m = r.ship.signature.mult, cs = r.ship.signature.cs, u = r.ship.signature.unattributed;
  return {
    em: em * m.em, ir: ir * m.ir, raw: { em, ir }, items,
    cs: cs ? { x: cs.x * m.cs, y: cs.y * m.cs, z: cs.z * m.cs } : null,
    unattributed: u && (u.em != null || u.ir != null) ? { em: u.em ?? 0, ir: u.ir ?? 0 } : null, mult: m,
  };
}

// ---------- cooling ----------
/** Coolant supply: Σ coolantOutput × band modifier. Demand is not in the records, so no overheat claim. */
export function cooling(cd: ChannelData, r: Resolved): { supply: number; coolers: number } {
  let supply = 0, coolers = 0;
  for (const x of r.rows) {
    if (x.cat !== "cool" || !x.on) continue;
    const it = itemOf(cd.L, x.item);
    if (!it) continue;
    coolers += x.count;
    supply += (it.stats?.coolantOutput ?? 0) * bandAt(cd, x) * x.count;
  }
  return { supply, coolers };
}

// ---------- quantum ----------
export interface Quantum { drive: string; speed: number; spool: number; cooldown: number; fuelReq: number; accel: number; tank: number | null; range: number | null }
export function quantum(cd: ChannelData, r: Resolved): Quantum | null {
  const x = r.rows.find((y) => y.cat === "qd" && y.on && y.item);
  const it = x ? itemOf(cd.L, x.item) : undefined;
  const s = it?.stats;
  if (!it || !s?.driveSpeed) return null;
  const tank = r.ship.totals.quantumFuel ?? null;
  const fuelReq = s.quantumFuelRequirement ?? 0;
  return { drive: it.id, speed: s.driveSpeed, spool: s.spoolUpTime ?? 0, cooldown: s.cooldownTime ?? 0, fuelReq, accel: s.stageTwoAccelRate ?? 0,
    tank, range: tank != null && fuelReq > 0 ? tank / fuelReq : null };
}
/** Seconds to travel `d` metres at top speed `v` with acceleration `a` (accelerate, cruise, brake). */
export function tripTime(d: number, v: number, a: number): number {
  if (!(d > 0) || !(v > 0) || !(a > 0)) return 0;
  return d > (v * v) / a ? d / v + v / a : 2 * Math.sqrt(d / a);
}
