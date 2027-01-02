// resolve(channel data, build) -> one row per slot of the ship: the item fitted after the build's overrides, checked
// against the fit rule. Every page reads builds through this, never by parsing `b` or re-deriving stock loadouts.
import type { TtkData, TtkGun, TtkMissile } from "../ttkmodel.ts";
import type { BuildV1, Item, ItemCat, LoadoutData, LoadoutShip, Slot, SlotCat } from "./schema.ts";

/** one channel's data: the loadout bake, plus ttk.json for guns and missiles (same ids) */
export interface ChannelData { L: LoadoutData; T?: TtkData }

export interface Row {
  key: string; cat: SlotCat; port: string | null; size: number | null;
  /** fitted item record id; null = emptied */
  item: string | null;
  /** the slot's stock item id */
  stock: string;
  locked: boolean; on: boolean; count: number;
  slot: Slot;
}
export interface Resolved {
  ship: LoadoutShip; ch: string; rows: Row[];
  /** overrides whose item this channel lacks: the slot falls back to stock */
  dropped: { key: string; item: string }[];
  /** overrides that break the fit rule or name no slot: ignored */
  rejected: { key: string; item: string | null; why: string }[];
}

// per-data-set lookups (memoised: the catalogue is a few hundred items)
const IDX = new WeakMap<LoadoutData, { items: Map<string, Item & { cat: ItemCat }>; ships: Map<string, LoadoutShip> }>();
function idx(L: LoadoutData) {
  let x = IDX.get(L);
  if (!x) {
    const items = new Map<string, Item & { cat: ItemCat }>();
    for (const [cat, list] of Object.entries(L.items)) if (Array.isArray(list)) for (const it of list) items.set(it.id, { ...it, cat: cat as ItemCat });
    x = { items, ships: new Map((Array.isArray(L.ships) ? L.ships : []).map((s) => [s.id, s])) };
    IDX.set(L, x);
  }
  return x;
}
export const shipOf = (L: LoadoutData, id: string) => idx(L).ships.get(id);
/** catalogue item by id (components, and gun / tool signature + power rows under "gun") */
export const itemOf = (L: LoadoutData, id: string | null | undefined) => (id ? idx(L).items.get(id) : undefined);
export const ttkGunOf = (T: TtkData | undefined, id: string | null | undefined): TtkGun | undefined => (id && T ? T.guns.find((g) => g.id === id) : undefined);
export const ttkMissileOf = (T: TtkData | undefined, id: string | null | undefined): TtkMissile | undefined => (id && T ? T.missiles.find((m) => m.id === id) : undefined);

/** Size of an item of a slot's category on this channel, undefined when the channel lacks it. */
function sizeIn(cd: ChannelData, cat: SlotCat, id: string): number | null | undefined {
  if (cat === "gun") return ttkGunOf(cd.T, id)?.size;
  if (cat === "msl") return ttkMissileOf(cd.T, id)?.size;
  const it = itemOf(cd.L, id);
  return it && it.cat === cat ? it.size : undefined;
}

/** Why an item does not go into a slot; null = it fits, undefined = the channel has no such item of the category. The
 *  port's own list when it has one (guns, missiles), else its size limits, else the stock item's size. */
export function misfit(cd: ChannelData, s: Slot, id: string): string | null | undefined {
  const z = sizeIn(cd, s.cat, id);
  if (z === undefined) return undefined;
  const [lo, hi] = s.lim ?? [s.size, s.size];
  if (lo == null || hi == null ? z !== s.size : z == null || z < lo || z > hi) return `size ${z ?? "?"} in a size ${lo === hi ? lo ?? "?" : `${lo} to ${hi}`} slot`;
  const list = s.fit != null ? cd.L.fits?.[s.fit] : undefined;
  if (list ? !list.includes(id) : itemOf(cd.L, id)?.bespoke) return "made for another ship or mount";
  return null;
}

/** The build's ship with every slot filled. null = the channel has no such ship. Items are checked with `misfit`;
 *  locked slots keep their stock item. */
export function resolve(cd: ChannelData, b: BuildV1): Resolved | null {
  const ship = shipOf(cd.L, b.ship);
  if (!ship) return null;
  const over = b.slots ?? {};
  const off = new Set(b.off ?? []);
  const slots = Array.isArray(ship.slots) ? ship.slots : [];
  const keys = new Set(slots.map((s) => s.key));
  const dropped: Resolved["dropped"] = [], rejected: Resolved["rejected"] = [];
  for (const [k, id] of Object.entries(over)) if (!keys.has(k)) rejected.push({ key: k, item: id, why: "no such slot on this ship" });
  const rows = slots.map((s): Row => {
    let item: string | null = s.stock;
    if (Object.hasOwn(over, s.key)) {
      const want = over[s.key];
      if (want === s.stock) { /* same as stock */ }
      else if (s.locked) rejected.push({ key: s.key, item: want, why: s.flagsKnown ? "locked slot" : "locked slot (no edit flag in the data)" });
      else if (want === null) item = null;
      else if ((s.cat === "gun" || s.cat === "msl") && !cd.T) rejected.push({ key: s.key, item: want, why: "no ttk data to check the item" });
      else {
        const why = misfit(cd, s, want);
        if (why === undefined) dropped.push({ key: s.key, item: want });
        else if (why) rejected.push({ key: s.key, item: want, why });
        else item = want;
      }
    }
    return { key: s.key, cat: s.cat, port: s.port, size: s.size, item, stock: s.stock, locked: s.locked, on: item !== null && !off.has(s.key), count: s.count, slot: s };
  });
  return { ship, ch: cd.L.channel, rows, dropped, rejected };
}
