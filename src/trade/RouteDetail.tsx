// One route opened from the trade page: the run as a timeline (buy, fly, sell, the way back), the money and the time it
// takes, the load in the ship's grids in 3D, what the figures rest on, other buyers, and the same run in other ships.
import * as D from "@radix-ui/react-dialog";
import * as Sl from "@radix-ui/react-slider";
import { ArrowRight, Link2, Target, X } from "lucide-react";
import { lazy, Suspense, useMemo, useState, type ReactNode } from "react";
import { baysOf, planOf, type Ship as CargoShip } from "../cargo/model.ts";
import { Button } from "../ui/Button.tsx";
import { Note } from "../ui/Card.tsx";
import { Combobox } from "../ui/Combobox.tsx";
import { NumberField } from "../ui/NumberField.tsx";
import { SectionHeading } from "../ui/SectionHeading.tsx";
import { TabList, TabPanel } from "../ui/Tabs.tsx";
import { Tag } from "../ui/Tag.tsx";
import { compare, demandShare, investAt, marginOf, others, resize, stockShare, stow, there, type Hauler } from "./detail.ts";
import {
  auec, BASIS_LABEL, boxOf, buyAt, demandOf, fmtDist, fmtHops, fmtTime, loadSecs, num, partsOf, sellAt, split, stockOf,
  type Ask, type Basis, type Market, type Offer, type Pace, type Part, type Route, type World,
} from "./model.ts";
import { dayText, hourText, isOld, MARGIN_TIP, PART_COLOR, percent, RiskTag, riskWhy, short, signed } from "./bits.tsx";
import { CAP_TITLE, HoldBar } from "./RouteList.tsx";

const Scene = lazy(() => import("../cargo/Scene.tsx").then((m) => ({ default: m.Scene })));
const SHOWN = 20;

