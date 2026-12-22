// FPS kit model (kit.html): pure functions over the baked data (public/kit.json, kit-rules.json), no DOM.
// Every model choice is a field of `Settings` and carries the M-number of docs/plans/specs/fps-kit-lab.md.
import type { Dmg, DmgType } from "./ttkmodel.ts";

export type Zone = "head" | "torso" | "arms" | "legs";
export const ZONES: Zone[] = ["head", "torso", "arms", "legs"];
export type ArmorSlot = "undersuit" | "helmet" | "core" | "arms" | "legs" | "backpack";
export const ARMOR_SLOTS: ArmorSlot[] = ["undersuit", "helmet", "core", "arms", "legs", "backpack"];
export type GunSlot = "primary" | "secondary" | "sidearm";
export const GUN_SLOTS: GunSlot[] = ["primary", "secondary", "sidearm"];
export type AttSlot = "optics" | "barrel" | "underbarrel";
export const ATT_SLOTS: AttSlot[] = ["optics", "barrel", "underbarrel"];
export const DMG_TYPES: DmgType[] = ["physical", "energy", "distortion", "thermal", "biochemical", "stun"];
/** types that take health (stun and distortion are left out: not established that they reach HealthPool) */
export const HEALTH_TYPES: DmgType[] = ["physical", "energy", "thermal", "biochemical"];

// ── baked data ──────────────────────────────────────────────────────────────────────────────────────────────
export type Profile = Partial<Record<DmgType, { m?: number; cap?: number }>>;
export interface Piece {
  id: string; name: string; slot: ArmorSlot; cls: string | null; mass: number; profile: string | null;
  tMin: number | null; tMax: number | null; rad: number | null; radDis: number | null; storage: number | null; mfr: string | null;
}
export interface Mode {
  name: string; kind: string; rate?: number; pellets?: number; mult?: number; shotCount?: number; sustained?: number;
  chargeTime?: number; chargedMult?: number; heat?: number; dps?: number; spread?: { min?: number; max?: number; attack?: number; decay?: number };
}
export interface Gun {
  id: string; name: string; sub: string; size: number; mass: number; mfr?: string | null; modes: Mode[]; dmg?: Dmg; cap?: number; mag?: string;
  speed?: number; life?: number; falloff?: Partial<Record<DmgType, { min: number; per: number; floor: number }>>; overheat?: number; cooling?: number;
}
export interface Tier { min: number; median: number; max: number; rows: number }
export interface KitData {
  channel: string; build: string; rulesFile?: string; profiles: Record<string, Profile>; armorCols: string[]; armor: unknown[][]; guns: Gun[];
  tiers: { armor: Record<string, Tier>; guns: Record<string, Tier> };
}
export interface Att {
  name: string; kind: AttSlot; size: number; mass: number; tags?: string[]; family?: string;
  dmg?: number; rate?: number; speed?: number; pellets?: number; burst?: number; ammoCost?: number; charge?: number; heat?: number; sound?: number;
  spread?: { min?: number; max?: number; first?: number; attack?: number; decay?: number };
  zoom?: number; zoom2?: number; zoomTime?: number; recoil?: [number, number]; scope?: string; zero?: [number, number, number];
}
/** [min size, max size, required tags?] */
export type Port = [number, number, string[]?];
export interface GunRules {
  ports?: Partial<Record<AttSlot, Port>>; def?: Partial<Record<AttSlot, string>>; zoom?: number; zoomTime?: number;
  modes?: Record<string, { sound?: number | null; cost?: number | null; first?: number }>;
}
export interface KitRules {
  channel: string; build: string;
  health: { pool: number; downed: number; parts: Record<Zone, number>; zones: Record<Zone, { mult: number; naked: number }> };
  move: {
    steps: [number, number][]; armsLock: Record<string, number>;
    stamina: { regen: number; costPerWeight: number; sprint: number; sprintStart: number; sprintStop: number; run: number; jump: number };
    speeds: { walk: number; run: number; sprint: number; ads: number; crouch: number };
  };
  cover: Record<string, Zone[]>; att: Record<string, Att>; guns: Record<string, GunRules>;
  mags: Record<string, { mass: number; n: number }>; items: Record<string, { name: string; kind: string; mass: number }>;
}

