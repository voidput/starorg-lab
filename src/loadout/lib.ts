// Loadout workbench: page-side helpers over the build module (names, grouping, stat bundle). No DOM.
import { allocOf, type Alloc } from "../build/pips.ts";
import { cooling, defence, offence, powerBudget, quantum, signature, type Defence, type Offence, type PowerBudget, type Quantum, type Signature } from "../build/stats.ts";
import { itemOf, misfit, resolve, ttkGunOf, ttkMissileOf, type ChannelData, type Resolved } from "../build/resolve.ts";
import { CAT_LABEL, SLOT_CATS, type BuildV1, type LoadoutShip, type Slot, type SlotCat } from "../build/schema.ts";
import { stockBuild } from "../build/codec.ts";
import { k } from "../shared/format.ts";
import { dmgTotal } from "../ttkmodel.ts";

/** display name of a fitted item: catalogue name, TTK gun / missile name, else the record id */
export function itemName(cd: ChannelData, cat: SlotCat, id: string | null): string {
  if (!id) return "empty";
  if (cat === "gun") return ttkGunOf(cd.T, id)?.name ?? itemOf(cd.L, id)?.name ?? id;
  if (cat === "msl") return ttkMissileOf(cd.T, id)?.name ?? id;
  return itemOf(cd.L, id)?.name ?? id;
}

/** rows shown as one line: same category, same item, same place (gun station / missile rack); components one per slot */
export interface Line { slots: Slot[]; key: string; cat: SlotCat; item: string | null; stock: string; size: number | null; n: number; keys: string[]; where: string; locked: boolean; flagsKnown: boolean; flags: string[]; on: boolean; control?: string | null }
export function lines(r: Resolved): { cat: SlotCat; lines: Line[] }[] {
  const out = new Map<SlotCat, Line[]>();
  for (const x of r.rows) {
    const grouped = x.cat === "gun" || x.cat === "tool" || x.cat === "msl";
    const where = x.cat === "msl" ? x.slot.rack ?? "" : grouped ? x.slot.station ?? "" : x.slot.port ?? "";
    const list = out.get(x.cat) ?? [];
    const same = grouped ? list.find((l) => l.item === x.item && l.stock === x.stock && l.where === where && l.locked === x.locked && l.on === x.on) : undefined;
    if (same) { same.n += x.count; same.keys.push(x.key); same.slots.push(x.slot); }
    else list.push({ slots: [x.slot], key: x.key, cat: x.cat, item: x.item, stock: x.stock, size: x.size, n: x.count, keys: [x.key], where, locked: x.locked, flagsKnown: x.slot.flagsKnown, flags: x.slot.flags ?? [], on: x.on, control: x.slot.control });
    out.set(x.cat, list);
  }
  return SLOT_CATS.filter((c) => out.has(c)).map((cat) => ({ cat, lines: out.get(cat)! }));
}
export const catLabel = (c: SlotCat) => CAT_LABEL[c];

/** "hardpoint_gun_left_wing" -> "gun left wing" */
export const portLabel = (p: string) => p.replace(/^hardpoint_/i, "").replace(/_/g, " ").trim();

/** the number a category's parts are compared by, and how the picker words it */
function worth(cd: ChannelData, cat: SlotCat, id: string): { v: number; text: string } {
  const st = itemOf(cd.L, id)?.stats ?? {};
  switch (cat) {
    case "pp": return { v: st.powerOutput ?? 0, text: `${st.powerOutput ?? 0} seg` };
    case "cool": return { v: st.coolantOutput ?? 0, text: `${k(st.coolantOutput ?? 0)} coolant` };
    case "shd": return { v: st.MaxShieldHealth ?? 0, text: `${k(st.MaxShieldHealth ?? 0)} shield` };
    case "qd": return { v: st.driveSpeed ?? 0, text: `${k((st.driveSpeed ?? 0) / 1000)} km/s` };
    case "gun": { const g = ttkGunOf(cd.T, id), d = g?.sustained ?? g?.dps ?? 0; return { v: d, text: `${k(d)} dps` }; }
    case "msl": { const m = ttkMissileOf(cd.T, id), d = m ? dmgTotal(m.dmg) : 0; return { v: d, text: `${k(d)} dmg${m?.signal ? `, ${SEEK[m.signal] ?? m.signal}` : ""}` }; }
    default: { const em = itemOf(cd.L, id)?.em ?? 0; return { v: -em, text: `EM ${k(em)}` }; }
  }
}
const SEEK: Record<string, string> = { Infrared: "IR", Electromagnetic: "EM", CrossSection: "CS" };

