// Repair costs (repair.html), pure part: one row per ship of public/repair(-ptu).json with the health a hand repair
// tool has to put back and what that takes in canister charge, canisters, aUEC and time.
// No DOM, no React: tests/repair.test.ts runs it in node.
//
// Game data: every health pool, the tools' Repair action (healthToAmmoRatio, maxHealthRepairRate), canister size,
// ammoToMaterialFactor. Model choice (not confirmed in game): how those combine, see hpPerUnit.
import { compareNullsLast, type SortDir, type SortValue } from "../ui/sort.ts";

export interface RepairTool {
  id: string; name: string; canisterName: string;
  /** SWeaponActionFireSalvageRepairParams.healthToAmmoRatio of the Repair action */
  healthToAmmo: number;
  /** maxHealthRepairRate: health per second */
  rate: number;
  efficiency: number; maxRepair: number; range: number;
  /** canister maxAmmoCount */
  canister: number;
  /** UEX shop buy price of the canister (player-reported) */
  price?: { min: number; median: number; shops: number };
}
export interface RepairComp { type: string; name: string; count: number; hp: number }
export interface RepairShip {
  id: string; name: string; size: number | null; role: string;
  /** health of the hull part whose death destroys the ship; null = not in the data */
  hull: number | null; hullPart?: string | null;
  /** every hull part of the vehicle XML added up */
  hullAll: number | null; hullParts: number;
  armor: number;
  comps: RepairComp[];
}
export interface RepairData {
  channel: string; build: string;
  rules: { ammoToMaterial: number; hullThickness: number; material: string };
  uex: { fetched: string; channel: string } | null;
  tools: RepairTool[]; ships: RepairShip[];
}

/** Health one unit of canister charge restores: healthToAmmoRatio x ammoToMaterialFactor (Cambio SRT 0.1 x 100 = 10).
 *  Model choice. The same reading makes the Salvage action plausible (health scraped / ratio / factor = charge gained);
 *  the other readings empty or fill a canister in well under a second. Not measured in game. */
export const hpPerUnit = (t: RepairTool, d: RepairData) => t.healthToAmmo * d.rules.ammoToMaterial * (t.efficiency || 1);

export type HullScope = "all" | "main";
/** what is being repaired, and how much of it is missing (dmg 0..1) */
export interface Scope { hull: HullScope; armor: boolean; comps: boolean; dmg: number }

export const compsHp = (s: RepairShip) => (Array.isArray(s.comps) ? s.comps : []).reduce((a, c) => a + c.count * c.hp, 0);
export const isFighter = (role: string) => /fighter|interceptor/i.test(role);

export interface RepairRow {
  id: string; name: string; size: number | null; role: string; fighter: boolean;
  hull: number | null; hullPart: string; hullAll: number | null; hullParts: number; armor: number; comps: number; compList: string;
  /** health to put back for the scope */
  hp: number;
  /** canister charge used, canisters (fraction), canisters to carry (whole) */
  units: number; cans: number; carry: number;
  /** aUEC for `carry` canisters at the UEX median; null = no price */
  cost: number | null;
  /** seconds of beam at the tool's rate */
  secs: number;
}

export function buildRows(d: RepairData, t: RepairTool, sc: Scope): RepairRow[] {
  const per = hpPerUnit(t, d);
  const dmg = Math.min(1, Math.max(0, sc.dmg));
  return (Array.isArray(d?.ships) ? d.ships : []).map((s): RepairRow => {
    const comps = compsHp(s);
    const hullHp = (sc.hull === "all" ? s.hullAll ?? s.hull : s.hull) ?? 0;
    const hp = dmg * (hullHp + (sc.armor ? s.armor : 0) + (sc.comps ? comps : 0));
    const units = per > 0 ? hp / per : 0;
    const cans = t.canister > 0 ? units / t.canister : 0;
    const carry = Math.ceil(cans - 1e-9);
    return {
      id: s.id, name: s.name, size: s.size ?? null, role: s.role ?? "", fighter: isFighter(s.role ?? ""),
      hull: s.hull ?? null, hullPart: s.hullPart ?? "", hullAll: s.hullAll ?? null, hullParts: s.hullParts ?? 0,
      armor: s.armor ?? 0, comps,
      compList: (Array.isArray(s.comps) ? s.comps : []).map((c) => `${c.count}× ${c.name} (${c.type}) ${c.hp}`).join(", "),
      hp, units, cans, carry,
      cost: t.price ? carry * t.price.median : null,
      secs: t.rate > 0 ? hp / t.rate : 0,
    };
  });
}