// ── the kit object (docs/plans/specs/fps-kit-lab.md, "The kit object") ──────────────────────────────────────
export interface KitGun { id: string; att?: Partial<Record<AttSlot, string>> }
export interface KitV1 {
  v: 1; ch: string;
  armor?: Partial<Record<ArmorSlot, string>>;
  guns?: Partial<Record<GunSlot, KitGun>>;
  belt?: { mags?: Partial<Record<GunSlot, number>>; items?: Record<string, number> };
  extra?: number; name?: string; x?: Record<string, unknown>;
}

// ── settings: one field per model choice ────────────────────────────────────────────────────────────────────
export interface Settings {
  /** M2 undersuit under armour: multipliers multiply, or the strongest piece alone */
  layers: "multiply" | "outer";
  /** M3 a zone no piece covers takes nakedDamageMultiplier */
  naked: boolean;
  /** M4 damageCap caps one hit per type */
  cap: boolean;
  /** M5 kill = downed (HealthPool) or dead (+ DownedDamage) */
  kill: "downed" | "dead";
  /** M7 range falloff on */
  falloff: boolean;
  /** M8 share of shots that hit the zone, 0..1 */
  hitShare: number;
  /** M11 speed factor by step, or linear between steps */
  speed: "step" | "linear";
  /** M12 what counts as inventoryWeight */
  weight: "all" | "carried";
  /** M29 a damage multiplier also scales the falloff slope and floor */
  falloffScale: boolean;
  /** M31 spread value is a half angle (or the full cone) */
  spreadHalf: boolean;
  /** M33 optic zoom multiplies the weapon's (or replaces it) */
  zoomMul: boolean;
  /** M37 lasers switched on */
  laser: boolean;
  /** M38 the loaded magazine counts as carried ammunition */
  loaded: boolean;
}
export const SETTINGS: Settings = {
  layers: "multiply", naked: true, cap: true, kill: "downed", falloff: true, hitShare: 1, speed: "step", weight: "all",
  falloffScale: false, spreadHalf: true, zoomMul: true, laser: true, loaded: true,
};

// ── index ───────────────────────────────────────────────────────────────────────────────────────────────────
export interface Db { data: KitData; rules: KitRules | null; pieces: Map<string, Piece>; guns: Map<string, Gun>; bySlot: Record<ArmorSlot, Piece[]> }

export function indexData(data: KitData, rules: KitRules | null): Db {
  const col = (n: string) => data.armorCols.indexOf(n);
  const c = { id: col("id"), name: col("name"), slot: col("slot"), cls: col("cls"), mass: col("mass"), profile: col("profile"), tMin: col("tMin"), tMax: col("tMax"), rad: col("rad"), radDis: col("radDis"), storage: col("storage"), mfr: col("mfr") };
  const pieces = new Map<string, Piece>();
  const bySlot = Object.fromEntries(ARMOR_SLOTS.map((s) => [s, [] as Piece[]])) as Record<ArmorSlot, Piece[]>;
  for (const r of data.armor) {
    const p = Object.fromEntries(Object.entries(c).map(([k, i]) => [k, r[i] ?? null])) as unknown as Piece;
    p.slot = String(r[c.slot]).toLowerCase() as ArmorSlot;
    if (!bySlot[p.slot]) continue;
    pieces.set(p.id, p);
    bySlot[p.slot].push(p);
  }
  return { data, rules: rules && rules.build === data.build ? rules : null, pieces, guns: new Map(data.guns.map((g) => [g.id, g])), bySlot };
}

/** which guns a kit slot takes: sidearm = size 1 pistols and gadgets, primary / secondary = the rest */
export const gunFitsSlot = (g: Gun, slot: GunSlot) => (g.size <= 1 && g.sub !== "Gun") === (slot === "sidearm");

