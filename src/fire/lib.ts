// Fire targets page helpers: wording, labels and the per-hit damage vector. Maths stays in ../firemodel.ts.
import {
  deathThermal, distortionMisfire, misfireFire, startTemp, T_AMBIENT, uncooledEquilibrium,
  type DmgType, type FireData, type Gun, type Part, type Priority,
} from "../firemodel.ts";
import { k, pct } from "../shared/format.ts";

export { k, pct };
export { secsWhole as secs } from "../shared/format.ts";

/** Misfire -> fire is configured in the records but not confirmed live (no patch note; CIG Feb 2025 report: ship-component misfires still in planning). */
export const MISFIRE_UNCONFIRMED = "Unconfirmed in game: the records configure it, but no patch note says component misfires are live (CIG's Feb 2025 monthly report still calls a ship-component misfire system planned).";

/** Port-flag physicality is a guess from the records, not a confirmed game rule. */
export const HIDDEN_NOTE = "Hypothesis: every port this part sits on is flagged invisible in the ship records, which probably means it is not a physical (walk-up, removable) item in the ship. Not confirmed in game. It is not a targeting flag: small ships flag nearly every component invisible and those can still be sub-targeted.";
export const portList = (p: Part) => (p.ports ?? []).map((x) => `${x.port} [${(x.flags ?? []).join(" ") || "no flags"}]`).join(", ");

export const DEFAULT_GUN = "BEHR_LaserCannon_S7";
export const PRIORITIES: Priority[] = ["first", "only", "weight", "off"];
export const partLabel = (p: Part) => `${p.type}${p.name && p.name !== p.type ? ` · ${p.name}` : ""}`;

/** Per-hit damage vector: the picked gun, else the manual per-hit value of the chosen type (null = not set). */
export function hitVec(gun: Gun | undefined, hit: number, type: DmgType): Record<string, number> | null {
  if (gun) return gun.dmg;
  return hit > 0 ? { [type]: hit } : null;
}
export const hitTotal = (v: Record<string, number> | null) => (v ? Object.values(v).reduce((a, b) => a + b, 0) : 0);

/** One-sentence distortion note for the details column. */
export function distNote(p: Part): string {
  const dm = distortionMisfire(p);
  if (!dm) return "";
  return `Distortion: misfire trigger at ${pct(dm.ratio)} of its ${k(dm.max)} pool = ${k(dm.need)} distortion damage`
    + ` (${dm.fire ? "can be a fire" : "no misfire effect in the records"}). The pool starts draining ${dm.decayDelay} s after the last hit, at ${k(dm.decayRate)}/s,`
    + ` so keep hitting at least every ${dm.decayDelay} s; ${k(dm.full)} fills it.`;
}

/** Details column text. */
export function why(p: Part, D: FireData): string {
  const bits: string[] = [];
  if (p.misfire && misfireFire(p) > 0) {
    const t = p.misfire.trigger;
    bits.push(`Misfires (top level: ${pct(misfireFire(p))} are fires). Triggers: damage ${t.damage ?? "?"}, heat ${t.heat ?? "?"}, distortion ${t.distortion ?? "?"}`
      + (p.distortionMax ? ` (distortion max ${k(p.distortionMax)})` : "") + `. ${MISFIRE_UNCONFIRMED}`);
  }
  const dn = distNote(p);
  if (dn) bits.push(dn);
  if (p.overheat) bits.push(`Overheats at ${p.overheat.at} K.`);
  const eq = uncooledEquilibrium(p);
  if (eq != null && p.temperature!.heatGen > 0) bits.push(`Uncooled it settles at ~${Math.round(eq)} K (room ${T_AMBIENT} K, starts at ${startTemp(p)} K).`);
  if (p.deathExplosion) {
    const d = p.deathExplosion.damage;
    bits.push(`Explodes when destroyed: ${Object.entries(d).map(([kk, v]) => `${k(v)} ${kk}`).join(" + ")} within ${p.deathExplosion.radius[0]}–${p.deathExplosion.radius[1]} m.`
      + (d.thermal ? ` The thermal part can light a fire (explosions ignite at ×${D.rules.explosion.thermal} of thermal; exact chance is in game code).` : ""));
  }
  if (p.selfRepair) bits.push(`Self-repairs ${p.selfRepair.count}× to ${pct(p.selfRepair.ratio)} after ${Math.round(p.selfRepair.seconds)} s.`);
  return bits.join(" ");
}

/** death blast thermal (re-exported for the pills) */
export { deathThermal };
