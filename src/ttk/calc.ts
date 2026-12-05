// Time to kill: what each build gets against the target (inputs picked as the old page did; maths in ../ttkmodel.ts).
import { gunTtk, launchLimits, type GunOpts, type GunResult, type TtkMissile } from "../ttkmodel.ts";
import { aiMult, gunOpts, hullHp, hullOf, shipIn, volleys, type Build, type DataSets, type St } from "./state.ts";

/** Total: first shot to the kill (hull dead), or to shield and armour both gone when the target has no hull HP. */
export const totalOf = (r: GunResult | null | undefined, wantHull: boolean): { t: number; hits: number } | null => {
  if (!r) return null;
  if (wantHull) return r.time.hull == null ? null : { t: r.time.hull, hits: r.shots.hull! };
  if (r.time.shield == null || r.time.armor == null) return null;
  return { t: Math.max(r.time.shield, r.time.armor), hits: Math.max(r.shots.shield!, r.shots.armor!) };
};

export interface Results { o: GunOpts; wantHull: boolean; res: (GunResult | null)[] }

/** each build against the target as it is in that build's game version (its hull too, unless you typed one) */
export function buildResults(DS: DataSets, st: St): Results {
  const o = gunOpts(DS, st);
  const res = st.builds.map((b) => {
    const d = DS[b.ch], s = shipIn(d, st.ship);
    return s ? gunTtk(s, d.shieldRules, volleys(DS, b), { ...o, hull: hullOf(st, d, st.ship), dmgMult: aiMult(st, b.ch), trace: true }) : null;
  });
  return { o, wantHull: hullHp(DS, st) > 0, res };
}

/** the time the verdict, the summary and the cards rank by (totalOf: with no hull HP, shield and armour both gone) */
export const rankTime = (r: GunResult | null | undefined, wantHull: boolean): number | null => totalOf(r, wantHull)?.t ?? null;

/** Salvo for this build and missile: player's size capped at the controller, cooldown / arm-time gap, rack delay. */
export function salvoFor(DS: DataSets, b: Build, m: TtkMissile) {
  const L = launchLimits(shipIn(DS[b.ch], b.stock), m);
  const size = Math.max(1, Math.min(b.salvo > 0 ? b.salvo : L.ctl.maxArmed, L.ctl.maxArmed));
  return { ...L, salvo: { size, gap: L.gap, rackDelay: L.rackDelay } };
}
