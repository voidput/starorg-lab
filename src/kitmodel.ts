// FPS kit model (kit.html), phase 1: the armour sheet. Pure, no DOM. Data: public/kit*.json (scripts/build_kit.py).
// Every number here is a record value or one of the labelled model choices of docs/plans/specs/fps-kit-lab.md:
// M1 piece -> zone (slot map), M2 layers on one zone, M4 damageCap, M14 kit temperature range, M15 sums.
import type { Dmg, DmgType } from "./ttkmodel.ts";

export type ArmorSlot = "undersuit" | "helmet" | "core" | "arms" | "legs" | "backpack";
export type GunSlot = "primary" | "secondary" | "sidearm";
export type Zone = "head" | "torso" | "arms" | "legs";

export const ARMOR_SLOTS: readonly ArmorSlot[] = ["undersuit", "helmet", "core", "arms", "legs", "backpack"];
export const GUN_SLOTS: readonly GunSlot[] = ["primary", "secondary", "sidearm"];
export const ZONES: readonly Zone[] = ["head", "torso", "arms", "legs"];
export const DMG_TYPES: readonly DmgType[] = ["physical", "energy", "distortion", "thermal", "biochemical", "stun"];
/** types that do not take health in the default reading (shown apart, see fps-kit-lab Model) */
export const NON_HEALTH: ReadonlySet<DmgType> = new Set<DmgType>(["distortion", "stun"]);
export const SLOT_LABEL: Record<ArmorSlot | GunSlot, string> = {
  undersuit: "Undersuit", helmet: "Helmet", core: "Core", arms: "Arms", legs: "Legs", backpack: "Backpack",
  primary: "Primary", secondary: "Secondary", sidearm: "Sidearm",
};
export const ZONE_LABEL: Record<Zone, string> = { head: "Head", torso: "Torso", arms: "Arms", legs: "Legs" };

/** M1 before extractor gap 2 (`protectedBodyParts` on armour rows): the zones each slot covers */
export const SLOT_ZONES: Record<ArmorSlot, readonly Zone[]> = {
  helmet: ["head"], core: ["torso"], arms: ["arms"], legs: ["legs"], undersuit: ["torso", "arms", "legs"], backpack: [],
};

/** one type of a resistance profile: [multiplier] or [multiplier, damageCap] */
export type Res = [number] | [number, number];
export interface Profile { id: string; res: Partial<Record<DmgType, Res>> }
export interface KitWeaponMode {
  name: string; kind: string; fireRate?: number; pellets?: number; damageMultiplier?: number; shotCount?: number; sustainedFireRate?: number;
  chargeTime?: number; chargedDamageMultiplier?: number; fullDamageRange?: number; zeroDamageRange?: number; alpha?: number; dps?: number;
}
export interface KitWeapon {
  id: string; name: string; subType?: string; size?: number; mfr?: string; mass?: number; fireRate?: number; ammoCapacity?: number;
  modes: KitWeaponMode[];
  ammo?: { magazine?: string; speed?: number; range?: number; capacity?: number; damage?: Dmg; falloff?: Partial<Record<DmgType, { minDistance: number; perMeter: number; floor: number }>> };
}
/** public/kit*.json as baked */
export interface KitData {
  channel: string; build: string | null; profiles: Profile[]; armorCols: string[]; armor: unknown[][]; weapons: KitWeapon[];
}
export interface ArmorPiece {
  id: string; name: string; slot: ArmorSlot; weight: string | null; mfr: string | null; mass: number | null;
  profile: Profile | null; tMin: number | null; tMax: number | null; radCap: number | null; radDiss: number | null; storage: number | null;
}
export interface KitDb {
  channel: string; build: string | null; profiles: Profile[]; armor: ArmorPiece[]; weapons: KitWeapon[];
  armorById: Map<string, ArmorPiece>; weaponById: Map<string, KitWeapon>;
}

const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === "string" ? v : null);