// ---- columns ----
export interface ColDef { key: string; kind: "data" | "model"; sort: (r: RepairRow) => SortValue; text?: boolean }
export const COLS: ColDef[] = [
  { key: "name", kind: "data", sort: (r) => r.name, text: true },
  { key: "size", kind: "data", sort: (r) => r.size },
  { key: "role", kind: "data", sort: (r) => r.role || null, text: true },
  { key: "hull", kind: "data", sort: (r) => r.hull },
  { key: "hullAll", kind: "data", sort: (r) => r.hullAll },
  { key: "armor", kind: "data", sort: (r) => r.armor },
  { key: "comps", kind: "data", sort: (r) => r.comps },
  { key: "hp", kind: "model", sort: (r) => r.hp },
  { key: "units", kind: "model", sort: (r) => r.units },
  { key: "cans", kind: "model", sort: (r) => r.cans },
  { key: "cost", kind: "model", sort: (r) => r.cost },
  { key: "secs", kind: "model", sort: (r) => r.secs },
];
export const colDef = (key: string) => COLS.find((c) => c.key === key);

export function sortRows(rows: RepairRow[], key: string, dir: SortDir): RepairRow[] {
  const c = colDef(key) ?? colDef(DEFAULT.sort)!;
  return [...(Array.isArray(rows) ? rows : [])].sort((a, b) => compareNullsLast(c.sort(a), c.sort(b), dir) || a.name.localeCompare(b.name));
}

export type ShipSet = "fighters" | "all";
export interface Filters { q: string; sizes: number[]; set: ShipSet }
export function filterRows(rows: RepairRow[], f: Filters): RepairRow[] {
  const words = f.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return (Array.isArray(rows) ? rows : []).filter((r) => {
    if (f.set === "fighters" && !r.fighter) return false;
    if (f.sizes.length && (r.size == null || !f.sizes.includes(r.size))) return false;
    const hay = `${r.name} ${r.role}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

// ---- page state in the URL (defaults left out) ----
export const LS_KEY = "lab:repair:v1";
export interface RepairState extends Filters, Scope { channel: string; tool: string; sort: string; dir: SortDir }
export const DEFAULT: RepairState = {
  channel: "live", tool: "srt", sort: "hp", dir: -1, q: "", sizes: [], set: "fighters",
  hull: "all", armor: false, comps: true, dmg: 1,
};
/** what localStorage keeps (the URL wins over it) */
export interface Saved { tool?: string; set?: string }

const cleanSet = (v: unknown): ShipSet | null => (v === "fighters" || v === "all" ? v : null);
const flag = (q: URLSearchParams, k: string, def: boolean) => (q.has(k) ? q.get(k) === "1" : def);

export function parseState(search: string, saved: Saved = {}): RepairState {
  const q = new URLSearchParams(search);
  const sort = q.get("sort");
  const dmg = Number(q.get("dmg"));
  return {
    channel: q.get("channel") || DEFAULT.channel,
    tool: q.get("tool") || (typeof saved.tool === "string" && saved.tool) || DEFAULT.tool,
    sort: sort && colDef(sort) ? sort : DEFAULT.sort,
    dir: q.get("dir") === "asc" ? 1 : q.get("dir") === "desc" ? -1 : DEFAULT.dir,
    q: q.get("q") ?? "",
    sizes: [...new Set((q.get("size") ?? "").split(",").filter(Boolean).map(Number).filter((n) => Number.isInteger(n) && n >= 0))].sort((a, b) => a - b),
    set: cleanSet(q.get("set")) ?? cleanSet(saved.set) ?? DEFAULT.set,
    hull: q.get("hull") === "main" ? "main" : DEFAULT.hull,
    armor: flag(q, "armor", DEFAULT.armor),
    comps: flag(q, "comps", DEFAULT.comps),
    dmg: q.has("dmg") && Number.isFinite(dmg) ? Math.min(100, Math.max(5, Math.round(dmg))) / 100 : DEFAULT.dmg,
  };
}

export function toQuery(st: RepairState): string {
  const q = new URLSearchParams();
  if (st.channel !== "live") q.set("channel", st.channel);
  if (st.tool !== DEFAULT.tool) q.set("tool", st.tool);
  if (st.set !== DEFAULT.set) q.set("set", st.set);
  if (st.hull !== DEFAULT.hull) q.set("hull", st.hull);
  if (st.armor !== DEFAULT.armor) q.set("armor", st.armor ? "1" : "0");
  if (st.comps !== DEFAULT.comps) q.set("comps", st.comps ? "1" : "0");
  if (Math.round(st.dmg * 100) !== Math.round(DEFAULT.dmg * 100)) q.set("dmg", String(Math.round(st.dmg * 100)));
  if (st.sort !== DEFAULT.sort) q.set("sort", st.sort);
  if (st.dir !== DEFAULT.dir) q.set("dir", st.dir > 0 ? "asc" : "desc");
  if (st.sizes.length) q.set("size", st.sizes.join(","));
  if (st.q.trim()) q.set("q", st.q.trim());
  return q.toString().replace(/%2C/g, ",");
}

/** "45 s", "3 min 20 s", "1 h 05 min" */
export function duration(s: number): string {
  if (!isFinite(s)) return "—";
  const t = Math.round(s);
  if (t < 60) return `${t} s`;
  if (t < 3600) return `${Math.floor(t / 60)} min ${String(t % 60).padStart(2, "0")} s`;
  return `${Math.floor(t / 3600)} h ${String(Math.floor((t % 3600) / 60)).padStart(2, "0")} min`;
}
