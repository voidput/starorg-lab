// The routes of the trade page as rows: where from and to, what is carried, what it pays an hour and a round, and the
// load for the way back. A row opens the route view (RouteDetail.tsx). The picks above are the best of three kinds.
import { ArrowRight, ChevronRight, X } from "lucide-react";
import { Button } from "../ui/Button.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { Tag } from "../ui/Tag.tsx";
import { marginOf, there, type Fold, type Pick } from "./detail.ts";
import { fmtDist, fmtHops, fmtTime, MAX_ROUTES, num, partsOf, perHour, type Cap, type Pace, type Route, type Sort, type TradeState } from "./model.ts";
import { dayText, hourText, isOld, MARGIN_TIP, older, percent, RiskTag, rangeText, short, signed, tintsOf } from "./bits.tsx";

export const CAP_TEXT: Record<Cap, string> = { hold: "", stock: "stock", demand: "demand", budget: "money" };
export const CAP_TITLE: Record<Cap, string> = {
  hold: "", stock: "Less than the hold: the seller had no more when last reported, or at the month's lowest when planning on the worst case", demand: "Less than the hold: the buyer took no more when last reported", budget: "Less than the hold: the money buys no more",
};
export const routeKey = (r: Route) => `${r.buy.c}:${r.buy.t}:${r.sell.t}`;

