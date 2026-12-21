// Links between the FPS kit and the Blueprints / Missions pages. A crafting blueprint's record is named after the
// item it makes (BP_CRAFT_<item record>), and the kit keys its pieces by that item record in lower case, so the join
// is the record name: no extra bake. Pure, no DOM: tests/kitlink.test.ts.
import { awardOdds, type Award, type BlueprintIndex, type BlueprintRow, type BlueprintsData } from "./data.ts";

const PREFIX = "bp_craft_";

/** the kit item id a blueprint makes: armour and FPS weapon blueprints only (ship parts, ammo and mission items are
 *  not kit pieces); null when the record is not named after an item */
export function kitItemOf(r: Pick<BlueprintRow, "k" | "kd">): string | null {
  const k = typeof r.k === "string" ? r.k.toLowerCase() : "";
  return (r.kd === "armor" || r.kd === "fps-weapon") && k.startsWith(PREFIX) && k.length > PREFIX.length ? k.slice(PREFIX.length) : null;
}

/** kit item id -> blueprint row index */
export function blueprintsByItem(d: BlueprintsData): Map<string, number> {
  const m = new Map<string, number>();
  (Array.isArray(d.rows) ? d.rows : []).forEach((r, i) => { const it = kitItemOf(r); if (it && !m.has(it)) m.set(it, i); });
  return m;
}

/** link into kit.html that puts items into the kit this browser has open: `add` = item ids, comma separated */
export function kitHref(p: { add: string | string[]; channel?: string }): string {
  const q = new URLSearchParams();
  const add = (Array.isArray(p.add) ? p.add : [p.add]).filter(Boolean).join(",");
  if (add) q.set("add", add);
  if (p.channel && p.channel !== "live") q.set("channel", p.channel);
  const s = q.toString();
  return `./kit.html${s ? `?${s}` : ""}`;
}

/** item ids of an `add` parameter: lower case record names, at most 12, anything else dropped */
export function readAdd(search: string): string[] {
  const v = new URLSearchParams(search).get("add") ?? "";
  return [...new Set(v.split(",").map((x) => x.trim().toLowerCase()).filter((x) => /^[a-z0-9_]{3,96}$/.test(x)))].slice(0, 12);
}

export interface KitBlueprint {
  /** row index in BlueprintsData.rows */
  i: number;
  row: BlueprintRow;
  /** released contracts that can award it */
  contracts: number;
  /** the surest released award and its contract (missions[] index), null when no released contract awards it */
  best: { award: Award; mission: number } | null;
}

/** the blueprint that makes a kit item, with how it is won; null when no blueprint makes the item */
export function blueprintOf(ix: BlueprintIndex, byItem: ReadonlyMap<string, number>, item: string): KitBlueprint | null {
  const i = byItem.get(item);
  const row = i === undefined ? undefined : ix.d.rows[i];
  if (i === undefined || !row) return null;
  const live = ix.live[i] ?? [];
  const best = live[0] ? { award: live[0].award, mission: live[0].mission } : null;
  return { i, row, contracts: new Set(live.map((s) => s.mission)).size, best };
}

export interface MaterialTotal { name: string; item: boolean; qty: number }
/** materials of several blueprints added up (a material's SCU or unit count), largest first within resources then
 *  items. Rows with `pick` or an irregular tree are summed as listed: the caller says so. */
export function materialTotals(d: BlueprintsData, rows: readonly BlueprintRow[]): MaterialTotal[] {
  const m = new Map<number, number>();
  for (const r of rows) for (const [, mat, qty] of Array.isArray(r.r) ? r.r : []) m.set(mat, (m.get(mat) ?? 0) + qty);
  return [...m].map(([mat, qty]) => ({ name: d.mats[mat]?.[0] ?? "?", item: d.mats[mat]?.[1] === 1, qty: +qty.toFixed(4) }))
    .sort((a, b) => Number(a.item) - Number(b.item) || b.qty - a.qty || a.name.localeCompare(b.name));
}

/** chance of at least one award in `runs` completions, one draw per completion assumed (the files do not state it) */
export const oddsIn = (a: Award, runs: number): number => 1 - (1 - awardOdds(a)) ** runs;
