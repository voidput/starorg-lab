// Stat functions over a resolved build. Pure maths, no DOM. Every number is either game data copied from
// loadout*.json / ttk*.json or a model choice; the model choices (and their defaults) are listed in MODEL below so the
// pages that show them (workbench, stealth, ranking) tag them the same way.
// With an allocation (pips.ts) every part runs on the segments it gets; without one, at its full power request.
import { dmgTotal, onShip, type TtkGun, type Volley } from "../ttkmodel.ts";
import { itemOf, ttkGunOf, ttkMissileOf, type ChannelData, type Resolved, type Row } from "./resolve.ts";
import type { Alloc } from "./pips.ts";
import type { Item, PowerCat, Vec3 } from "./schema.ts";

/** The model choices the stat functions make, with the words the pages show next to the numbers. */
export const MODEL = {
  bands: "Power bands: the highest registered band starting at or under the segments given sets the item's output (0.7 / 0.85 / 1.0); under powerMin × power the item is off. Inference in the dataset docs.",
  pips: "Segments, minimums, the weapon pool, the engine request and how many shield generators run at once are game data. How a group's segments are shared between its parts (minimum first, then evenly) is a choice of this page.",
  sumShields: "Shield pool = sum of the generators' MaxShieldHealth; regen = sum of MaxShieldRegen × band.",
  dps: "Burst = sum of the guns' listed DPS; sustained = sum of their sustained DPS with each energy gun's capacitor scaled by the weapon-pip share min(1, pips / draw) (community rule, as on Time to kill).",
  emission: "Estimate: a part's EM and IR are scaled by the share of its segments it gets, the power plants' by the share of theirs in use. The game files hold no curve for this. Firing, boosting and engine heat are not in the files as numbers, so the real figures run higher in a fight.",
  noticed: "Estimate: the strongest of EM, IR and cross section, each times the radar's sensitivity to it (game data), read as metres. That rule is what players measured, not a figure in the files. Gas clouds and asteroid fields shorten it.",
  signature: "EM = sum of the powered items' EM × the armour's EM signal multiplier; IR likewise; CS = cross section per axis × the CS multiplier. That the game sums items and multiplies by armour is inference.",
  quantum: "Trip time: d/v + v/a when d > v²/a, else 2·√(d/a), a = stage-two acceleration (the dataset doc's estimate). Range = tank ÷ fuel requirement, a relative figure.",
  fit: "A slot takes what its port allows in the game files: its size range and, for guns and missiles, the types and tags it asks for. Parts nobody can buy, loot, craft or find on a ship are not offered. Gun mounts, missile racks and turrets stay as they are.",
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

/** segments given to one row: what the allocation deals it, else its full request */
const assignedOf = (cd: ChannelData, x: Row, al?: Alloc) => (al ? al.seg.get(x.key) ?? 0 : request(itemOf(cd.L, x.item), x.cat));
export const bandAt = (cd: ChannelData, x: Row, al?: Alloc) => { const it = itemOf(cd.L, x.item); return it ? bandOf(it, assignedOf(cd, x, al)) : 0; };

// ---------- defence ----------
export interface Defence { shield: number; regen: number; gens: number; faces: string | null; armor: number; hull: number | null; hullMin: number | null }
/** With an allocation only the generators that get power count (ships with three or more power two at once). */
export function defence(cd: ChannelData, r: Resolved, al?: Alloc): Defence {
  let shield = 0, regen = 0, gens = 0;
  for (const x of r.rows) {
    if (x.cat !== "shd" || !x.on) continue;
    const it = itemOf(cd.L, x.item);
    if (!it) continue;
    const band = bandAt(cd, x, al);
    if (al && !band) continue;
    gens += x.count;
    shield += (it.stats?.MaxShieldHealth ?? 0) * x.count;
    regen += (it.stats?.MaxShieldRegen ?? 0) * band * x.count;
  }
  return { shield, regen, gens, faces: r.ship.shieldFaces ?? null, armor: r.ship.armor.health, hull: r.ship.hull.health ?? null, hullMin: r.ship.hull.vitalMin ?? null };
}

// ---------- offence ----------
export interface Offence { burst: number; sustained: number; guns: number; missiles: number; missileDmg: number; pips: number | null; draw: number; share: number; missing: string[] }
/** Guns run through TTK's weapon-power rule with the weapon pips of the allocation (default: the full pool); no
 *  weapon pips at all = the guns are off. */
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
  const live = p === 0 && r.ship.pools.WeaponGun ? 0 : 1;
  const sus = (g: TtkGun) => g.sustained ?? g.dps ?? 0;
  return {
    burst: live * vs.reduce((a, v) => a + (v.gun.dps ?? 0) * v.count, 0),
    sustained: live * run.reduce((a, v) => a + sus(v.gun) * v.count, 0),
    guns: vs.reduce((a, v) => a + v.count, 0), missiles, missileDmg, pips: p, draw,
    share: ship?.wpn && draw > 0 ? Math.min(1, (ship.wpn.pips / draw) * (ship.wpn.powerRatio ?? 1)) : 1, missing,
  };
}

