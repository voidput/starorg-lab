// The "My ships" tab: the ships a player has, and the best round each could fly now, best ship first (plan.ts). Ships are added by
// hand, from an RSI+ fleet file, or from the list all pages share (../shared/myShips.ts). The list is kept in this browser only and is not in the
// page's link: a link to a route should not say what its sender flies.
import { ArrowRight, ChevronDown, Upload, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { shipPage } from "../shared/shipPage.ts";
import { loadJson, saveJson } from "../shared/persist.ts";
import { Alert } from "../ui/Alert.tsx";
import { Button } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { Combobox, type ComboOption } from "../ui/Combobox.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { Select } from "../ui/Select.tsx";
import { BASIS_TIP, Figures, Pager, rangeText, RiskTag, short } from "./bits.tsx";
import { aboardOf, type Aboard, type Hauler } from "./detail.ts";
import { matchFleet, MAX_FLEET, readFleet, type Owned } from "./fleet.ts";
import { BASIS_LABEL, fmtDist, fmtHops, fmtTime, num, type Ask, type Market, type Route, type Sort, type World } from "./model.ts";
import { byBest, DEFAULT_CIRCLE, MAX_CIRCLE, MIN_CIRCLE, shipBest, type Berth, type Plan } from "./plan.ts";
import { Invest, Load } from "./RouteList.tsx";

const BY = [{ value: "profit", label: "Profit" }, { value: "hour", label: "Per hour" }, { value: "margin", label: "Margin" }, { value: "score", label: "Best overall" }] as const;
/** the most places in a round, kept in this browser like the list itself */
const CIRCLE_KEY = "lab:trade:circle:v1";
const circleOf = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= MIN_CIRCLE && v <= MAX_CIRCLE ? v : DEFAULT_CIRCLE);

/**
 * Every ship's best, worked out one ship at a time with the page free in between: a big hangar takes seconds. The
 * ones done so far are ranked as they come; the last full list stays until the first new one is in.
 */
function useFleetBest(market: Market, world: World, ask: Ask, ships: Hauler[], by: Sort, most: number): { best: Berth[]; left: number } {
  const [got, setGot] = useState<{ best: Berth[]; left: number }>({ best: [], left: ships.length });
  // a ship added or removed leaves the others' results as they are
  const kept = useRef<{ of: unknown[]; by: Map<Hauler, Berth> }>({ of: [], by: new Map() });
  useEffect(() => {
    const of = [market, world, ask, by, most];
    if (of.some((x, i) => x !== kept.current.of[i])) kept.current = { of, by: new Map() };
    const known = kept.current.by, done: Berth[] = [];
    const one = (ship: Hauler) => { let b = known.get(ship); if (!b) known.set(ship, (b = shipBest(market, world, ask, ship, by, most))); return b; };
    let timer = 0;
    const next = () => {
      const until = performance.now() + 60;
      while (done.length < ships.length && performance.now() < until) done.push(one(ships[done.length]));
      setGot({ best: [...done].sort(byBest), left: ships.length - done.length });
      if (done.length < ships.length) timer = window.setTimeout(next, 0);
    };
    // a moment of quiet first: a number being typed must not start the work for every digit
    timer = window.setTimeout(next, ships.every((x) => known.has(x)) ? 0 : 120);
    return () => window.clearTimeout(timer);
  }, [market, world, ask, ships, by, most]);
  return got;
}

