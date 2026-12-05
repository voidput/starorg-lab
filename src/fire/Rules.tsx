// How fire starts: the global fire rules from the records.
import { memo } from "react";
import type { FireData } from "../firemodel.ts";

export const Rules = memo(function Rules({ D }: { D: FireData }) {
  const r = D.rules;
  const nz = (o: Record<string, number>) => Object.entries(o).filter(([, v]) => v).map(([kk, v]) => `${kk} ×${v}`).join(", ") || "none (×0)";
  return (
    <ul className="m-0 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-fg/90 marker:text-muted [&_b]:font-semibold [&_b]:text-fg">
      <li><b>Destroyed components</b> roll their own ignite chance once when health drops below 1 % (20 % on most coolers, shields, QDs, radars, life support, jump drives; 100 % on missiles). Power plants have no roll.</li>
      <li><b>Explosions</b> ignite through: {nz(r.explosion)}. Damage types that count at all: {nz(r.damageType)}. Missile and torpedo <i>hits</i> carry no thermal damage, so a hit itself does not ignite; a missile <i>destroyed</i> (on the rack, or shot down inside the hull) does.</li>
      <li><b>Bullets and lasers</b> (projectiles): {nz(r.projectile)}. <b>Collisions</b>: {nz(r.collision)}. Guns only start fires by killing components.</li>
      <li><b>Oxygen</b>: fire needs O₂ pressure of {r.oxygen[0]}–{r.oxygen[1]}. A vented room does not burn; the extinguisher cuts oxygen by {r.extinguisher.oxygenReduction}. Don't blow the compartment open if you want it to burn.</li>
      <li><b>Spread</b>: radiates up to {r.radiationRadius} m, convects up to {r.convectionDistance} m, crosses door connectors above heat {r.doorIgnite}. Simulated at {r.tickHz} tick/s.</li>
      <li><b>Crew</b> take damage from {r.playerDamage.minTemp} K (base {r.playerDamage.base} per {r.playerDamage.refHealth} health).</li>
    </ul>
  );
});
