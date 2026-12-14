// Time-to-kill model (ttk.html). Pure math, no DOM. Data: public/ttk.json (scripts/build_ttk.py).
//
// Damage path for one hit, per damage type (sc-gamedata docs/datacore/damage-health.md, steps 3-7):
// 1. Shield (while its pool has health): it takes `absorption` of the hit (all energy / distortion /
//    thermal, 0-45 % of physical), cut by `resistance` (physical 0-25 %, distortion 75-95 %) before it
//    leaves the pool. The rest (55 %+ of physical) carries on. Data.
//    Which end of each [min, max] applies is not in the records: "max" uses max always, "scale" lerps
//    min -> max with the shield's health fraction. Hypothesis.
// 2. Armour deflection: what reaches the hull at or under `deflection` (per hit, per type) does nothing. Hypothesis
//    (threshold, not subtraction). The records carry an armorDeflection.healthCurve that would scale it with armour
//    health, but it is empty on every armour: "fixed" is the data reading, "scale" / "gone" are what-ifs (Opts.deflect).
//    Opts.bleedResist: shield resistance also cuts the bleed-through. Opts.poolBy: which multipliers the pool takes.
//    Opts.hullOrder "graded" (page default): while the pool has health the hull takes the hit x the armour damage
//    multiplier x (25 % + 75 % x the share of armour gone, this hit included). A community formula, not in the records.
//    Opts.hullOrder "together": while the pool has health the hull ALSO takes the hit x the armour damage multiplier.
// 3. Armour pool (`armor.hp`) takes the hit x the pool resistance (durability.resistances: physical 0.81,
//    energy 1.21 on the Gladius) until it is empty. Hypothesis: the split between armour pool and hull is
//    not in the records.
// 4. Hull: after the armour pool, hits x the armour damage multiplier (physical 0.75, energy 0.6) come off the hull.
//    Hull part health is in the vehicle XML (not DataCore), so the page takes it as an input. Hypothesis.
// 5. Components (partTtk): a round goes `pen` metres into the ship (ammo basePenetrationDistance). What got past
//    the shield and the deflection threshold, x the ship's componentPenetrationDamageMultiplier x the component's
//    own damage multiplier, comes off the component. Alpha 4.5 patch notes: "Armor percentage modifies weapon
//    penetration linearly (100% armor = no penetration, 0% = maximum)", so both the damage and the depth reached are
//    scaled by the share of the armour pool already gone (Opts.pen "armor"; "ignore" = the pool is not in the way).
//    Hypothesis on the exact form: the notes give the rule, not the formula; how deep a component sits is not in
//    the records (the page takes a depth).
// Shield regen: `regen`/s once `damagedDelay` s pass with no hit, or `downedDelay` s after the pool hit 0.

export type DmgType = "physical" | "energy" | "distortion" | "thermal" | "biochemical" | "stun";
export type Dmg = Partial<Record<DmgType, number>>;
export type Span = Partial<Record<DmgType, [number, number]>>;

