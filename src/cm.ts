// Missile lock + countermeasure model (pure). Inputs come from public/ordnance.json
// (scripts/build_ordnance.py). The record fields are game data; how the game combines them is NOT
// published, so every combining rule here is a hypothesis with a switch in `Model`.

export type Sig = "Infrared" | "Electromagnetic" | "CrossSection";
export const SIGS: Sig[] = ["Infrared", "Electromagnetic", "CrossSection"];
export const SIG_SHORT: Record<Sig, "ir" | "em" | "cs"> = { Infrared: "ir", Electromagnetic: "em", CrossSection: "cs" };

export interface Missile {
  id: string; name: string; size: number; kind: "missile" | "torpedo"; signal: Sig;
  signalMin: number; amplifier: number; minRatioForLock: number; lockTime: number; lockAngle: number;
  lockRangeMin: number; lockRangeMax: number; resolutionRadius: number; resolutionFalloff: number;
  resilienceMin: number; resilienceMax: number; maxTimesCanMiss: number; speed: number; turnRate: number;
  terminalTurnRate: number; terminalTime: number; terminalAngle: number; lifetime: number; armTime: number;
  damage: Record<string, number>; damageTotal: number; blastRadius: number;
  /** targetingParams.lockIncreaseRate (0.6–4.0). Meaning unconfirmed; read here as lock fraction per second. */
  lockIncreaseRate?: number;
  /** targetingParams.lockDecreaseRate (9999 on every missile: leaving the cone/range drops the lock at once). */
  lockDecreaseRate?: number;
  /** SCItemMissileParams.explosionSafetyDistance (m) */
  safetyDistance?: number;
  /** SCItemMissileParams.igniteTime (s) */
  igniteTime?: number;
}
export interface CMAmmo {
  id: string; type: "decoy" | "noise"; speed: number; lifetime: number; inheritVelocity: number;
  ir: [number, number]; em: [number, number]; cs: [number, number];
  cloudRadius?: number; cloudDelay?: number; cloudLifetime?: number;
  /** radarObjectParams baseSignatureParams (IR, EM, CS): the ammo's second signature set. Which one the
   * seeker reads is unknown; `ir/em/cs` (typeParams Start/End) is the default reading. */
  base?: { ir: number; em: number; cs: number };
}
export type Slot = "powerPlants" | "coolers" | "shields" | "quantumDrives" | "radars" | "lifeSupport";
/** One countermeasure launcher group from the ship loadout + its launcher record fire action. */
export interface CMLauncher {
  ammo: string; launchers: number; capacity: number; fireRate: number; cooldown: number; shotCount: number;
  mode: "burst" | "single"; spread?: [number, number];
}
export interface Ship {
  id: string; name: string; size: number; role: string; bbox: { x: number; y: number; z: number };
  cs: { x: number; y: number; z: number } | null; em: number; ir: number;
  mult: { ir: number; em: number; cs: number }; cm: { ammo: string; count: number }[]; scm: number;
  shield: number; armor: number; missiles: { id: string; count: number }[];
  /** missiles the default racks accept, with slot counts (default loadout included); absent in older data */
  fits?: { id: string; slots: number }[];
  /** per-slot em / ir subtotals of the default loadout (sum = em / ir) */
  emParts?: Partial<Record<Slot, number>>; irParts?: Partial<Record<Slot, number>>;
  /** countermeasure launchers with fire data (cm stays the merged stock) */
  cml?: CMLauncher[];
  /** flight pitch / yaw / roll rates (deg/s) */
  turn?: { pitch: number; yaw: number; roll: number };
  /** missile fire limits from the ship's missile controllers + racks (absent = no record) */
  launch?: ShipLaunch;
  /** missiles / fits come from an optional module the stock ship does not mount (e.g. Idris-P nose torpedo launcher) */
  optional?: { name: string; rack: string };
}
/** SCItemMissileControllerParams: missiles armed (= fired) per volley, seconds before the next volley, lock cone. */
export interface MissileController { id: string; maxArmed: number; cooldown: number; lockAngleMin: number; lockAngleMax: number }
/** controller for missiles and for torpedoes (the same one on most ships); rackDelay = shortest
 * SCItemMissileRackParams.launchDelay among the loadout racks (s between missiles inside a volley; null = not found) */
export interface ShipLaunch { missile: MissileController; torpedo: MissileController; rackDelay: number | null }
/** Limits when no attacker ship is picked (the common controller_missile: 4 armed, 4 s). */
export const DEFAULT_LAUNCH: ShipLaunch = {
  missile: { id: "controller_missile", maxArmed: 4, cooldown: 4, lockAngleMin: 18, lockAngleMax: 18 },
  torpedo: { id: "controller_missile", maxArmed: 4, cooldown: 4, lockAngleMin: 18, lockAngleMax: 18 },
  rackDelay: 0.125,
};
/** The controller that governs this missile on this ship: torpedoes (kind torpedo or size ≥ 6) use the torpedo one. */
export function controllerFor(l: ShipLaunch | undefined, m: Pick<Missile, "kind" | "size">): MissileController {
  const L = l ?? DEFAULT_LAUNCH;
  return m.kind === "torpedo" || m.size >= 6 ? L.torpedo : L.missile;
}
export interface Ordnance { build: string; missiles: Missile[]; countermeasures: CMAmmo[]; ships: Ship[] }

