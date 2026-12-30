// The routes of the trade page as rows: where from and to, what is carried, what it pays an hour and a round, and the
// load for the way back. A row opens the route view (RouteDetail.tsx). The picks above are the best of three kinds.
import { ArrowRight, ChevronRight, X } from "lucide-react";
import type { ReactNode } from "react";
import { Tag } from "../ui/Tag.tsx";
import { marginOf, there, type Pick } from "./detail.ts";
import { fmtDist, fmtHops, fmtTime, num, partsOf, type Cap, type Pace, type Route } from "./model.ts";
import { dayText, hourText, isOld, MARGIN_TIP, older, PART_COLOR, percent, RiskTag, rangeText, short, signed } from "./bits.tsx";

export const CAP_TEXT: Record<Cap, string> = { hold: "", stock: "stock", demand: "demand", budget: "money" };
export const CAP_TITLE: Record<Cap, string> = {
  hold: "", stock: "Less than the hold: the seller had no more when last reported, or at the month's lowest when planning on the worst case", demand: "Less than the hold: the buyer took no more when last reported", budget: "Less than the hold: the money buys no more",
};
export const routeKey = (r: Route) => `${r.buy.c}:${r.buy.t}:${r.sell.t}`;

/** the commodities of a load, one a line, each with its colour, SCU and a button that leaves it out */
export function Load({ r, onSkip }: { r: Route; onSkip?: (name: string) => void }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
      {partsOf(r).map((p, i) => (
        <li key={p.commodity} className="flex min-w-0 items-center gap-1.5 text-[13px]" title={`Buy ${num(p.cost / p.units)}, sell ${num((p.cost + p.profit) / p.units)} aUEC a SCU`}>
          <span aria-hidden className="h-2 w-2 shrink-0 rounded-[2px]" style={{ background: PART_COLOR[i % PART_COLOR.length] }} />
          <span className="min-w-0 truncate">{p.commodity}</span>
          <span className="shrink-0 font-mono text-xs text-muted tabular-nums">{num(p.units)}</span>
          {onSkip && (
            <button type="button" aria-label={`Leave out ${p.commodity}`} title={`Leave ${p.commodity} out of every route`} onClick={(e) => { e.stopPropagation(); onSkip(p.commodity); }}
              className="touch-target relative inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted opacity-60 hover:bg-elevated hover:text-fg hover:opacity-100 focus-visible:opacity-100">
              <X aria-hidden className="h-3 w-3" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** how full the hold is, in the commodities' colours */
export function HoldBar({ r, hold }: { r: Route; hold: number }) {
  const parts = partsOf(r), full = Math.max(hold, r.units, 1);
  return (
    <div role="img" aria-label={`${num(r.units)} of ${num(hold)} SCU`} className="flex h-1.5 w-full gap-px overflow-hidden rounded-full bg-line-soft">
      {parts.map((p, i) => <span key={p.commodity} className="h-full" style={{ width: `${(p.units / full) * 100}%`, background: PART_COLOR[i % PART_COLOR.length] }} />)}
    </div>
  );
}

const Label = ({ children }: { children: ReactNode }) => <span className="mr-1.5 text-xs text-muted lg:hidden">{children}</span>;

/** the money a leg's load costs, and its margin */
export const Invest = ({ r, leg }: { r: Route; /** in a round trip: no column header above it */ leg?: boolean }) => (
  <div className={leg ? "max-md:flex max-md:items-baseline max-md:gap-3 md:text-right" : "lg:text-right"} title={`${num(r.cost)} aUEC to buy the load. ${MARGIN_TIP}`}>
    <span className="whitespace-nowrap"><span className="text-sm">{short(r.cost)}</span><span className={`ml-1 font-sans text-xs text-muted ${leg ? "" : "lg:hidden"}`}>in</span></span>
    <span className="block text-xs whitespace-nowrap text-nominal-ink">{percent(marginOf(r.profit, r.cost))} <span className="font-sans text-muted">margin</span></span>
  </div>
);

export function Picks({ picks, onOpen }: { picks: Pick[]; onOpen: (r: Route) => void }) {
  if (!picks.length) return null;
  return (
    <ul className="m-0 mb-3 flex list-none gap-2 overflow-x-auto p-0" aria-label="Best routes">
      {picks.map(({ route: r, for: why }) => (
        <li key={why.join()} className="min-w-60 flex-1">
          <button type="button" onClick={() => onOpen(r)} title={`${partsOf(r).map((p) => p.commodity).join(" + ")}, ${num(r.units)} SCU: ${short(r.profit)} in ${fmtTime(r.secs)}`}
            className="inset-panel w-full min-w-0 px-3 py-2 text-left transition-colors hover:border-accent/60 hover:bg-elevated/40">
            <span className="flex items-baseline justify-between gap-2"><span className="truncate text-xs font-medium text-accent-300">{why.join(" · ")}</span><span className="shrink-0 font-mono text-sm font-semibold text-nominal-ink tabular-nums">{hourText(r.profit, r.secs)}<span className="font-sans text-xs font-normal text-muted">/h</span></span></span>
            <span className="flex min-w-0 items-center gap-1.5 text-[13px]"><span className="min-w-0 truncate">{r.at?.name ?? r.buy.term}</span><ArrowRight aria-label="to" className="h-3 w-3 shrink-0 text-muted" /><span className="min-w-0 truncate">{r.to?.name ?? r.sell.term}</span></span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const COLS = "lg:grid lg:grid-cols-[1.75rem_minmax(0,1.35fr)_minmax(0,1.25fr)_5rem_5.5rem_8.5rem_6rem_minmax(0,1.1fr)_1rem] lg:items-center lg:gap-x-3";

export function RouteList({ list, hold, pace, back, start, now, first, onOpen, onSkip }: {
  list: Route[]; /** routes on the pages before */ first: number; hold: number; pace: Pace | undefined; back: (r: Route) => Route | undefined; start: string; now: Date;
  onOpen: (r: Route) => void; onSkip: (name: string) => void;
}) {
  return (
    <div>
      <div aria-hidden className={`hidden px-3 pb-1.5 text-xs font-medium text-muted ${COLS}`}>
        <span /><span>Route</span><span>Load</span><span className="text-right">Per hour</span><span className="text-right">Investment</span><span className="text-right">Profit</span><span className="text-right">Round</span><span>Way back</span><span />
      </div>
      <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
        {list.map((r, i) => {
          const b = back(r), both = b && there(r, b, pace), day = older(r);
          const name = `${r.at?.name ?? r.buy.term} to ${r.to?.name ?? r.sell.term}`;
          return (
            <li key={routeKey(r)} onClick={() => onOpen(r)} style={{ contentVisibility: "auto", containIntrinsicSize: "auto 5.5rem" }}
              className={`inset-panel cursor-pointer px-3 py-2.5 transition-colors hover:border-accent/50 hover:bg-elevated/40 ${COLS}`}>
              <span className="hidden text-right font-mono text-xs text-muted tabular-nums lg:block">{first + i + 1}</span>
              <div className="min-w-0">
                <button type="button" aria-label={`Open ${name}`} onClick={(e) => { e.stopPropagation(); onOpen(r); }} className="block w-full min-w-0 rounded text-left text-sm font-medium">
                  <span className="block truncate">{r.at?.name ?? r.buy.term}{r.at && <span className="ml-1.5 text-xs font-normal text-muted">{r.at.sys}</span>}</span>
                  <span className="flex min-w-0 items-center gap-1"><ArrowRight aria-hidden className="h-3 w-3 shrink-0 text-muted" /><span className="min-w-0 truncate">{r.to?.name ?? r.sell.term}{r.to && <span className="ml-1.5 text-xs font-normal text-muted">{r.to.sys}</span>}</span></span>
                </button>
                <span className="mt-1 flex flex-wrap items-center gap-1"><RiskTag x={r} />{isOld(day, now) && <span className="text-xs text-warning-ink">{dayText(day, now)} old</span>}</span>
              </div>
              <div className="mt-2 min-w-0 lg:mt-0">
                <Load r={r} onSkip={onSkip} />
                <div className="mt-1.5 flex items-center gap-2"><HoldBar r={r} hold={hold} />
                  <span className="shrink-0 font-mono text-xs text-muted tabular-nums">{num(r.units)}</span>
                  {r.cap !== "hold" && <Tag tone="warning" title={CAP_TITLE[r.cap]}>{CAP_TEXT[r.cap]}</Tag>}</div>
              </div>
              <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 font-mono tabular-nums lg:contents">
                <div className="lg:text-right"><span className="text-base font-semibold text-nominal-ink">{hourText(r.profit, r.secs)}</span><span className="ml-1 font-sans text-xs text-muted lg:hidden">an hour</span></div>
                <Invest r={r} />
                <div className="lg:text-right" title={`${num(r.cost)} aUEC to buy the load. At the month's worst prices ${signed(r.low)}, mean ${signed(r.mean)}, best ${signed(r.high)}`}>
                  <span className="text-sm font-semibold">{short(r.profit)}</span>
                  <span className={`block text-xs ${r.low < 0 ? "text-critical-ink" : "text-muted"}`}>{rangeText(r)}</span>
                </div>
                <div className="lg:text-right"><span className="text-sm">{fmtTime(r.secs)}</span>
                  <span className="block text-xs text-muted">{fmtDist(r.dist)}{r.jumps ? ` · ${fmtHops(r.hops, r.jumps).split(" · ")[1]}` : ""}</span>
                  {start && <span className="block text-xs text-muted" title={`The one flight from ${start} to the buy place`}>{r.lead ? r.lead.secs > 0 ? `+${fmtTime(r.lead.secs)} there` : "from here" : "way unknown"}</span>}</div>
              </div>
              <div className="mt-2 min-w-0 text-[13px] lg:mt-0">
                <Label>Way back</Label>
                {b && both ? <>
                  <span className="block truncate">{b.parts ? `${b.commodity} + ${b.parts.length - 1} more` : b.commodity}</span>
                  <span className="block font-mono text-xs text-muted tabular-nums" title="Both ways loaded: the profit of both over the time of both"><span className="text-nominal-ink">+{short(b.profit)}</span> · {both.hour === undefined ? "—" : short(both.hour)}/h</span>
                  <span className="block font-mono text-xs text-muted tabular-nums" title={`${num(b.cost)} aUEC to buy the load for the way back. ${MARGIN_TIP}`}>{short(b.cost)} <span className="font-sans">in</span> · {percent(marginOf(b.profit, b.cost))} <span className="font-sans">margin</span></span>
                </> : <span className="text-muted">empty</span>}
              </div>
              <ChevronRight aria-hidden className="hidden h-4 w-4 text-muted lg:block" />
            </li>
          );
        })}
      </ol>
    </div>
  );
}