export interface ShieldRules { absorption: Span; resistance: Span }
export interface TtkShip {
  id: string; name: string; size?: number; role?: string;
  shield: { hp: number; regen: number; damagedDelay: number; downedDelay: number; faces: number; gens: number };
  armor: { hp: number; deflection: Dmg; mult: Dmg; pool: Dmg };
  hullNorm?: number;
  guns: { id: string; count: number }[];
  missiles: { id: string; count: number }[];
  /** missile controllers (maxArmed per salvo, cooldown s) + shortest rack launchDelay; from ordnance.json */
  launch?: { missile: Controller; torpedo: Controller; rackDelay: number | null };
  /** missiles the stock racks accept, with slot counts; from ordnance.json */
  fits?: { id: string; slots: number }[];
  /** VehicleComponentParams.componentPenetrationDamageMultiplier (0.3 small ships .. 1.0 capitals) */
  compPen?: number;
  /** health of the vehicle XML part whose death destroys the ship, and that part's name (absent in older data) */
  hull?: number; hullPart?: string | null;
  /** the weakest part that destroys the ship, when it is weaker than the main one (a nose, a tail) */
  hullMin?: number; hullMinPart?: string | null;
  crew?: number | null;
  /** weapon power pips, and the ship's engineering-buff multipliers (absent = 1): on the share of their draw the guns
   *  get (powerRatio), on every gun's capacitor size (ammoLoad) and on its recharge (regen) */
  wpn?: { pips: number; powerRatio?: number; ammoLoad?: number; regen?: number };
  /** who fires which stock guns: one per hardpoint (pilot hull guns, manned / remote gunner turrets, AI turrets) */
  stations?: {
    port: string; control: "pilot" | "manned" | "remote" | "ai" | "pdc"; guns: { id: string; count: number }[];
    /** vehicle XML: the port's control tag, the seat that shares it, and whether that seat is the pilot's */
    tag?: string; seat?: string; pilot?: boolean;
  }[];
  /** stock components with health (from fire.json) */
  parts?: TtkPart[];
}
export interface TtkPart { slot: string; type: string; name: string; size?: number; count: number; hp: number; mult: Dmg }
export interface Controller { maxArmed: number; cooldown: number }
export interface TtkGun {
  id: string; name: string; size: number; mfr?: string; dmg: Dmg; rate: number;
  dps?: number; sustained?: number; burst?: { shots?: number; seconds?: number; limit?: string }; range?: number; speed?: number;
  /** ammo penetrationParams: basePenetrationDistance (m) and the radius of the penetration volume (m) */
  pen?: number; penR?: number;
  /** continuous beam: dmg is one tick of its damage per second, rate the ticks per minute */
  beam?: boolean;
  /** weapon power it draws from the ship's pool */
  power?: number;
  /** energy guns: own capacitor at full weapon power, before the ship scales it (shots, shots/s, s before it recharges) */
  cap?: { shots: number; regen: number; cool: number };
  /** projectiles per shot (scatterguns: 8). dmg is the whole shot; each pellet is its own hit of dmg / pellets */
  pellets?: number;
  /** where it can be had (absent = not baked): a crafting blueprint, loot / reward data, stock on ships. {} = no known source */
  src?: { craft?: boolean; loot?: boolean; ships?: string[]; shipCount?: number };
}
/** A player can get this gun somehow. Unknown (older data) counts as yes. */
export const attainable = (g: TtkGun) => !g.src || !!(g.src.craft || g.src.loot || g.src.ships?.length);
export interface TtkMissile {
  id: string; name: string; size: number; dmg: Dmg; radius?: number; speed?: number; signal?: string;
  /** from ordnance.json when the missile is there */
  kind?: "missile" | "torpedo"; armTime?: number; lockTime?: number; lifetime?: number;
}
export interface TtkData { channel: string; build: string; ordnanceBuild?: string | null; shieldRules: ShieldRules; guns: TtkGun[]; missiles: TtkMissile[]; ships: TtkShip[] }

export interface Opts {
  /** Hull health to kill (0 / undefined: stop once the armour pool is empty). */
  hull?: number;
  /** Quadrant shields: fight one face (pool and regen ÷ faces). */
  oneFace?: boolean;
  /** Which end of absorption / resistance applies. "max": the top of both. "scale": both follow the shield's health.
   *  "share": absorption follows the shield's health, resistance stays at its top. */
  absorb?: "max" | "scale" | "share";
  /** Shield regen on. */
  regen?: boolean;
  /** Armour deflection as the armour pool wears down. "fixed": always the full value (the records author no health
   *  curve). "scale": x the pool's health fraction, so smaller rounds start to bite as it weakens. "gone": full until
   *  the pool is empty, then none. */
  deflect?: "fixed" | "scale" | "gone";
  /** bleedResist: shield resistance also cuts
   *  what bleeds through a standing shield. poolBy: the armour pool takes damage x its own health-pool resistances
   *  ("pool": 4.10 notes, "damage dealt to the armor itself also now runs through the health component's own
   *  resistance") or x the armour damage multiplier ("mult"), or x both ("both"). */
  bleedResist?: boolean;
  poolBy?: "pool" | "mult" | "both";
  /** Hull behind an empty armour pool takes the full hit (4.10 notes: "Destroyed armor no longer mitigates
   *  damage"). Unset / false: it is still cut by the armour damage multiplier (the older reading). */
  hullBare?: boolean;
  /** At most two shield generators regen at once (4.5 notes): a ship with more gets 2 / n of its summed regen. */
  regen2?: boolean;
  /** Shield generators out of action: each takes its share of the pool and of the regen with it (the generators on a
   *  ship are the same model). Assumed: absorption and resistance stay as they are. */
  gensOff?: number;
  /** While the armour pool has health: "together" = the hull takes the hit x the armour damage multiplier at the
   *  same time as the pool drains (4.10 notes: the reduction "only applies while armor health is above zero", 4.9 Hull
   *  Hit marker); "pool" (unset) = the hull takes nothing until the pool is empty; "graded" = like
   *  "together", but only HULL_MIN of that at full armour, rising in step with the share of armour gone. */
  hullOrder?: "together" | "pool" | "graded";
  /** Damage multiplier on every hit (e.g. 1.4: the 5.0 test builds' bonus against AI-flown ships). */
  dmgMult?: number;
}
/** Deflection threshold for one type at the armour pool's current health. */
export function deflectionAt(s: TtkShip, t: DmgType, armor: number, o: Opts = {}): number {
  const v = s.armor.deflection[t] ?? 0;
  if (!v || !o.deflect || o.deflect === "fixed") return v;
  if (o.deflect === "gone") return armor > 0 ? v : 0;
  return s.armor.hp > 0 ? v * Math.max(0, Math.min(1, armor / s.armor.hp)) : 0;
}

