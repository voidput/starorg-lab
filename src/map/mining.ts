// Mining layer: ores per place (split ship / ROC / hand) and the ore finder ranking. Pure (tests/map_mining.test.ts).
import type { Index, MineKind, Mining, MineRow, Provider, SystemId } from "./data.ts";

export const MINE_KINDS: MineKind[] = ["ship", "vehicle", "hand"];
export const MINE_LABEL: Record<MineKind, string> = { ship: "Ship", vehicle: "ROC", hand: "Hand (FPS)" };
export const TIERS = ["Common", "Uncommon", "Rare", "Epic", "Legendary"];

export interface OreHit {
  /** provider key (Stanton1b, Lagrange_B, …) */
  key: string;
  place: string;
  s?: SystemId;
  /** map location it is drawn on, when it has one */
  at?: string;
  kind: MineKind;
  tier?: string;
  /** summed spawn share of the rocks carrying the ore here (compare within one kind only) */
  share: number;
  min: number;
  max: number;
}

/**
 * Every place an ore spawns, one row per place and mining kind: spawn shares summed over the rocks that carry it,
 * % range the widest over those rocks, tier the rarest. Sorted by kind (ship, ROC, hand), then share, high first.
 * game-mining-spawns ores[].belts has a row per rock; this is those rows summed per place and kind.
 */
export function rankOre(mining: Mining, ore: string): OreHit[] {
  const out = new Map<string, OreHit>();
  for (const p of mining.providers ?? []) {
    for (const r of p.rows ?? []) {
      const o = r.ores?.find((x) => x[0] === ore);
      if (!o) continue;
      const id = `${p.key}|${r.kind}`;
      const cur = out.get(id);
      if (!cur) {
        out.set(id, { key: p.key, place: p.place, s: p.s, at: p.at, kind: r.kind, tier: r.tier, share: r.share ?? 0, min: o[1], max: o[2] });
      } else {
        cur.share += r.share ?? 0;
        cur.min = Math.min(cur.min, o[1]);
        cur.max = Math.max(cur.max, o[2]);
        if (r.tier && (!cur.tier || TIERS.indexOf(r.tier) > TIERS.indexOf(cur.tier))) cur.tier = r.tier;
      }
    }
  }
  const ko = (k: MineKind) => MINE_KINDS.indexOf(k);
  return [...out.values()].sort((a, b) => ko(a.kind) - ko(b.kind) || b.share - a.share || a.place.localeCompare(b.place));
}

/** ore keys that spawn anywhere, by display name */
export function oreOptions(mining: Mining): { value: string; label: string }[] {
  const have = new Set<string>();
  for (const p of mining.providers ?? []) for (const r of p.rows ?? []) for (const o of r.ores ?? []) have.add(o[0]);
  for (const k of Object.keys(mining.spots ?? {})) have.add(k);
  return [...have].filter((k) => mining.ores?.[k]).map((k) => ({ value: k, label: mining.ores[k].n })).sort((a, b) => a.label.localeCompare(b.label));
}

/** "granite_01" -> "granite 01", "LooseRock" -> "loose rock", "Water_Stagnant" -> "water stagnant": the file's own tag, readable */
export const groundLabel = (g: string) => g.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase();

/** rows of the providers drawn on a location, by kind, each kind's rows by share high first */
export function minesBy(providers: Provider[]): Record<MineKind, (MineRow & { place: string })[]> {
  const out: Record<MineKind, (MineRow & { place: string })[]> = { ship: [], vehicle: [], hand: [] };
  for (const p of providers) for (const r of p.rows) if (out[r.kind]) out[r.kind].push({ ...r, place: p.place });
  for (const k of MINE_KINDS) out[k].sort((a, b) => (b.share ?? 0) - (a.share ?? 0) || a.dep.localeCompare(b.dep));
  return out;
}

/** location id -> 0..1 strength of the ore there (share relative to the best place of the same kind) */
export function oreHeat(ix: Index, ore: string): Map<string, number> {
  const hits = rankOre(ix.D.mining, ore);
  const best: Partial<Record<MineKind, number>> = {};
  for (const h of hits) best[h.kind] = Math.max(best[h.kind] ?? 0, h.share);
  const out = new Map<string, number>();
  for (const h of hits) {
    if (!h.at) continue;
    const v = (best[h.kind] ?? 0) > 0 ? h.share / best[h.kind]! : 1;
    out.set(h.at, Math.max(out.get(h.at) ?? 0, v));
  }
  return out;
}

/** "2.4" / "0.031" / "—": spawn shares span four orders of magnitude */
export const fmtShare = (v: number | undefined) => (v == null || !isFinite(v) ? "—" : v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v >= 0.1 ? v.toFixed(2) : v.toFixed(3));