// ── attachments (M26, M27) ──────────────────────────────────────────────────────────────────────────────────
export function fits(port: Port | undefined, kind: AttSlot, a: Att): boolean {
  if (!port || a.kind !== kind) return false;
  if (a.size < port[0] || a.size > port[1]) return false;
  return (port[2] ?? []).every((t) => (a.tags ?? []).includes(t));
}
export function fitting(rules: KitRules, gunId: string, kind: AttSlot): { id: string; att: Att }[] {
  const port = rules.guns[gunId]?.ports?.[kind];
  return Object.entries(rules.att).filter(([, a]) => fits(port, kind, a)).map(([id, att]) => ({ id, att }));
}
/** the attachment id on a port: a left-out key is the weapon's default, "" is an emptied port, an unfit id is nothing */
export function attIdOn(rules: KitRules | null, kg: KitGun, kind: AttSlot): string {
  if (!rules) return "";
  const gr = rules.guns[kg.id];
  const want = kg.att?.[kind];
  const id = want === undefined ? gr?.def?.[kind] ?? "" : want;
  return id && rules.att[id] && fits(gr?.ports?.[kind], kind, rules.att[id]) ? id : "";
}
export function attsOn(rules: KitRules | null, kg: KitGun, s: Pick<Settings, "laser">): Att[] {
  if (!rules) return [];
  return ATT_SLOTS.map((k) => rules.att[attIdOn(rules, kg, k)]).filter((a): a is Att => !!a)
    .map((a) => (a.family === "Laser" && !s.laser ? { ...a, spread: undefined } : a));
}

// ── protection ──────────────────────────────────────────────────────────────────────────────────────────────
const SLOT_COVER: Record<ArmorSlot, Zone[]> = { helmet: ["head"], core: ["torso"], arms: ["arms"], legs: ["legs"], undersuit: ["torso", "arms", "legs"], backpack: [] };
/** what covers each zone, as resistance profile names (a target): the kit's pieces, or a reference set (M16) */
export type Target = Record<Zone, string[]>;
export const NAKED: Target = { head: [], torso: [], arms: [], legs: [] };
export const refTarget = (profile: string, undersuit = true): Target =>
  Object.fromEntries(ZONES.map((z) => [z, [...(undersuit && z !== "head" ? ["UndersuitArmor"] : []), profile]])) as Target;

export function kitPieces(db: Db, kit: KitV1): Partial<Record<ArmorSlot, Piece>> {
  const out: Partial<Record<ArmorSlot, Piece>> = {};
  for (const s of ARMOR_SLOTS) { const p = db.pieces.get(kit.armor?.[s] ?? ""); if (p && p.slot === s) out[s] = p; }
  return out;
}
export function kitTarget(db: Db, kit: KitV1): Target {
  const t: Target = { head: [], torso: [], arms: [], legs: [] };
  for (const p of Object.values(kitPieces(db, kit))) {
    if (!p.profile) continue;
    for (const z of db.rules?.cover[p.id] ?? SLOT_COVER[p.slot]) t[z].push(p.profile);
  }
  return t;
}
/** share of one damage type let through the layers on a zone (before the zone multiplier), and the hit cap if any */
export function through(profiles: Record<string, Profile>, layers: string[], t: DmgType, s: Pick<Settings, "layers" | "cap">): { m: number; cap: number } {
  const ms = layers.map((n) => profiles[n]?.[t]?.m ?? 1);
  const m = !ms.length ? 1 : s.layers === "multiply" ? ms.reduce((a, b) => a * b, 1) : Math.min(...ms);
  const caps = s.cap ? layers.map((n) => profiles[n]?.[t]?.cap).filter((c): c is number => c != null) : [];
  return { m, cap: caps.length ? Math.min(...caps) : Infinity };
}
export const zoneMult = (rules: KitRules, z: Zone, covered: boolean, s: Pick<Settings, "naked">) =>
  (!covered && s.naked ? rules.health.zones[z].naked : rules.health.zones[z].mult);