export interface State { shield: number; armor: number; hull: number; t: number; lastHit: number; downAt: number | null }
export interface Totals { shield: number; armor: number; hull: number; bleed: number; deflected: number }

const TYPES: DmgType[] = ["physical", "energy", "distortion", "thermal", "biochemical", "stun"];
const sum = (d: Dmg) => TYPES.reduce((a, t) => a + (d[t] ?? 0), 0);
export const dmgTotal = sum;
/** Hull and armour damage types: distortion and stun fill their own pools, not health (the shield still absorbs them). */
const HEALTH_TYPES = new Set<DmgType>(["physical", "energy", "thermal", "biochemical"]);
export const pelletsOf = (g: Pick<TtkGun, "pellets">) => Math.max(1, Math.round(g.pellets ?? 1));
/** One projectile of a gun: the shot's damage split over its pellets. */
export const pelletDmg = (g: Pick<TtkGun, "dmg" | "pellets">): Dmg => {
  const n = pelletsOf(g);
  return n === 1 ? g.dmg : Object.fromEntries(Object.entries(g.dmg).map(([t, v]) => [t, (v ?? 0) / n]));
};
export const mainType = (d: Dmg): DmgType => TYPES.reduce((b, t) => ((d[t] ?? 0) > (d[b] ?? 0) ? t : b), "physical" as DmgType);

/** Shield generators still working. */
export const gensOn = (s: TtkShip, o: Opts = {}) => Math.max(0, s.shield.gens - Math.max(0, o.gensOff ?? 0));
export const shieldMax = (s: TtkShip, o: Opts = {}) =>
  (o.oneFace && s.shield.faces > 1 ? s.shield.hp / s.shield.faces : s.shield.hp) * (o.gensOff && s.shield.gens ? gensOn(s, o) / s.shield.gens : 1);
/** Shield regen per second. `shield.regen` is every generator's regen added up; with regen2 only two of them count
 *  (the generators on a ship are the same model, so 2 / n of the sum). Generators out of action (gensOff) add nothing. */
export const shieldRegen = (s: TtkShip, o: Opts = {}) =>
  (o.oneFace && s.shield.faces > 1 ? s.shield.regen / s.shield.faces : s.shield.regen)
  * (s.shield.gens ? Math.min(gensOn(s, o), o.regen2 ? 2 : Infinity) / s.shield.gens : 1);

export function fresh(s: TtkShip, o: Opts = {}): State {
  return { shield: shieldMax(s, o), armor: s.armor.hp, hull: o.hull ?? 0, t: 0, lastHit: -Infinity, downAt: null };
}

/** "graded" hull damage: the share that reaches the hull through full armour. */
export const HULL_MIN = 0.25;
/** What the armour pool takes of a hit that got through to it. */
function poolMult(s: TtkShip, t: DmgType, o: Opts): number {
  const by = o.poolBy ?? "pool", m = s.armor.mult[t] ?? 1, p = s.armor.pool[t] ?? 1;
  return by === "both" ? m * p : by === "mult" ? m : p;
}

function span(sp: [number, number] | undefined, frac: number, mode: "max" | "scale" | "share"): number {
  if (!sp) return 0;
  return mode === "max" ? sp[1] : sp[0] + (sp[1] - sp[0]) * Math.max(0, Math.min(1, frac));
}

/** Move the clock to `t`, regenerating the shield if the delays have passed. */
export function advance(s: TtkShip, st: State, t: number, o: Opts = {}): void {
  if (t <= st.t) return;
  const max = shieldMax(s, o);
  if (o.regen !== false && st.shield < max) {
    const start = Math.max(st.lastHit + s.shield.damagedDelay, st.downAt != null ? st.downAt + s.shield.downedDelay : -Infinity);
    const from = Math.max(st.t, start);
    if (t > from) {
      st.shield = Math.min(max, st.shield + (t - from) * shieldRegen(s, o));
      if (st.shield > 0) st.downAt = null;
    }
  }
  st.t = t;
}

/** Apply one hit (damage by type) at the current clock. Mutates `st`; returns where it went.
 *  `past` (optional) collects, per type, what got through the shield and over the deflection threshold. */
