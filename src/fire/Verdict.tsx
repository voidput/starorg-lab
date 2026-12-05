// Verdict tiles: cheapest fire, damage for the goal, kill every source, rack missiles, heat cascade,
// distortion route, explosion path.
import { memo, type ReactNode } from "react";
import {
  coolerLossNote, damageFor, deathThermal, distortionMisfire, heatCascade, igniteChance,
  type DmgType, type FireData, type FireShip, type Gun, type Step,
} from "../firemodel.ts";
import { StatKPITile } from "../ui/StatKPITile.tsx";
import type { Status } from "../ui/tokens.ts";
import { k, MISFIRE_UNCONFIRMED, partLabel, pct, secs } from "./lib.ts";

interface Tile { title: string; value: ReactNode; sub: ReactNode; status: Status; pill: string }

export interface VerdictProps {
  D: FireData; s: FireShip; steps: Step[]; goal: number; t: DmgType; incMis: boolean;
  gun: Gun | undefined; vec: Record<string, number> | null;
}

export const Verdict = memo(function Verdict({ D, s, steps, goal, t, incMis, gun, vec }: VerdictProps) {
  const first = steps[0];
  const g = damageFor(steps, goal);
  const last = steps[steps.length - 1];
  const sure = s.parts.filter((p) => igniteChance(p) >= 1);
  const boom = s.parts.filter((p) => igniteChance(p) === 0 && deathThermal(p) > 0);
  const out: Tile[] = [];
  out.push(first
    ? { title: "Cheapest fire", value: first.part.type, sub: <>{k(first.cost)} {t} for a <b>{pct(first.p)}</b> roll · {k(first.cost / first.p)} per expected fire</>, status: first.p >= 1 ? "nominal" : "warning", pill: first.p >= 1 ? "sure" : "roll" }
    : { title: "Cheapest fire", value: "none", sub: "no component on this ship has an ignite event", status: "critical", pill: "none" });
  out.push({
    title: `Damage for ${pct(goal)} fire`, value: isFinite(g) ? k(g) : "out of reach",
    sub: isFinite(g) ? `${t} damage into components, in the kill order below` : <>killing every source gives only <b>{pct(last?.pAny ?? 0)}</b></>,
    status: isFinite(g) ? "info" : "critical", pill: isFinite(g) ? "goal" : "out of reach",
  });
  out.push({ title: "Kill every source", value: `${(last?.expected ?? 0).toFixed(1)} fires`, sub: <>expected · P(≥1) <b>{pct(last?.pAny ?? 0)}</b> · {k(last?.dmg ?? 0)} damage</>, status: "warning", pill: "expected" });
  if (sure.length) {
    const n = sure.reduce((a, p) => a + p.count, 0);
    const list = sure.map((p) => `${p.count}× ${p.name} (${k(p.hp)} HP each)`).join(", ");
    out.push(incMis
      ? { title: "Missiles on racks", value: `${n}× 100%`, sub: `${list}. Counted in the plan. Each one's death blast also hits what is next to it.`, status: "nominal", pill: "counted" }
      : { title: "Missiles on racks (if hittable)", value: `${n}× 100%`, sub: `${list}. Not in the plan: often not sub-targetable or hittable. Tick "Count missiles on racks" if you can reach them.`, status: "neutral", pill: "not counted" });
  }
  const fireTemp = D.rules.convectionTemp;
  const hot = s.parts.map((p) => ({ p, c: heatCascade(p, fireTemp) }))
    .filter((x) => x.c && x.c.fireAfterMisfire > 0 && x.c.tMisfire != null && isFinite(x.c.tMisfire))
    .sort((a, b) => a.c!.tMisfire! - b.c!.tMisfire!);
  if (hot.length) {
    const h = hot[0], note = coolerLossNote(h.p);
    const types = [...new Set(hot.map((x) => x.p.type.toLowerCase()))].join(" / ");
    out.push({
      title: `Fire next to ${types}`, value: `~${secs(h.c!.tMisfire)}`, status: "warning", pill: "hypothesis",
      sub: <>In a burning room ({fireTemp} K) a {h.p.type.toLowerCase()} reaches its {h.p.misfireTemp![0]} K misfire temperature after ~{secs(h.c!.tMisfire)}; its top misfire level is <b>{pct(h.c!.fireAfterMisfire)}</b> fires, so one fire can start more. {MISFIRE_UNCONFIRMED}{note ? ` ${note}` : ""}</>,
    });
  }
  // distortion route: cheapest fire misfire by distortion damage (with the picked gun when it deals distortion)
  const dms = s.parts.map((p) => ({ p, d: distortionMisfire(p, vec, gun?.rate) })).filter((x) => x.d?.fire).sort((a, b) => a.d!.need - b.d!.need);
  if (dms.length) {
    const { p, d } = dms[0];
    const gunTxt = d!.hits == null ? <>Pick a distortion gun to see hits.</>
      : isFinite(d!.hits) ? <>{gun?.name ?? "Your gun"}: <b>{d!.hits}</b> hit{d!.hits === 1 ? "" : "s"}{d!.seconds != null ? ` (${d!.seconds.toFixed(1)} s of fire)` : ""}.</>
        : <>{gun?.name ?? "Your gun"} fires too slowly: the pool drains between shots.</>;
    out.push({
      title: "Distortion → misfire", value: k(d!.need), status: "warning", pill: "hypothesis",
      sub: <>{partLabel(p)}: {pct(d!.ratio)} of its {k(d!.max)} distortion pool reaches its misfire trigger, and its top misfire level is a fire. {gunTxt} Keep hitting at least every {d!.decayDelay} s or it drains at {k(d!.decayRate)}/s. Shields and armor in front are not counted. {MISFIRE_UNCONFIRMED}</>,
    });
  }
  if (boom.length) {
    const n = boom.reduce((a, p) => a + p.count, 0);
    out.push({
      title: "Explosion path", value: `${n}× ${boom[0].type}`, status: "neutral", pill: "no roll",
      sub: `no ignite roll, but dies in a ${deathThermal(boom[0])} thermal blast (${boom[0].deathExplosion!.radius[1]} m). Explosions ignite at ×${D.rules.explosion.thermal} of thermal: chance formula not in the data.`,
    });
  }
  return (
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr))]">
      {out.map((x) => (
        <StatKPITile
          key={x.title}
          // long titles wrap instead of truncating ("Fire next to radar / shield generator / …")
          title={x.title} wrapTitle
          value={x.value}
          subtitle={<span className="font-sans">{x.sub}</span>}
          status={x.status}
          pill={x.pill}
        />
      ))}
    </div>
  );
});