/** baked file -> lookup tables. Rows with an unknown slot are skipped; a profile index out of range reads as none. */
export function decodeKitData(d: KitData): KitDb {
  const cols = Array.isArray(d.armorCols) ? d.armorCols : [];
  const at = (name: string) => cols.indexOf(name);
  const ix = Object.fromEntries(["id", "name", "slot", "weight", "mfr", "mass", "profile", "tMin", "tMax", "radCap", "radDiss", "storage"].map((c) => [c, at(c)]));
  const profiles = Array.isArray(d.profiles) ? d.profiles : [];
  const armor: ArmorPiece[] = [];
  for (const r of Array.isArray(d.armor) ? d.armor : []) {
    if (!Array.isArray(r)) continue;
    const slot = str(r[ix.slot]) as ArmorSlot | null;
    const id = str(r[ix.id]);
    if (!id || !slot || !ARMOR_SLOTS.includes(slot)) continue;
    const p = num(r[ix.profile]);
    armor.push({
      id, name: str(r[ix.name]) ?? id, slot, weight: str(r[ix.weight]), mfr: str(r[ix.mfr]), mass: num(r[ix.mass]),
      profile: p != null ? profiles[p] ?? null : null, tMin: num(r[ix.tMin]), tMax: num(r[ix.tMax]),
      radCap: num(r[ix.radCap]), radDiss: num(r[ix.radDiss]), storage: num(r[ix.storage]),
    });
  }
  const weapons = Array.isArray(d.weapons) ? d.weapons.filter((w) => w && typeof w.id === "string") : [];
  return {
    channel: d.channel, build: d.build ?? null, profiles, armor, weapons,
    armorById: new Map(armor.map((a) => [a.id, a])), weaponById: new Map(weapons.map((w) => [w.id, w])),
  };
}

/** which kit slot a weapon may go in. The records' carry ports (`wep_stocked_n`, `wep_sidearm`) are not
 *  published yet (extractor gap 8), so this is the page's rule: Small = sidearm, Medium / Large / Gun = primary
 *  or secondary, Gadget (multi-tool, tractor beam, rangefinder …) in any slot. */
export function gunFits(w: KitWeapon, slot: GunSlot): boolean {
  const t = w.subType ?? "";
  if (t === "Gadget") return true;
  return slot === "sidearm" ? t === "Small" : t !== "Small";
}

export type Worn = Partial<Record<ArmorSlot, ArmorPiece>>;
/** M2: how an undersuit and an armour piece on the same zone combine */
export type Layering = "multiply" | "outer";
/** M14: kit temperature range from the worn pieces */
export type TempRule = "weakest" | "widest";

export interface Layer { slot: ArmorSlot; name: string; profile: string; mult: number; cap?: number }
export interface Cell {
  /** share of a hit that gets through, 0..1 (1 = nothing worn on the zone) */
  through: number;
  /** M4: one hit's damage of this type is capped at this after the multiplier (lowest cap of the layers counted) */
  cap?: number;
  /** every piece on the zone with this type's multiplier; `used` = counted under the layering rule */
  layers: (Layer & { used: boolean })[];
}
export type ProtectionTable = Record<Zone, Record<DmgType, Cell>>;

/** Protection per zone and damage type through the slot map (M1), layers combined by M2, damageCap per M4. */
export function protection(worn: Worn, layering: Layering = "multiply"): ProtectionTable {
  const out = {} as ProtectionTable;
  for (const z of ZONES) {
    const on = ARMOR_SLOTS.filter((s) => worn[s] && SLOT_ZONES[s].includes(z) && worn[s]!.profile);
    // "outer piece only": an armour piece hides the undersuit on its zone; the undersuit counts where nothing else is
    const outer = on.filter((s) => s !== "undersuit");
    const used = new Set(layering === "outer" && outer.length ? outer : on);
    out[z] = {} as Record<DmgType, Cell>;
    for (const t of DMG_TYPES) {
      const layers = on.flatMap((s) => {
        const p = worn[s]!.profile!, r = p.res[t];
        return r ? [{ slot: s, name: worn[s]!.name, profile: p.id, mult: r[0], ...(r[1] != null ? { cap: r[1] } : {}), used: used.has(s) }] : [];
      });
      const counted = layers.filter((l) => l.used);
      const caps = counted.flatMap((l) => (l.cap != null ? [l.cap] : []));
      out[z][t] = { through: counted.reduce((m, l) => m * l.mult, 1), ...(caps.length ? { cap: Math.min(...caps) } : {}), layers };
    }
  }
  return out;
}