// ── weapon sheet (M28 to M35) ───────────────────────────────────────────────────────────────────────────────
const prod = (as: Att[], f: (a: Att) => number | undefined) => as.reduce((x, a) => x * (f(a) ?? 1), 1);
const sum = (as: Att[], f: (a: Att) => number | undefined) => as.reduce((x, a) => x + (f(a) ?? 0), 0);
const deg = (d: number) => (d * Math.PI) / 180;

export interface Sheet {
  mode: Mode; kind: string; usable: boolean; beam: boolean;
  /** damage of one pellet by type at the muzzle, all multipliers in */
  hit: Dmg; dmgMul: number; pellets: number;
  /** damage of one shot (all types, all pellets) at the muzzle / at `range` */
  alpha: number; atRange: number;
  rate: number; dps: number; perMag: number | null; magDamage: number | null; magTime: number | null;
  /** range where the main damage type reaches its falloff floor (null: no falloff record) */
  floorAt: number | null;
  speed: number | null; flight: number | null; reach: number | null;
  coneMin: number | null; coneMax: number | null; group: number | null;
  sound: number | null; zoom: number | null; aimTime: number | null; chargeTime: number | null; heat: number | null; shotsToOverheat: number | null;
  recoilHip: number; recoilAim: number; mass: number;
}

function falloffAt(d: number, f: { min: number; per: number; floor: number } | undefined, range: number, scale: number): number {
  if (!f) return d;
  return Math.min(d, Math.max(f.floor * scale, d - f.per * scale * Math.max(0, range - f.min)));
}

export function sheet(gun: Gun, modeIx: number, atts: Att[], gr: GunRules | undefined, rules: KitRules | null, range: number, s: Settings): Sheet {
  const mode = gun.modes[modeIx] ?? gun.modes[0] ?? { name: "", kind: "other" };
  const mr = gr?.modes?.[mode.name];
  const beam = mode.kind === "beam";
  const charged = mode.kind === "charged";
  const dmgMul = (mode.mult ?? 1) * (charged ? mode.chargedMult ?? 1 : 1) * prod(atts, (a) => a.dmg);
  const pellets = Math.max(1, (mode.pellets ?? 1) + sum(atts, (a) => a.pellets));
  const base: Dmg = gun.dmg ?? {};
  const hit: Dmg = {};
  let alpha = 0, atRange = 0;
  const fs = s.falloffScale ? dmgMul : 1;
  for (const t of DMG_TYPES) {
    const d = (base[t] ?? 0) * dmgMul;
    if (!d) continue;
    hit[t] = d;
    alpha += d * pellets;
    atRange += (s.falloff ? falloffAt(d, gun.falloff?.[t], range, fs) : d) * pellets;
  }
  const baseRate = (mode.kind === "burst" ? mode.sustained ?? mode.rate : mode.rate) ?? 0;
  const rate = baseRate * prod(atts, (a) => a.rate);
  const attDmg = prod(atts, (a) => a.dmg);
  const dps = beam ? (mode.dps ?? 0) * attDmg : (alpha * rate) / 60;
  const cost = (mr?.cost ?? 1) * prod(atts, (a) => a.ammoCost);
  const perMag = gun.cap && cost > 0 ? Math.floor(gun.cap / cost) : null;
  const usable = beam ? dps > 0 : alpha > 0 && rate > 0;
  const main = (Object.entries(hit) as [DmgType, number][]).sort((a, b) => b[1] - a[1])[0];
  const mf = main ? gun.falloff?.[main[0]] : undefined;
  const speed = gun.speed ? gun.speed * prod(atts, (a) => a.speed) : null;
  const sp = mode.spread;
  const sm = (k: "min" | "max" | "first" | "attack") => prod(atts, (a) => a.spread?.[k]);
  const coneMin = sp?.min != null ? sp.min * sm("min") : null;
  const coneMax = sp?.max != null ? sp.max * sm("max") : null;
  const heat = mode.heat != null ? mode.heat * prod(atts, (a) => a.heat) : null;
  const net = heat != null && gun.overheat && rate > 0 ? heat - ((gun.cooling ?? 0) * 60) / rate : 0;
  const opt = atts.find((a) => a.kind === "optics");
  const magMass = rules && gun.mag ? rules.mags[gun.mag.toLowerCase()]?.mass ?? 0 : 0;
  return {
    mode, kind: mode.kind, usable, beam, hit, dmgMul, pellets, alpha, atRange, rate, dps, perMag,
    magDamage: perMag != null && !beam ? alpha * perMag : null,
    magTime: perMag != null && rate > 0 && !beam ? (perMag * 60) / rate : null,
    floorAt: main && mf && mf.per > 0 ? mf.min + Math.max(0, main[1] - mf.floor * fs) / (mf.per * fs) : null,
    speed, flight: speed ? range / speed : null, reach: speed && gun.life ? speed * gun.life : null,
    coneMin, coneMax,
    group: coneMin != null ? 2 * range * Math.tan(deg(s.spreadHalf ? coneMin : coneMin / 2)) : null,
    sound: mr?.sound != null ? mr.sound * prod(atts, (a) => a.sound) : null,
    zoom: gr?.zoom != null ? (opt?.zoom != null && !s.zoomMul ? opt.zoom : gr.zoom * (opt?.zoom ?? 1)) : null,
    aimTime: gr?.zoomTime != null ? gr.zoomTime * prod(atts, (a) => a.zoomTime) : null,
    chargeTime: mode.chargeTime != null ? mode.chargeTime * prod(atts, (a) => a.charge) : null,
    heat, shotsToOverheat: heat && gun.overheat && net > 0 ? Math.ceil(gun.overheat / net) : null,
    recoilHip: prod(atts, (a) => a.recoil?.[0]), recoilAim: prod(atts, (a) => a.recoil?.[1]),
    mass: gun.mass + sum(atts, (a) => a.mass) + magMass,
  };
}
/** spread cone after `n` shots held down, in the record's unit (M31) */
export function coneAfter(sh: Sheet, atts: Att[], first: number | undefined, n: number): number | null {
  const sp = sh.mode.spread;
  if (sh.coneMin == null || sh.coneMax == null || !sp) return null;
  const attack = (sp.attack ?? 0) * prod(atts, (a) => a.spread?.attack);
  const f = (first ?? sp.attack ?? 0) * prod(atts, (a) => a.spread?.first);
  return n <= 0 ? sh.coneMin : Math.min(sh.coneMax, sh.coneMin + f + (n - 1) * attack);
}