export function hit(s: TtkShip, rules: ShieldRules, st: State, d0: Dmg, o: Opts = {}, past?: Dmg): Totals {
  const d: Dmg = o.dmgMult && o.dmgMult !== 1 ? Object.fromEntries(Object.entries(d0).map(([t, v]) => [t, (v ?? 0) * o.dmgMult!])) : d0;
  const out: Totals = { shield: 0, armor: 0, hull: 0, bleed: 0, deflected: 0 };
  const mode = o.absorb ?? "max";
  const max = shieldMax(s, o);
  const frac = max > 0 ? st.shield / max : 0;
  for (const t of TYPES) {
    const v = d[t];
    if (!v) continue;
    let pass = v;
    if (st.shield > 0) {
      const ab = span(rules.absorption[t], frac, mode);
      const rs = span(rules.resistance[t], frac, mode === "share" ? "max" : mode);
      const absorbed = v * ab;
      const take = absorbed * (1 - rs);
      pass = (v - absorbed) * (o.bleedResist ? 1 - rs : 1);
      if (take >= st.shield && take > 0) {
        // the pool runs out part way: the unspent share of the absorbed part carries on
        const used = st.shield / take;
        out.shield += st.shield;
        pass += absorbed * (1 - used);
        st.shield = 0;
        st.downAt = st.t;
      } else {
        st.shield -= take;
        out.shield += take;
        // "scale" / "share": absorption shrinks with the pool, so it would never quite reach zero; under 0.1 % it is down
        if (mode !== "max" && st.shield < max * 1e-3) { st.shield = 0; st.downAt = st.t; }
      }
    }
    if (pass <= 0 || !HEALTH_TYPES.has(t)) continue;
    out.bleed += pass;
    const dv = deflectionAt(s, t, st.armor, o);
    if (dv > 0 && pass <= dv) { out.deflected += pass; continue; }
    if (past) past[t] = (past[t] ?? 0) + pass;
    if (st.armor > 0 && (o.hullOrder === "together" || o.hullOrder === "graded")) {
      // armour and hull drain together: the pool takes the hit x its multiplier, and the hull the hit x the armour
      // damage multiplier, until the pool is empty
      const pr = poolMult(s, t, o);
      const want = pass * pr, take = Math.min(st.armor, want);
      // the pool runs out part way: only that share of the hit is cut by the armour multiplier, the rest meets bare hull
      const used = want > 0 ? take / want : 1, am = s.armor.mult[t] ?? 1;
      st.armor -= take;
      out.armor += take;
      if (st.hull > 0) {
        const bare = o.hullBare ? 1 : am;
        // "graded": the share through standing armour grows with the armour gone, this hit included
        const thru = o.hullOrder === "graded" ? HULL_MIN + (1 - HULL_MIN) * (1 - st.armor / s.armor.hp) : 1;
        const h = Math.min(st.hull, pass * (used * am * thru + (1 - used) * bare));
        st.hull -= h;
        out.hull += h;
      }
      continue;
    }
    if (st.armor > 0) {
      const pr = poolMult(s, t, o);
      const take = pass * pr;
      if (take >= st.armor && pr > 0) {
        out.armor += st.armor;
        pass -= st.armor / pr;
        st.armor = 0;
      } else {
        st.armor -= take;
        out.armor += take;
        pass = 0;
      }
    }
    if (pass > 0 && st.hull > 0) {
      const h = Math.min(st.hull, pass * (o.hullBare ? 1 : s.armor.mult[t] ?? 1));
      st.hull -= h;
      out.hull += h;
    }
  }
  st.lastHit = st.t;
  return out;
}

/** Where one hit goes, at the points of a fight that matter. Everything is health removed by a single hit. */
export interface Chain {
  alpha: number;
  /** off a full shield's pool */
  shield: number;
  /** off the armour pool: with the shield up (bleed-through only) and with it down */
  armorUp: number; armor: number;
  /** off the hull once the armour pool is empty: with the shield up and with it down */
  hullUp: number; hull: number;
  /** into a x1 component with shield and armour gone (x the ship's penetration multiplier) */
  comp: number;
  /** the hit bounces off full armour: with the shield up (its bleed-through), and even with the shield down */
  bouncesUp: boolean; bounces: boolean;
}
/** One hit of `d` against ship `s`, followed through shield, armour, hull and into a component. */
export function hitChain(s: TtkShip, rules: ShieldRules, d0: Dmg, o: Opts = {}, pellets = 1): Chain {
  const BIG = 1e12, n = Math.max(1, Math.round(pellets));
  // a scattergun shot is `pellets` separate hits: follow one pellet, show the whole shot
  const d: Dmg = n === 1 ? d0 : Object.fromEntries(Object.entries(d0).map(([t, v]) => [t, (v ?? 0) / n]));
  const run = (shieldUp: boolean, armorFull: boolean) => {
    const st = fresh(s, { ...o, hull: BIG });
    if (!shieldUp) st.shield = 0;
    if (!armorFull) st.armor = 0;
    const past: Dmg = {};
    const r = hit(s, rules, st, d, { ...o, hull: BIG }, past);
    return { r, past };
  };
  const a = run(true, true), b = run(false, true), c = run(true, false), e = run(false, false);
  return {
    alpha: sum(d0), shield: a.r.shield * n, armorUp: a.r.armor * n, armor: b.r.armor * n, hullUp: c.r.hull * n, hull: e.r.hull * n,
    comp: PART_TYPES.reduce((x, t) => x + (e.past[t] ?? 0) * (s.compPen ?? 1), 0) * n,
    // bounced = stopped by the deflection threshold (a hit the shield absorbed whole did not bounce)
    bouncesUp: a.r.deflected > 0 && a.r.armor <= 0, bounces: b.r.deflected > 0 && b.r.armor <= 0,
  };
}