export interface Model {
  /** missile signalMin is multiplied by this before comparing with ship signatures (×1000: "11.2" = 11.2k).
   * LEAST-CERTAIN constant in the model: no source gives the scale (globalCSFactor 10 may also shift CS). */
  minScale: number;
  /** per-signal override of minScale (falls back to minScale), e.g. to recalibrate CS alone */
  minScaleBy?: Partial<Record<"ir" | "em" | "cs", number>>;
  /** multiply the target's signal by lockSignalAmplifier for the lock check. Kept false: RSI 3.14 notes say
   * acquisition happens at a minimum level of lock, before amplification. */
  ampOnLock: boolean;
  /** "flare": each decoy rolls resilience on its own; "stack": decoys inside the radius add up, one roll per missile */
  roll: "flare" | "stack";
  /** multiply the target signal by the amplifier (ramped by lock quality) in the decoy pull test.
   * undefined = true (RSI 3.14: spoof resistance = target signal × up to the amplifier as lock builds). */
  ampOnPull?: boolean;
  /** how the amplifier ramps with lock quality (only "linear") */
  ampRamp?: "linear";
  /** decoy weight vs distance: "logistic" 1/(1+(d/R)^p) (default, shape invented) or "hard" (1 inside R, else 0) */
  falloffMode?: "logistic" | "hard";
  /** which ammo signature set a decoy emits: "type" (typeParams Start/End, default) or "base" (baseSignatureParams) */
  decoySigSource?: "type" | "base";
  /** noise cloud frame: "world" (default: the cloud stops where it bursts, the ship flies on) or "ship" (rides along) */
  noiseFrame?: "ship" | "world";
  /** noise role: "lure" (default: the cloud's own signal competes like a decoy) or "damp" (inside the cloud the
   * target is masked to tgtSig × noiseDamp and cannot be tracked) */
  noiseMode?: "lure" | "damp";
  /** target signal factor inside a damping cloud (default 0 = fully masked) */
  noiseDamp?: number;
  /** lockingAngle is the full cone (halve it) instead of the half-angle (default false; record does not say) */
  lockAngleIsFull?: boolean;
}
/** Default readings. roll "stack" + ampOnPull true follow RSI 3.12/3.14 notes (official, 2020–21): single decoys were
 * weakened, the number deployed drives spoof chance, and the target signal is amplified as lock builds. */
/** In-game calibration readings: the missile locks once the target's signal on the HUD reaches `observed`.
 * Scale for that signal type = observed / trackingSignalMin. EM and CS have no reading yet (×1000 assumed). */
export interface Calibration { signal: Sig; missile: string; signalMin: number; observed: number; channel: string; build: string; source: string }
export const CALIBRATIONS: Calibration[] = [
  { signal: "Infrared", missile: "misl_s10_ir_behr_torpedo", signalMin: 11.2, observed: 7200, channel: "ptu", build: "5.0.202.10025", source: "in-game: VT-T10 Veritas locks at 7.2k target IR (HUD)" },
];
export const CALIBRATED_SCALE: Partial<Record<"ir" | "em" | "cs", number>> = Object.fromEntries(
  CALIBRATIONS.map((c) => [SIG_SHORT[c.signal], c.observed / c.signalMin]),
);
export const DEFAULT_MODEL: Model = { minScale: 1000, minScaleBy: { ...CALIBRATED_SCALE }, ampOnLock: false, roll: "stack", ampOnPull: true };
/** The pre-audit defaults: reproduces the old numbers. */
export const LEGACY_MODEL: Model = { minScale: 1000, ampOnLock: false, roll: "flare", ampOnPull: false };

export interface Pose {
  /** aspect the missile sees: az 0 = nose-on, 90 = beam, 180 = tail; el 90 = from above */
  az: number; el: number;
  /** 0..1 scale of the default-loadout EM (power use) and IR (heat) */
  emPct: number; irPct: number;
  /** master mode (needs emParts/irParts): "scm" (default) drops the quantum drive, "nav" drops the shields,
   * "all" = every component. Master-mode power states are not in the mined records; the split is inferred. */
  mode?: "scm" | "nav" | "all";
}

const D2R = Math.PI / 180;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Powered components do not go below the 0.7 low-power modifier (power ranges 0.7 / 0.85 / 1.0): the
 * lowest EM/IR level reachable while a component is on. For UI slider minimums. */
export const emFloor = 0.7;

function emitBase(parts: Partial<Record<Slot, number>> | undefined, total: number, mode: Pose["mode"]): number {
  if (!parts) return total;
  let sum = 0;
  for (const v of Object.values(parts)) sum += v ?? 0;
  const drop = mode === "all" ? 0 : mode === "nav" ? (parts.shields ?? 0) : (parts.quantumDrives ?? 0);
  // `total` stays authoritative (a slider or override may change it): parts only give the share the mode keeps
  return sum > 0 ? (total * (sum - drop)) / sum : total;
}

/** Ship signature of one type as the missile sees it. CS uses the box projected-area rule
 * |dx|·X + |dy|·Y + |dz|·Z with X = seen from the side, Y = from nose/tail, Z = from above/below
 * (axis meaning inferred from bounding boxes). EM/IR = default components (minus the QD in SCM, minus shields
 * in NAV when per-slot parts are baked) × level × armor multiplier. */
export function shipSignal(s: Ship, sig: Sig, p: Pose): number {
  if (sig === "CrossSection") {
    if (!s.cs) return 0;
    const ce = Math.cos(p.el * D2R);
    const dx = Math.abs(Math.sin(p.az * D2R) * ce), dy = Math.abs(Math.cos(p.az * D2R) * ce), dz = Math.abs(Math.sin(p.el * D2R));
    return (dx * s.cs.x + dy * s.cs.y + dz * s.cs.z) * s.mult.cs;
  }
  if (sig === "Electromagnetic") return emitBase(s.emParts, s.em, p.mode) * p.emPct * s.mult.em;
  return emitBase(s.irParts, s.ir, p.mode) * p.irPct * s.mult.ir;
}

