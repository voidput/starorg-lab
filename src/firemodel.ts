// Fire targets model (fire.html). Pure functions over public/fire.json; no DOM.
//
// What the records say (FireHazardGlobalParams + item records):
// - a component whose health ratio drops into its "Destroyed" state fires FireHazardIgniteEvent:
//   one roll at `chance` (0.2 on most components, 1.0 on missiles) -> a fire of `radius` metres
// - explosions ignite only through their thermal damage (explosion multiplier per type); bullets and
//   collisions never ignite (multipliers 0)
// - power plants have no ignite event but a death explosion with thermal damage; missiles have both
// - radar / shield / QD misfires can pick SFireMisfireEffect at their top misfire level
// Not in the records: the explosion -> fire chance formula, room layout, how exposed a part is.

export type DmgType = "physical" | "energy";

export interface Ignite { state: string; below: number; chance: number; strength: number; radius: number }
export interface Explosion { damage: Record<string, number>; radius: [number, number] }
export interface Part {
  id: string; slot: string; type: string; name: string; size?: number; count: number; hp: number;
  mult: Record<string, number>; ignite: Ignite[];
  misfire: { fireByLevel: number[]; trigger: Record<string, number>; window: [number, number] } | null;
  deathExplosion?: Explosion | null;
  overheat?: { warn: number; at: number; recover: number } | null;
  misfireTemp?: [number, number] | null;
  /** temperature.coolingEqualizationParams + stateHeatGenerationValues (heatGen = highest per-state baselineTemperatureChange, K/s while powered; states such as a QD's Online / Travelling are alternatives, not summed); minCooling = minCoolingTemperature (K), the cooled resting temperature */
  temperature?: { eqRate: number; eqDiff: number; heatGen: number; minCooling: number | null; enabled: boolean } | null;
  distortionMax?: number | null;
  /** SDistortionParams: pool size, seconds before it drains, drain /s, warning ratio, power only drops at max */
  distortion?: { max: number; decayDelay: number; decayRate: number; warningRatio?: number; powerOnlyAtMax?: boolean } | null;
  /** misfire that picks no fire (misfireParams stat condition; `effects` = what its levels can pick, empty today) */
  misfireStat?: { trigger: Record<string, number>; window: [number, number]; effects: string[] } | null;
  selfRepair?: { count: number; seconds: number; ratio: number } | null;
  /** item ports this part sits on (game-ships loadout ports; absent = unknown) */
  ports?: PortInfo[];
}
export interface PortInfo { port: string; flags: string[] | null; src?: string | null; parent?: string }
export interface FireShip {
  id: string; name: string; size?: number; role?: string; shield: number;
  armor: { hp: number; deflection: Record<DmgType, number>; mult: Record<DmgType, number> };
  parts: Part[];
}
export interface Rules {
  tickHz: number; globalChance: number; flashThresholdMult: number;
  explosion: Record<string, number>; projectile: Record<string, number>; collision: Record<string, number>;
  fallback: Record<string, number>; damageType: Record<string, number>;
  oxygen: [number, number]; fireMassThreshold: number; radiationRadius: number; convectionDistance: number;
  convectionTemp: number; doorIgnite: number;
  playerDamage: { minTemp: number; base: number; refHealth: number };
  extinguisher: { oxygenReduction: number; heatTransfer: number };
}
export interface Explosive { id: string; name: string; size: number; hitThermal: number; hitTotal: number; deathThermal: number; deathTotal: number; deathRadius: number }
/** Ship gun: per-hit damage by type (ammo damage scaled to the fire mode's alpha). */
export interface Gun { id: string; name: string; size: number; mfr?: string; dmg: Record<string, number>; rate?: number; pen?: number;
  /** projectiles per shot (scatterguns: 8); dmg is the whole shot, each pellet meets the deflection on its own */
  pellets?: number }
export interface FireData { channel: string; build: string; rules: Rules; explosives: Explosive[]; guns?: Gun[]; ships: FireShip[] }

/** Damage types that fill a separate pool instead of taking health (distortion -> distortion pool). */
const NOT_HEALTH = new Set(["distortion", "stun"]);
/** Health damage one hit does to a part after its per-type multipliers (distortion / stun excluded). */
export function hitOn(p: Part, dmg: Record<string, number>): number {
  let d = 0;
  for (const [t, v] of Object.entries(dmg)) if (!NOT_HEALTH.has(t)) d += v * (p.mult[t] ?? 1);
  return d;
}

