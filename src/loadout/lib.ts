// Loadout workbench: page-side helpers over the build module (names, grouping, stat bundle). No DOM.
import { cooling, defence, offence, powerBudget, quantum, signature, type Defence, type Offence, type PowerBudget, type Quantum, type Signature } from "../build/stats.ts";
import { itemOf, resolve, ttkGunOf, ttkMissileOf, type ChannelData, type Resolved } from "../build/resolve.ts";
import { CAT_LABEL, SLOT_CATS, type BuildV1, type LoadoutShip, type SlotCat } from "../build/schema.ts";
import { stockBuild } from "../build/codec.ts";

/** display name of a fitted item: catalogue name, TTK gun / missile name, else the record id */
export function itemName(cd: ChannelData, cat: SlotCat, id: string | null): string {
  if (!id) return "empty";
  if (cat === "gun") return ttkGunOf(cd.T, id)?.name ?? itemOf(cd.L, id)?.name ?? id;
  if (cat === "msl") return ttkMissileOf(cd.T, id)?.name ?? id;
  return itemOf(cd.L, id)?.name ?? id;
}

/** rows shown as one line: same category, same item, same place (gun station / missile rack); components one per slot */
export interface Line { key: string; cat: SlotCat; item: string | null; stock: string; size: number | null; n: number; keys: string[]; where: string; locked: boolean; flagsKnown: boolean; flags: string[]; on: boolean; control?: string | null }
export function lines(r: Resolved): { cat: SlotCat; lines: Line[] }[] {
  const out = new Map<SlotCat, Line[]>();
  for (const x of r.rows) {
    const grouped = x.cat === "gun" || x.cat === "tool" || x.cat === "msl";
    const where = x.cat === "msl" ? x.slot.rack ?? "" : grouped ? x.slot.station ?? "" : x.slot.port ?? "";
    const list = out.get(x.cat) ?? [];
    const same = grouped ? list.find((l) => l.item === x.item && l.stock === x.stock && l.where === where && l.locked === x.locked && l.on === x.on) : undefined;
    if (same) { same.n += x.count; same.keys.push(x.key); }
    else list.push({ key: x.key, cat: x.cat, item: x.item, stock: x.stock, size: x.size, n: x.count, keys: [x.key], where, locked: x.locked, flagsKnown: x.slot.flagsKnown, flags: x.slot.flags ?? [], on: x.on, control: x.slot.control });
    out.set(x.cat, list);
  }
  return SLOT_CATS.filter((c) => out.has(c)).map((cat) => ({ cat, lines: out.get(cat)! }));
}
export const catLabel = (c: SlotCat) => CAT_LABEL[c];

/** "hardpoint_gun_left_wing" -> "gun left wing" */
export const portLabel = (p: string) => p.replace(/^hardpoint_/i, "").replace(/_/g, " ").trim();

export interface Stats { r: Resolved; def: Defence; off: Offence; pow: PowerBudget; cool: { supply: number; coolers: number }; sig: Signature; qd: Quantum | null }
export function statsOf(cd: ChannelData, b: BuildV1): Stats | null {
  const r = resolve(cd, b);
  if (!r) return null;
  return { r, def: defence(cd, r), off: offence(cd, r), pow: powerBudget(cd, r), cool: cooling(cd, r), sig: signature(cd, r), qd: quantum(cd, r) };
}
export const stockStats = (cd: ChannelData, s: LoadoutShip) => statsOf(cd, stockBuild(cd.L.channel, s.id));

/** ship picker options, grouped by size (largest first), as TTK lists them */
export function shipOptions(ships: LoadoutShip[]): { value: string; label: string; group: string }[] {
  const list = Array.isArray(ships) ? [...ships] : [];
  return list.sort((a, b) => (b.size ?? 0) - (a.size ?? 0) || a.name.localeCompare(b.name))
    .map((s) => ({ value: s.id, label: s.name, group: `Size ${s.size || "?"}` }));
}