/** Signal the missile needs to lock (signalMin × scale for its signal type). */
export function lockNeed(m: Missile, md: Model): number {
  return m.signalMin * (md.minScaleBy?.[SIG_SHORT[m.signal]] ?? md.minScale);
}

export interface LockResult { need: number; have: number; ratio: number; ok: boolean }
export function lockCheck(m: Missile, targetSig: number, md: Model): LockResult {
  const need = lockNeed(m, md);
  const have = targetSig * (md.ampOnLock ? m.amplifier : 1);
  const ratio = need > 0 ? have / need : Infinity;
  return { need, have, ratio, ok: ratio >= m.minRatioForLock };
}

/** Amplifier at lock quality q (0 = just acquired, 1 = full lock): 1 + (amplifier − 1)·q. */
export function ampAt(m: Missile, q: number): number {
  return 1 + (m.amplifier - 1) * clamp01(q);
}
/** Lock quality after `held` s of unbroken lock: held × lockIncreaseRate (fallback 1/lockTime), clamped 0..1.
 * lockIncreaseRate's meaning is not confirmed, so callers should treat q as the primary input. */
export function lockQuality(m: Missile, held: number): number {
  return clamp01(held * (m.lockIncreaseRate ?? 1 / Math.max(m.lockTime, 1e-9)));
}
/** Target multiplier used in the pull test for this model and lock quality (ampOnPull undefined = on). */
export function pullAmp(m: Missile, md: Model, q = 1): number {
  return md.ampOnPull === false ? 1 : ampAt(m, q);
}

/** Weight of a decoy `d` metres from the target: 1 inside, 0.5 at the resolution radius, sharp edge set by the power. */
export function falloff(d: number, R: number, p: number): number {
  if (R <= 0) return d <= 0 ? 1 : 0;
  return 1 / (1 + Math.pow(Math.max(0, d) / R, p));
}
function fall(d: number, m: Missile, md?: Model): number {
  if (md?.falloffMode === "hard") return d <= m.resolutionRadius ? 1 : 0;
  return falloff(d, m.resolutionRadius, m.resolutionFalloff);
}

/** Chance a decoy of weighted signal `dec` pulls the missile off a target of signal `tgt`:
 * the missile switches when dec > tgt × r, with r uniform in [rMin, rMax]. */
export function pSeduce(dec: number, tgt: number, rMin: number, rMax: number): number {
  if (tgt <= 0) return dec > 0 ? 1 : 0;
  const x = dec / tgt;
  if (x <= rMin) return 0;
  if (x >= rMax || rMax <= rMin) return 1;
  return (x - rMin) / (rMax - rMin);
}

/** Seconds a noise shell flies before it bursts into its cloud (no cloudDelay: its whole lifetime). */
const burstAt = (c: CMAmmo) => Math.min(c.lifetime, c.cloudDelay ?? c.lifetime);

/** CM signal of one type `t` s after release. md.decoySigSource "base" reads the ammo's baseSignatureParams. */
export function cmSignal(c: CMAmmo, sig: Sig, t: number, md?: Model): number {
  if (md?.decoySigSource === "base" && c.base) return c.base[SIG_SHORT[sig]];
  const [a, b] = c[SIG_SHORT[sig]];
  // a noise cloud's signal runs over the cloud's own life, which starts when the shell bursts
  const life = c.type === "noise" ? (c.cloudLifetime ?? c.lifetime) : c.lifetime;
  const k = life > 0 ? Math.min(1, Math.max(0, (t - (c.type === "noise" ? burstAt(c) : 0)) / life)) : 0;
  return a + (b - a) * k;
}

/** Decoy / cloud distance from the ship t seconds after release. Inherits ship velocity, so only the
 * ejection speed (and any extra accel the pilot adds, m/s²) separates it. A noise cloud stops at its
 * spawn point relative to the shell and its edge is `cloudRadius` closer. (Ship frame; see noiseSeparation.) */
export function separation(c: CMAmmo, t: number, accel: number): number {
  const extra = 0.5 * accel * t * t;
  if (c.type === "noise") {
    const fly = burstAt(c);
    const centre = c.speed * Math.min(t, fly) + extra;
    return Math.max(0, centre - (c.cloudRadius ?? 0));
  }
  return c.speed * t + extra;
}

/** Noise cloud edge distance with the frame chosen in md.noiseFrame. "world" (default): the shell flies `fly` s
 * with the ship + ejection speed, then the cloud stops and the ship (shipSpeed, + accel) flies on:
 * centre = speed·fly + shipSpeed·(t − fly) + ½·accel·t². shipSpeed 0 = ship frame. Decoys always use separation().
 * Source for the stationary cloud: a 3.11 dev reply seen only via a search snippet (low confidence). */
export function noiseSeparation(c: CMAmmo, t: number, o: { accel: number; shipSpeed: number }, md?: Model): number {
  if (c.type !== "noise" || md?.noiseFrame === "ship") return separation(c, t, o.accel);
  const fly = burstAt(c);
  const extra = 0.5 * o.accel * t * t;
  const centre = t <= fly ? c.speed * t + extra : c.speed * fly + (o.shipSpeed || 0) * (t - fly) + extra;
  return Math.max(0, centre - (c.cloudRadius ?? 0));
}