export interface MisfireTrigger { trigger: Record<string, number>; window: [number, number]; fire: boolean }
/** The part's misfire stat trigger: fire misfires (`misfire`) or misfires whose levels pick no effect (`misfireStat`). */
export function misfireTrigger(p: Part): MisfireTrigger | null {
  if (p.misfire) return { trigger: p.misfire.trigger, window: p.misfire.window, fire: misfireFire(p) > 0 };
  const m = p.misfireStat;
  return m ? { trigger: m.trigger, window: m.window, fire: m.effects.includes("SFireMisfireEffect") } : null;
}
export interface DistMisfire {
  /** trigger ratio of the distortion pool (0.6) */ ratio: number;
  /** pool size */ max: number;
  /** distortion damage (before the part's multiplier is undone) to reach the trigger / to fill the pool */
  need: number; full: number;
  /** misfire can pick a fire effect */ fire: boolean;
  /** seconds without a hit before the pool starts to drain, and the drain rate (/s) */
  decayDelay: number; decayRate: number;
  /** with a gun: hits to the trigger, seconds of fire (rpm), null without a gun / no distortion; Infinity = never */
  hits: number | null; seconds: number | null;
}
/**
 * Distortion route to a misfire. Records: the misfire stat condition's `distortion` (0.6 on every part) and the
 * part's distortion pool (max, decayDelay, decayRate). Reading the condition as "pool >= ratio x max" is a
 * hypothesis (records do not say threshold vs weight). Between hits the pool drains only after `decayDelay` s,
 * at `decayRate`/s; a gun slower than that loses (interval - delay) x rate per shot. Shields / armor in front not counted.
 */
export function distortionMisfire(p: Part, dmg?: Record<string, number> | null, rpm?: number): DistMisfire | null {
  const mt = misfireTrigger(p), dz = p.distortion;
  const ratio = mt?.trigger.distortion;
  if (!mt || !dz || !dz.max || !ratio) return null;
  const m = p.mult.distortion ?? 1;
  if (m <= 0) return null;
  const need = (ratio * dz.max) / m, full = dz.max / m;
  let hits: number | null = null, seconds: number | null = null;
  const per = dmg?.distortion ?? 0;
  if (dmg && per > 0) {
    const gap = rpm && rpm > 0 ? 60 / rpm : 0;
    const loss = Math.max(0, gap - dz.decayDelay) * dz.decayRate / m; // pool drained between shots, in raw damage
    const net = per - loss;
    if (per >= need) hits = 1;
    else if (net <= 0) hits = Infinity;
    else hits = Math.ceil((need - per) / net - 1e-9) + 1;
    seconds = isFinite(hits) && gap ? (hits - 1) * gap : isFinite(hits) ? null : Infinity;
  }
  return { ratio, max: dz.max, need, full, fire: mt.fire, decayDelay: dz.decayDelay, decayRate: dz.decayRate, hits, seconds };
}
/** Hits needed to take a part from full health into its ignite state (Destroyed, below 1 %). Infinity if a hit does nothing. */
export function hitsToKill(p: Part, dmg: Record<string, number>): number {
  const per = hitOn(p, dmg);
  const ig = p.ignite[0];
  const need = p.hp * (1 - (ig ? ig.below : 0));
  return per > 0 ? Math.max(1, Math.ceil(need / per - 1e-9)) : Infinity;
}
/** Main damage type of a hit (for the kill-cost type). */
export const mainType = (dmg: Record<string, number>): DmgType =>
  (dmg.energy ?? 0) > (dmg.physical ?? 0) ? "energy" : "physical";

/** Damage you must deal (of type t) to take a part from full health into its ignite state. */
export function killCost(p: Part, t: DmgType): number {
  const m = p.mult[t] ?? 1;
  const ig = p.ignite[0];
  const frac = 1 - (ig ? ig.below : 0); // Destroyed = below 1 %: deal 99 % of health
  return m > 0 ? (p.hp * frac) / m : Infinity;
}

/** Chance one kill lights a fire (largest ignite event; 0 = none). */
export const igniteChance = (p: Part) => p.ignite.reduce((a, g) => Math.max(a, g.chance), 0) * 1;
export const igniteRadius = (p: Part) => p.ignite.reduce((a, g) => Math.max(a, g.radius), 0);
/** Thermal damage of the part's own death explosion (the explosion ignition path). */
export const deathThermal = (p: Part) => p.deathExplosion?.damage?.thermal ?? 0;
/** Highest share of misfires that are fires (top misfire level). */
export const misfireFire = (p: Part) => (p.misfire ? Math.max(0, ...p.misfire.fireByLevel) : 0);

export interface Step {
  part: Part; n: number; kind: "kill" | "rekill"; cost: number; p: number;
  /** cumulative after this step */
  dmg: number; expected: number; pAny: number;
}
/**
 * Hypothesis: a part on an `invisible` item port isn't a physical item in the ship (not a targeting flag: small
 * ships flag nearly every component invisible). true = at least one of its ports is visible, false = every known port is invisible, null = no port data.
 */