const Row = ({ label, children, title }: { label: ReactNode; children: ReactNode; title?: string }) => (
  <div className="flex items-baseline justify-between gap-3 border-b border-line-soft py-1.5 text-sm last:border-0" title={title}><dt className="text-muted">{label}</dt><dd className="m-0 text-right font-mono tabular-nums">{children}</dd></div>
);
const Panel = ({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) => (
  <section className="inset-panel min-w-0 p-3"><SectionHeading as="h3" action={aside}>{title}</SectionHeading>{children}</section>
);

const SPREAD = [["Min", 1], ["Mean", 2], ["Max", 3]] as const;
/** what a terminal pays or asks per SCU: the month's lowest, mean and highest, and the last report */
function Prices({ o, side }: { o: Offer; side: "buy" | "sell" }) {
  const p = o[side];
  return (
    <dl className="m-0 mt-2 ml-4.5 grid grid-cols-4 gap-x-2 rounded bg-elevated/40 px-2.5 py-1.5" title="aUEC per SCU: the last month's lowest, mean and highest price here, and the last report">
      {[...SPREAD, ["Last report", 0] as const].map(([l, i]) => (
        <div key={l} className="min-w-0"><dt className="text-xs text-muted">{l}</dt><dd className="m-0 font-mono text-sm tabular-nums">{num(p[i])}</dd></div>
      ))}
    </dl>
  );
}

const CASES = [["Min profit", "low", "Pay the month's highest price, get its lowest"], ["Mean", "mean", "The month's mean price at both ends"], ["Max profit", "high", "Pay the month's lowest price, get its highest"]] as const;
/** every leg's investment, profit and margin at the month's worst, mean and best pair of prices */
function Legs({ route, back }: { route: Route; back: Route | undefined }) {
  const line = "border-b border-line-soft py-1.5", cell = `${line} text-right font-mono tabular-nums`, side = `${line} text-left font-normal text-muted`;
  const legs = back ? [route, back] : [route], one = legs.filter((r) => r.low === r.high);
  return (
    <>
      <table className="mt-3 w-full border-collapse text-sm">
        <thead><tr><th scope="col" className={side}>This month</th>{CASES.map(([l, , tip]) => <th key={l} scope="col" title={tip} className={`${line} text-right font-medium text-muted`}>{l}</th>)}</tr></thead>
        {legs.map((r, i) => (
          <tbody key={i}>
            <tr><th scope="rowgroup" colSpan={4} className="pt-3 pb-1 text-left font-semibold"><span className="mr-2 text-xs font-medium text-accent-300">Leg {i + 1}</span>{r.at?.name ?? r.buy.term}<ArrowRight aria-label="to" className="mx-1.5 inline h-3 w-3 text-muted" />{r.to?.name ?? r.sell.term}</th></tr>
            <tr><th scope="row" className={side}>Investment</th>{CASES.map(([l, b]) => <td key={l} className={cell}>{num(investAt(r, b))}</td>)}</tr>
            <tr><th scope="row" className={side}>Profit</th>{CASES.map(([l, b]) => <td key={l} className={`${cell} font-semibold ${r[b] < 0 ? "text-critical-ink" : ""}`}>{signed(r[b])}</td>)}</tr>
            <tr><th scope="row" className={side} title={MARGIN_TIP}>Margin</th>{CASES.map(([l, b]) => <td key={l} className={`${cell} font-semibold ${r[b] < 0 ? "text-critical-ink" : "text-nominal-ink"}`}>{percent(marginOf(r[b], investAt(r, b)))}</td>)}</tr>
          </tbody>
        ))}
      </table>
      {one.length > 0 && <p className="m-0 mt-1.5 text-xs text-warning-ink">{one.length === legs.length ? "" : `Leg ${legs.indexOf(one[0]) + 1}. `}The figures match because the reports show one price all month at each end: a steady price, or a single report.</p>}
    </>
  );
}

/** how much of a commodity is bought: a slider up to the last reported stock, and a number up to the room in the hold */
function Amount({ p, planned, room, step, onChange }: { p: Part; planned: number; room: number; step: number; onChange: (units: number) => void }) {
  const top = Math.min(Math.max(planned, p.units, stockOf(p.buy)), Math.max(room, p.units));
  const set = (n: number) => onChange(Math.min(Math.max(0, n), room));
  return (
    <div className="mt-2 flex items-center gap-3 pl-4.5">
      <Sl.Root value={[p.units]} min={0} max={Math.max(top, step)} step={step} onValueChange={([n]) => set(n)} className="relative flex h-8 min-w-0 flex-1 touch-none items-center select-none pointer-coarse:h-11">
        <Sl.Track className="relative h-1 grow rounded-full bg-elevated"><Sl.Range className="absolute h-full rounded-full bg-accent" /></Sl.Track>
        <Sl.Thumb aria-label={`${p.commodity} to buy`} aria-valuetext={`${num(p.units)} SCU`} className="touch-target block h-4 w-4 rounded-full border-2 border-accent bg-fg shadow-glow-sm transition-transform hover:scale-110" />
      </Sl.Root>
      <NumberField aria-label={`SCU of ${p.commodity} to buy`} value={p.units || null} placeholder="0" min={0} max={room} step={step} onValueChange={(n) => set(n ?? 0)} className="w-20 shrink-0" />
      <span className="text-xs text-muted">SCU</span>
    </div>
  );
}

function Goods({ parts, side, ship, now, basis, amount }: { parts: Part[]; side: "buy" | "sell"; ship: number; now: Date; basis: Basis; /** the control under a commodity's name */ amount?: (p: Part) => ReactNode }) {
  return (
    <ul className="m-0 list-none p-0">
      {parts.map((p, i) => {
        const o = side === "buy" ? p.buy : p.sell, price = side === "buy" ? buyAt(o, basis) : sellAt(o, basis), money = p.units * price, reported = side === "buy" ? stockOf(o) : demandOf(o);
        const share = side === "buy" ? stockShare(p) : demandShare(p);
        return (
          <li key={p.commodity} className="border-b border-line-soft py-2 last:border-0">
            <div className="flex items-baseline justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2 text-sm font-medium"><span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: PART_COLOR[i % PART_COLOR.length] }} /><span className="min-w-0 truncate">{p.commodity}</span></span>
              <span className="shrink-0 font-mono text-sm tabular-nums"><span className="text-muted">{num(p.units)} × {num(price)} = </span><b className="font-semibold">{num(money)}</b></span>
            </div>
            {amount?.(p)}
            <p className="m-0 mt-1 pl-4.5 font-mono text-xs text-muted tabular-nums">{p.units ? `${split(p.units, boxOf(p, ship)).map(([s, n]) => `${n} × ${s}`).join(", ")} SCU` : <span className="font-sans">None bought</span>}</p>
            <Prices o={o} side={side} />
            <p className="m-0 mt-1 pl-4.5 text-xs text-muted">
              {reported ? <>{side === "buy" ? "Stock" : "Takes"} {num(reported)} SCU{side === "buy" && o.stockLow > 0 && o.stockLow < o.stock && <span className="text-warning-ink"> · down to {num(o.stockLow)} this month</span>}{share !== undefined && share > 0.8 && <span className="text-warning-ink"> · this load is {Math.round(share * 100)} % of it</span>}</>
                : <span className="text-warning-ink">{side === "buy" ? "Sold out in the last report" : "How much it takes is not reported"}</span>}
              {" · "}<span className={isOld(o.day, now) ? "text-warning-ink" : ""}>{dayText(o.day, now) === "today" ? "reported today" : `reported ${dayText(o.day, now)} ago`}</span>
            </p>
          </li>
        );
      })}
    </ul>
  );
}