export function cmAlive(c: CMAmmo, t: number): boolean {
  if (c.type === "noise") {
    const start = burstAt(c);
    return t >= start && t <= start + (c.cloudLifetime ?? 0);
  }
  return t >= 0 && t <= c.lifetime;
}
/** Seconds from release until the CM stops counting (decoy lifetime; noise = burst time + cloud lifetime). */
export function cmLife(c: CMAmmo): number {
  return c.type === "noise" ? burstAt(c) + (c.cloudLifetime ?? 0) : c.lifetime;
}

/** Seconds the ship spends inside a noise cloud (alive and edge distance 0). 0 for decoys. */
export function inCloud(c: CMAmmo, o: { accel: number; shipSpeed: number }, md?: Model, dt = 0.01): number {
  if (c.type !== "noise") return 0;
  let n = 0;
  const life = cmLife(c);
  for (let i = 0; i * dt <= life + 1e-9; i++) {
    const t = i * dt;
    if (cmAlive(c, t) && noiseSeparation(c, t, o, md) <= 0) n++;
  }
  return n * dt;
}

/** Inside a damping cloud the target reads tgtSig × noiseDamp; true when that is too weak to track. */
function dampHides(m: Missile, tgtSig: number, md: Model): boolean {
  return !lockCheck(m, tgtSig * (md.noiseDamp ?? 0), md).ok;
}

export interface CMCurvePt { t: number; sep: number; weight: number; p: number }
/** P(seduce) of ONE countermeasure over its life. tgtAmp multiplies the target in the pull test (amplifier
 * at the current lock quality). env (optional) adds the ship speed and model switches for noise / falloff /
 * signature source; without it the curve is the original ship-frame lure. */
export function cmCurve(m: Missile, c: CMAmmo, tgtSig: number, accel: number, dt = 0.25, tgtAmp = 1, env?: { shipSpeed?: number; md?: Model }): CMCurvePt[] {
  const life = cmLife(c);
  const md = env?.md;
  const damp = c.type === "noise" && md?.noiseMode === "damp";
  const out: CMCurvePt[] = [];
  for (let t = 0; t <= life + 1e-9; t += dt) {
    const sep = env ? noiseSeparation(c, t, { accel, shipSpeed: env.shipSpeed ?? 0 }, md) : separation(c, t, accel);
    const alive = cmAlive(c, t);
    const w = alive ? cmSignal(c, m.signal, t, md) * fall(sep, m, md) : 0;
    const p = damp ? (alive && sep <= 0 && dampHides(m, tgtSig, md!) ? 1 : 0) : pSeduce(w, tgtSig * tgtAmp, m.resilienceMin, m.resilienceMax);
    out.push({ t, sep, weight: w, p });
  }
  return out;
}

export interface CMPlan {
  pOne: number;          // best single-CM chance over its life
  window: number;        // seconds that one CM keeps p ≥ half its best (how long it "covers" you)
  burst: number;         // CMs per release to reach the goal (Infinity = cannot)
  releases: number;      // releases needed to keep a credible CM out for the whole flight
  total: number;         // burst × releases
  flight: number;        // missile time to impact (s)
  /** your signal at/above which this CM can never win (uncounterable) */
  immuneAbove: number;
  /** chance one release (burst) pulls the missile */
  pRelease: number;
  /** best weighted signal of one CM (for stacked-burst maths) */
  bestW: number;
  /** target multiplier used in the pull test (amplifier at the lock quality; 1 when ampOnPull is false) */
  amp?: number;
  /** seconds the ship stays inside the noise cloud (0 for decoys) */
  inCloud?: number;
  /** noise cloud in md.noiseMode "damp": pOne is 0/1 (masks you or not), more clouds per press do not add up */
  damp?: boolean;
}

export interface PlanOpts {
  range: number; closure: number; accel: number; goal: number;
  /** lock quality 0..1 (default 1 = full lock, worst case for the defender) */
  lockQuality?: number;
  /** ship speed away from a noise burst, m/s (default 0 = cloud rides along) */
  shipSpeed?: number;
}