const LEG = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-1.5 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_5.5rem_7rem_4.5rem]";
/** the flights of a round, each with its load, investment, margin and profit */
function Legs({ plan, ship, onOpen }: { plan: Plan; ship: Hauler; onOpen: (r: Route, load?: Aboard) => void }) {
  /** all that is bought at a stop, sold at the next one or further on */
  const load = (l: Plan["legs"][number]) => [...(l.route ? [l.route] : []), ...(l.carry ?? [])].reduce((a, r) => ({ cost: a.cost + r.cost, profit: a.profit + r.profit, low: a.low + r.low, high: a.high + r.high }), { cost: 0, profit: 0, low: 0, high: 0 });
  /** a round that carries goods past a stop shares the hold: its legs open with the amounts of the round, not with the best load for the leg alone */
  const shared = plan.legs.some((l) => l.carry);
  const open = (l: Plan["legs"][number], r: Route) => onOpen(r, shared ? { ...aboardOf(r), other: [...(l.route ? [l.route] : []), ...(l.carry ?? [])].reduce((a, x) => a + x.units, l.through ?? 0) - r.units } : undefined);
  return (
    <ol className="m-0 list-none p-0">
      {plan.legs.map((l) => { const own = l.route ?? l.carry?.[0], x = load(l); return (
        <li key={`${l.at.id}>${l.to.id}`} className={`border-t border-line-soft ${LEG}`}>
          {own ? <>
            <button type="button" onClick={() => open(l, own)} title={`Pick the ${ship.name} and open this leg`} className="min-w-0 rounded text-left text-sm hover:text-accent-300 pointer-coarse:min-h-11">
              {l.at.name}<ArrowRight aria-label="to" className="mx-1.5 inline h-3 w-3 text-muted" />{l.to.name}{l.at.sys !== l.to.sys && <span className="text-xs text-muted"> {l.to.sys}</span>}
            </button>
            <div className="flex min-w-0 flex-col gap-1 max-md:col-span-2 max-md:row-start-2">{l.route && <Load r={l.route} />}
              {l.carry?.map((c) => <button key={c.to!.id} type="button" onClick={() => open(l, c)} title={`Buy here, keep aboard and sell at ${c.to!.name}`} className="rounded text-left hover:text-accent-300"><Load r={c} /><span className="block pl-3.5 text-xs text-accent-300">sell at {c.to!.name}</span></button>)}
              {!!l.through && <span className="text-xs text-muted">{num(l.through)} SCU stay aboard from before</span>}</div>
            <div className="font-mono tabular-nums max-md:col-span-2 max-md:row-start-3"><Invest r={x} leg /></div>
            <span className="text-right font-mono text-sm tabular-nums" title="Profit of this leg, and the month's worst to best">{short(x.profit)}<span className={`block text-xs ${x.low < 0 ? "text-critical-ink" : "text-muted"}`}>{rangeText(x)}</span></span>
          </> : <span className="text-sm text-muted md:col-span-4">{l.at.name}<ArrowRight aria-label="to" className="mx-1.5 inline h-3 w-3" />{l.to.name}<span className="ml-2 text-xs">{l.through ? `buy nothing, ${num(l.through)} SCU stay aboard` : "fly empty"}</span></span>}
          <span className={`text-right font-mono text-xs text-muted tabular-nums ${own ? "max-md:hidden" : ""}`} title={`This leg with loading and one stop, ${fmtDist(l.dist)}`}>{fmtTime(l.secs)}</span>
        </li>
      ); })}
    </ol>
  );
}