/** M4 on one hit: damage of one type after the zone's multipliers, capped. */
export const takenOneHit = (dmg: number, c: Cell) => (c.cap != null ? Math.min(c.cap, dmg * c.through) : dmg * c.through);

export interface Environment {
  /** M14; null when no worn piece states a temperature */
  tMin: number | null; tMax: number | null;
  /** M15: sums over the worn pieces (null when none states one) */
  radCap: number | null; radDiss: number | null; storage: number | null;
  /** pieces that stated a temperature */
  tCount: number;
}

const sumOf = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) : null; };

export function environment(worn: Worn, rule: TempRule = "weakest"): Environment {
  const ps = ARMOR_SLOTS.flatMap((s) => (worn[s] ? [worn[s]!] : []));
  const t = ps.filter((p) => p.tMin != null && p.tMax != null);
  const mins = t.map((p) => p.tMin!), maxs = t.map((p) => p.tMax!);
  return {
    tMin: t.length ? (rule === "weakest" ? Math.max(...mins) : Math.min(...mins)) : null,
    tMax: t.length ? (rule === "weakest" ? Math.min(...maxs) : Math.max(...maxs)) : null,
    radCap: sumOf(ps.map((p) => p.radCap)), radDiss: sumOf(ps.map((p) => p.radDiss)), storage: sumOf(ps.map((p) => p.storage)),
    tCount: t.length,
  };
}

export interface MassRow { key: string; slot: ArmorSlot | GunSlot | "extra"; name: string; mass: number | null }
/** carried mass, item by item: worn armour, weapons, free mass. Total = sum of the rows (a missing mass counts 0). */
export function massBreakdown(worn: Worn, guns: Partial<Record<GunSlot, KitWeapon>>, extra = 0): { rows: MassRow[]; total: number; missing: number } {
  const rows: MassRow[] = [
    ...ARMOR_SLOTS.flatMap((s) => (worn[s] ? [{ key: s, slot: s, name: worn[s]!.name, mass: worn[s]!.mass }] : [])),
    ...GUN_SLOTS.flatMap((s) => (guns[s] ? [{ key: s, slot: s, name: guns[s]!.name, mass: guns[s]!.mass ?? null }] : [])),
    ...(extra > 0 ? [{ key: "extra", slot: "extra" as const, name: "Free mass (backpack contents)", mass: extra }] : []),
  ];
  return { rows, total: rows.reduce((a, r) => a + (r.mass ?? 0), 0), missing: rows.filter((r) => r.mass == null).length };
}

// ---- Rules from raw records (public/kit-rules*.json, scripts/build_kit_rules.py): speed by weight, crafted quality.
// Model choices of fps-kit-lab.md: M11 speed step, M12 what counts as carried weight, M17..M19 tiers and swaps,
// M20 crafted modifier (as crafting-bom M1..M3), M22 damage mitigation -> resistance, M23 temperature.

/** one value range of a crafting modifier: [startQuality, endQuality, factor at start, factor at end] */
export type QRange = [number, number, number, number];
export interface CraftMod { prop: string; ranges: QRange[] }
export interface CraftSlot { name: string; mods: CraftMod[] }
export interface CraftEntry { bp: string; slots: CraftSlot[] }
/** public/kit-rules*.json as baked */
export interface KitRulesData {
  channel: string; build: string | null; kitBuild?: string | null; speed: [number, number][]; armsLock?: { min?: number | null; max?: number | null };
  props: string[]; ranges: QRange[][]; craft: Record<string, [string, [string, [number, number][]][]]>;
}
export interface KitRules {
  build: string | null; kitBuild: string | null;
  /** [inventoryWeight, speedFactor], ascending by weight */
  speed: [number, number][];
  armsLock: { min: number | null; max: number | null };
  craft: Map<string, CraftEntry>;
}
export const Q_MIN = 0, Q_MAX = 1000;