/** How many CMs to beat one missile. goal = wanted P(seduced) per release. */
export function planCM(m: Missile, c: CMAmmo, tgtSig: number, md: Model, opts: PlanOpts): CMPlan {
  const amp = pullAmp(m, md, opts.lockQuality ?? 1), tgtEff = tgtSig * amp;
  const env = { shipSpeed: opts.shipSpeed ?? 0, md };
  const curve = cmCurve(m, c, tgtSig, opts.accel, 0.25, amp, env);
  const best = curve.reduce((a, b) => (b.p > a.p ? b : a), curve[0] ?? { t: 0, sep: 0, weight: 0, p: 0 });
  const bestW = curve.reduce((a, b) => Math.max(a, b.weight), 0);
  const pOne = best.p;
  const damp = c.type === "noise" && md.noiseMode === "damp";
  const stack = md.roll === "stack" && !damp;
  let burst = Infinity;
  if (damp) burst = pOne > 0 ? 1 : Infinity;
  else if (md.roll === "flare") {
    if (pOne >= 1) burst = 1;
    else if (pOne > 0) burst = Math.ceil(Math.log(1 - opts.goal) / Math.log(1 - pOne));
  } else if (bestW > 0 && tgtEff > 0) {
    // stacked: n decoys add their weight; one resilience roll. Need n·w/S ≥ rMin + goal·(rMax−rMin)
    const need = m.resilienceMin + opts.goal * (m.resilienceMax - m.resilienceMin);
    burst = Math.max(1, Math.ceil((need * tgtEff) / bestW));
  } else if (tgtEff <= 0) burst = 1;
  const speed = Math.max(1, m.speed + opts.closure);
  const flight = Math.min(m.lifetime, opts.range / speed);
  const peak = md.decoySigSource === "base" && c.base ? c.base[SIG_SHORT[m.signal]] : c[SIG_SHORT[m.signal]].reduce((a, b) => Math.max(a, b), 0);
  const pRelease = !isFinite(burst) ? 0 : damp ? pOne : md.roll === "flare" ? 1 - Math.pow(1 - pOne, burst) : pSeduce(burst * bestW, tgtEff, m.resilienceMin, m.resilienceMax);
  // covered = while the release keeps ≥ half its best chance: one CM's p (flare / damp), the stacked burst's p (stack;
  // a single decoy may never win on its own once the amplifier is applied)
  const covered = stack
    ? curve.filter((q) => pRelease > 0 && pSeduce(burst * q.weight, tgtEff, m.resilienceMin, m.resilienceMax) >= pRelease * 0.5)
    : curve.filter((q) => pOne > 0 && q.p >= pOne * 0.5);
  const window = covered.length ? covered[covered.length - 1].t - covered[0].t + 0.25 : 0;
  const releases = window > 0 ? Math.max(1, Math.ceil(flight / window)) : Infinity;
  return {
    pRelease, bestW, pOne, window, burst, releases, total: burst * releases, flight,
    immuneAbove: md.roll === "flare" && !damp ? peak / Math.max(1e-9, m.resilienceMin * amp) : Infinity,
    amp, inCloud: inCloud(c, { accel: opts.accel, shipSpeed: opts.shipSpeed ?? 0 }, md), damp,
  };
}

export type Verdict = "nolock" | "immune" | "partial" | "flareable";
export interface VerdictResult {
  v: Verdict; lock: LockResult; pOne: number;
  /** decoys per release for a certain pull: ceil(resilienceMax × tgtEff / w) (Infinity = none can) */
  need: number;
  /** decoys per release below which the pull chance is 0: ceil(resilienceMin × tgtEff / w) */
  needMin: number;
}
/** One-word outcome of missile vs target (+ its own countermeasure). Flare mode: one decoy's chance decides.
 * Stack mode: immune only when no decoy weight reaches you or `stock` < needMin; flareable when one is enough. */
export function verdict(m: Missile, s: Ship, p: Pose, c: CMAmmo | undefined, md: Model, opts?: { stock?: number; lockQuality?: number }): VerdictResult {
  const sig = shipSignal(s, m.signal, p);
  const lock = lockCheck(m, sig, md);
  if (!lock.ok) return { v: "nolock", lock, pOne: 0, need: 0, needMin: 0 };
  if (!c) return { v: "immune", lock, pOne: 0, need: Infinity, needMin: Infinity };
  const tgtEff = sig * pullAmp(m, md, opts?.lockQuality ?? 1);
  const t0 = c.type === "noise" ? burstAt(c) : 0;
  const w = cmSignal(c, m.signal, t0, md) * fall(separation(c, t0, 0), m, md);
  const pOne = pSeduce(w, tgtEff, m.resilienceMin, m.resilienceMax);
  const need = w > 0 ? Math.max(1, Math.ceil((m.resilienceMax * tgtEff) / w)) : Infinity;
  const needMin = w > 0 ? Math.ceil((m.resilienceMin * tgtEff) / w) : Infinity;
  if (md.roll === "stack") {
    const v: Verdict = w <= 0 || (opts?.stock !== undefined && opts.stock < needMin) ? "immune" : need <= 1 ? "flareable" : "partial";
    return { v, lock, pOne, need, needMin };
  }
  return { v: pOne <= 0 ? "immune" : pOne >= 1 ? "flareable" : "partial", lock, pOne, need, needMin };
}

/** Largest emission level (0..1) at which the missile still cannot lock (null = locks even at 0, i.e. CS). */
export function hideLevel(m: Missile, s: Ship, p: Pose, md: Model): number | null {
  if (m.signal === "CrossSection") return null;
  const full = shipSignal(s, m.signal, { ...p, emPct: 1, irPct: 1 });
  if (full <= 0) return 1;
  const need = (lockNeed(m, md) * m.minRatioForLock) / (md.ampOnLock ? m.amplifier : 1);
  return Math.min(1, need / full);
}
/** Can the ship hide from this missile by turning down? Powered components bottom out at emFloor, so a
 * hideLevel below that is only reachable by powering the components off. */
export function hideReachable(m: Missile, s: Ship, p: Pose, md: Model, poweredDown = false): boolean {
  const h = hideLevel(m, s, p, md);
  if (h === null) return false;
  return poweredDown || h >= emFloor;
}

// ---- countermeasure launchers (fire rate, cooldown) ----

const shotGap = (l: CMLauncher) => (l.fireRate > 0 ? 60 / l.fireRate : 0);

/** Emission time (s) of each of b rounds from one press. Rounds from one launcher are 60/fireRate apart.
 * together (default true; NOT in the records): paired launchers fire in parallel, round k at
 * floor(k/launchers)·gap; false = they alternate, round k at k·gap/launchers. */