export interface Stage { shield: number | null; armor: number | null; hull: number | null }
const stamp = (st: State, at: Stage, v: number, wantHull: boolean) => {
  if (at.shield == null && st.shield <= 0) at.shield = v;
  if (at.armor == null && st.armor <= 0) at.armor = v;
  if (wantHull && at.hull == null && st.hull <= 0) at.hull = v;
};
/** The fight is over when the hull is dead (with a hull to kill), else when shield and armour are both gone. */
const done = (at: Stage, wantHull: boolean) => (wantHull ? at.hull != null : at.shield != null && at.armor != null);

export interface Volley { gun: TtkGun; count: number }
export interface GunOpts extends Opts {
  /** "burst": the listed fire rate, forever. "sustained": rate scaled to sustained DPS (capacitor / heat / magazine),
   *  an even average. "cycle": a burst at the listed rate, then a pause until the next one (see cycleOf). */
  fire?: "burst" | "sustained" | "cycle";
  /** Share of shots that land (0-1); spaces hits out, damage per hit unchanged. */
  accuracy?: number;
  /** The same per gun, by gun name; wins over `accuracy` for that gun. */
  gunAcc?: Record<string, number>;
  /** Give up after this many seconds. */
  maxTime?: number;
  /** Record the shield, armour and hull health over time (GunResult.trace). */
  trace?: boolean;
}
/** Health over time: seconds, and what is left of each pool. Two samples at each hit (just before, just after), so
 *  regen between hits shows as the climb it is. Thinned to a few hundred points. */
export interface Trace { t: number[]; shield: number[]; armor: number[]; hull: number[] }
export interface GunResult { time: Stage; /** hits landed when each stage fell */ shots: Stage; dps: number; shieldDps: number; deflected: boolean; totals: Totals; never: boolean; trace?: Trace }

/** Share of this gun's shots that land (0-1). */
export const accOf = (g: TtkGun, o: GunOpts): number => Math.max(0, Math.min(1, o.gunAcc?.[g.name] ?? o.accuracy ?? 1));

/** Effective rate of fire (rounds / min) of one gun. */
export function rateOf(g: TtkGun, o: GunOpts = {}): number {
  // "cycle" falls back to the even sustained average for a gun with no real burst/pause cycle (cycleOf null)
  const sus = (o.fire === "sustained" || (o.fire === "cycle" && !cycleOf(g, o))) && g.dps && g.sustained ? Math.min(1, g.sustained / g.dps) : 1;
  return g.rate * sus * accOf(g, o);
}

/** Weapon power on a ship with `fitted` on board: every gun draws on the pool whether it fires or not. Stock guns the
 *  list leaves out (a turret taken out of the build) are still on the ship: they are added back, size by size, up to the
 *  ship's stock number of guns. share = the part of the draw all weapon pips cover (1 = all of it). Community-worked rule
 *  (Fleetyards): pips / exact draw x powerRatio, at most 1. */
export function weaponPower(s: TtkShip, guns: TtkGun[], fitted: Volley[]): { draw: number; share: number } {
  let draw = 0, n = 0;
  const bySize = new Map<number, number>();
  for (const v of fitted) {
    draw += (v.gun.power ?? 0) * v.count;
    n += v.count;
    bySize.set(v.gun.size, (bySize.get(v.gun.size) ?? 0) + v.count);
  }
  const stock = new Map<number, { n: number; power: number }>();
  let total = 0;
  for (const x of s.guns ?? []) {
    const g = guns.find((y) => y.id === x.id);
    if (!g) continue;
    const e = stock.get(g.size) ?? { n: 0, power: 0 };
    stock.set(g.size, { n: e.n + x.count, power: e.power + (g.power ?? 0) * x.count });
    total += x.count;
  }
  const gone = [...stock].map(([z, e]) => ({ n: Math.max(0, e.n - (bySize.get(z) ?? 0)), each: e.power / e.n }));
  const missing = gone.reduce((a, x) => a + x.n, 0), room = Math.max(0, total - n);
  if (missing > 0) draw += gone.reduce((a, x) => a + x.n * x.each, 0) * Math.min(1, room / missing);
  return { draw, share: s.wpn && draw > 0 ? Math.min(1, (s.wpn.pips / draw) * (s.wpn.powerRatio ?? 1)) : 1 };
}

