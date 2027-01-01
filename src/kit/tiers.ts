// Armour tier list: every armour piece of one slot by what it blocks (or stands, or carries), as found and crafted at
// each step of the material quality range. Pure (tests/kit_tiers.test.ts). Crafted values use the page's own rules
// (M20, M22, M23 in ../kitmodel.ts). Colours of one piece with the same numbers are one row.
import { craftAt, craftedMult, type ArmorPiece, type ArmorSlot, type CraftMix, type KitDb, type KitRules, type MitRule } from "../kitmodel.ts";
import type { DmgType } from "../ttkmodel.ts";

/** the steps of the quality range that get a column */
export const Q_STEPS = [0, 250, 500, 750, 1000] as const;
export const TIERS = ["S", "A", "B", "C", "D"] as const;
export type Tier = (typeof TIERS)[number];
/** least share of a hit blocked for each tier: the same for every slot and quality, so crafting can lift a piece a tier */
export const BLOCK_FROM: Record<Tier, number> = { S: 0.6, A: 0.4, B: 0.3, C: 0.2, D: 0 };

export type Metric = DmgType | "cold" | "heat" | "rad" | "storage" | "mass";
export const isBlock = (m: Metric): m is DmgType => !["cold", "heat", "rad", "storage", "mass"].includes(m);
/** metrics a crafted piece changes */
export const isCrafted = (m: Metric) => m !== "storage" && m !== "mass";
const LOW_IS_GOOD: ReadonlySet<Metric> = new Set<Metric>(["cold", "mass"]);
const PROP: Partial<Record<Metric, string>> = { cold: "armor_temperaturemin", heat: "armor_temperaturemax", rad: "armor_radiationdissipation" };
/** a factor past this is a slip in the records (three light legs say x9 at quality 0): it is not applied */
export const MAX_FACTOR = 2;

/** quality null = as found */
export function valueOf(p: ArmorPiece, rules: KitRules | null, metric: Metric, q: number | null, mix: CraftMix = "multiply", mit: MitRule = "blocked"): number | null {
  const e = q == null ? undefined : rules?.craft.get(p.id);
  if (q != null && !e) return null;
  const f = e ? craftAt(e, q!, mix).factors[isBlock(metric) ? "armor_damagemitigation" : PROP[metric] ?? ""] ?? 1 : 1;
  if (f > MAX_FACTOR) return null;
  if (isBlock(metric)) {
    const r = p.profile?.res[metric];
    return r ? +(1 - craftedMult(r[0], f, mit)).toFixed(6) : null;
  }
  const v = { cold: p.tMin, heat: p.tMax, rad: p.radDiss, storage: p.storage, mass: p.mass }[metric];
  return v == null ? null : +(v * f).toFixed(6);
}

export interface TierPiece {
  key: string; name: string; weight: string | null;
  /** the pieces of this row: one item in its colours */
  pieces: ArmorPiece[];
  craftable: boolean;
  base: number | null;
  /** value at each of Q_STEPS, null = not craftable or not usable */
  at: (number | null)[];
  /** most damage one hit does after this piece, for a profile that has a cap */
  cap?: number;
  /** what it is ranked by: the value at the quality asked for, or as found where it cannot be crafted */
  rank: number;
  tier: Tier;
}

/** the words all names start with; the shortest name when they share none */
export function lineName(names: string[]): string {
  const ws = names.map((n) => n.split(" "));
  let i = 0;
  while (ws[0][i] !== undefined && ws.every((w) => w[i] === ws[0][i])) i++;
  return ws[0].slice(0, i).join(" ") || [...names].sort((a, b) => a.length - b.length || a.localeCompare(b))[0];
}

/** records no player wears: left out */
const usable = (p: ArmorPiece) => !/ai_exclusive/i.test(`${p.id} ${p.profile?.id ?? ""}`) && !/^test string|^<=|^@/i.test(p.name) && !/mannequin/i.test(p.id);

export interface TierQuery { slot: ArmorSlot; metric: Metric; q: number | null; craftable?: boolean; weight?: string; mix?: CraftMix; mit?: MitRule }

export function tierList(db: KitDb, rules: KitRules | null, o: TierQuery): TierPiece[] {
  const groups = new Map<string, TierPiece>();
  for (const p of db.armor) {
    if (p.slot !== o.slot || !usable(p)) continue;
    const e = rules?.craft.get(p.id);
    if ((o.craftable && !e) || (o.weight && p.weight !== o.weight)) continue;
    const base = valueOf(p, rules, o.metric, null);
    if (base == null) continue;
    const at = Q_STEPS.map((q) => valueOf(p, rules, o.metric, q, o.mix, o.mit));
    const key = [p.id.replace(/(_\d+)+.*$/, ""), p.weight, p.profile?.id, base, at.join(), !!e].join("|");
    const g = groups.get(key);
    if (g) { g.pieces.push(p); continue; }
    const cap = isBlock(o.metric) ? p.profile?.res[o.metric]?.[1] : undefined;
    groups.set(key, {
      key, name: "", weight: p.weight, pieces: [p], craftable: !!e, base, at, ...(cap != null ? { cap } : {}),
      rank: (o.q == null ? null : valueOf(p, rules, o.metric, o.q, o.mix, o.mit)) ?? base, tier: "D",
    });
  }
  const sign = LOW_IS_GOOD.has(o.metric) ? 1 : -1;
  const out = [...groups.values()];
  for (const g of out) g.name = lineName(g.pieces.map((p) => p.name));
  out.sort((a, b) => sign * (a.rank - b.rank) || a.name.localeCompare(b.name));
  if (isBlock(o.metric)) for (const g of out) g.tier = TIERS.find((t) => g.rank >= BLOCK_FROM[t] - 1e-9) ?? "D";
  else {
    // no fixed scale for these: the different values, best first, in five equal parts
    const vals = [...new Set(out.map((g) => g.rank))];
    for (const g of out) g.tier = TIERS[Math.floor((vals.indexOf(g.rank) * TIERS.length) / vals.length)];
  }
  return out;
}