export function decodeKitRules(d: KitRulesData): KitRules {
  const props = Array.isArray(d.props) ? d.props : [], ranges = Array.isArray(d.ranges) ? d.ranges : [];
  const craft = new Map<string, CraftEntry>();
  for (const [id, v] of Object.entries(d.craft && typeof d.craft === "object" ? d.craft : {})) {
    if (!Array.isArray(v) || !Array.isArray(v[1])) continue;
    const slots: CraftSlot[] = [];
    for (const s of v[1]) {
      if (!Array.isArray(s) || !Array.isArray(s[1])) continue;
      const mods = s[1].flatMap((m) => (Array.isArray(m) && typeof props[m[0]] === "string" && Array.isArray(ranges[m[1]]) ? [{ prop: props[m[0]], ranges: ranges[m[1]] }] : []));
      if (mods.length) slots.push({ name: String(s[0]), mods });
    }
    if (slots.length) craft.set(id, { bp: String(v[0]), slots });
  }
  const speed = (Array.isArray(d.speed) ? d.speed : []).filter((r) => Array.isArray(r) && num(r[0]) != null && num(r[1]) != null).map((r) => [r[0], r[1]] as [number, number]).sort((a, b) => a[0] - b[0]);
  return { build: d.build ?? null, kitBuild: d.kitBuild ?? null, speed, armsLock: { min: num(d.armsLock?.min), max: num(d.armsLock?.max) }, craft };
}

export const clampQ = (q: number) => Math.min(Q_MAX, Math.max(Q_MIN, Math.round(q)));

/** M20: a modifier's factor at quality q. Inside a range: linear between its ends. Outside every range (the 499
 *  to 500 gap, a range that starts at 500): the nearest range end. No range (the records' null): x1. */
export function modAt(ranges: QRange[], q: number): number {
  if (!ranges.length) return 1;
  let best = 1, dist = Infinity;
  for (const [s, e, a, b] of ranges) {
    if (q >= s && q <= e) return e > s ? a + ((b - a) * (q - s)) / (e - s) : a;
    const d = q < s ? s - q : q - e;
    if (d < dist) { dist = d; best = q < s ? a : b; }
  }
  return best;
}

/** M20: how one property on several crafting slots of an item combines */
export type CraftMix = "multiply" | "average";
export interface CraftResult {
  /** property -> combined factor */
  factors: Record<string, number>;
  /** per crafting slot, the factor of each of its modifiers at this quality */
  slots: { name: string; mods: { prop: string; m: number }[] }[];
}
/** every modifier of an item's blueprint at one quality (M21: the item's quality is used on every crafting slot) */
export function craftAt(entry: CraftEntry, q: number, mix: CraftMix = "multiply"): CraftResult {
  const by: Record<string, number[]> = {};
  const slots = entry.slots.map((s) => ({ name: s.name, mods: s.mods.map((m) => { const v = modAt(m.ranges, q); (by[m.prop] ??= []).push(v); return { prop: m.prop, m: v }; }) }));
  const factors: Record<string, number> = {};
  for (const [p, vs] of Object.entries(by)) factors[p] = mix === "average" ? vs.reduce((a, b) => a + b, 0) / vs.length : vs.reduce((a, b) => a * b, 1);
  return { factors, slots };
}

/** M22: what the damage-mitigation factor scales */
export type MitRule = "blocked" | "through";
/** a resistance multiplier (share let through) under a crafted mitigation factor, kept inside 0..1 */
export function craftedMult(mult: number, m: number, rule: MitRule = "blocked"): number {
  const v = rule === "blocked" ? 1 - (1 - mult) * m : m > 0 ? mult / m : mult;
  return Math.min(1, Math.max(0, v));
}

export type CraftFactors = Partial<Record<ArmorSlot | GunSlot, CraftResult>>;