export function Fleet({ fleet, onFleet, haulers, sent, rows, current, market, world, ask, onOpen }: {
  fleet: string[]; onFleet: (ids: string[]) => void; haulers: Hauler[];
  /** ships of the shared "My ships" list */
  sent: Owned[] | undefined;
  /** ships on a page */
  rows: number;
  /** the ship picked on the bar, offered as the first one to add */
  current: string; market: Market; world: World; ask: Ask; onOpen: (ship: string, r: Route, load?: Aboard) => void;
}) {
  const [by, setBy] = useState<Sort>("profit");
  const mine = useMemo(() => haulers.filter((h) => fleet.includes(h.id)), [haulers, fleet]);
  const [most, setMost] = useState(() => circleOf(loadJson<{ most: number }>(CIRCLE_KEY).most));
  const { best, left } = useFleetBest(market, world, ask, mine, by, most);
  const [page, setPage] = useState(0), pages = Math.ceil(best.length / rows), at = Math.min(page, Math.max(pages - 1, 0));
  // one ship's legs are open at a time, the best one's until another is picked, so the ranking fits the window
  const [open1, setOpen1] = useState<string>();
  const shown = best.slice(at * rows, (at + 1) * rows), openId = open1 !== undefined && (open1 === "" || shown.some((b) => b.ship.id === open1)) ? open1 : shown[0]?.ship.id;
  const [got, setGot] = useState<{ ids: string[]; rest: string[]; from: string } | null>(null);
  const [bad, setBad] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const take = (owned: Owned[], from: string) => {
    const m = matchFleet(owned, haulers.filter((h) => h.scu > 0));
    setBad("");
    // an empty list has nothing to lose; one with ships in it is only changed when the player says so
    if (!fleet.length && m.ids.length) onFleet(m.ids);
    setGot({ ...m, from });
  };
  const seen = useRef<Owned[] | undefined>(undefined);
  useEffect(() => { if (sent && seen.current !== sent) { seen.current = sent; take(sent, "your list"); } });
  const open = (f: File | undefined) => {
    if (!f) return;
    f.text().then((t) => { const owned = readFleet(JSON.parse(t)); if (!owned) throw new Error("no ships"); take(owned, f.name); })
      .catch(() => { setGot(null); setBad(`${f.name} is not a fleet file. In RSI+: My ships, Export fleet, JSON file.`); });
  };
  const fresh = got ? got.ids.filter((id) => !fleet.includes(id)) : [], gone = got ? fleet.filter((id) => !got.ids.includes(id)) : [];
  const options: ComboOption[] = haulers.filter((h) => h.scu > 0 && !fleet.includes(h.id)).map((h) => ({ value: h.id, label: `${h.name} · ${num(h.scu)} SCU` }));
  const add = (id: string) => { if (id) onFleet([...fleet.filter((x) => x !== id), id]); };
  const importButton = <Button onClick={() => file.current?.click()} title="The JSON file RSI+ saves under My ships, Export fleet. HangarXPLOR and FleetView files work too. It is read in this browser and sent nowhere." icon={<Upload aria-hidden className="h-3.5 w-3.5" />}>Import a file</Button>;
  const now = options.find((o) => o.value === current);
  return (
    <Card id="s-fleet" title="My ships" description="The best round each of your ships could fly with the money and filters above, each with its own hold, quantum drive, box sizes and landing pads. Kept in this browser only."
      action={<span className="flex flex-wrap items-center justify-end gap-2">{importButton}{fleet.length > 0 && <Button variant="ghost" onClick={() => { onFleet([]); setGot(null); }}>Clear</Button>}
        {fleet.length < MAX_FLEET && <span className="block w-60 max-w-full"><Combobox aria-label="Add a ship you have" options={options} value="" onValueChange={add} placeholder="Add a ship you have…" /></span>}</span>}>
      <input ref={file} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-label="Fleet file" onChange={(e) => { open(e.target.files?.[0]); e.target.value = ""; }} />
      {bad && <Alert tone="critical" title="Not imported" className="mb-3">{bad}</Alert>}
      {got && <div role="status" className="inset-panel mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 text-sm">
        <span className="min-w-0 flex-1 basis-60">{got.ids.length ? `${got.ids.length} cargo ship${got.ids.length === 1 ? "" : "s"} from ${got.from}` : `No cargo ship in ${got.from}`}{fresh.length === 0 && gone.length === 0 && got.ids.length ? ", all on your list" : fresh.length ? `, ${fresh.length} new` : ""}.
          {got.rest.length > 0 && <details className="text-xs text-muted"><summary className="cursor-pointer">{got.rest.length} left out: no cargo grid, or not in the game yet</summary>{got.rest.join(", ")}</details>}</span>
        {fresh.length > 0 && <Button variant="primary" onClick={() => onFleet([...fleet, ...fresh])}>Add {fresh.length} new</Button>}
        {got.ids.length > 0 && gone.length > 0 && <Button onClick={() => onFleet(got.ids)} title={`Takes ${gone.length} off your list that ${gone.length === 1 ? "is" : "are"} not in it`}>Replace my list</Button>}
        <Button size="icon" variant="ghost" aria-label="Close" onClick={() => setGot(null)} icon={<X aria-hidden className="h-3.5 w-3.5" />} />
      </div>}
      {mine.length === 0 ? (
        <EmptyState title="No ships yet">Add the ships you have, or load them with My ships at the top, to see which one earns most and on which round.<span className="mt-3 flex flex-wrap justify-center gap-2">{now && <Button onClick={() => add(now.value)}>Add {now.label}</Button>}{importButton}</span></EmptyState>
      ) : <>
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm"><span className="text-muted">Best by</span><SegmentedControl aria-label="Rank my ships by" size="xs" value={by} onValueChange={setBy} options={[...BY]} />
          {(by === "hour" || by === "profit") && <Select aria-label="Places in a round" size="sm" className="w-40" value={String(most)} onValueChange={(v) => { const n = circleOf(Number(v)); setMost(n); saveJson(CIRCLE_KEY, { most: n }); }}
            options={Array.from({ length: MAX_CIRCLE - MIN_CIRCLE + 1 }, (_, i) => ({ value: String(MIN_CIRCLE + i), label: i ? `Up to ${MIN_CIRCLE + i} places` : "There and back" }))} />}
          <span className="text-xs text-muted">{by === "profit" ? "Whole rounds, the most profit in one round. Goods may stay aboard past a stop." : by === "hour" ? "Whole rounds, each leg loaded or empty, whichever earns more an hour. Goods may stay aboard past a stop." : "Single runs, flown back empty."} <b className="font-semibold text-fg/85" title={BASIS_TIP[ask.basis]}>{BASIS_LABEL[ask.basis]} prices</b></span>
          <span role="status" className="ml-auto text-xs text-muted">{left > 0 ? `Working out ${left} more…` : ""}</span></div>
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {shown.map(({ ship, plan: p }, i) => (
            <li key={ship.id} className="inset-panel relative p-3">
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 pr-10">
                <span className="text-sm font-semibold"><span className="mr-2 font-mono text-xs font-normal text-muted">{at * rows + i + 1}</span><a href={shipPage(ship.id)} title={`Everything about the ${ship.name}`} className="text-fg no-underline hover:text-accent-300 hover:underline">{ship.name}</a><span className="ml-2 font-mono text-xs font-normal text-muted tabular-nums">{num(ship.scu)} SCU</span></span>
                {p && <><RiskTag x={p} />
                  <Figures x={p} by={by} dist={`${fmtDist(p.dist)} · ${fmtHops(p.hops, p.jumps)}`} /></>}
              </div>
              {p ? <div className="mt-1">
                <button type="button" aria-expanded={ship.id === openId} onClick={() => setOpen1(ship.id === openId ? "" : ship.id)} title={ship.id === openId ? "Hide the legs" : "Show every leg: load, investment, margin, profit"}
                  className="flex w-full min-w-0 items-center gap-2 rounded text-left text-[13px] text-muted hover:text-fg pointer-coarse:min-h-11">
                  <ChevronDown aria-hidden className={`h-3.5 w-3.5 shrink-0 transition-transform ${ship.id === openId ? "" : "-rotate-90"}`} />
                  <span className="min-w-0"><b className="mr-2 font-semibold text-fg/85">{[...new Set(p.legs.map((l) => l.at.sys))].join(", ")}</b>{p.legs.map((l) => `${l.at.name} ${l.route || l.carry || l.through ? "→" : "⇢"} `).join("")}{p.legs[0].at.name}{p.legs.some((l) => l.carry) && <span className="ml-2 text-xs text-accent-300" title="Some goods are not sold at the next stop but further on, where they pay more">carries goods past a stop</span>}{p.legs.some((l) => !l.route && !l.carry && !l.through) && <span className="ml-2 text-xs">(⇢ empty)</span>}</span>
                </button>
                {ship.id === openId && <div className="mt-2">
                  {p.lead && p.lead.secs > 0 && <p className="m-0 border-t border-line-soft py-1.5 text-[13px] text-muted">Get to {p.legs[0].at.name} first: {fmtTime(p.lead.secs)}, not in the round.</p>}
                  <Legs plan={p} ship={ship} onOpen={(r, load) => onOpen(ship.id, r, load)} />
                </div>}
              </div> : <p className="m-0 mt-2 text-sm text-muted">Nothing pays for this ship with these filters.</p>}
              <Button size="icon" variant="ghost" className="absolute top-1.5 right-1.5" aria-label={`Remove the ${ship.name}`} title="Remove from my ships" onClick={() => onFleet(fleet.filter((x) => x !== ship.id))} icon={<X aria-hidden className="h-3.5 w-3.5" />} />
            </li>
          ))}
        </ol>
        <Pager page={at} pages={pages} total={best.length} what="ships" onPage={setPage} />
      </>}
    </Card>
  );
}
