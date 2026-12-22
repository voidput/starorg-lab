// Hauling route, the Route card's body: the totals, then the route as a checklist grouped by place (a run of steps at
// one place is one stop), each step tickable, and the deliveries the route had to leave out with the reason.
import { ArrowDownToLine, ArrowUpFromLine, MapPinOff } from "lucide-react";
import { Checkbox } from "../ui/Checkbox.tsx";
import { ProgressBar } from "../ui/Progress.tsx";
import { StatKPITile } from "../ui/StatKPITile.tsx";
import { Tag } from "../ui/Tag.tsx";
import { cn } from "../ui/tokens.ts";
import { auec, fmtDist, scuFmt, type Contract } from "./model.ts";
import { samePlace, type Atlas, type LeftOut, type Route, type Stop } from "./route.ts";

const WHY: Record<LeftOut["why"], (l: LeftOut, cap: number, atlas: Atlas) => string> = {
  "too big": (l, cap) => `${scuFmt(l.scu)} SCU is more than the hold (${scuFmt(cap)} SCU): split it in game or pick a bigger ship.`,
  // a name the map does not know has no known loading dock either: say which it is
  "no dock": (l, _, atlas) => {
    const off = [l.pickup, l.dropoff].filter((n) => !atlas.find(n));
    return off.length ? `${off.join(" and ")} ${off.length > 1 ? "are" : "is"} not on the map, so ${off.length > 1 ? "have" : "has"} no known loading dock, and Loading dock only is on.` : "The pickup or drop-off has no loading dock, and Loading dock only is on.";
  },
  "no place": () => "The pickup or drop-off is empty: fill it in the contract.",
};