export function releaseTimes(l: CMLauncher, b: number, opts?: { together?: boolean }): number[] {
  const L = Math.max(1, l.launchers), gap = shotGap(l), together = opts?.together ?? true;
  const out: number[] = [];
  for (let k = 0; k < b; k++) out.push(together ? Math.floor(k / L) * gap : (k * gap) / L);
  return out;
}
/** Seconds from one press to the next for b rounds: burst = (ceil(b/L) − 1)·gap + cooldown; single = ceil(b/L)·gap. */
export function pressCycle(l: CMLauncher, b: number): number {
  if (b <= 0) return 0;
  const n = Math.ceil(b / Math.max(1, l.launchers)), gap = shotGap(l);
  return l.mode === "single" ? n * gap : (n - 1) * gap + l.cooldown;
}
/** Largest number of rounds alive at once when pressing for b rounds back to back (simulated), capped by stock. */
export function maxAlive(l: CMLauncher, c: CMAmmo, b = Math.max(1, l.launchers), stock = Math.max(1, l.launchers) * l.capacity): number {
  if (b <= 0 || stock <= 0) return 0;
  const life = cmLife(c), cyc = pressCycle(l, b), per = releaseTimes(l, b);
  const presses = cyc > 0 ? Math.ceil(life / cyc) + 2 : 1;
  const times: number[] = [];
  for (let j = 0; j < presses && times.length < stock; j++)
    for (const r of per) { if (times.length >= stock) break; times.push(j * cyc + r); }
  const start = c.type === "noise" ? burstAt(c) : 0;
  const end = c.type === "noise" ? start + (c.cloudLifetime ?? 0) : c.lifetime;
  let best = 0;
  for (const ti of times) {
    const t = ti + start;
    let n = 0;
    for (const tj of times) { const a = t - tj; if (a >= start - 1e-9 && a <= end + 1e-9) n++; }
    best = Math.max(best, n);
  }
  return Math.min(best, stock);
}
/** Summed weighted signal at time t of rounds released at `times` (each counts while alive, × distance falloff). */
export function stackedWeight(m: Missile, c: CMAmmo, times: number[], t: number, accel: number, md?: Model): number {
  let w = 0;
  for (const ti of times) {
    const a = t - ti;
    if (cmAlive(c, a)) w += cmSignal(c, m.signal, a, md) * fall(separation(c, a, accel), m, md);
  }
  return w;
}
function peakStacked(m: Missile, c: CMAmmo, times: number[], accel: number, md: Model): number {
  const end = (times.length ? Math.max(...times) : 0) + cmLife(c);
  let best = 0;
  for (let t = 0; t <= end + 1e-9; t += 0.05) best = Math.max(best, stackedWeight(m, c, times, t, accel, md));
  return best;
}

// ---- lock gate / breaking ----

function coneHalf(m: Missile, md?: Model): number {
  return m.lockAngle * (md?.lockAngleIsFull ? 0.5 : 1);
}
/** Launch-lock gate: range window and cone (lockingAngle read as half-angle unless md.lockAngleIsFull). */
export function lockGate(m: Missile, g: { range: number; offBoresight: number }, md?: Model): { inRange: boolean; inCone: boolean; ok: boolean } {
  const inRange = g.range >= m.lockRangeMin && g.range <= m.lockRangeMax;
  const inCone = Math.abs(g.offBoresight) <= coneHalf(m, md);
  return { inRange, inCone, ok: inRange && inCone };
}
/** Does the target drift out of the cone before the lock completes? losRate = crossSpeed/range (deg/s), minus
 * what the attacker can turn. lockDecreaseRate is 9999 on every missile, so leaving the cone drops lock quality to 0. */
export function lockBreak(m: Missile, g: { range: number; crossSpeed: number; attackerTurn: number }, md?: Model): { losRate: number; drift: number; timeToExit: number; breaks: boolean } {
  const losRate = g.range > 0 ? (g.crossSpeed / g.range) * (180 / Math.PI) : Infinity;
  const drift = Math.max(0, losRate - g.attackerTurn);
  const timeToExit = drift > 0 ? coneHalf(m, md) / drift : Infinity;
  return { losRate, drift, timeToExit, breaks: timeToExit < m.lockTime };
}
/** RSI 3.14: a target not resolved before launch gives a dumbfire. True when decoys / noise dropped during the
 * lock outweigh the target (no resilience, amplifier 1). */
export function preLaunchSpoof(_m: Missile, tgtSig: number, decoyWeightSum: number, _md?: Model): boolean {
  return decoyWeightSum > tgtSig;
}

// ---- kinematics (record facts) ----

/** Engagement envelope: minRange = max(lockRangeMin, safety distance, speed × armTime); maxRange =
 * min(lockRangeMax, speed × lifetime); armed / reachable for this range and closure. */
export function engagement(m: Missile, range: number, closure: number): { minRange: number; maxRange: number; flight: number; armed: boolean; reachable: boolean } {
  const safety = m.safetyDistance ?? 0;
  const minRange = Math.max(m.lockRangeMin, safety, m.speed * m.armTime);
  const maxRange = Math.min(m.lockRangeMax, m.speed * m.lifetime);
  const flight = range / Math.max(1, m.speed + closure);
  return { minRange, maxRange, flight, armed: flight >= m.armTime && range >= safety, reachable: flight <= m.lifetime };
}

/** maxTimesCanMiss < 0 read as "no limit": a decoyed missile can re-acquire. 0 (Scimitar V, Hellion VII) = one
 * pass. Inferred from the record distribution + 3.11-era dev statements; no source names the field. */
export function canReacquire(m: Missile): boolean {
  return m.maxTimesCanMiss < 0;
}