/** An energy gun as it runs on a ship: capacitor size and recharge x the weapon power share x the ship's multipliers. */
export function gunOnShip(g: TtkGun, s: TtkShip, share: number): TtkGun {
  const b = g.burst;
  if (!g.cap || !s.wpn || b?.limit !== "capacitor" || !b.shots || !b.seconds || !g.dps) return g;
  const shots = Math.max(1, Math.round(g.cap.shots * share * (s.wpn.ammoLoad ?? 1)));
  const regen = g.cap.regen * share * (s.wpn.regen ?? 1);
  const seconds = (shots * b.seconds) / b.shots;
  return { ...g, burst: { ...b, shots, seconds }, sustained: (g.dps * seconds) / (seconds + g.cap.cool + shots / regen) };
}

/** Raw burst DPS of volleys: damage per shot x count x listed rate. TTK Ships table and the ranking page share it. */
export const burstDps = (vs: Volley[]) => vs.reduce((x, v) => x + (dmgTotal(v.gun.dmg) * v.count * v.gun.rate) / 60, 0);
/** Sustained DPS of volleys: each gun's sustained DPS (its listed DPS when it has none) x count. Same sharing. */
export const sustainedDps = (vs: Volley[]) => vs.reduce((x, v) => x + (v.gun.sustained ?? v.gun.dps ?? 0) * v.count, 0);

/** `vs` as they fire from ship `s`; `fitted` = every gun on board (default: the same list). No ship = the listed guns. */
export function onShip(s: TtkShip | undefined, guns: TtkGun[], vs: Volley[], fitted: Volley[] = vs): Volley[] {
  if (!s?.wpn) return vs;
  const { share } = weaponPower(s, guns, fitted);
  return vs.map((v) => ({ ...v, gun: gunOnShip(v.gun, s, share) }));
}

/** A gun's real fire cycle: `shots` at the listed rate (the burst the capacitor / heat / magazine allows, taking
 *  `seconds`), then nothing until `period` s after the burst began. The period is the one that makes the long-run
 *  average equal the gun's sustained DPS: period = burst seconds x DPS / sustained DPS. null = the gun never has to stop. */
export function cycleOf(g: TtkGun, o: GunOpts = {}): { shots: number; period: number; pause: number } | null {
  const b = g.burst;
  if (o.fire !== "cycle" || !b?.shots || !b.seconds || !g.dps || !g.sustained || g.sustained >= g.dps) return null;
  const period = (b.seconds * g.dps) / g.sustained;
  // a one-shot gun, or a period shorter than one shot step, has no pause the schedule could apply: caller uses the sustained rate
  if (b.shots <= 1 || period <= 60 / g.rate) return null;
  return { shots: b.shots, period, pause: period - b.seconds };
}

/** Run the firing schedule: each gun type on its own cycle from t = 0. `cb` returns true to stop. Ends at maxTime (900 s).
 *  Accuracy spaces the hits out evenly; a gun on a burst cycle fires every round of the burst at its listed rate and
 *  lands the accuracy share of them (the first one at t = 0), so a short burst does not round up to a hit each cycle. */
function eachVolley(vs: Volley[], o: GunOpts, cb: (v: Volley, t: number) => boolean): void {
  const maxT = o.maxTime ?? 900;
  const cyc = vs.map((v) => cycleOf(v.gun, o));
  const acc = vs.map((v) => accOf(v.gun, o));
  const step = vs.map((v, i) => 60 / (cyc[i] ? rateOf(v.gun, { ...o, accuracy: 1, gunAcc: undefined }) : rateOf(v.gun, o)));
  const next = vs.map(() => 0);
  const land = vs.map(() => 1);
  const fired = vs.map(() => 0), began = vs.map(() => 0);
  let n = 0;
  while (n++ < 2e6) {
    let i = 0;
    for (let j = 1; j < vs.length; j++) if (next[j] < next[i]) i = j;
    const t = next[i];
    if (t > maxT) break;
    next[i] = t + step[i];
    const c = cyc[i];
    if (c && ++fired[i] >= c.shots) { fired[i] = 0; began[i] += c.period; next[i] = Math.max(next[i], began[i]); }
    if (c) { if (land[i] < 1 - 1e-9) { land[i] += acc[i]; continue; } land[i] += acc[i] - 1; }
    if (cb(vs[i], t)) break;
  }
}

