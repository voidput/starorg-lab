// The shared ship build (docs/plans/specs/loadout-workbench.md, "The build object") and the shape of
// public/loadout(-ptu).json (scripts/build_loadout.py). Frozen in phase 1: TTK, stealth-detection, crafting-bom and the
// ship ranking join on slot keys and item ids only, never on display names.

/** One ship build. Only what differs from stock is stored; ids are record short names as in ttk.json. */
export interface BuildV1 {
  v: 1;
  /** "live" | "ptu": the channel the ids were picked in */
  ch: string;
  /** ship record id as in ttk.json ships[].id, e.g. "AEGS_Gladius" */
  ship: string;
  /** slot key -> item record id; ONLY slots that differ from stock; null = emptied */
  slots?: Record<string, string | null>;
  /** assigned segments; absent category = model default */
  power?: Partial<Record<PowerCat, number>>;
  /** pip preset id (pips.ts PRESETS) the allocation follows; absent = balanced */
  pips?: string;
  /** slot keys switched off */
  off?: string[];
  /** label, max 40 chars */
  name?: string;
  /** page-specific data, keyed by page id (reserved: x.stealth, x.craft); kept as is by every page */
  x?: Record<string, unknown>;
  /** unknown fields survive decode and re-encode */
  [k: string]: unknown;
}
export type PowerCat = "wpn" | "thr" | "shd" | "qd" | "rad" | "ls" | "cool";
export const POWER_CATS: readonly PowerCat[] = ["wpn", "thr", "shd", "qd", "rad", "ls", "cool"];
export const NAME_MAX = 40;

/** Slot categories, as baked in slot keys (`<cat>:<port>`, `gun:<station>#<n>`, `tool:<station>#<n>`, `msl:<rack>#<n>`). */
export type SlotCat = "pp" | "cool" | "shd" | "qd" | "rad" | "ls" | "qe" | "jd" | "ft" | "qft" | "gun" | "tool" | "msl";
export const SLOT_CATS: readonly SlotCat[] = ["pp", "cool", "shd", "qd", "rad", "ls", "qe", "jd", "ft", "qft", "gun", "tool", "msl"];
export const CAT_LABEL: Record<SlotCat, string> = {
  pp: "Power plants", cool: "Coolers", shd: "Shield generators", qd: "Quantum drive", rad: "Radar", ls: "Life support",
  qe: "Quantum enforcement", jd: "Jump drive", ft: "Fuel tanks", qft: "Quantum fuel tanks", gun: "Guns", tool: "Tools (tractor, mining, EMP)", msl: "Missiles",
};
/** categories you can swap (the rest are shown, locked) */
export const SWAPPABLE: ReadonlySet<SlotCat> = new Set(["pp", "cool", "shd", "qd", "rad", "gun", "msl"]);
/** where a slot category's item stats live: the loadout catalogue, or ttk.json (guns and missiles keep their combat stats there) */
export type ItemCat = Exclude<SlotCat, "tool" | "msl">;

/** power band of a consumer: from `start` assigned segments the item runs at `mod` (0.7 / 0.85 / 1.0); unreg = not registered */
export interface Band { start: number; mod: number; unreg?: true }
export interface ItemPool { craft?: string; loot?: true; stock?: number; store?: true }
export interface Item {
  id: string; name: string; size: number | null; grade?: number | null; mfr?: string | null;
  em: number; ir: number; health?: number;
  /** segments asked for (standard units on guns and quantum drives); absent on power plants */
  power?: number; powerMin?: number; bands?: Band[]; prio?: number;
  /** category stats, dataset names (powerOutput, coolantOutput, MaxShieldHealth, driveSpeed, ...) */
  stats?: Record<string, number>;
  /** radars: signature detection per type (sensitivity, piercing) */
  detect?: Partial<Record<"ir" | "em" | "cs" | "db" | "rs", { s?: number; p?: number }>>;
  kind?: string;
  /** the item asks for port tags: it fits only slots whose `fit` list names it */
  bespoke?: true;
  pool: ItemPool;
}

export interface Slot {
  key: string; cat: SlotCat;
  /** item port name as the dataset spells it (guns: the gun's own port on its mount) */
  port: string | null;
  /** size of the stock item */
  size: number | null;
  /** [smallest, largest] size the port takes; absent = the stock item's size */
  lim?: [number, number];
  /** guns and missiles: index into LoadoutData.fits, the exact items the port takes (types and tags checked) */
  fit?: number;
  stock: string; count: number; locked: boolean;
  /** false = the port has no flags in the data: treated as locked */
  flagsKnown: boolean; flags?: string[];
  /** guns / tools: the vehicle hardpoint (station) and who runs it */
  station?: string | null; control?: string | null; mount?: string;
  /** missiles: the rack record */
  rack?: string;
}
export interface Vec3 { x: number; y: number; z: number }
export interface Flight {
  scmSpeed?: number; maxSpeed?: number; boostSpeedForward?: number; boostSpeedBackward?: number; pitch?: number; yaw?: number; roll?: number;
  boostTank?: { max?: number; regen?: number; regenDelay?: number };
  /** new-model dataset blocks (afterburnerNew, speedProfile) while the game's enableNewModel is false: not confirmed live */
  unconfirmed?: {
    source: string;
    boost?: Record<string, number | Vec3>;
    positiveLinearTimeToFullSpeed?: Vec3; negativeLinearTimeToFullSpeed?: Vec3;
  };
}
export interface Sig3 { em: number; ir: number; powerDraw: number }
export interface LoadoutShip {
  id: string; name: string; size?: number | null; role?: string | null; career?: string | null; mfr?: string | null;
  movementClass?: string; crew?: number | null;
  slots: Slot[];
  /** engine = [segments the flight controller asks for, fewest it runs on] */
  pools: { WeaponGun?: number; engine?: [number, number]; dynamic?: Record<string, number> };
  flight: Flight | null;
  signature: { cs: Vec3 | null; mult: { em: number; ir: number; cs: number }; online: Partial<Sig3> | null; unattributed: Partial<Sig3> | null };
  armor: { health: number };
  hull: { health?: number | null; vitalMin?: number | null };
  shieldFaces?: string | null;
  totals: Partial<Record<"cargoScu" | "quantumFuel" | "fuel" | "powerOutput" | "thrustMain" | "thrustRetro" | "thrustManeuver" | "shieldHealth" | "shieldRegen" | "armorHealth", number>>;
}
export interface LoadoutData {
  channel: string; build: string; storeSource?: string | null;
  network: { defaultPowerDistribution?: Record<string, number | boolean>; maxPowerToCoolantRatio?: number; powerModifiers?: number[] };
  items: Partial<Record<ItemCat, Item[]>>;
  ships: LoadoutShip[];
  /** item lists the slots' `fit` points into (scripts/build_ports.py) */
  fits?: string[][];
  /** build the slot limits and engine segments were read from, when it is not this one */
  portsBuild?: string;
}