export interface SalvoOpts {
  range: number; closure: number; accel: number; goal: number; n: number; interval: number;
  /** CMs fired per press; 0/undefined = recommended (plan.burst) */
  decBurst?: number; noiBurst?: number;
  /** lock quality 0..1 for the amplifier in the pull test (default 1) */
  lockQuality?: number;
  /** ship speed away from a noise burst (m/s, default 0) */
  shipSpeed?: number;
  /** launcher fire data: limits how fast a burst leaves and how many rounds can be out at once */
  launcher?: { decoy?: CMLauncher; noise?: CMLauncher };
  /** off-boresight angle (deg) at launch: applies the range / cone gate */
  offBoresight?: number;
  /** count unarmed (too close) or unreachable (too far) missiles as no hit */
  kinematics?: boolean;
  /** false = treat every missile as one-pass (default true: maxTimesCanMiss −1 re-acquires) */
  reacquire?: boolean;
  /** missiles per volley (controller maxArmed). When set, launches follow volleys instead of `interval`. */
  volley?: number;
  /** seconds between volleys (≥ controller cooldown) */
  volleyGap?: number;
  /** seconds between missiles inside one volley (rack launchDelay, default 0) */
  rackDelay?: number;
}

/** Launch time of each of the n missiles. With `volley`: volley k at k·volleyGap, missile j in it at
 * j·rackDelay. Without: i·interval (the old schedule). */
export function launchTimes(o: Pick<SalvoOpts, "n" | "interval" | "volley" | "volleyGap" | "rackDelay">): number[] {
  const n = Math.max(0, Math.floor(o.n)), out: number[] = [];
  const v = o.volley !== undefined && o.volley > 0 ? Math.floor(o.volley) : 0;
  for (let i = 0; i < n; i++) {
    out.push(v ? Math.floor(i / v) * (o.volleyGap ?? 0) + (i % v) * (o.rackDelay ?? 0) : i * o.interval);
  }
  return out;
}
export interface SalvoCM {
  plan: CMPlan; needed: number; stock: number; coveredUntil: number;
  /** burst actually used, recommended burst, presses needed, chance each press pulls */
  burst: number; recBurst: number; presses: number; pPress: number;
  /** seconds between presses (window, or launcher cycle if longer) and presses the stock pays for */
  spacing?: number; affordable?: number;
  /** launcher-limited: most rounds alive at once at this burst */
  maxAlive?: number;
}

/** chance one press of `b` CMs pulls the missile (q = lock quality; default: the plan's amplifier) */
export function pBurst(m: Missile, plan: CMPlan, b: number, tgtSig: number, md: Model, q?: number): number {
  if (b <= 0 || ((md.roll === "flare" || plan.damp) && plan.pOne <= 0)) return 0;
  if (plan.damp) return plan.pOne;
  const amp = q !== undefined ? pullAmp(m, md, q) : (plan.amp ?? pullAmp(m, md, 1));
  return md.roll === "flare" ? 1 - Math.pow(1 - plan.pOne, b) : pSeduce(b * plan.bestW, tgtSig * amp, m.resilienceMin, m.resilienceMax);
}
export interface SalvoResult {
  locks: boolean; flight: number; span: number;
  decoy?: SalvoCM; noise?: SalvoCM;
  /** per missile: impact time, P(defeated); reacquires = it keeps coming back until impact (maxTimesCanMiss −1) */
  per: { t: number; pDef: number; reacquires?: boolean }[];
  hits: number; damage: number;
  /** lock gate (only when SalvoOpts.offBoresight is given) */
  gate?: { inRange: boolean; inCone: boolean; ok: boolean };
  /** kinematics at this range / closure */
  armed?: boolean; reachable?: boolean;
}

function salvoCM(m: Missile, c: CMAmmo | undefined, stock: number, sig: number, md: Model, o: SalvoOpts, span: number, burstSet?: number): SalvoCM | undefined {
  if (!c) return undefined;
  const plan = planCM(m, c, sig, md, o);
  const burst = burstSet && burstSet > 0 ? burstSet : plan.burst;
  const l = c.type === "decoy" ? o.launcher?.decoy : o.launcher?.noise;
  let pPress = burstSet && burstSet > 0 ? pBurst(m, plan, burst, sig, md) : plan.pRelease;
  let spacing = plan.window, alive: number | undefined;
  if (l && isFinite(burst) && burst > 0) {
    spacing = Math.max(plan.window, pressCycle(l, burst));
    alive = maxAlive(l, c, burst, stock);
    if (md.roll === "stack" && !(c.type === "noise" && md.noiseMode === "damp") && plan.bestW > 0)
      pPress = pSeduce(peakStacked(m, c, releaseTimes(l, burst), o.accel, md), sig * (plan.amp ?? 1), m.resilienceMin, m.resilienceMax);
  }
  const can = md.roll === "stack" && !(c.type === "noise" && md.noiseMode === "damp") ? plan.bestW > 0 : plan.pOne > 0;
  const presses = spacing > 0 && can ? Math.max(1, Math.ceil(span / spacing)) : Infinity;
  const feasible = alive === undefined || burst <= alive;
  const needed = isFinite(burst) && isFinite(presses) && feasible ? burst * presses : Infinity;
  const affordable = isFinite(burst) && burst > 0 ? Math.floor(stock / burst) : 0;
  if (!feasible) pPress = 0;
  return { plan, needed, stock, coveredUntil: spacing > 0 ? affordable * spacing : 0, burst, recBurst: plan.burst, presses, pPress, spacing, affordable, maxAlive: alive };
}

