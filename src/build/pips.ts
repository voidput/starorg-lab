// Power pips: how a ship's power segments are dealt out between weapons, engines, shields, coolers, radar, life support
// and the quantum drive. Pure maths, no DOM. Segment requests, minimums, the weapon pool, the engine request and the
// number of shield generators powered at once are game data; how segments are shared inside a group, and the presets,
// are choices of this page.
import { itemOf, type ChannelData, type Resolved, type Row } from "./resolve.ts";
import type { BuildV1, PowerCat } from "./schema.ts";

/** display order, as on the page */
export const PIP_CATS: readonly PowerCat[] = ["wpn", "thr", "shd", "cool", "rad", "ls", "qd"];
export const PIP_LABEL: Record<PowerCat, string> = {
  wpn: "Weapons", thr: "Engines", shd: "Shields", cool: "Coolers", rad: "Radar", ls: "Life support", qd: "Quantum drive",
};

interface Part { key: string; min: number; max: number }
export interface Group {
  cat: PowerCat;
  /** segments asked for in all, fewest that keep every part on, fewest that switch anything on */
  max: number; min: number; first: number;
  /** the parts that share the segments (none for weapons and engines: one pool) */
  parts: Part[];
  /** shield generators beyond the ones the ship powers at once */
  spare: number;
}
export type Pips = Partial<Record<PowerCat, number>>;
export interface Alloc {
  pips: Pips; groups: Group[]; supply: number; used: number;
  /** slot key -> segments its part gets */
  seg: Map<string, number>;
}

const SLOT_OF: Partial<Record<PowerCat, string>> = { shd: "shd", cool: "cool", rad: "rad", ls: "ls", qd: "qd" };
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** What each group of a resolved build asks for. Groups that ask for nothing are left out. */
export function groupsOf(cd: ChannelData, r: Resolved): Group[] {
  const out: Group[] = [];
  for (const cat of PIP_CATS) {
    if (cat === "wpn" || cat === "thr") {
      const [max, min] = cat === "wpn" ? [r.ship.pools.WeaponGun ?? 0, 1] : r.ship.pools.engine ?? [0, 0];
      if (max > 0 && (cat === "thr" || r.rows.some((x) => x.on && (x.cat === "gun" || x.cat === "tool")))) out.push({ cat, max, min, first: min, parts: [], spare: 0 });
      continue;
    }
    let rows: Row[] = r.rows.filter((x) => x.cat === SLOT_OF[cat] && x.on && x.item);
    let spare = 0;
    if (cat === "shd") {
      const n = r.ship.pools.dynamic?.Shield ?? -1;
      if (n >= 0 && rows.length > n) {
        const hp = (x: Row) => itemOf(cd.L, x.item)?.stats?.MaxShieldHealth ?? 0;
        spare = rows.length - n;
        rows = [...rows].sort((a, b) => hp(b) - hp(a)).slice(0, n);
      }
    }
    const parts = rows.flatMap((x): Part[] => {
      const it = itemOf(cd.L, x.item), max = Math.ceil(it?.power ?? 0);
      return max > 0 ? [{ key: x.key, max, min: clamp(Math.round((it?.powerMin ?? 0) * (it?.power ?? 0)), 1, max) }] : [];
    });
    if (parts.length) out.push({
      cat, parts, spare, max: parts.reduce((a, p) => a + p.max, 0), min: parts.reduce((a, p) => a + p.min, 0), first: Math.min(...parts.map((p) => p.min)),
    });
  }
  return out;
}

/** Share `n` segments between a group's parts: every part gets its minimum while it lasts, the rest goes round. */
export function share(parts: Part[], n: number): Map<string, number> {
  const got = new Map(parts.map((p) => [p.key, 0]));
  let left = n;
  for (const p of parts) if (left >= p.min) { got.set(p.key, p.min); left -= p.min; }
  for (let moved = true; moved && left > 0;) {
    moved = false;
    for (const p of parts) {
      const v = got.get(p.key)!;
      if (left > 0 && v > 0 && v < p.max) { got.set(p.key, v + 1); left--; moved = true; }
    }
  }
  return got;
}

/** what gives way first when a wish does not fit the supply */
const GIVE: readonly PowerCat[] = ["qd", "rad", "cool", "shd", "thr", "wpn", "ls"];
const total = (gs: Group[], p: Pips) => gs.reduce((a, g) => a + (p[g.cat] ?? 0), 0);