// ---------- signature ----------
export interface SigOpts {
  /** scale every part's EM and IR by the share of its power request the allocation gives it (MODEL.emission) */
  alloc?: Alloc;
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
  const al = opts.alloc, wpn = al?.groups.find((g) => g.cat === "wpn");
  const shareOf = (x: Row, it: Item) => {
    if (!al) return 1;
    if (x.cat === "pp") return al.supply > 0 ? Math.min(1, al.used / al.supply) : 0;
    if (x.cat === "gun" || x.cat === "tool") return wpn ? (al.pips.wpn ?? 0) / wpn.max : 1;
    if (x.cat === "qe") return 0; // only emits while it is switched on
    return it.power ? Math.min(1, (al.seg.get(x.key) ?? 0) / Math.ceil(it.power)) : 1;
  };
  for (const x of r.rows) {
    if (!x.on || !x.item) continue;
    const it = itemOf(cd.L, x.item);
    if (!it) continue;
    const scale = shareOf(x, it);
    const e = it.em * scale * x.count, i = it.ir * scale * x.count;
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

// ---------- detection ----------
export type RadarSize = 1 | 2 | 3;
export interface Noticed { front: number; side: number; above: number; why: "em" | "ir" | "cs" }
/** What a radar of this size makes of EM, IR and cross section: the sensitivities most obtainable radars of it have. */
export function radarSens(cd: ChannelData, size: RadarSize): { em: number; ir: number; cs: number } {
  const n = new Map<string, number>();
  for (const it of cd.L.items.rad ?? []) {
    const d = it.detect;
    if (it.size !== size || !Object.keys(it.pool).length || !d) continue;
    const key = JSON.stringify([d.em?.s ?? 0, d.ir?.s ?? 0, d.cs?.s ?? 0]);
    n.set(key, (n.get(key) ?? 0) + 1);
  }
  const [em, ir, cs] = JSON.parse([...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "[0,0,0]") as number[];
  return { em, ir, cs };
}
/** How far off a radar notices the ship, metres (MODEL.noticed). Cross section axes: x = from the side, y = from the
 *  front, z = from above. `why` = what gives it away head on. */
export function noticed(sig: Pick<Signature, "em" | "ir" | "cs">, s: { em: number; ir: number; cs: number }): Noticed {
  const em = sig.em * s.em, ir = sig.ir * s.ir, cs = (v: number | undefined) => (v ?? 0) * s.cs;
  const at = (v: number | undefined) => Math.max(em, ir, cs(v));
  const front = at(sig.cs?.y);
  return { front, side: at(sig.cs?.x), above: at(sig.cs?.z), why: front === cs(sig.cs?.y) ? "cs" : front === em ? "em" : "ir" };
}

// ---------- cooling ----------
/** Coolant supply: Σ coolantOutput × band modifier. Demand is not in the records, so no overheat claim. */
export function cooling(cd: ChannelData, r: Resolved, al?: Alloc): { supply: number; coolers: number } {
  let supply = 0, coolers = 0;
  for (const x of r.rows) {
    if (x.cat !== "cool" || !x.on) continue;
    const it = itemOf(cd.L, x.item);
    if (!it) continue;
    coolers += x.count;
    supply += (it.stats?.coolantOutput ?? 0) * bandAt(cd, x, al) * x.count;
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