export function RoutePlan({ route, contracts, capacity, atlas, start, done, onTick }: {
  route: Route; contracts: readonly Contract[]; capacity: number; atlas: Atlas; start: string;
  done: ReadonlySet<string>; onTick: (key: string, on: boolean) => void;
}) {
  const same = (a: string, b: string) => samePlace(atlas, a, b);
  const num = new Map(contracts.map((c, i) => [c.id, i + 1]));
  // a contract pays when every delivery of it is flown: those left out keep it out of the sum
  const short = new Set(route.left.map((l) => l.contract));
  const reward = contracts.reduce((a, c) => a + (short.has(c.id) ? 0 : c.reward), 0);
  const known = route.dist > 0 && route.unknownLegs === 0;
  const groups: { at: string; stops: Stop[] }[] = [];
  for (const s of route.stops) {
    const g = groups.at(-1);
    if (g && same(g.at, s.location)) g.stops.push(s); else groups.push({ at: s.location, stops: [s] });
  }
  const ticked = route.stops.filter((s) => done.has(s.key)).length;
  const full = capacity > 0 ? Math.round((route.peak / capacity) * 100) : 0;
  const what = (s: Stop) => s.resource || "cargo";

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <StatKPITile size="sm" pill={false} title="Stops" value={route.visits} subtitle={`${route.stops.length} steps, ${contracts.length - short.size} of ${contracts.length} contracts in full`} />
        <StatKPITile size="sm" pill={false} status={route.unknownLegs ? "warning" : "neutral"} title="Distance" value={fmtDist(route.dist)}
          subtitle={route.unknownLegs ? `plus ${route.unknownLegs} leg${route.unknownLegs === 1 ? "" : "s"} to a place the map does not know` : "straight lines; a jump counts as none"} />
        <StatKPITile size="sm" pill={false} status={route.peak > capacity ? "critical" : "neutral"} title="Peak load" value={`${scuFmt(route.peak)} / ${scuFmt(capacity)} SCU`} subtitle={`${full} % of the hold at the fullest`} />
        <StatKPITile size="sm" pill={false} title="Reward" value={auec(reward)}
          subtitle={known && reward > 0 ? `${auec(reward / (route.dist / 1e9))} per Gm flown` : short.size ? `contracts left out in part do not count` : "per Gm: needs every distance"} />
      </div>

      {route.stops.length > 0 && (
        <div className="flex flex-col gap-1">
          <ProgressBar label="Steps done" value={ticked} total={route.stops.length} showText />
        </div>
      )}

      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {groups.map((g, gi) => {
          // of places sharing a name, the one this route flies to: the nearest to the stop before
          const p = atlas.near(g.at, gi ? groups[gi - 1].at : start || undefined);
          const leg = g.stops[0].leg;
          const from = gi === 0 ? (start && !same(start, g.at) ? `from ${start}` : "start here") : "";
          const allDone = g.stops.every((s) => done.has(s.key));
          return (
            <li key={`${gi}-${g.at}`} className={cn("inset-panel min-w-0 p-2 sm:p-3", allDone && "opacity-70")}>
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="font-mono text-xs tabular-nums text-muted">{gi + 1}.</span>
                <span className="min-w-0 font-medium text-fg [overflow-wrap:anywhere]">{g.at}</span>
                {p ? <span className="text-xs text-muted">{p.where === p.sys ? p.sys : `${p.where}, ${p.sys}`}{p.dock ? " · loading dock" : ""}</span>
                  : <Tag tone="warning" className="px-1" title="Not a place on the game map: the distance to and from it is unknown"><MapPinOff aria-hidden className="mr-1 inline h-3 w-3" />not on the map</Tag>}
                <span className="ml-auto font-mono text-xs tabular-nums text-muted">
                  {gi === 0 && leg === 0 ? from : leg === undefined ? "distance unknown" : `${fmtDist(leg)}${from ? ` ${from}` : ""}`}
                </span>
              </div>
              <ul className="m-0 mt-1.5 flex list-none flex-col gap-0.5 p-0">
                {g.stops.map((s) => {
                  const on = done.has(s.key);
                  const n = num.get(s.contract);
                  return (
                    <li key={s.key}>
                      <Checkbox checked={on} onCheckedChange={(v) => onTick(s.key, v)}
                        label={<span className={cn("inline-flex flex-wrap items-baseline gap-x-1.5", on && "text-muted line-through")}>
                          {s.action === "pickup" ? <ArrowUpFromLine aria-hidden className="h-3 w-3 self-center text-accent-300" /> : <ArrowDownToLine aria-hidden className="h-3 w-3 self-center text-nominal-ink" />}
                          <span>{s.action === "pickup" ? "Load" : "Unload"} <b className="font-mono font-medium tabular-nums">{scuFmt(s.scu)} SCU</b> {what(s)}</span>
                          {s.to && <span className="min-w-0 text-muted [overflow-wrap:anywhere]">for {s.to}</span>}
                          {n && <span className="text-[11px] text-muted">· contract {n}</span>}
                        </span>} />
                    </li>
                  );
                })}
              </ul>
              <div className="mt-1.5 flex items-center gap-2 text-[11px] text-muted">
                <span className="shrink-0">Hold after</span>
                <ProgressBar value={g.stops.at(-1)!.load} total={capacity} barClassName="max-w-40" />
                <span className="shrink-0 font-mono tabular-nums">{scuFmt(g.stops.at(-1)!.load)} / {scuFmt(capacity)} SCU</span>
              </div>
            </li>
          );
        })}
      </ol>

      {route.left.length > 0 && (
        <section aria-labelledby="hr-left" className="flex flex-col gap-1">
          <h3 id="hr-left" className="m-0 text-sm font-semibold text-warning-ink">Left out of the route ({route.left.length})</h3>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
            {route.left.map((l) => (
              <li key={`${l.contract}/${l.delivery}`} className="border-b border-line-soft pb-1 [overflow-wrap:anywhere]">
                <span className="text-fg/90">Contract {num.get(l.contract) ?? "?"}: {scuFmt(l.scu)} SCU {l.resource || "cargo"}, {l.pickup || "(no pickup)"} → {l.dropoff || "(no drop-off)"}.</span>{" "}
                <span className="text-muted">{WHY[l.why](l, capacity, atlas)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