const CACHE = new WeakMap<object, Map<string, { value: string; label: string }[]>>();
/** What can go into all of these slots: fitting parts a player can get (guns and components need a known source, missiles
 *  one name each), best first. The stock item is always listed. */
export function swapOptions(cd: ChannelData, slots: Slot[]): { value: string; label: string }[] {
  const s = slots[0];
  if (!s) return [];
  const memo = CACHE.get(cd.L) ?? new Map<string, { value: string; label: string }[]>();
  CACHE.set(cd.L, memo);
  const key = `${!!cd.T}|${[...new Set(slots.map((x) => JSON.stringify([x.cat, x.size, x.lim, x.fit, x.stock])))].join("|")}`;
  const have = memo.get(key);
  if (have) return have;
  const stock = new Set(slots.map((x) => x.stock));
  const ids = s.cat === "gun" ? (cd.T?.guns ?? []).map((g) => g.id) : s.cat === "msl" ? (cd.T?.missiles ?? []).map((m) => m.id) : s.cat === "tool" ? [] : (cd.L.items[s.cat] ?? []).map((x) => x.id);
  const source = (id: string) => s.cat === "msl" || Object.keys(itemOf(cd.L, id)?.pool ?? {}).length > 0;
  const named = new Map<string, string>();
  // one entry per name: the stock record when it is one of them, else the plainest (shortest) id
  for (const id of [...ids].sort((a, b) => Number(stock.has(b)) - Number(stock.has(a)) || a.length - b.length)) {
    if (!stock.has(id) && (!source(id) || slots.some((x) => misfit(cd, x, id) !== null))) continue;
    const n = itemName(cd, s.cat, id);
    if (stock.has(id) || !named.has(n)) named.set(stock.has(id) ? id : n, id);
  }
  const sized = slots.some((x) => x.lim && x.lim[0] !== x.lim[1]);
  const out = [...new Set(named.values())].map((id) => ({ id, name: itemName(cd, s.cat, id), ...worth(cd, s.cat, id) }))
    .sort((a, b) => b.v - a.v || a.name.localeCompare(b.name))
    .map((x) => ({ value: x.id, label: `${x.name} · ${sized ? `S${itemOf(cd.L, x.id)?.size ?? "?"}, ` : ""}${x.text}` }));
  memo.set(key, out);
  return out;
}

/** The build with one item in all of these slots (null = emptied). Stock items are not stored. */
export function withItem(b: BuildV1, slots: Slot[], item: string | null): BuildV1 {
  const next = { ...b.slots };
  for (const s of slots) if (item === s.stock) delete next[s.key]; else next[s.key] = item;
  const { slots: _, ...rest } = b;
  return Object.keys(next).length ? { ...rest, slots: next } : rest;
}

export interface Stats { r: Resolved; def: Defence; off: Offence; pow: PowerBudget; cool: { supply: number; coolers: number }; sig: Signature; qd: Quantum | null }
/** the same sums with the power pips dealt out */
export interface PipStats extends Stats { al: Alloc }
const sums = (cd: ChannelData, r: Resolved, al?: Alloc): Stats => ({
  r, def: defence(cd, r, al), off: offence(cd, r, al?.pips.wpn), pow: powerBudget(cd, r), cool: cooling(cd, r, al), sig: signature(cd, r, { alloc: al }), qd: quantum(cd, r),
});
/** a build on its own pips (no pips set: the Balanced preset) */
export function statsOf(cd: ChannelData, b: BuildV1): PipStats | null {
  const r = resolve(cd, b);
  if (!r) return null;
  const al = allocOf(cd, r, b);
  return { ...sums(cd, r, al), al };
}
/** the ship as it comes with every part at full power, as ship pages compare ships: no pips */
export function stockStats(cd: ChannelData, s: LoadoutShip): Stats | null {
  const r = resolve(cd, stockBuild(cd.L.channel, s.id));
  return r ? sums(cd, r) : null;
}

/** ship picker options, grouped by size (largest first), as TTK lists them */
export function shipOptions(ships: LoadoutShip[]): { value: string; label: string; group: string }[] {
  const list = Array.isArray(ships) ? [...ships] : [];
  return list.sort((a, b) => (b.size ?? 0) - (a.size ?? 0) || a.name.localeCompare(b.name))
    .map((s) => ({ value: s.id, label: s.name, group: `Size ${s.size || "?"}` }));
}