// ── time to kill (M2 to M9) ─────────────────────────────────────────────────────────────────────────────────
export interface Kill { perShot: number; shots: number | null; seconds: number | null; mags: number | null; killsPerMag: number | null }

export function kill(gun: Gun, sh: Sheet, target: Target, zone: Zone, db: Db, range: number, s: Settings): Kill | null {
  const rules = db.rules;
  if (!rules || !sh.usable) return null;
  const pool = rules.health.pool + (s.kill === "dead" ? rules.health.downed : 0);
  const layers = target[zone];
  const zm = zoneMult(rules, zone, layers.length > 0, s);
  const fs = s.falloffScale ? sh.dmgMul : 1;
  let share = 0, per = 0, total = 0;
  for (const t of HEALTH_TYPES) {
    const d = sh.hit[t];
    if (!d) continue;
    const at = s.falloff ? falloffAt(d, gun.falloff?.[t], range, fs) : d;
    const th = through(db.data.profiles, layers, t, s);
    per += Math.min(th.cap, at * th.m) * zm;
    share += th.m * d; total += d;
  }
  if (sh.beam) {
    // beams: damage per second through the same layers (type mix of the ammo record, energy when it has none)
    const m = total > 0 ? share / total : through(db.data.profiles, layers, "energy", s).m;
    const dps = sh.dps * m * zm * s.hitShare;
    return dps > 0 ? { perShot: dps, shots: null, seconds: pool / dps, mags: null, killsPerMag: null } : null;
  }
  const perShot = per * sh.pellets * s.hitShare;
  if (!(perShot > 0)) return { perShot: 0, shots: null, seconds: null, mags: null, killsPerMag: null };
  const shots = Math.ceil(pool / perShot - 1e-9);
  const seconds = ((shots - 1) * 60) / sh.rate + (sh.kind === "charged" ? shots * (sh.chargeTime ?? 0) : 0);
  return { perShot, shots, seconds, mags: sh.perMag ? Math.ceil(shots / sh.perMag) : null, killsPerMag: sh.perMag ? Math.floor(sh.perMag / shots) : null };
}