/** Seconds of fire from all `volleys` (each gun firing on its own cycle) to drop the shield, empty the armour pool and kill the hull. */
export function gunTtk(s: TtkShip, rules: ShieldRules, volleys: Volley[], o: GunOpts = {}): GunResult {
  const st = fresh(s, o);
  const wantHull = (o.hull ?? 0) > 0;
  const at: Stage = { shield: null, armor: null, hull: null };
  const tot: Totals = { shield: 0, armor: 0, hull: 0, bleed: 0, deflected: 0 };
  const vs = volleys.filter((v) => v.count > 0 && rateOf(v.gun, o) > 0);
  const dps = vs.reduce((a, v) => a + (sum(v.gun.dmg) * v.count * rateOf(v.gun, o)) / 60, 0) * (o.dmgMult ?? 1);
  const shots: Stage = { shield: null, armor: null, hull: null };
  if (!vs.length) return { time: at, shots, dps: 0, shieldDps: 0, deflected: false, totals: tot, never: true };
  stamp(st, at, 0, wantHull); stamp(st, shots, 0, wantHull);
  let hits = 0;
  const tr: Trace | undefined = o.trace ? { t: [], shield: [], armor: [], hull: [] } : undefined;
  const mark = (t: number) => { if (tr) { tr.t.push(t); tr.shield.push(st.shield); tr.armor.push(st.armor); tr.hull.push(st.hull); } };
  mark(0);
  if (!done(at, wantHull)) eachVolley(vs, o, (v, t) => {
    advance(s, st, t, o);
    mark(t);
    const pn = pelletsOf(v.gun), pd = pelletDmg(v.gun);
    for (let c = 0; c < v.count; c++) {
      for (let q = 0; q < pn; q++) {
        const r = hit(s, rules, st, pd, o);
        tot.shield += r.shield; tot.armor += r.armor; tot.hull += r.hull; tot.bleed += r.bleed; tot.deflected += r.deflected;
      }
      stamp(st, shots, ++hits, wantHull);
    }
    stamp(st, at, t, wantHull);
    mark(t);
    return done(at, wantHull);
  });
  // shield-only DPS: what the pool loses per second while it is up (regen not counted)
  const shieldDps = vs.reduce((a, v) => {
    let x = 0;
    for (const t of TYPES) {
      const val = v.gun.dmg[t]; if (!val) continue;
      x += val * span(rules.absorption[t], 1, "max") * (1 - span(rules.resistance[t], 1, "max"));
    }
    return a + (x * v.count * rateOf(v.gun, o)) / 60;
  }, 0) * (o.dmgMult ?? 1);
  // every hit that got past the shield bounced off the armour (the same test the hits themselves went through), and
  // every gun's own hit (one pellet, with the damage bonus) is at or under the full-armour threshold, so it is not
  // just a standing shield cutting the bleed-through down
  const under = vs.every((v) => Object.entries(pelletDmg(v.gun)).every(([t, x]) =>
    !x || !HEALTH_TYPES.has(t as DmgType) || x * (o.dmgMult ?? 1) <= (s.armor.deflection[t as DmgType] ?? 0)));
  const deflected = under && tot.deflected > 0 && tot.armor <= 0 && tot.hull <= 0;
  return { time: at, shots, dps, shieldDps, deflected, totals: tot, never: !done(at, wantHull), ...(tr ? { trace: thin(tr, 600) } : {}) };
}

/** Keep about `max` samples of a trace: every nth pair, always the first and the last. */
function thin(tr: Trace, max: number): Trace {
  const n = tr.t.length;
  if (n <= max) return tr;
  const step = Math.ceil(n / max / 2) * 2; // even, so a before / after pair stays together
  const keep: number[] = [];
  for (let i = 0; i < n; i += step) { keep.push(i); if (i + 1 < n) keep.push(i + 1); }
  if (keep[keep.length - 1] !== n - 1) keep.push(n - 1);
  const pick = (a: number[]) => keep.map((i) => a[i]);
  return { t: pick(tr.t), shield: pick(tr.shield), armor: pick(tr.armor), hull: pick(tr.hull) };
}

/** Component damage types: distortion and stun fill their own pools, not health. */
const PART_TYPES: DmgType[] = ["physical", "energy", "thermal", "biochemical"];
export interface PartOpts extends GunOpts {
  /** Metres between the hull surface and the component: only guns whose rounds penetrate at least this far hurt it. 0 = every gun reaches. */
  depth?: number;
  /** "armor" (default): penetration grows linearly as the armour pool empties (none at full armour, all of it at
   *  none), as the 4.5 patch notes say. "ignore": full penetration whatever the armour holds. */
  pen?: "armor" | "ignore";
}
/** Share of a gun's penetration that gets through at this armour health: 0 at a full pool, 1 at an empty one (or with no armour). */
export function penFactor(s: TtkShip, armor: number, o: PartOpts = {}): number {
  if (o.pen === "ignore" || !(s.armor.hp > 0)) return 1;
  return Math.max(0, Math.min(1, 1 - armor / s.armor.hp));
}
export interface PartResult { time: number | null; shots: number | null; /** some gun's rounds get deep enough */ reach: boolean; never: boolean }
/** The round gets deep enough: its penetration distance x the armour factor covers the depth (and some of it gets through at all). */
export const reaches = (g: TtkGun, depth = 0, factor = 1) => factor > 0 && (depth <= 0 || (g.pen ?? 0) * factor >= depth);
/** Damage one hit of `d` does to a component once past shield and deflection (`past`): x ship penetration multiplier x the part's own. */
export const partDamage = (s: TtkShip, p: TtkPart, past: Dmg) => PART_TYPES.reduce((a, t) => a + (past[t] ?? 0) * (s.compPen ?? 1) * (p.mult[t] ?? 1), 0);
/** Seconds of fire (and hits landed) to take one component from full health to zero. Every gun wears the shield and the
 *  armour; only guns that reach hurt the part, and only as far as the worn armour lets penetration through. */