/** protection with crafted pieces: each crafted piece's multipliers go through M22 first; `stock` keeps the record value */
export function protectionCrafted(worn: Worn, layering: Layering, craft: CraftFactors, rule: MitRule = "blocked"): ProtectionTable {
  const t = protection(worn, layering);
  for (const z of ZONES) for (const d of DMG_TYPES) {
    const c = t[z][d];
    let touched = false;
    for (const l of c.layers) {
      const m = craft[l.slot]?.factors.armor_damagemitigation;
      if (m == null || m === 1) continue;
      (l as Layer & { stock?: number }).stock = l.mult;
      l.mult = craftedMult(l.mult, m, rule);
      touched = true;
    }
    if (touched) c.through = c.layers.filter((l) => l.used).reduce((a, l) => a * l.mult, 1);
  }
  return t;
}

/** M23: worn pieces with their crafted environment values: each temperature bound and the radiation dissipation
 *  times its factor (a negative minimum and a positive maximum both move outwards above x1). */
export function wornCrafted(worn: Worn, craft: CraftFactors): Worn {
  const out: Worn = {};
  for (const s of ARMOR_SLOTS) {
    const p = worn[s];
    if (!p) continue;
    const f = craft[s]?.factors;
    out[s] = f ? {
      ...p,
      tMin: p.tMin != null ? p.tMin * (f.armor_temperaturemin ?? 1) : null,
      tMax: p.tMax != null ? p.tMax * (f.armor_temperaturemax ?? 1) : null,
      radDiss: p.radDiss != null ? p.radDiss * (f.armor_radiationdissipation ?? 1) : null,
    } : p;
  }
  return out;
}

/** M12: what the speed steps read as carried weight */
export type LoadRule = "all" | "carried";
/** the mass the speed steps are read with: everything, or only weapons and free mass (worn armour left out) */
export const loadMass = (rows: MassRow[], rule: LoadRule = "all") =>
  rows.reduce((a, r) => a + (rule === "all" || r.slot === "extra" || (GUN_SLOTS as readonly string[]).includes(r.slot) ? r.mass ?? 0 : 0), 0);

export interface SpeedInfo {
  /** M11: factor of the last step at or under the mass; 1 under the first step */
  factor: number;
  /** that step's weight, null under the first step */
  at: number | null;
  /** the next step down: `gap` more mass reaches it (0 < gap). null past the last step */
  down: { at: number; factor: number; gap: number } | null;
  /** one step up: shedding more than `shed` gets its factor. null under the first step */
  up: { shed: number; factor: number } | null;
}
export function speedAt(steps: [number, number][], mass: number): SpeedInfo {
  let i = -1;
  while (i + 1 < steps.length && steps[i + 1][0] <= mass) i++;
  const next = steps[i + 1];
  return {
    factor: i >= 0 ? steps[i][1] : 1, at: i >= 0 ? steps[i][0] : null,
    down: next ? { at: next[0], factor: next[1], gap: next[0] - mass } : null,
    up: i >= 0 ? { shed: mass - steps[i][0], factor: i > 0 ? steps[i - 1][1] : 1 } : null,
  };
}

/** M18: the weight classes that are classes (the dataset's `weight` also holds Helmet, Personal, LightArmor) */
export const CLASSES = ["Light", "Medium", "Heavy"] as const;
export type WeightClass = (typeof CLASSES)[number];
export const classOf = (p: { weight: string | null }): WeightClass | null => ((CLASSES as readonly string[]).includes(p.weight ?? "") ? (p.weight as WeightClass) : null);
/** a gun's tier: its size (guns have no weight class) */
export const gunTier = (w: KitWeapon) => (w.size != null ? `S${w.size}` : w.subType ?? "—");