function Stop({ kind, name, sys, children, last }: { kind: string; name: string; sys?: string; children: ReactNode; last?: boolean }) {
  return (
    <li className="relative pl-6">
      <span aria-hidden className={`absolute top-4 left-0 h-3 w-3 rounded-full border-2 bg-card ${last ? "border-nominal" : "border-accent"}`} />
      {!last && <span aria-hidden className="absolute top-8 -bottom-2 left-[5px] w-0.5 bg-line" />}
      <section className="inset-panel p-3">
        <h3 className="m-0 flex flex-wrap items-baseline gap-x-2 text-base font-semibold"><span className="text-xs font-medium text-accent-300">{kind}</span>{name}{sys && <span className="text-xs font-normal text-muted">{sys}</span>}</h3>
        {children}
      </section>
    </li>
  );
}

export interface DetailShip { raw: CargoShip; name: string; limit: boolean }
export function RouteDetail({ route: plan, back, market, world, ask, pace, ship, haulers, fleet, now, onClose, onOnly, onShip, onAvoid, onOpen, link }: {
  route: Route; back: Route | undefined; market: Market; world: World; ask: Ask; pace: Pace | undefined;
  /** the ship picked, with its modules in; none = the hold was typed in */
  ship: DetailShip | undefined; haulers: Hauler[]; /** ids of the ships the player has */ fleet: string[]; now: Date;
  onClose: () => void; onOnly: () => void; onShip: (id: string) => void; onAvoid: (place: string) => void; onOpen: (r: Route) => void;
  /** the address that opens this view */
  link: string;
}) {
  const [copied, setCopied] = useState(false);
  const [all, setAll] = useState(false);
  const [tab, setTab] = useState<"run" | "hold" | "ships" | "buyers">("run");
  // amounts set by hand belong to the plan they were set on: another ship, hold or price list starts from its own plan
  const sig = [ask.scu, ...partsOf(plan).map((p) => `${p.commodity}:${p.units}`)].join("|");
  const [own, setOwn] = useState<{ sig: string; units: Record<string, number> }>({ sig: "", units: {} });
  const amounts = own.sig === sig ? own.units : undefined;
  const r = useMemo(() => (amounts ? resize(plan, amounts, ask) : plan), [plan, amounts, ask]);
  const changed = r !== plan && partsOf(plan).some((p, i) => p.units !== partsOf(r)[i].units);
  const from = r.at?.name ?? r.buy.term, to = r.to?.name ?? r.sell.term, parts = partsOf(r);
  const both = back && there(r, back, pace);
  const held = useMemo(() => {
    if (!ship) return null;
    const bays = baysOf(ship.raw), s = stow(ship.raw, partsOf(r), pace?.box, ship.limit);
    return { ...s, ships: [{ key: ship.raw.id, name: ship.name, scu: ship.raw.scu, bays, plan: planOf(bays), boxes: s.boxes.map((b) => ({ ...b, tint: PART_COLOR[b.part % PART_COLOR.length] })) }] };
  }, [r, ship, pace]);
  const buyers = useMemo(() => others(market, world, ask, r), [market, world, ask, r]);
  const ships = useMemo(() => compare(market, world, ask, plan, haulers), [market, world, ask, plan, haulers]);
  const mine = ship ? ships.findIndex((s) => s.id === ship.raw.id) : -1;
  const shown = all ? ships : ships.filter((s, i) => i < SHOWN || i === mine || fleet.includes(s.id));
  const load = pace ? loadSecs(r, pace) : 0;
  // the ships that can fly this run, the player's own first, to put the load in
  const owned = ships.filter((s) => fleet.includes(s.id));
  const cannot = haulers.filter((h) => fleet.includes(h.id) && !owned.some((s) => s.id === h.id));
  const pickHold = ships.length > 0 && (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      {owned.slice(0, 8).map((s) => <Button key={s.id} size="xs" variant={s.id === ship?.raw.id ? "primary" : "secondary"} aria-pressed={s.id === ship?.raw.id} onClick={() => onShip(s.id)} title={`${num(s.hold)} SCU, on your My ships list`}>{s.name}</Button>)}
      <span className="block w-72 max-w-full"><Combobox aria-label="Ship to load" options={ships.map((s) => ({ value: s.id, label: `${s.name} · ${num(s.hold)} SCU` }))} value={mine >= 0 ? ship!.raw.id : ""} onValueChange={(id) => { if (id) onShip(id); }} placeholder="Pick a ship to load…" /></span>
      {cannot.length > 0 && <span className="basis-full text-xs text-muted" title="No pad or dock large enough at one of the places, boxes it does not take, or no profit with its hold">Not on this run: {cannot.map((h) => h.name).join(", ")}</span>}
    </div>
  );
  const contraband = parts.filter((p) => market.illegal?.[p.commodity.toLowerCase()]);
  const copy = () => navigator.clipboard?.writeText(link).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1600); }).catch(() => window.prompt("Copy this link", link));

  return (
    <D.Root open onOpenChange={(v) => { if (!v) onClose(); }}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-(--layer-sheet) bg-void/80" />
        <D.Content aria-describedby={undefined} className="fixed inset-0 z-(--layer-sheet) flex flex-col bg-card outline-none sm:inset-4 sm:rounded-lg sm:border sm:border-line lg:inset-x-[max(1rem,calc(50vw-40rem))] lg:inset-y-6">
          <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-soft py-2 pr-2 pl-4">
            <D.Title className="m-0 flex min-w-0 flex-1 flex-wrap items-center gap-x-2 text-lg font-semibold">{from}<ArrowRight aria-label="to" className="h-4 w-4 shrink-0 text-muted" />{to}</D.Title>
            <div className="flex items-center gap-1.5">
              <Button onClick={copy} icon={<Link2 aria-hidden className="h-3.5 w-3.5" />}>{copied ? "Copied" : "Copy link"}</Button>
              {r.at && r.to && <Button onClick={onOnly} title="Filter the page to these two places" icon={<Target aria-hidden className="h-3.5 w-3.5" />}><span className="max-sm:sr-only">Only this pair</span></Button>}
              <D.Close aria-label="Close" className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted hover:bg-elevated/60 hover:text-fg pointer-coarse:h-11 pointer-coarse:w-11"><X aria-hidden className="h-4 w-4" /></D.Close>
            </div>
          </header>
          <TabList name="trade-route" label="Route" className="flex shrink-0 gap-5 overflow-x-auto border-b border-line-soft px-4" value={tab} onChange={setTab}
            tabs={[{ id: "run", label: "Run" }, { id: "hold", label: "Hold" }, { id: "ships", label: "Ships", badge: ships.length }, { id: "buyers", label: "Other buyers", badge: buyers.length }]} />
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4">
            <TabPanel name="trade-route" id={tab}>
            {tab === "run" && <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
              <ol className="m-0 flex list-none flex-col gap-2 p-0">
                <Stop kind="Buy" name={from} sys={r.at?.sys}>
                  <Goods parts={parts} side="buy" ship={pace?.box ?? 0} now={now} basis={ask.basis}
                    amount={(p) => <Amount p={p} planned={partsOf(plan).find((x) => x.commodity === p.commodity)?.units ?? 0} step={Math.max(1, ask.need?.box ?? 0)}
                      room={Math.max(ask.scu, plan.units) - r.units + p.units} onChange={(n) => setOwn({ sig, units: { ...Object.fromEntries(parts.map((x) => [x.commodity, x.units])), [p.commodity]: n } })} />} />
                  <div className="mt-2"><HoldBar r={r} hold={ask.scu} /><p className="m-0 mt-1 font-mono text-xs text-muted tabular-nums">{num(r.units)} of {num(ask.scu)} SCU{!changed && r.cap !== "hold" && <span className="font-sans"> · {CAP_TITLE[r.cap].toLowerCase()}</span>}</p>
                    {changed && <p className="m-0 mt-2 flex flex-wrap items-center gap-2 text-xs"><span>Your amounts: <b className="font-mono font-semibold tabular-nums">{num(r.cost)}</b> aUEC to buy, <b className={`font-mono font-semibold tabular-nums ${r.profit < 0 ? "text-critical-ink" : "text-nominal-ink"}`}>{signed(r.profit)}</b> profit</span>
                      <Button size="xs" onClick={() => setOwn({ sig: "", units: {} })}>Back to the plan ({num(plan.units)} SCU)</Button></p>}
                    {ask.budget > 0 && r.cost > ask.budget && <p className="m-0 mt-1 text-xs text-warning-ink">{num(r.cost - ask.budget)} aUEC more than your money.</p>}</div>
                </Stop>
                <li className="relative py-1 pl-6 text-sm text-muted"><span aria-hidden className="absolute -top-2 -bottom-2 left-[5px] w-0.5 bg-line" />
                  <span className="font-mono tabular-nums text-fg">{fmtTime(r.fly)}</span> in quantum · {fmtDist(r.dist)}{r.hops ? ` · ${fmtHops(r.hops, r.jumps)}` : ""}</li>
                <Stop kind="Sell" name={to} sys={r.to?.sys} last={!back}><Goods parts={parts.filter((p) => p.units > 0)} side="sell" ship={pace?.box ?? 0} now={now} basis={ask.basis} />{r.units === 0 && <p className="m-0 mt-1 text-sm text-muted">Nothing to sell.</p>}</Stop>
                {back && both && (
                  <Stop kind="Way back" name={from} last>
                    <button type="button" onClick={() => onOpen(back)} className="mt-1 flex w-full items-baseline justify-between gap-3 rounded text-left text-sm hover:text-accent-300" title="Open the way back as a route">
                      <span className="min-w-0">{partsOf(back).map((p) => `${num(p.units)} ${p.commodity}`).join(" + ")}</span><span className="shrink-0 font-mono text-nominal-ink tabular-nums">+{num(back.profit)}</span>
                    </button>
                    <p className="m-0 mt-1 text-xs text-muted">Both ways loaded: {auec(both.profit)} in {fmtTime(both.secs)}, <b className="font-medium text-fg">{both.hour === undefined ? "—" : short(both.hour)} an hour</b></p>
                  </Stop>
                )}
              </ol>
              <div className="flex min-w-0 flex-col gap-4 max-lg:contents">
              <section className="inset-panel p-3 max-lg:order-first">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="m-0 font-mono text-3xl font-semibold text-nominal-ink tabular-nums">{hourText(r.profit, r.secs)}<span className="ml-2 font-sans text-sm font-normal text-muted">aUEC an hour at the {BASIS_LABEL[ask.basis].toLowerCase()} price, flying back empty</span></p>
                </div>
                <Legs route={r} back={both ? back : undefined} />
                <dl className="m-0 mt-2">
                  {ask.basis === "last" && <Row label="Leg 1 at the last reports">{num(r.cost)} in, <b>{signed(r.profit)}</b> profit, {percent(marginOf(r.profit, r.cost))}</Row>}
                  {r.fee !== undefined && <Row label="Auto-loading fee, leg 1, taken off" title="The game files' base fee and fee per box. Fuel and landing are not counted.">{num(r.fee)}</Row>}
                  <Row label="Round, back empty">{fmtTime(r.secs)}</Row>
                </dl>
                {pace && r.fly !== undefined && r.secs !== undefined && (
                  <>
                    <div aria-hidden className="mt-3 flex h-2 gap-px overflow-hidden rounded-full">
                      {[[2 * r.fly, "#3cc8ff"], [load, "#ffd166"], [2 * pace.stop, "#94a3b8"]].map(([v, c]) => <span key={c} style={{ width: `${(Number(v) / r.secs!) * 100}%`, background: String(c) }} />)}
                    </div>
                    <ul className="m-0 mt-1.5 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-muted">
                      {[["Quantum, both ways", 2 * r.fly, "#3cc8ff"], ["Loading boxes", load, "#ffd166"], ["Two stops", 2 * pace.stop, "#94a3b8"]].map(([l, v, c]) => (
                        <li key={String(l)} className="flex items-center gap-1.5"><span aria-hidden className="h-2 w-2 rounded-[2px]" style={{ background: String(c) }} />{l} <span className="font-mono text-fg tabular-nums">{fmtTime(Number(v))}</span></li>
                      ))}
                    </ul>
                  </>
                )}
              </section>
              <section className="inset-panel p-3">
                <SectionHeading as="h3" action={<RiskTag x={r} />}>What it rests on</SectionHeading>
                <ul className="m-0 flex list-disc flex-col gap-1 pl-4 text-sm marker:text-muted">
                  {riskWhy(r).map((w) => <li key={w}>{w}</li>)}
                  {contraband.map((p) => <li key={p.commodity} className="text-warning-ink">{p.commodity} is contraband under {market.illegal![p.commodity.toLowerCase()].join(", ")}</li>)}
                </ul>
                {(r.at || r.to) && <div className="mt-2 flex flex-wrap gap-1.5">{[r.at, r.to].map((s) => s && <Button key={s.id} size="xs" onClick={() => onAvoid(s.id)}>Avoid {s.name}</Button>)}</div>}
              </section>
              </div>
            </div>}
            {tab === "hold" && <section className="inset-panel min-w-0 p-3">
                <SectionHeading as="h3" action={ship && <span className="font-mono text-xs text-muted tabular-nums">{num(r.units)} / {num(ship.raw.scu)} SCU</span>}>{ship ? `In the ${ship.name}` : "In the hold"}</SectionHeading>
                {pickHold}
                {held && ship ? <>
                  <Suspense fallback={<div className="h-[max(16rem,calc(100dvh-25rem))] rounded-lg bg-void/60" />}>
                    <Scene ships={held.ships} label={`The load in the cargo grids of the ${ship.name}`} className="h-[max(16rem,calc(100dvh-25rem))] w-full overflow-hidden rounded-lg" />
                  </Suspense>
                  <ul className="m-0 mt-2 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs">
                    {parts.map((p, i) => <li key={p.commodity} className="flex items-center gap-1.5"><span aria-hidden className="h-2 w-2 rounded-[2px]" style={{ background: PART_COLOR[i % PART_COLOR.length] }} />{p.commodity}
                      <span className="font-mono text-muted tabular-nums">{held.counts[i].map((n, k) => (n ? `${n} × ${[1, 2, 4, 8, 16, 24, 32][k]}` : "")).filter(Boolean).reverse().join(", ")}</span></li>)}
                  </ul>
                  {pace && held.left === 0 && parts.some((p, i) => held.counts[i].reduce((x, n) => x + n, 0) > split(p.units, boxOf(p, pace.box)).reduce((x, [, n]) => x + n, 0)) && (
                    <p className="m-0 mt-1 text-xs text-warning-ink">Not every box of the largest size fits: filling the hold takes smaller ones. The time and fee under Run count the largest, so loading takes longer and costs a little more.</p>
                  )}
                  {held.left > 0 && <p className="m-0 mt-1 text-xs text-warning-ink">{num(held.left)} SCU found no room in the grids in these boxes.</p>}
                  <Note>One way to load it. The grids stand side by side; where each sits in the ship is not in the data.</Note>
                </> : <p className="m-0 text-sm text-muted">{ships.length > 0 ? `The hold is typed in as ${num(ask.scu)} SCU, so there are no grids to draw. Pick a ship and the run is worked out for it.` : "No ship can load at both places."}</p>}
              </section>}
            {tab === "ships" && (ships.length > 0 ? <Panel title="The same run in other ships" aside={mine >= 0 ? <Tag tone="info">yours is {mine + 1} of {ships.length}</Tag> : undefined}>
                  <ol className="m-0 list-none gap-x-6 p-0 lg:columns-2">
                    {shown.map((s) => {
                      const n = ships.indexOf(s);
                      return (
                        <li key={s.id} className="mb-1 break-inside-avoid">
                          <button type="button" onClick={() => onShip(s.id)} aria-pressed={n === mine} title={`Work the page out for the ${s.name}: ${auec(s.route.profit)} in ${fmtTime(s.route.secs)}`}
                            className={`relative flex min-h-8 w-full items-center gap-2 overflow-hidden rounded-md px-2 text-left text-[13px] hover:bg-elevated/60 pointer-coarse:min-h-11 ${n === mine ? "outline outline-1 outline-accent" : ""}`}>
                            <span aria-hidden className="absolute inset-y-0 left-0 rounded-md bg-accent/20" style={{ width: `${(s.hour / ships[0].hour) * 100}%` }} />
                            <span className="relative w-6 text-right font-mono text-xs text-muted tabular-nums">{n + 1}</span>
                            <span className="relative min-w-0 flex-1 truncate">{s.name} <span className="font-mono text-xs text-muted tabular-nums">{num(s.route.units)} SCU</span>{fleet.includes(s.id) && <Tag tone="info" className="ml-1.5" title="On your My ships list">mine</Tag>}</span>
                            <span className="relative shrink-0 font-mono tabular-nums">{short(s.hour)}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                  {ships.length > SHOWN && <Button className="mt-2" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${ships.length}`}</Button>}
                  <Note>aUEC an hour with the same goods between these two places, each with its own hold, drive and box sizes, where it can load.</Note>
                </Panel> : <p className="m-0 text-sm text-muted">No ship can load at both places.</p>)}
            {tab === "buyers" && (buyers.length > 0 ? <Panel title="If they will not take it">
                  <ul className="m-0 list-none p-0">
                    {buyers.map((b) => (
                      <li key={b.spot.id} className="flex items-baseline justify-between gap-3 border-b border-line-soft py-1.5 text-sm last:border-0">
                        <span className="min-w-0"><span className="block truncate">{b.spot.name} <span className="text-xs text-muted">{b.spot.sys}</span></span>
                          <span className="block text-xs text-muted">{b.dist !== undefined && b.dist > 0 ? `${fmtDist(b.dist)} on from ${to} · ` : ""}{b.units < r.units ? `takes ${num(b.units)} of ${num(r.units)} SCU` : b.unsure ? "demand not reported" : "takes all of it"}</span></span>
                        <span className={`shrink-0 font-mono tabular-nums ${b.profit < 0 ? "text-critical-ink" : ""}`} title="Profit of the run sold there, whatever is left over counted as lost">{signed(b.profit)}</span>
                      </li>
                    ))}
                  </ul>
                  <Note>Profit if the load is sold there instead; what a place does not take counts as lost.</Note>
                </Panel> : <p className="m-0 text-sm text-muted">No other place on the map is reported to buy this load.</p>)}
            </TabPanel>
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
