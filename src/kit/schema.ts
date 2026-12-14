// The kit object (fps-kit-lab.md "The kit object"): an on-foot loadout, shared as ?k=<base64url(JSON)>.
// Ids are record short names in lower case, never display names. Unknown fields survive decode and re-encode;
// `v` bumps only on a breaking change. `x` holds page extensions (x.craft is crafting-bom's, kept untouched).
import { b64u, readShare } from "../shared/share.ts";
import { ARMOR_SLOTS, GUN_SLOTS, type ArmorSlot, type GunSlot } from "../kitmodel.ts";

export type { ArmorSlot, GunSlot } from "../kitmodel.ts";
export interface KitGun { id: string; att?: Partial<Record<"optics" | "barrel" | "underbarrel", string>> }
export interface KitV1 {
  v: 1;
  ch: string;                                   // "live" | "ptu"
  armor?: Partial<Record<ArmorSlot, string>>;   // record short name, lower case
  guns?: Partial<Record<GunSlot, KitGun>>;
  belt?: { mags?: Partial<Record<GunSlot, number>>; items?: Record<string, number> }; // items: grenade / pen id -> count
  extra?: number;                               // free mass (backpack contents), game mass units
  name?: string;                                // max 40 chars
  x?: Record<string, unknown>;                  // page extensions; x.craft reserved for crafting-bom
}

export const NAME_MAX = 40;
/** how many `k` parameters a link may carry (2 = compare, phase 4) */
export const MAX_KITS = 2;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** a parsed object -> a KitV1, or null when it is not one (v must be 1, ch a string). Known fields are cleaned
 *  (ids lower case, name cut to 40, extra a non-negative number); every other field is kept as it came. */
export function asKit(o: unknown): KitV1 | null {
  if (!isObj(o) || o.v !== 1 || typeof o.ch !== "string") return null;
  const k = { ...o } as unknown as KitV1 & Record<string, unknown>;
  if (isObj(o.armor)) {
    const a: Record<string, unknown> = { ...o.armor };
    for (const s of ARMOR_SLOTS) if (s in a) { if (typeof a[s] === "string" && a[s]) a[s] = (a[s] as string).toLowerCase(); else delete a[s]; }
    k.armor = a as KitV1["armor"];
  } else delete k.armor;
  if (isObj(o.guns)) {
    const g: Record<string, unknown> = { ...o.guns };
    for (const s of GUN_SLOTS) if (s in g) {
      const v = g[s];
      if (isObj(v) && typeof v.id === "string" && v.id) g[s] = { ...v, id: v.id.toLowerCase() }; else delete g[s];
    }
    k.guns = g as KitV1["guns"];
  } else delete k.guns;
  if (o.extra !== undefined) { if (typeof o.extra === "number" && isFinite(o.extra) && o.extra > 0) k.extra = o.extra; else delete k.extra; }
  if (o.name !== undefined) { if (typeof o.name === "string" && o.name.trim()) k.name = o.name.slice(0, NAME_MAX); else delete k.name; }
  if (o.x !== undefined && !isObj(o.x)) delete k.x;
  if (o.belt !== undefined && !isObj(o.belt)) delete k.belt;
  return k;
}

export const encodeKit = (k: KitV1) => b64u(JSON.stringify(k));
export const decodeKit = (v: string | null): KitV1 | null => asKit(readShare(v));

/** every `k` in a query string, decoded, in order (broken ones skipped), at most MAX_KITS */
export function readKits(search: string): KitV1[] {
  return new URLSearchParams(search).getAll("k").map(decodeKit).filter((k): k is KitV1 => !!k).slice(0, MAX_KITS);
}

export const emptyKit = (ch: string): KitV1 => ({ v: 1, ch });
export const isEmptyKit = (k: KitV1) => !Object.keys(k.armor ?? {}).length && !Object.keys(k.guns ?? {}).length && !k.extra;

export interface Dropped { slot: ArmorSlot | GunSlot; id: string; why: "missing" | "slot" }
export interface KitLookup {
  /** the armour slot of a piece id in this channel, undefined when the channel lacks it */
  armorSlot(id: string): ArmorSlot | undefined;
  /** a weapon id exists in this channel and may go in that kit slot (undefined = missing, false = wrong slot) */
  gunFits(id: string, slot: GunSlot): boolean | undefined;
}

/** Resolve a kit on a channel: ids the channel lacks (or that sit in the wrong slot) are dropped and listed.
 *  Everything else, unknown fields included, is kept; `ch` becomes the channel it was resolved on. */
export function resolveKit(k: KitV1, ch: string, look: KitLookup): { kit: KitV1; dropped: Dropped[] } {
  const dropped: Dropped[] = [];
  const kit: KitV1 = { ...k, ch };
  if (k.armor) {
    const a = { ...k.armor };
    for (const s of ARMOR_SLOTS) {
      const id = a[s];
      if (!id) continue;
      const at = look.armorSlot(id);
      if (at !== s) { dropped.push({ slot: s, id, why: at ? "slot" : "missing" }); delete a[s]; }
    }
    kit.armor = a;
  }
  if (k.guns) {
    const g = { ...k.guns };
    for (const s of GUN_SLOTS) {
      const v = g[s];
      if (!v) continue;
      const fits = look.gunFits(v.id, s);
      if (!fits) { dropped.push({ slot: s, id: v.id, why: fits === false ? "slot" : "missing" }); delete g[s]; }
    }
    kit.guns = g;
  }
  return { kit, dropped };
}

/** a kit with one slot set or cleared (other fields untouched) */
export function withArmor(k: KitV1, s: ArmorSlot, id: string | null): KitV1 {
  const a = { ...k.armor };
  if (id) a[s] = id; else delete a[s];
  return { ...k, armor: a };
}
export function withGun(k: KitV1, s: GunSlot, id: string | null): KitV1 {
  const g = { ...k.guns };
  // attachments belong to the gun they were picked on: a new gun starts bare
  if (id) g[s] = g[s]?.id === id ? g[s] : { id }; else delete g[s];
  return { ...k, guns: g };
}