/** Chance a one-pass missile in flight [launch, impact] is pulled at least once. Stack mode: one r per missile,
 * so only the strongest press counts; flare mode: each press in flight is a new set of rolls. */
function onePass(sc: SalvoCM | undefined, launch: number, impact: number, md: Model): number {
  if (!sc || sc.pPress <= 0) return 0;
  const sp = sc.spacing ?? sc.plan.window, aff = sc.affordable ?? 0;
  if (!(sp > 0)) return 0; // no cover window: nothing to count (also keeps aff = Infinity from looping)
  let k = 0;
  for (let j = 0; j < aff; j++) {
    const tau = j * sp;
    if (tau > impact + 1e-9) break;
    if (tau + sp > launch - 1e-9) k++;
  }
  if (k <= 0) return 0;
  return md.roll === "flare" ? 1 - Math.pow(1 - sc.pPress, k) : sc.pPress;
}

/** A salvo of n missiles at one target, launched `interval` s apart or in volleys (SalvoOpts.volley). Releases are shared by every missile
 * in flight (one decoy can pull any of them), so the cost scales with the salvo's time span, not with n.
 * A re-acquiring missile (maxTimesCanMiss −1) counts as defended if your stock lasts until its impact; a one-pass
 * missile (0) is defeated by any successful pull during its flight. */
export function salvo(m: Missile, sig: number, dec: CMAmmo | undefined, decStock: number, noi: CMAmmo | undefined, noiStock: number, md: Model, o: SalvoOpts): SalvoResult {
  const lock = lockCheck(m, sig, md);
  const gate = o.offBoresight !== undefined ? lockGate(m, { range: o.range, offBoresight: o.offBoresight }, md) : undefined;
  const locks = lock.ok && (gate ? gate.ok : true);
  const kin = engagement(m, o.range, o.closure);
  const flight = Math.min(m.lifetime, o.range / Math.max(1, m.speed + o.closure));
  const lt = launchTimes(o);
  const span = flight + (lt.length ? Math.max(...lt) : 0);
  const decoy = salvoCM(m, dec, decStock, sig, md, o, span, o.decBurst), noise = salvoCM(m, noi, noiStock, sig, md, o, span, o.noiBurst);
  const pass1 = o.reacquire === false || !canReacquire(m);
  const dud = o.kinematics === true && (!kin.armed || !kin.reachable);
  const per: SalvoResult["per"] = [];
  let hits = 0;
  for (let i = 0; i < lt.length; i++) {
    const launch = lt[i], t = launch + flight;
    if (!locks || dud) { per.push({ t, pDef: 1 }); continue; }
    let pd: number, pn: number;
    if (pass1) { pd = onePass(decoy, launch, t, md); pn = onePass(noise, launch, t, md); }
    else {
      pd = decoy && t <= decoy.coveredUntil + 1e-9 ? decoy.pPress : 0;
      pn = noise && t <= noise.coveredUntil + 1e-9 ? noise.pPress : 0;
    }
    const pDef = 1 - (1 - pd) * (1 - pn);
    per.push(pass1 ? { t, pDef } : { t, pDef, reacquires: true }); hits += 1 - pDef;
  }
  return { locks, flight, span, decoy, noise, per, hits, damage: hits * m.damageTotal, gate, armed: kin.armed, reachable: kin.reachable };
}

/** Decoys needed for the salvo across a sweep of your signal (Infinity = cannot pull, 0 = no lock). */
export function neededVsSignal(m: Missile, c: CMAmmo, md: Model, o: SalvoOpts, sigs: number[]): { sig: number; need: number; pRel: number }[] {
  return sigs.map((sig) => {
    if (!lockCheck(m, sig, md).ok) return { sig, need: 0, pRel: 1 };
    const r = salvo(m, sig, c, Infinity, undefined, 0, md, { ...o, decBurst: c.type === "decoy" ? o.decBurst : o.noiBurst }).decoy!;
    return { sig, need: r.needed, pRel: r.pPress };
  });
}

// ---- calibration ----

/** Rank candidate minScale values by how many observed lock / no-lock outcomes they reproduce. */
export function calibrate(obs: { missile: Missile; sig: number; locked: boolean }[], scales = [1, 10, 100, 500, 1000, 2000], md: Model = DEFAULT_MODEL): { scale: number; agree: number; total: number }[] {
  return scales
    .map((scale) => ({ scale, agree: obs.filter((o) => lockCheck(o.missile, o.sig, { ...md, minScale: scale, minScaleBy: undefined }).ok === o.locked).length, total: obs.length }))
    .sort((a, b) => b.agree - a.agree);
}
/** Share of (missile, ship) pairs that lock at this pose, per signal type and overall (plausibility report). */
export function lockableShare(d: Ordnance, md: Model, pose: Pose): Record<Sig | "all", number> {
  const n: Record<string, [number, number]> = { Infrared: [0, 0], Electromagnetic: [0, 0], CrossSection: [0, 0], all: [0, 0] };
  for (const m of d.missiles) for (const s of d.ships) {
    if (!s.cs) continue; // baked with cs null (no cross section in the dump): nothing to lock on
    const ok = lockCheck(m, shipSignal(s, m.signal, pose), md).ok ? 1 : 0;
    n[m.signal][0] += ok; n[m.signal][1]++; n.all[0] += ok; n.all[1]++;
  }
  const r = (k: string) => (n[k][1] ? n[k][0] / n[k][1] : 0);
  return { Infrared: r("Infrared"), Electromagnetic: r("Electromagnetic"), CrossSection: r("CrossSection"), all: r("all") };
}