/** every barrel that fits the gun (plus none), ranked by seconds to kill on one target and zone */
export interface BarrelRow { id: string; name: string; att: Att | null; sheet: Sheet; kill: Kill | null; fitted: boolean }
export function barrelTable(db: Db, kg: KitGun, modeIx: number, target: Target, zone: Zone, range: number, s: Settings): BarrelRow[] {
  const gun = db.guns.get(kg.id), rules = db.rules;
  if (!gun || !rules) return [];
  const now = attIdOn(rules, kg, "barrel");
  const rows = [{ id: "", att: null as Att | null }, ...fitting(rules, gun.id, "barrel")].map(({ id, att }) => {
    const k2: KitGun = { id: kg.id, att: { ...kg.att, barrel: id } };
    const sh = sheet(gun, modeIx, attsOn(rules, k2, s), rules.guns[gun.id], rules, range, s);
    return { id, name: att?.name ?? "No barrel attachment", att, sheet: sh, kill: kill(gun, sh, target, zone, db, range, s), fitted: id === now };
  });
  return rows.sort((a, b) => (a.kill?.seconds ?? Infinity) - (b.kill?.seconds ?? Infinity) || a.name.localeCompare(b.name));
}

// ── mass, speed, stamina (M11 to M13, M17, M19) ─────────────────────────────────────────────────────────────
export interface MassRow { key: string; label: string; item: string; tier: string; mass: number; worn: boolean }
export function massRows(db: Db, kit: KitV1, s: Pick<Settings, "laser">): MassRow[] {
  const rows: MassRow[] = [];
  const pc = kitPieces(db, kit);
  for (const sl of ARMOR_SLOTS) { const p = pc[sl]; if (p) rows.push({ key: sl, label: sl, item: p.name, tier: p.cls ?? "", mass: p.mass, worn: sl !== "backpack" }); }
  for (const gs of GUN_SLOTS) {
    const kg = kit.guns?.[gs], gun = kg && db.guns.get(kg.id);
    if (!kg || !gun) continue;
    const atts = attsOn(db.rules, kg, s);
    const mag = db.rules && gun.mag ? db.rules.mags[gun.mag.toLowerCase()] : undefined;
    rows.push({ key: gs, label: gs, item: gun.name, tier: `S${gun.size}`, mass: gun.mass, worn: false });
    if (atts.length) rows.push({ key: `${gs}-att`, label: "attachments", item: atts.map((a) => a.name).join(", "), tier: "", mass: atts.reduce((x, a) => x + a.mass, 0), worn: false });
    const n = (mag ? 1 : 0) + Math.max(0, kit.belt?.mags?.[gs] ?? 0);
    if (mag && n) rows.push({ key: `${gs}-mag`, label: "magazines", item: `${n} × ${mag.n} rounds`, tier: "", mass: n * mag.mass, worn: false });
  }
  for (const [id, n] of Object.entries(kit.belt?.items ?? {})) {
    const it = db.rules?.items[id];
    if (it && n > 0) rows.push({ key: `item-${id}`, label: it.kind, item: `${n} × ${it.name}`, tier: "", mass: n * it.mass, worn: false });
  }
  if (kit.extra && kit.extra > 0) rows.push({ key: "extra", label: "other", item: "free mass (backpack contents)", tier: "", mass: kit.extra, worn: false });
  return rows;
}
export const totalMass = (rows: MassRow[], s: Pick<Settings, "weight">) => rows.reduce((x, r) => x + (s.weight === "all" || !r.worn ? r.mass : 0), 0);

