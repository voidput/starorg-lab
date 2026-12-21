// FPS kit page state (kit.html): channel, the kit being built, model settings, saved kits. Pure (no DOM):
// tests/kit_state.test.ts runs it under node. Storage and URL writing live in ./persist.ts.
import { ARMOR_SLOTS, craftAt, GUN_SLOTS, gunFits, type CraftFactors, type CraftMix, type GunSlot, type KitDb, type KitRules, type KitWeapon, type Layering, type LoadRule, type MitRule, type TempRule, type Worn } from "../kitmodel.ts";
import { readShare } from "../shared/share.ts";
import { asKit, craftQ, emptyKit, readKits, NAME_MAX, withArmor, withGun, type KitLookup, type KitV1 } from "./schema.ts";

/** Bumped when a model default changes, so an older saved choice does not hide the new default. */
export const SETTINGS_REV = 1;
export interface Settings { layer: Layering; temp: TempRule; load: LoadRule; mit: MitRule; mix: CraftMix }
export const SETTINGS_DEFAULT: Settings = { layer: "multiply", temp: "weakest", load: "all", mit: "blocked", mix: "multiply" };
export const LAYER_LABEL: Record<Layering, string> = { multiply: "Multiply (undersuit × armour)", outer: "Outer piece only" };
export const TEMP_LABEL: Record<TempRule, string> = { weakest: "Weakest piece", widest: "Widest envelope" };
export const LOAD_LABEL: Record<LoadRule, string> = { all: "Everything worn and carried", carried: "Weapons and free mass only" };
export const MIT_LABEL: Record<MitRule, string> = { blocked: "Scales the blocked share", through: "Divides the share let through" };
export const MIX_LABEL: Record<CraftMix, string> = { multiply: "Multiply the slots", average: "Average the slots" };

export interface SavedKit { name: string; kit: KitV1 }
export const MAX_SAVED = 30;
/** localStorage lab:kit:v1 */
export interface Saved { rev?: number; channel?: string; settings?: Partial<Settings>; last?: KitV1; kits?: SavedKit[] }

/** `more`: the further kits of a compare link (repeated `k`), carried as they came so the address bar and Share
 *  link keep them; phase 1 shows only `kit`. */
export interface St { channel: string; kit: KitV1; settings: Settings; saved: SavedKit[]; more?: KitV1[] }

/** the saved kits a Reset all keeps: the page's list once the page has state (it holds unsaved adds and deletes),
 *  else what storage holds; never an empty list just because the page has not loaded yet */
export const keptOnReset = (page: SavedKit[] | undefined, stored: Saved): SavedKit[] => page ?? cleanSaved(stored.kits);

/** settings from a saved object or a ?s= link; values of an older rev fall back to the defaults */
export function cleanSettings(o: unknown, rev?: unknown): Settings {
  const s = { ...SETTINGS_DEFAULT };
  if (rev !== SETTINGS_REV || !o || typeof o !== "object") return s;
  const v = o as Record<string, unknown>;
  if (v.layer === "multiply" || v.layer === "outer") s.layer = v.layer;
  if (v.temp === "weakest" || v.temp === "widest") s.temp = v.temp;
  if (v.load === "all" || v.load === "carried") s.load = v.load;
  if (v.mit === "blocked" || v.mit === "through") s.mit = v.mit;
  if (v.mix === "multiply" || v.mix === "average") s.mix = v.mix;
  return s;
}

export function cleanSaved(o: unknown): SavedKit[] {
  if (!Array.isArray(o)) return [];
  const out: SavedKit[] = [];
  for (const x of o) {
    const kit = x && typeof x === "object" ? asKit((x as SavedKit).kit) : null;
    const name = typeof (x as SavedKit)?.name === "string" ? (x as SavedKit).name.trim().slice(0, NAME_MAX) : "";
    if (kit && name && !out.some((y) => y.name === name)) out.push({ name, kit });
  }
  return out.slice(0, MAX_SAVED);
}

/** add or replace (same name) a saved kit, newest first */
export function saveKit(list: SavedKit[], name: string, kit: KitV1): SavedKit[] {
  const n = name.trim().slice(0, NAME_MAX);
  if (!n) return list;
  return [{ name: n, kit: { ...kit, name: n } }, ...list.filter((x) => x.name !== n)].slice(0, MAX_SAVED);
}

/** model settings carried in ?s= (only what differs from the defaults; null = nothing to carry) */
export function shareSettings(s: Settings): Record<string, unknown> | null {
  const d: Record<string, unknown> = {};
  for (const k of Object.keys(SETTINGS_DEFAULT) as (keyof Settings)[]) if (s[k] !== SETTINGS_DEFAULT[k]) d[k] = s[k];
  return Object.keys(d).length ? { rev: SETTINGS_REV, ...d } : null;
}

/**
 * First page state. A kit link (?k=) wins over the kit this browser last used; ?s= settings over saved ones;
 * ?channel= over both, then the kit's own `ch` (a link opens on the channel it was picked in), then the saved channel.
 * `channels` = channel ids with data; ids are resolved later, once that channel's data is in (resolveKit).
 */