/** the commodities of a load, one a line or (`flow`) one after the other, each with its colour, SCU and a button that leaves it out */
export function Load({ r, onSkip, flow }: { r: Route; onSkip?: (name: string) => void; flow?: boolean }) {
  const tint = tintsOf(partsOf(r).map((p) => p.commodity));
  return (
    <ul className={`m-0 flex list-none p-0 ${flow ? "flex-wrap gap-x-3 gap-y-0.5" : "flex-col gap-0.5"}`}>
      {partsOf(r).map((p) => (
        <li key={p.commodity} className="flex min-w-0 items-center gap-1.5 text-[13px]" title={`Buy ${num(p.cost / p.units)}, sell ${num((p.cost + p.profit) / p.units)} aUEC a SCU`}>
          <span aria-hidden className="h-2 w-2 shrink-0 rounded-[2px]" style={{ background: tint[p.commodity] }} />
          <span className="min-w-0 truncate">{p.commodity}</span>
          <span className="shrink-0 font-mono text-xs text-muted tabular-nums">{num(p.units)}</span>
          {onSkip && (
            // exactly as large as its icon: unseen until the row is pointed at, it must not take a click meant for the row. Keyboard and touch have it in the opened route
            <button type="button" tabIndex={-1} aria-label={`Leave out ${p.commodity}`} title={`Leave ${p.commodity} out of every route`} onClick={(e) => { e.stopPropagation(); onSkip(p.commodity); }}
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted opacity-0 group-hover/row:opacity-70 hover:bg-elevated hover:text-fg hover:opacity-100 pointer-coarse:hidden">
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
  const parts = partsOf(r), full = Math.max(hold, r.units, 1), tint = tintsOf(parts.map((p) => p.commodity));
  return (
    <div role="img" aria-label={`${num(r.units)} of ${num(hold)} SCU`} className="flex h-1.5 w-full gap-px overflow-hidden rounded-full bg-line-soft">
      {parts.map((p) => <span key={p.commodity} className="h-full" style={{ width: `${(p.units / full) * 100}%`, background: tint[p.commodity] }} />)}
    </div>
  );
}

/** the money a leg's load costs, and its margin */
export const Invest = ({ r, leg, hot }: { r: { cost: number; profit: number }; /** in a round trip: no column header above it */ leg?: boolean; /** the margin is what the list is ranked by */ hot?: boolean }) => (
  <div className={leg ? "max-md:flex max-md:items-baseline max-md:gap-3 md:text-right" : "text-right"} title={`${num(r.cost)} aUEC to buy the load. ${MARGIN_TIP}`}>
    <span className="whitespace-nowrap"><span className="text-sm">{short(r.cost)}</span>{leg && <span className="ml-1 font-sans text-xs text-muted">in</span>}</span>
    <span className={`block whitespace-nowrap text-nominal-ink ${hot ? "text-base font-semibold" : "text-xs"}`}>{percent(marginOf(r.profit, r.cost))} <span className="font-sans text-muted">margin</span></span>
  </div>
);

export function Picks({ picks, onOpen }: { picks: Pick[]; onOpen: (r: Route) => void }) {
  if (!picks.length) return null;
  return (
    <ul className="m-0 mb-3 flex list-none gap-2 p-0 max-sm:flex-col max-sm:gap-1.5" aria-label="Best routes">
      {picks.map(({ route: r, for: why }) => (
        <li key={why.join()} className="min-w-0 flex-1">
          <button type="button" onClick={() => onOpen(r)} title={`${partsOf(r).map((p) => p.commodity).join(" + ")}, ${num(r.units)} SCU: ${short(r.profit)} in ${fmtTime(r.secs)}`}
            className="inset-panel w-full min-w-0 px-3 py-2 text-left transition-colors hover:border-accent/60 hover:bg-elevated/40">
            <span className="flex items-baseline justify-between gap-2"><span className="truncate text-xs font-medium text-accent-300">{why.join(" · ")}</span><span className="shrink-0 font-mono text-sm tabular-nums"><b className="font-semibold text-nominal-ink">{short(r.profit)}</b><span className="ml-2 text-xs text-muted">{hourText(r.profit, r.secs)}/h</span></span></span>
            <span className="flex min-w-0 items-center gap-1.5 text-[13px]"><span className="min-w-0 truncate">{r.at?.name ?? r.buy.term}</span><ArrowRight aria-label="to" className="h-3 w-3 shrink-0 text-muted" /><span className="min-w-0 truncate">{r.to?.name ?? r.sell.term}</span></span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const COLS = "grid grid-cols-[1.75rem_minmax(0,1.35fr)_minmax(0,1.25fr)_7.5rem_5rem_6rem_8.5rem_minmax(0,1fr)_1rem] items-center gap-x-3";
const ROW = "group/row inset-panel cursor-pointer px-3 py-2.5 transition-colors hover:border-accent/50 hover:bg-elevated/40";

/** where from and where to, the button that opens the row */
function Ends({ r, onOpen }: { r: Route; onOpen: () => void }) {
  return (
    <button type="button" aria-label={`Open ${r.at?.name ?? r.buy.term} to ${r.to?.name ?? r.sell.term}`} onClick={(e) => { e.stopPropagation(); onOpen(); }} className="block w-full min-w-0 rounded text-left text-sm font-medium">
      <span className="block truncate">{r.at?.name ?? r.buy.term}{r.at && <span className="ml-1.5 text-xs font-normal text-muted">{r.at.sys}</span>}</span>
      <span className="flex min-w-0 items-center gap-1"><ArrowRight aria-hidden className="h-3 w-3 shrink-0 text-muted" /><span className="min-w-0 truncate">{r.to?.name ?? r.sell.term}{r.to && <span className="ml-1.5 text-xs font-normal text-muted">{r.to.sys}</span>}</span></span>
    </button>
  );
}

/** the other loads between the same two places, folded away */
const More = ({ n, on, onClick }: { n: number; on: boolean; onClick: () => void }) => (n > 0 ? (
  <button type="button" aria-expanded={on} onClick={(e) => { e.stopPropagation(); onClick(); }} className="rounded text-left text-xs whitespace-nowrap text-accent-300 hover:underline pointer-coarse:min-h-11">
    {on ? "Hide the other loads" : `${n} other load${n === 1 ? "" : "s"}`}</button>
) : null);
/** the row's own button has the focus while the route is open, however the row was opened, so closing it leads back here */
const openRow = (e: { currentTarget: HTMLElement }, then: () => void) => { e.currentTarget.querySelector("button")?.focus({ preventScroll: true }); then(); };

export function RouteList({ list, unfolded, onUnfold, sort, wide, hold, pace, back, start, now, first, onOpen, onSkip }: {
  list: Fold[]; /** the rows whose other loads are shown, by routeKey */ unfolded: string[]; onUnfold: (key: string) => void; /** what the list is ranked by: that figure stands out */ sort: Sort; /** room for a table; else short rows, with the rest in the opened route */ wide: boolean;
  /** routes on the pages before */ first: number; hold: number; pace: Pace | undefined; back: (r: Route) => Route | undefined; start: string; now: Date;
  onOpen: (r: Route) => void; onSkip: (name: string) => void;
}) {
  const by = sort === "hour" || sort === "margin" ? sort : "profit";
  const fig = (k: typeof by) => (k === by ? "text-base font-semibold text-nominal-ink" : "text-sm"), head = (k: typeof by) => `text-right ${k === by ? "text-fg" : ""}`;
  const old = (r: Route) => { const day = older(r); return isOld(day, now) && <span className="text-xs text-warning-ink">{dayText(day, now)} old</span>; };
  // the rows with the other loads of an unfolded pair under them
  const all = list.flatMap(({ route, more }, i) => { const key = routeKey(route), on = unfolded.includes(key); return [{ r: route, n: first + i + 1, more: more.length, on, key }, ...(on ? more.map((r) => ({ r, n: 0, more: 0, on, key })) : [])]; });
  if (!wide) return (
    <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
      {all.map(({ r, n, more, on, key }) => {
        const profit = <>{short(r.profit)}</>, hour = <>{hourText(r.profit, r.secs)}/h</>;
        return (
          <li key={routeKey(r)} onClick={(e) => openRow(e, () => onOpen(r))} className={`${ROW} grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 ${n ? "" : "ml-3"}`}>
            <Ends r={r} onOpen={() => onOpen(r)} />
            <div className="text-right font-mono tabular-nums"><span className="block text-lg leading-6 font-semibold text-nominal-ink">{by === "margin" ? percent(marginOf(r.profit, r.cost)) : by === "hour" ? hour : profit}</span><span className="block text-xs text-muted">{by === "profit" ? hour : profit}</span></div>
            <p className="col-span-2 m-0 truncate text-[13px]">{partsOf(r).map((p, i) => <span key={p.commodity}>{i > 0 && ", "}<span className="font-mono text-xs text-muted tabular-nums">{num(p.units)}</span> {p.commodity}</span>)}</p>
            <p className="col-span-2 m-0 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted"><span><span className="text-fg">{short(r.cost)}</span> to invest · {fmtTime(r.secs)}</span>
              {start && r.lead && r.lead.secs > 0 && <span>· +{fmtTime(r.lead.secs)} to get there</span>}<RiskTag x={r} />{old(r)}</p>
            {more > 0 && <div className="col-span-2"><More n={more} on={on} onClick={() => onUnfold(key)} /></div>}
          </li>
        );
      })}
    </ol>
  );
  return (
    <div>
      <div aria-hidden className={`px-3 pb-1.5 text-xs font-medium text-muted ${COLS}`}>
        <span /><span>Route</span><span>Load</span><span className={head("profit")}>Profit</span><span className={head("hour")}>Per hour</span><span className={head("margin")}>Investment</span><span className="text-right">Round</span><span>Way back</span><span />
      </div>
      <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
        {all.map(({ r, n, more, on, key }) => {
          // a load for the way back is only worth naming when the round earns more an hour with it than flying back empty
          const b = back(r), both = b && there(r, b, pace), better = both?.hour !== undefined && both.hour > (perHour(r.profit, r.secs) ?? 0);
          return (
            <li key={routeKey(r)} onClick={(e) => openRow(e, () => onOpen(r))} style={{ contentVisibility: "auto", containIntrinsicSize: "auto 5.5rem" }} className={`${ROW} ${COLS}`}>
              <span className="text-right font-mono text-xs text-muted tabular-nums">{n || ""}</span>
              <div className="min-w-0"><Ends r={r} onOpen={() => onOpen(r)} />
                <span className="mt-1 flex flex-wrap items-center gap-1"><RiskTag x={r} />{old(r)}</span><More n={more} on={on} onClick={() => onUnfold(key)} /></div>
              <div className="min-w-0">
                <Load r={r} onSkip={onSkip} flow />
                <div className="mt-1.5 flex items-center gap-2"><HoldBar r={r} hold={hold} />
                  <span className="shrink-0 font-mono text-xs text-muted tabular-nums">{num(r.units)}</span>
                  {r.cap !== "hold" && <Tag tone="warning" title={CAP_TITLE[r.cap]}>{CAP_TEXT[r.cap]}</Tag>}</div>
              </div>
              <div className="text-right font-mono tabular-nums" title={`${num(r.cost)} aUEC to buy the load. At the month's worst prices ${signed(r.low)}, mean ${signed(r.mean)}, best ${signed(r.high)}`}>
                <span className={fig("profit")}>{short(r.profit)}</span>
                <span className={`block text-xs ${r.low < 0 ? "text-critical-ink" : "text-muted"}`}>{rangeText(r)}</span>
              </div>
              <div className="text-right font-mono tabular-nums"><span className={fig("hour")}>{hourText(r.profit, r.secs)}</span></div>
              <div className="font-mono tabular-nums"><Invest r={r} hot={by === "margin"} /></div>
              <div className="text-right font-mono tabular-nums"><span className="text-sm">{fmtTime(r.secs)}</span>
                <span className="block text-xs whitespace-nowrap text-muted">{fmtDist(r.dist)}{r.jumps ? ` · ${fmtHops(r.hops, r.jumps).split(" · ")[1]}` : ""}</span>
                {start && <span className="block text-xs text-muted" title={`The one flight from ${start} to the buy place`}>{r.lead ? r.lead.secs > 0 ? `+${fmtTime(r.lead.secs)} there` : "from here" : "way unknown"}</span>}</div>
              <div className="min-w-0 text-[13px]">
                {b && both && better ? <>
                  <span className="block truncate">{b.parts ? `${b.commodity} + ${b.parts.length - 1} more` : b.commodity}</span>
                  <span className="block font-mono text-xs text-muted tabular-nums" title="Both ways loaded: the profit of both over the time of both"><span className="text-nominal-ink">+{short(b.profit)}</span> · {both.hour === undefined ? "—" : short(both.hour)}/h</span>
                  <span className="block font-mono text-xs text-muted tabular-nums" title={`${num(b.cost)} aUEC to buy the load for the way back. ${MARGIN_TIP}`}>{short(b.cost)} <span className="font-sans">in</span> · {percent(marginOf(b.profit, b.cost))} <span className="font-sans">margin</span></span>
                </> : <span className="text-muted" title={b ? `${b.commodity} would add ${short(b.profit)}, but loading it takes longer than it pays: ${short(both?.hour ?? 0)} an hour. It is in the opened route.` : "Nothing pays on the way back"}>empty{b && <span className="block text-xs">pays more an hour</span>}</span>}
              </div>
              <ChevronRight aria-hidden className="h-4 w-4 text-muted" />
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** something the player set that leaves routes out, and the setting that lifts it */
export interface Limit { key: string; label: string; clear: Partial<TradeState> }
/** no route left: which limit is in the way. `count` = routes there would be with these settings changed */
export function NoRoutes({ limits, count, onClear, onAll }: { limits: Limit[]; count: (clear: Partial<TradeState>) => number; onClear: (clear: Partial<TradeState>) => void; onAll: () => void }) {
  const found = limits.map((l) => ({ ...l, n: count(l.clear) })).sort((a, b) => b.n - a.n), helps = found.some((l) => l.n > 0);
  if (!limits.length) return <EmptyState title="No route pays">No pair of prices pays with this hold. Try a larger one, or another price of the month.</EmptyState>;
  return (
    <div className="mx-auto max-w-lg px-2 py-6">
      <p className="m-0 text-sm font-semibold">No route is left with {limits.length === 1 ? "this limit" : "these limits"}</p>
      <p className="m-0 mt-1 text-xs text-muted">{helps ? "Take one off to get routes back." : limits.length > 1 ? "Taking off one alone does not help: more than one is in the way." : "Nothing pays without it either: try a larger hold or another price of the month."}</p>
      <ul className="m-0 mt-3 flex list-none flex-col gap-1.5 p-0">
        {found.map((l) => (
          <li key={l.key} className="flex items-center justify-between gap-3 text-xs text-muted">
            <Button size="xs" className="min-w-0" aria-label={`Remove: ${l.label}`} onClick={() => onClear(l.clear)} icon={<X aria-hidden className="h-3 w-3 shrink-0" />}><span className="min-w-0 truncate">{l.label}</span></Button>
            <span className="shrink-0">{l.n >= MAX_ROUTES ? `${MAX_ROUTES} or more routes without it` : l.n ? `${l.n} route${l.n === 1 ? "" : "s"} without it` : "still none without it"}</span>
          </li>
        ))}
      </ul>
      {limits.length > 1 && <Button className="mt-3" variant={helps ? "secondary" : "primary"} onClick={onAll}>Take them all off</Button>}
    </div>
  );
}