export interface TierRow {
  key: string; kind: "armor" | "gun";
  slot?: ArmorSlot; cls?: WeightClass | null;
  /** "Core · Heavy", "Medium · S3" */
  label: string;
  n: number; min: number; max: number;
  /** the most common mass of the group (lowest on a tie) */
  typical: number;
}
function tierOf(key: string, kind: "armor" | "gun", label: string, ms: number[], more: Partial<TierRow> = {}): TierRow {
  const c = new Map<number, number>();
  for (const m of ms) c.set(m, (c.get(m) ?? 0) + 1);
  const typical = [...c.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  return { key, kind, label, n: ms.length, min: Math.min(...ms), max: Math.max(...ms), typical, ...more };
}
/** M18: mass per armour slot and weight class, and per gun type and size, counted from the channel's rows */
export function massTiers(db: KitDb): TierRow[] {
  const out: TierRow[] = [];
  for (const s of ARMOR_SLOTS) {
    for (const cls of [...CLASSES, null]) {
      const ms = db.armor.filter((a) => a.slot === s && classOf(a) === cls && a.mass != null).map((a) => a.mass!);
      if (ms.length) out.push(tierOf(`a:${s}:${cls ?? ""}`, "armor", `${SLOT_LABEL[s]} · ${cls ?? "no class"}`, ms, { slot: s, cls }));
    }
  }
  const g = new Map<string, number[]>();
  for (const w of db.weapons) if (w.mass != null) { const k = `${w.subType ?? "Other"} · ${gunTier(w)}`; g.set(k, [...(g.get(k) ?? []), w.mass]); }
  const order = ["Small", "Medium", "Large", "Gun", "Gadget"];
  const rank = (k: string) => { const i = order.indexOf(k.split(" · ")[0]); return i < 0 ? 99 : i; };
  for (const k of [...g.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))) out.push(tierOf(`g:${k}`, "gun", k, g.get(k)!));
  return out;
}

/** M16 on the ladder: a full set of one class without backpack (classless undersuit + helmet, core, arms, legs
 *  at their typical mass). null when the channel lacks one of the five groups. */
export function referenceSets(tiers: TierRow[]): { cls: WeightClass; mass: number }[] {
  const typ = (slot: ArmorSlot, cls: WeightClass | null) => tiers.find((t) => t.kind === "armor" && t.slot === slot && t.cls === cls)?.typical;
  return CLASSES.flatMap((cls) => {
    const parts = [typ("undersuit", null), typ("helmet", cls), typ("core", cls), typ("arms", cls), typ("legs", cls)];
    return parts.every((p) => p != null) ? [{ cls, mass: parts.reduce((a: number, b) => a + b!, 0) }] : [];
  });
}

export interface Swap { slot: ArmorSlot | GunSlot; from: string; to: string; saves: number; factor: number }
/** M19: single changes that alone move the kit one speed step up. Armour: the nearest lighter class of the same
 *  slot at its typical mass (only when worn armour counts, M12); guns: the lightest weapon of the same type and size. */
export function swaps(db: KitDb, tiers: TierRow[], worn: Worn, guns: Partial<Record<GunSlot, KitWeapon>>, steps: [number, number][], load: number, rule: LoadRule = "all"): Swap[] {
  const now = speedAt(steps, load).factor;
  const out: Swap[] = [];
  if (rule === "all") for (const s of ARMOR_SLOTS) {
    const p = worn[s], cls = p ? classOf(p) : null;
    if (!p || !cls || p.mass == null) continue;
    for (let i = CLASSES.indexOf(cls) - 1; i >= 0; i--) {
      const t = tiers.find((x) => x.kind === "armor" && x.slot === s && x.cls === CLASSES[i]);
      if (!t || t.typical >= p.mass) continue;
      const f = speedAt(steps, load - (p.mass - t.typical)).factor;
      if (f > now) { out.push({ slot: s, from: p.name, to: `${CLASSES[i]} ${SLOT_LABEL[s].toLowerCase()}`, saves: p.mass - t.typical, factor: f }); break; }
    }
  }
  for (const s of GUN_SLOTS) {
    const w = guns[s];
    if (!w || w.mass == null) continue;
    const best = db.weapons.filter((x) => x.subType === w.subType && x.size === w.size && x.mass != null && x.mass < w.mass! && gunFits(x, s)).sort((a, b) => a.mass! - b.mass! || a.name.localeCompare(b.name))[0];
    if (!best) continue;
    const f = speedAt(steps, load - (w.mass - best.mass!)).factor;
    if (f > now) out.push({ slot: s, from: w.name, to: best.name, saves: w.mass - best.mass!, factor: f });
  }
  return out.sort((a, b) => a.saves - b.saves);
}
