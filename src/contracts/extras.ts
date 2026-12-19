// What a contract's row in missions*.json says beyond the slim copy in blueprints*.json: the factions it pays or
// needs reputation with, the standing it needs and its type. The Blueprints page loads the same channel's
// missions file after its own and joins by contract id (searching by faction, "standing needed" in How to get it).
// No DOM: tests/contracts.test.ts runs it on the baked files.
import { missionFactions, missionType, type MissionRow, type MissionsData } from "./data.ts";

export interface ContractExtra {
  /** faction names (reputation paid, or standing needed), in the row's order */
  factions: string[];
  /** lowest standing the row asks for ("Jr. Contractor", "above Neutral"); null when it states none */
  standing: string | null;
  /** type label ("Delivery"); null when not stated */
  type: string | null;
}

export const factionLabel = (d: MissionsData, f: number): string => d.factions[f]?.[1] ?? d.factions[f]?.[0] ?? "";

/** the standing the row's rules ask for: own-faction rules (mode 0) first, else required / above rules (1 / 3); the
 *  lowest by minimum reputation. Same pick as the Missions page's Standing column. */
export function standingNeeded(d: MissionsData, r: MissionRow): string | null {
  const rules = r.rq ?? [];
  const own = rules.filter((x) => x[4] === 0 && x[2] >= 0);
  const use = own.length ? own : rules.filter((x) => (x[4] === 1 || x[4] === 3) && x[2] >= 0);
  if (!use.length) return null;
  const rep = (x: (typeof use)[number]) => d.standings[x[2]]?.[1] ?? Infinity;
  const low = use.reduce((a, x) => (rep(x) < rep(a) ? x : a));
  const name = d.standings[low[2]]?.[0] ?? d.standings[low[2]]?.[2] ?? null;
  return name && low[4] === 3 ? `above ${name}` : name;
}

/** contract id -> its extras, for the rows that award blueprints (`only` = null: every row) */
export function contractExtras(d: MissionsData, only: ReadonlySet<string> | null = null): Map<string, ContractExtra> {
  const out = new Map<string, ContractExtra>();
  for (const r of Array.isArray(d.rows) ? d.rows : []) {
    if (only ? !only.has(r.id) : false) continue;
    out.set(r.id, {
      factions: [...new Set(missionFactions(r).map((f) => factionLabel(d, f)).filter(Boolean))],
      standing: standingNeeded(d, r),
      type: missionType(d, r)?.[1] ?? null,
    });
  }
  return out;
}