export function isPhysical(p: Part): boolean | null {
  const known = (p.ports ?? []).filter((x) => Array.isArray(x.flags));
  if (!known.length) return null;
  return known.some((x) => !x.flags!.some((f) => f.replace(/^\$/, "") === "invisible"));
}
/** How non-physical parts rank in the kill order: "first" = after every physical part, "only" = dropped,
 * "weight" = their cost per fire × `penalty`, "off" = ignored. Unknown (no port data) counts as physical. */
export type Priority = "first" | "only" | "weight" | "off";
export interface PlanOpts { type: DmgType; reroll: boolean; include?: (p: Part) => boolean; priority?: Priority; penalty?: number }
const hidden = (p: Part) => isPhysical(p) === false;
/** Sort key of one kill under the priority mode: [tier, damage per fire]. */
export function rankKey(p: Part, cost: number, chance: number, o: Pick<PlanOpts, "priority" | "penalty">): [number, number] {
  const per = cost / chance, h = hidden(p);
  if (o.priority === "first") return [h ? 1 : 0, per];
  if (o.priority === "weight") return [0, h ? per * Math.max(1, o.penalty ?? 4) : per];
  return [0, per];
}

/**
 * Kill order that buys the most fire per damage: every instance (count) of every part with an ignite
 * event, sorted by damage per expected fire. With `reroll`, a part that self-repairs (once, to `ratio`
 * of health) is killed again for a second roll at `ratio` of the cost. `priority` moves parts on invisible
 * ports (see `isPhysical`) down, out, or behind a cost penalty.
 */
export function plan(s: FireShip, o: PlanOpts): Step[] {
  const raw: Omit<Step, "dmg" | "expected" | "pAny">[] = [];
  for (const part of s.parts) {
    if (o.include && !o.include(part)) continue;
    if (o.priority === "only" && hidden(part)) continue;
    const p = igniteChance(part);
    if (p <= 0) continue;
    const cost = killCost(part, o.type);
    if (!isFinite(cost)) continue;
    for (let n = 1; n <= part.count; n++) {
      raw.push({ part, n, kind: "kill", cost, p });
      const sr = part.selfRepair;
      if (o.reroll && sr && sr.count > 0 && sr.ratio > 0)
        for (let r = 0; r < sr.count; r++) raw.push({ part, n, kind: "rekill", cost: cost * sr.ratio, p });
    }
  }
  const key = (r: typeof raw[number]) => rankKey(r.part, r.cost, r.p, o);
  raw.sort((a, b) => { const ka = key(a), kb = key(b); return ka[0] - kb[0] || ka[1] - kb[1] || a.cost - b.cost; });
  // a re-kill is cheaper per fire than the kill it follows, so the sort alone would put it first: hold each one back
  // until its own kill has been done
  const order: typeof raw = [], done = new Set<string>(), held = new Map<string, typeof raw>();
  const idOf = (r: typeof raw[number]) => `${s.parts.indexOf(r.part)}#${r.n}`;
  for (const r of raw) {
    const id = idOf(r);
    if (r.kind === "kill") { done.add(id); order.push(r, ...(held.get(id) ?? [])); held.delete(id); }
    else if (done.has(id)) order.push(r);
    else held.set(id, [...(held.get(id) ?? []), r]);
  }
  let dmg = 0, expected = 0, none = 1;
  return order.map((r) => {
    dmg += r.cost; expected += r.p; none *= 1 - r.p;
    return { ...r, dmg, expected, pAny: 1 - none };
  });
}

/** Damage needed until P(at least one fire) reaches `goal` (Infinity if the plan never gets there). */
export function damageFor(steps: Step[], goal: number): number {
  return steps.find((x) => x.pAny >= goal - 1e-9)?.dmg ?? Infinity;
}

export interface ShipSummary {
  sources: number;        // ignitable instances (count)
  cheapest: Step | null;  // first step of the plan
  expectedAll: number;    // expected fires if every source is killed once
  pAnyAll: number;
  dmgAll: number;
  dmg50: number; dmg90: number;
  sure: number;           // instances that ignite at 100 % (missiles)
  explodeOnly: number;    // instances with a thermal death explosion but no ignite roll (power plants)
}
export function summarize(s: FireShip, type: DmgType): ShipSummary {
  const steps = plan(s, { type, reroll: false });
  const last = steps[steps.length - 1];
  let sure = 0, explodeOnly = 0;
  for (const p of s.parts) {
    if (igniteChance(p) >= 1) sure += p.count;
    if (igniteChance(p) === 0 && deathThermal(p) > 0) explodeOnly += p.count;
  }
  return {
    sources: steps.length, cheapest: steps[0] ?? null,
    expectedAll: last?.expected ?? 0, pAnyAll: last?.pAny ?? 0, dmgAll: last?.dmg ?? 0,
    dmg50: damageFor(steps, 0.5), dmg90: damageFor(steps, 0.9), sure, explodeOnly,
  };
}

