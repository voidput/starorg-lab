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