/** A wish made possible: whole segments, each group off or within its range, no more in all than the plants make. `keep`
 *  (the group just set) gives way last. */
export function fitPips(gs: Group[], supply: number, want: Pips, keep?: PowerCat): Pips {
  const p: Pips = {};
  for (const g of gs) { const v = Math.round(want[g.cat] ?? 0); p[g.cat] = v < g.first ? 0 : Math.min(v, g.max); }
  const order = GIVE.map((c) => gs.find((g) => g.cat === c)).filter((g): g is Group => !!g && g.cat !== keep);
  const kept = gs.find((g) => g.cat === keep);
  let over = total(gs, p) - supply;
  // first trim what is above the minimum, evenly, then switch groups off, the kept group last of all
  while (over > 0) {
    const g = order.filter((x) => p[x.cat]! > x.min).sort((a, b) => (p[b.cat]! - b.min) - (p[a.cat]! - a.min))[0];
    if (!g) break;
    p[g.cat]!--; over--;
  }
  for (const g of order) if (over > 0 && p[g.cat]! > 0) { over -= p[g.cat]!; p[g.cat] = 0; }
  if (over > 0 && kept) { const v = p[kept.cat]! - over; p[kept.cat] = v < kept.first ? 0 : v; }
  return p;
}

export interface Preset { id: string; label: string; help: string; off: PowerCat[]; /** filled one after another; a nested list is filled evenly */ fill: (PowerCat | PowerCat[])[] }
export const PRESETS: readonly Preset[] = [
  { id: "even", label: "Balanced", help: "Quantum drive off; weapons, shields, engines, coolers and radar share the rest evenly.", off: ["qd"], fill: [["wpn", "shd", "thr", "cool", "rad"]] },
  { id: "guns", label: "Guns", help: "Weapons first, then coolers, shields, engines and radar.", off: ["qd"], fill: ["wpn", "cool", "shd", "thr", "rad"] },
  { id: "tank", label: "Shields", help: "Shields first, then coolers, engines, weapons and radar.", off: ["qd"], fill: ["shd", "cool", "thr", "wpn", "rad"] },
  { id: "fly", label: "Engines", help: "Engines first, then shields, weapons, coolers and radar.", off: ["qd"], fill: ["thr", "shd", "wpn", "cool", "rad"] },
  { id: "quiet", label: "Low signature", help: "Weapons, shields and quantum drive off, everything else at its minimum.", off: ["qd", "wpn", "shd"], fill: [] },
  { id: "nav", label: "Quantum (NAV)", help: "Weapons and shields off, quantum drive on, then engines, coolers and radar.", off: ["wpn", "shd"], fill: ["qd", "thr", "cool", "rad"] },
];
export const presetOf = (id: unknown): Preset => PRESETS.find((p) => p.id === id) ?? PRESETS[0];

export function presetPips(gs: Group[], supply: number, pre: Preset): Pips {
  const want: Pips = {};
  for (const g of gs) want[g.cat] = pre.off.includes(g.cat) ? 0 : g.min;
  const p = fitPips(gs, supply, want, pre.id === "nav" ? "qd" : undefined);
  let left = supply - total(gs, p);
  for (const step of pre.fill) {
    const list = (Array.isArray(step) ? step : [step]).map((c) => gs.find((g) => g.cat === c)).filter((g): g is Group => !!g && p[g.cat]! > 0);
    for (let moved = true; moved && left > 0;) {
      moved = false;
      for (const g of list) if (left > 0 && p[g.cat]! < g.max) { p[g.cat]!++; left--; moved = true; }
    }
  }
  return p;
}

/** The build's allocation: its own pips where it sets them (a group it does not name follows the preset), made to fit. */
export function allocOf(cd: ChannelData, r: Resolved, b: BuildV1): Alloc {
  const groups = groupsOf(cd, r);
  const supply = r.rows.reduce((a, x) => a + (x.cat === "pp" && x.on ? (itemOf(cd.L, x.item)?.stats?.powerOutput ?? 0) * x.count : 0), 0);
  const base = presetPips(groups, supply, presetOf(b.pips));
  const pips = b.power ? fitPips(groups, supply, { ...base, ...b.power }) : base;
  const seg = new Map<string, number>();
  for (const g of groups) for (const [k, v] of share(g.parts, pips[g.cat] ?? 0)) seg.set(k, v);
  return { pips, groups, supply, used: total(groups, pips), seg };
}