export interface Load { mass: number; factor: number; step: number | null; toDown: number | null; toUp: number | null; pinned: "below" | "above" | null }
export function load(steps: [number, number][], mass: number, s: Pick<Settings, "speed">): Load {
  let i = -1;
  while (i + 1 < steps.length && steps[i + 1][0] <= mass + 1e-9) i++;
  const next = steps[i + 1];
  let factor = i < 0 ? 1 : steps[i][1];
  if (s.speed === "linear" && next) {
    const [w0, f0] = i < 0 ? [0, 1] : steps[i];
    factor = f0 + ((next[1] - f0) * (mass - w0)) / (next[0] - w0);
  }
  return { mass, factor, step: i < 0 ? null : steps[i][0], toDown: next ? next[0] - mass : null, toUp: i < 0 ? null : mass - steps[i][0], pinned: i < 0 ? "below" : !next ? "above" : null };
}
/** seconds of sprint from full stamina down to the interrupt level (M13) */
export function sprintSeconds(st: KitRules["move"]["stamina"], mass: number): number {
  return (1 - st.sprintStop) / (st.sprint * (1 + st.costPerWeight * mass));
}

const DOWN: Record<string, string> = { Heavy: "Medium", Medium: "Light" };
export interface Swap { slot: ArmorSlot; from: Piece; to: Piece; mass: number; factor: number }
/** single armour swaps that alone move the kit to another speed step (M19) */
export function swaps(db: Db, kit: KitV1, s: Settings): Swap[] {
  if (!db.rules) return [];
  const rows = massRows(db, kit, s), now = totalMass(rows, s), here = load(db.rules.move.steps, now, s);
  const out: Swap[] = [];
  const pc = kitPieces(db, kit);
  for (const sl of ARMOR_SLOTS) {
    const p = pc[sl];
    if (!p || (sl !== "backpack" && s.weight === "carried")) continue;
    const lightest = (cls: string | null) => db.bySlot[sl].filter((x) => x.cls === cls && x.id !== p.id).sort((a, b) => a.mass - b.mass || a.name.localeCompare(b.name))[0];
    for (const to of [lightest(p.cls), p.cls && DOWN[p.cls] ? lightest(DOWN[p.cls]) : undefined]) {
      if (!to || to.mass >= p.mass) continue;
      const l = load(db.rules.move.steps, now - p.mass + to.mass, s);
      if (l.step !== here.step) out.push({ slot: sl, from: p, to, mass: l.mass, factor: l.factor });
    }
  }
  return out;
}

// ── environment (M14, M15) ──────────────────────────────────────────────────────────────────────────────────
export interface Env { tMin: number | null; tMax: number | null; rad: number; radDis: number; storage: number }
export function environment(db: Db, kit: KitV1): Env {
  const ps = Object.values(kitPieces(db, kit));
  const worn = ps.filter((p) => p.slot !== "backpack" && p.tMin != null && p.tMax != null);
  return {
    tMin: worn.length ? Math.max(...worn.map((p) => p.tMin!)) : null,
    tMax: worn.length ? Math.min(...worn.map((p) => p.tMax!)) : null,
    rad: ps.reduce((x, p) => x + (p.rad ?? 0), 0), radDis: ps.reduce((x, p) => x + (p.radDis ?? 0), 0), storage: ps.reduce((x, p) => x + (p.storage ?? 0), 0),
  };
}

// ── carried ammunition (M38) ────────────────────────────────────────────────────────────────────────────────
export function carried(sh: Sheet, mags: number, k: Kill | null, s: Pick<Settings, "loaded">): { rounds: number; damage: number; kills: number | null } | null {
  if (sh.perMag == null || sh.beam) return null;
  const rounds = (Math.max(0, mags) + (s.loaded ? 1 : 0)) * sh.perMag;
  return { rounds, damage: rounds * sh.alpha, kills: k?.shots ? Math.floor(rounds / k.shots) : null };
}