export function partTtk(s: TtkShip, rules: ShieldRules, volleys: Volley[], p: TtkPart, o: PartOpts = {}): PartResult {
  const vs = volleys.filter((v) => v.count > 0 && rateOf(v.gun, o) > 0);
  const reach = vs.some((v) => reaches(v.gun, o.depth));
  const out: PartResult = { time: null, shots: null, reach, never: true };
  if (!reach || !(p.hp > 0)) return out;
  const st = fresh(s, { ...o, hull: 0 });
  let hp = p.hp, hits = 0;
  eachVolley(vs, o, (v, t) => {
    advance(s, st, t, o);
    const pn = pelletsOf(v.gun), pd = pelletDmg(v.gun);
    for (let c = 0; c < v.count; c++) {
      hits++;
      for (let q = 0; q < pn; q++) {
        const past: Dmg = {}, armoured = st.armor > 0;
        hit(s, rules, st, pd, o, past);
        // "graded": armour that still stands cuts what reaches the components by its damage multiplier too
        if (armoured && o.hullOrder === "graded" && o.pen !== "ignore") for (const ty of PART_TYPES) if (past[ty]) past[ty]! *= s.armor.mult[ty] ?? 1;
        // armour health after this hit: the round that strips armour is the first to start getting through
        const f = penFactor(s, st.armor, o);
        if (reaches(v.gun, o.depth, f)) hp -= partDamage(s, p, past) * f;
      }
      if (hp <= 1e-9) { out.time = t; out.shots = hits; out.never = false; return true; }
    }
    return false;
  });
  return out;
}

export interface MissileOpts extends Opts {
  /** Seconds between impacts (0 = all land at once: no regen between them). Ignored when `salvo` is set. */
  interval?: number;
  /** Fire in salvos: `size` missiles `rackDelay` s apart, next salvo `gap` s later. */
  salvo?: Salvo;
  /** Give up after this many missiles. */
  max?: number;
}
export interface MissileResult { count: Stage; never: boolean }

export interface Salvo { size: number; gap: number; rackDelay: number }
/** Default controller when the attacker has no record: the common controller_missile, 4 armed, 4 s, 0.125 s rack delay. */
export const DEFAULT_CONTROLLER: Controller = { maxArmed: 4, cooldown: 4 };
export const DEFAULT_RACK_DELAY = 0.125;
/** Salvo limits for this missile from this attacker: torpedoes (kind torpedo or size >= 6) use the torpedo controller.
 *  Next salvo no sooner than the controller cooldown or the missile's arm time. */
export function launchLimits(atk: TtkShip | undefined, m: TtkMissile): { ctl: Controller; gap: number; rackDelay: number; known: boolean } {
  const L = atk?.launch;
  const ctl = (L ? (m.kind === "torpedo" || m.size >= 6 ? L.torpedo : L.missile) : null) ?? DEFAULT_CONTROLLER;
  return { ctl, gap: Math.max(ctl.cooldown, m.armTime ?? 0), rackDelay: L?.rackDelay ?? DEFAULT_RACK_DELAY, known: !!L };
}
/** Seconds from the first impact to impact `i` (0-based). Flight time is the same for every missile, so it cancels. */
export const impactTime = (i: number, o: Pick<MissileOpts, "salvo" | "interval">) =>
  o.salvo ? Math.floor(i / Math.max(1, o.salvo.size)) * o.salvo.gap + (i % Math.max(1, o.salvo.size)) * o.salvo.rackDelay : i * Math.max(0, o.interval ?? 0);
/** Rack slots this attacker has for this missile (undefined: not known). */
export const carries = (atk: TtkShip | undefined, m: TtkMissile) => atk?.fits ? (atk.fits.find((f) => f.id === m.id)?.slots ?? 0) : undefined;

/** Missiles of one type, landing `interval` s apart (or in salvos), to drop the shield, empty the armour pool and kill the hull. */
export function missileTtk(s: TtkShip, rules: ShieldRules, m: TtkMissile, o: MissileOpts = {}): MissileResult {
  const st = fresh(s, o);
  const wantHull = (o.hull ?? 0) > 0;
  const at: Stage = { shield: null, armor: null, hull: null };
  stamp(st, at, 0, wantHull);
  const max = o.max ?? 999;
  for (let i = 1; i <= max && !done(at, wantHull); i++) {
    advance(s, st, impactTime(i - 1, o), o);
    hit(s, rules, st, m.dmg, o);
    stamp(st, at, i, wantHull);
  }
  return { count: at, never: !done(at, wantHull) };
}