/** A hit must beat the armor's deflection (per hit) before it does damage; true when it does. */
export const beatsDeflection = (s: FireShip, type: DmgType, perHit: number) => perHit > (s.armor.deflection[type] ?? 0);

// ---- heat cascade (hypothesis) ----
// Read of the records: a part's temperature equalizes toward its surroundings at
// coolingEqualizationRate K/s per temperatureDifference K of gap (dT/dt = rate * gap / diff), and adds its
// own baselineTemperatureChange K/s while powered. Coolers normally hold it near minCoolingTemperature.
// A burning room is taken to sit at the rules' standardConvectionTemperature (900 K).

/** Room / ambient temperature (K); also the start when a part has no minCoolingTemperature. */
export const T_AMBIENT = 293;

const heatOf = (p: Part) => (p.temperature && p.temperature.enabled && p.temperature.eqRate > 0 && p.temperature.eqDiff > 0 ? p.temperature : null);

/** Where a part starts: its cooled resting temperature (minCoolingTemperature), else T_AMBIENT. */
export const startTemp = (p: Part) => p.temperature?.minCooling ?? T_AMBIENT;

/** Where an uncooled, powered part settles: ambient + heatGen * diff / rate (null without temperature data). */
export function uncooledEquilibrium(p: Part, ambient = T_AMBIENT): number | null {
  const t = heatOf(p);
  return t ? ambient + (t.heatGen * t.eqDiff) / t.eqRate : null;
}

/**
 * Seconds for a part starting at T0 (default startTemp) to reach `target` in surroundings at Tf, own heat included:
 * T(t) = Teq - (Teq - T0) e^{-t * rate/diff}, Teq = Tf + heatGen * diff / rate.
 * 0 when already there, Infinity when it never gets there, null without temperature data.
 */
export function timeToTemp(p: Part, target: number, Tf: number, T0 = startTemp(p)): number | null {
  const t = heatOf(p);
  if (!t) return null;
  const kk = t.eqRate / t.eqDiff, teq = Tf + t.heatGen / kk;
  if (target <= T0) return 0;
  if (target >= teq) return Infinity;
  return Math.log((teq - T0) / (teq - target)) / kk;
}

export interface Cascade {
  /** seconds to the bottom of misfireTemperatureRange (null = no misfire range, Infinity = never) */
  tMisfire: number | null;
  /** seconds to overheatTemperature (null = no overheat, Infinity = never) */
  tOverheat: number | null;
  /** share of top-level misfires that are fires */
  fireAfterMisfire: number;
}
/** Heat cascade for a part sitting in a fire at Tf (null without temperature data). */
export function heatCascade(p: Part, Tf: number, T0 = startTemp(p)): Cascade | null {
  if (!heatOf(p)) return null;
  return {
    tMisfire: p.misfireTemp ? timeToTemp(p, p.misfireTemp[0], Tf, T0) : null,
    tOverheat: p.overheat?.at ? timeToTemp(p, p.overheat.at, Tf, T0) : null,
    fireAfterMisfire: misfireFire(p),
  };
}

export interface CoolerLoss {
  /** uncooled equilibrium in a room at T_AMBIENT (K) */
  eq: number;
  /** bottom of misfireTemperatureRange (K) */
  misfire: number;
  /** seconds from startTemp to misfire with coolers gone (Infinity = never) */
  tMisfire: number;
}
/** Losing coolers alone (room stays at T_AMBIENT): does the part's own heat reach its misfire temperature? null without data. */
export function coolerLoss(p: Part): CoolerLoss | null {
  const eq = uncooledEquilibrium(p);
  if (eq == null || !p.misfireTemp) return null;
  const misfire = p.misfireTemp[0];
  return { eq, misfire, tMisfire: timeToTemp(p, misfire, T_AMBIENT)! };
}
/** One-sentence card note for losing coolers alone (empty without data). */
export function coolerLossNote(p: Part): string {
  const c = coolerLoss(p);
  if (!c) return "";
  const eq = Math.round(c.eq);
  return isFinite(c.tMisfire)
    ? `Under this hypothesis losing coolers alone also reaches misfire: it settles at ~${eq} K, past ${c.misfire} K after ~${Math.round(c.tMisfire)} s.`
    : `Losing coolers alone only takes it to ~${eq} K: no misfire.`;
}