export function initialState(search: string, saved: Saved, channels: string[]): { st: St; linked: number } {
  const q = new URLSearchParams(search);
  const kits = readKits(search);
  const link = kits[0];
  const want = q.get("channel") ?? (link ? link.ch : saved.channel) ?? "live";
  const channel = channels.includes(want) ? want : channels.includes("live") ? "live" : channels[0] ?? "live";
  const last = asKit(saved.last);
  const sh = readShare<Record<string, unknown>>(q.get("s"));
  const settings = sh ? cleanSettings(sh, sh.rev) : cleanSettings(saved.settings, saved.rev);
  return {
    st: { channel, kit: link ?? last ?? emptyKit(channel), settings, saved: cleanSaved(saved.kits), ...(kits.length > 1 ? { more: kits.slice(1) } : {}) },
    linked: kits.length,
  };
}

/** Put items into a kit (a link from Blueprints: ?add=<item ids>). An armour piece takes its own slot; a weapon the
 *  first empty slot it may go in, else the first it may go in (replacing what is there). Ids the channel's data
 *  lacks are returned as `unknown`. A piece already in the kit is not added twice. */
export function addToKit(db: KitDb, kit: KitV1, ids: readonly string[]): { kit: KitV1; added: string[]; unknown: string[] } {
  let k = kit;
  const added: string[] = [], unknown: string[] = [];
  for (const id of ids) {
    const a = db.armorById.get(id), w = db.weaponById.get(id);
    if (a) { if (k.armor?.[a.slot] !== id) k = withArmor(k, a.slot, id); added.push(a.name); }
    else if (w) {
      if (!GUN_SLOTS.some((s) => k.guns?.[s]?.id === id)) {
        const fit = GUN_SLOTS.filter((s) => gunFits(w, s));
        const slot = fit.find((s) => !k.guns?.[s]) ?? fit[0];
        if (!slot) { unknown.push(id); continue; }
        k = withGun(k, slot, id);
      }
      added.push(w.name);
    } else unknown.push(id);
  }
  return { kit: k, added, unknown };
}

/** the lookup resolveKit needs, on one channel's data */
export const lookupOf = (db: KitDb): KitLookup => ({
  armorSlot: (id) => db.armorById.get(id)?.slot,
  gunFits: (id, slot) => { const w = db.weaponById.get(id); return w ? gunFits(w, slot) : undefined; },
});

export function wornOf(db: KitDb, kit: KitV1): Worn {
  const w: Worn = {};
  for (const s of ARMOR_SLOTS) { const id = kit.armor?.[s]; const p = id ? db.armorById.get(id) : undefined; if (p && p.slot === s) w[s] = p; }
  return w;
}

export function gunsOf(db: KitDb, kit: KitV1): Partial<Record<GunSlot, KitWeapon>> {
  const g: Partial<Record<GunSlot, KitWeapon>> = {};
  for (const s of GUN_SLOTS) { const id = kit.guns?.[s]?.id; const w = id ? db.weaponById.get(id) : undefined; if (w) g[s] = w; }
  return g;
}

/** Crafted factors of every kit slot that holds an item with a blueprint and has a quality set (M20, M21).
 *  A quality on a slot whose item has no blueprint is ignored (the item is stock). */
export function craftOf(db: KitDb, rules: KitRules | null | undefined, kit: KitV1, mix: CraftMix): CraftFactors {
  const out: CraftFactors = {};
  if (!rules) return out;
  for (const s of [...ARMOR_SLOTS, ...GUN_SLOTS]) {
    const id = (ARMOR_SLOTS as readonly string[]).includes(s) ? kit.armor?.[s as keyof NonNullable<KitV1["armor"]>] : kit.guns?.[s as GunSlot]?.id;
    const e = id && (db.armorById.has(id) || db.weaponById.has(id)) ? rules.craft.get(id) : undefined;
    const q = e ? craftQ(kit, s) : null;
    if (e && q != null) out[s] = craftAt(e, q, mix);
  }
  return out;
}

/** The stock example kit offered on an empty kit: TCS-4 undersuit, ADP-mk4 heavy set (Woodland), P4-AR rifle,
 *  Arclight pistol. Picked because every id exists on LIVE 4.10 and PTU 5.0 and the P4-AR is the worked check
 *  of fps-kit-lab.md; a channel without one of them drops it like any link. */
export const exampleKit = (ch: string): KitV1 => ({
  v: 1, ch, name: "Example: ADP-mk4 heavy",
  armor: {
    undersuit: "cds_undersuit_01_01_01", helmet: "cds_armor_heavy_helmet_01_01_01", core: "cds_armor_heavy_core_01_01_01",
    arms: "cds_armor_heavy_arms_01_01_01", legs: "cds_armor_heavy_legs_01_01_01",
  },
  guns: { primary: { id: "behr_rifle_ballistic_01" }, sidearm: { id: "klwe_pistol_energy_01" } },
});
