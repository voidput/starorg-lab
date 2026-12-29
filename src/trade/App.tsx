// Trade routes (trade.html): what to buy where and sell where, with no contract: the hold, the money, and the
// commodity prices players report to UEX. Every price has the last report and the last month's lowest / mean / highest,
// so a route shows what it pays at worst, on average and at best, not one number.
// Data: public/trade.json (scripts/build_trade.py), ships from public/hauling.json, places and distances from
// public/map.json. Routes, state and the link: ./model.ts; places: ./world.ts.
import { ArrowRight, Link2, RefreshCw, RotateCcw, Target, X } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { anchorOf, indexMap } from "../map/data.ts";
import { loadJson, saveJsonDebounced } from "../shared/persist.ts";
import { Alert } from "../ui/Alert.tsx";
import { ActionButton, AppBar } from "../ui/AppBar.tsx";
import { Button } from "../ui/Button.tsx";
import { Card, Note } from "../ui/Card.tsx";
import { Checkbox } from "../ui/Checkbox.tsx";
import { bestMods, fitted, modsOf, modsText, onlySize, padOf, parseMods, type CargoData, type Ship as CargoShip } from "../cargo/model.ts";
import { Combobox, type ComboOption } from "../ui/Combobox.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { NumberField } from "../ui/NumberField.tsx";
import { PageShell } from "../ui/PageShell.tsx";
import { SectionHeading } from "../ui/SectionHeading.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { Select } from "../ui/Select.tsx";
import { Tag } from "../ui/Tag.tsx";
import { TooltipProvider } from "../ui/Tooltip.tsx";
import {
  age, auec, PAD_RANKS, BASES, BASIS_LABEL, board, DEFAULT, demandOf, ANY_STOPS, MAX_AVOID, MAX_BUFFER, MAX_LEG_MIN, DEFAULT_JUMP_RISK, MAX_JUMP_RISK, riskOf, RISK_LABEL, THIN_TRUST, HOP_TRUST, TIME_POWER, type Risk, type Lead, driveOf, fmtDist, fmtHops, fmtTime, fromUex, MAX_SECS, perHour, type Pace, loops, LS_KEY, MAX_STOPS, MIN_STOPS, MAX_BUDGET, MAX_ROUTES, MAX_SCU, num, parseMarket, parseState, routes, STALE_DAYS, stockOf, toQuery,
  type Basis, type Cap, type Market, type Need, type Offer, type Route, type Sort, type Spot, type TradeState, type World,
} from "./model.ts";
import { worldOf } from "./world.ts";

const UEX_LIVE = "https://api.uexcorp.space/2.0/commodities_prices_all";
const th = "px-2 py-1.5 text-left text-xs font-medium text-muted";
const td = "px-2 py-1.5 font-mono text-[13px] tabular-nums whitespace-nowrap";
const tdText = "px-2 py-1.5 text-[13px]";
const ANY = "any";
const CAP_TEXT: Record<Cap, string> = { hold: "", stock: "stock", demand: "demand", budget: "money" };
const CAP_TITLE: Record<Cap, string> = {
  hold: "", stock: "Less than the hold: the seller had no more when last reported", demand: "Less than the hold: the buyer took no more when last reported", budget: "Less than the hold: the money buys no more",
};
const BASIS_TIP: Record<Basis, string> = {
  low: "Pay the month's highest price, get its lowest: what the run pays when the terminals are against you",
  mean: "The month's mean price at both ends", high: "Pay the month's lowest price, get its highest", last: "The price of the last report at both ends",
};
/** the profit columns of the routes table; "last" only when it is the price chosen */
const COLS: Basis[] = ["low", "mean", "high", "last"];
const COL_LABEL: Record<Basis, string> = { low: "worst", mean: "mean", high: "best", last: "last" };
const SORT_LABEL: Record<Sort, string> = { score: "Best overall", hour: "Profit per hour", profit: "Profit", gm: "Profit per Gm", margin: "Profit per aUEC spent" };
const SCORE_TIP = "Profit first, then jumps, then distance and stops: worst-price profit × return on investment, cut per jump to another system, a little per extra quantum hop and for thin prices; time is a tie-break";

/** `cargo` and `need` are the ship's as delivered; `raw` has its modules, `most` its hold with the largest of each bay */
interface Ship { id: string; name: string; cargo: number; need: Need; raw: CargoShip; most: number }
/** what a ship asks of a place: the smallest pad that holds its bounding box, and for a ship whose every grid takes
 *  one box size (the Hull C) a loading dock and that box size */
function needOf(s: CargoShip, pads: CargoData["pads"]): Need {
  const pad = padOf(s, pads), one = onlySize(s);
  const rank = pad === undefined ? 0 : pad === null ? Infinity : Math.max(0, PAD_RANKS.indexOf(pad.n as (typeof PAD_RANKS)[number]));
  return { dock: one !== 0, pad: rank, box: one };
}
const needText = (n: Need) => (n.dock ? `loading docks only, ${n.box} SCU boxes only` : n.pad === Infinity ? "no hangar or pad size holds it" : n.pad <= 1 ? "any hangar or pad" : `a ${PAD_RANKS[n.pad]} hangar or pad, or larger`);
interface Loaded { market: Market; ships: Ship[]; world: World; mapBuild: string; pads: CargoData["pads"]; drive?: { n: string; v: number[] }; loading?: CargoData["loading"]; spots: { id: string; name: string; sys: string }[] }

const dayText = (day: string, now: Date) => {
  const a = age(day, now);
  return a === undefined ? "—" : a === 0 ? "today" : a === 1 ? "1 day" : `${a} days`;
};
/** the older of a route's two reports */
const older = (r: Route) => [r.buy.day, r.sell.day].filter(Boolean).sort()[0] ?? "";
const hourText = (profit: number, secs: number | undefined) => { const h = perHour(profit, secs); return h === undefined ? "—" : `${h < 0 ? "−" : ""}${num(Math.round(Math.abs(h) / 1000) * 1000)}`; };
const RISK_TIP = "Low: the month's worst prices still pay three quarters of the mean profit. High: under 40 %, or a loss. A jump to another system, one price all month, or a report over a month old is never low.";
const RISK_TONE: Record<Risk, "nominal" | "warning" | "critical"> = { low: "nominal", medium: "warning", high: "critical" };
function RiskTag({ x }: { x: { low: number; mean: number; jumps?: number; thin?: boolean } }) {
  const risk = riskOf(x);
  const why = [x.low <= 0 ? "loses at the month's worst prices" : `the worst prices pay ${Math.round((x.low / Math.max(x.mean, 1)) * 100)} % of the mean`,
    x.jumps ? `${x.jumps} jump${x.jumps === 1 ? "" : "s"} to another system` : "", x.thin ? "thin prices: one price all month, or an old report" : ""].filter(Boolean).join("; ");
  return <><Tag tone={RISK_TONE[risk]} title={why}>{RISK_LABEL[risk]}</Tag>{x.thin && <Tag className="ml-1" title="One price reported all month at both ends (a single report or a steady price: the data cannot tell), or a report over a month old. The score is cut by a fifth.">thin</Tag>}</>;
}
function LeadText({ lead }: { lead: Lead | undefined }) {
  if (!lead) return <span title="The map has no position for one of the two places">—</span>;
  return <>{lead.secs > 0 ? fmtTime(lead.secs) : "here"}{lead.secs > 0 && <span className="block text-xs text-muted">{fmtDist(lead.dist)}{lead.jumps ? ` · ${fmtHops(lead.hops, lead.jumps)}` : ""}</span>}</>;
}
/** the commodities of a mixed load after the first, one a line */
function Parts({ r }: { r: Route }) {
  if (!r.parts) return null;
  return <span className="block text-xs text-muted">{r.parts.map((p, i) => <span key={p.commodity} className="block whitespace-nowrap" title={`${p.commodity}: buy ${num(p.cost / p.units)}, sell ${num((p.cost + p.profit) / p.units)} aUEC a SCU`}>{i ? "+ " : ""}{num(p.units)} {p.commodity}</span>)}</span>;
}
const signed = (v: number) => `${v < 0 ? "−" : ""}${num(Math.abs(v))}`;

function Clearable({ label, value, onClear, children }: { label: string; value: string; onClear: () => void; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1">
      <div className="min-w-0 flex-1">{children}</div>
      {value && <Button size="icon" variant="ghost" aria-label={`Clear ${label}`} title={`Any ${label}`} onClick={onClear} icon={<X aria-hidden className="h-3.5 w-3.5" />} />}
    </div>
  );
}

function PriceTable({ rows, side, world, now }: { rows: Offer[]; side: "buy" | "sell"; world: World; now: Date }) {
  if (!rows.length) return <p className="m-0 text-sm text-muted">{side === "buy" ? "No terminal reported as selling it." : "No terminal reported as buying it."}</p>;
  return (
    <div className="max-h-[22rem] overflow-auto">
      <table className="w-full border-collapse">
        <thead className="sticky top-0 bg-card">
          <tr className="border-b border-line">
            <th scope="col" className={th}>{side === "buy" ? "Buy at" : "Sell at"}</th><th scope="col" className={th}>System</th>
            <th scope="col" className={`${th} text-right`}>Lowest</th><th scope="col" className={`${th} text-right`}>Mean</th><th scope="col" className={`${th} text-right`}>Highest</th>
            <th scope="col" className={`${th} text-right`}>Last report</th>
            <th scope="col" className={`${th} text-right`} title={side === "buy" ? "SCU on offer: last report, else the month's mean" : "SCU the terminal took: last report, else the month's mean"}>{side === "buy" ? "Stock" : "Demand"}</th>
            <th scope="col" className={`${th} text-right`} title="The largest box the terminal trades it in">Box</th><th scope="col" className={`${th} text-right`}>Reported</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((o) => {
            const s = world.spot(o.t), p = o[side], amount = side === "buy" ? stockOf(o) : demandOf(o), a = age(o.day, now);
            return (
              <tr key={o.t} className="border-b border-line/50">
                <td className={tdText}>{s?.name ?? o.term}{!s && <Tag className="ml-1.5" title="The map does not place this terminal">no place</Tag>}</td>
                <td className={`${tdText} text-muted`}>{s?.sys ?? "—"}</td>
                <td className={`${td} text-right`}>{num(p[1])}</td><td className={`${td} text-right`}>{num(p[2])}</td><td className={`${td} text-right`}>{num(p[3])}</td>
                <td className={`${td} text-right`}>{num(p[0])}</td>
                <td className={`${td} text-right`}>{amount ? num(amount) : "—"}</td>
                <td className={`${td} text-right`}>{o.box ? `${o.box} SCU` : "—"}</td>
                <td className={`${td} text-right ${a !== undefined && a > STALE_DAYS ? "text-warning-ink" : ""}`}>{dayText(o.day, now)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function App() {
  const [st, setSt] = useState<TradeState>(() => parseState(location.search, loadJson(LS_KEY)));
  const set = useCallback((p: Partial<TradeState>) => setSt((s) => ({ ...s, ...p })), []);
  const [got, setGot] = useState<Loaded | null>(null);
  // a link that names a ship and no hold means the ship's hold (with its modules), known once the ships are loaded
  const shipHold = useRef((() => { const q = new URLSearchParams(location.search); return q.has("ship") && !q.has("scu"); })());
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [live, setLive] = useState<{ state: "idle" | "asking" | "failed"; why?: string }>({ state: "idle" });
  const asking = useRef<AbortController | null>(null);
  const now = useMemo(() => new Date(), [got]);

  // the prices, the ships (for the hold) and the map (where terminals are, how far apart)
  useEffect(() => {
    const ctl = new AbortController();
    const get = (file: string) => fetch(`${import.meta.env.BASE_URL}${file}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${file}: HTTP ${r.status}`))));
    Promise.all([get("trade.json"), get("cargo.json"), get("map.json")])
      .then(([t, c, m]: [unknown, CargoData | null, unknown]) => {
        const ships: Ship[] = (Array.isArray(c?.ships) ? c.ships : []).filter((s) => s && typeof s.id === "string" && typeof s.name === "string" && Array.isArray(s.grids) && (s.scu > 0 || fitted(s, bestMods(s)).scu > 0))
          .map((s) => ({ id: s.id, name: s.name, cargo: s.scu, need: needOf(s, c?.pads), raw: s, most: fitted(s, bestMods(s)).scu }));
        const mb = (m as { build?: unknown } | null)?.build;
        const ix = indexMap(m);
        // where a ship can be: every map place with a position, without the rocks and markers
        const SKIP = new Set(["asteroid", "pocket", "star", "belt", "comm", "jump"]);
        const spots = ix.D.locations.filter((l) => !SKIP.has(l.k) && ix.world.has(anchorOf(ix, l.id)?.id ?? "")).map((l) => ({ id: l.id, name: l.n, sys: l.s }));
        setGot({ market: parseMarket(t), ships, world: worldOf(ix), spots, mapBuild: typeof mb === "string" ? mb : "", pads: c?.pads, drive: c?.drive, loading: c?.loading });
      })
      .catch((e: Error) => { if (e.name !== "AbortError") setErr(String(e.message ?? e)); });
    return () => ctl.abort();
  }, []);
  useEffect(() => () => asking.current?.abort(), []);

  const saved = JSON.stringify(st);
  useEffect(() => {
    const s = JSON.parse(saved) as TradeState;
    saveJsonDebounced(LS_KEY, s, 200);
    history.replaceState(null, "", `${location.pathname}${toQuery(s)}${location.hash}`);
  }, [saved]);

  const market = got?.market, world = got?.world;
  const places = useMemo(() => {
    if (!market || !world) return [] as Spot[];
    const seen = new Map<string, Spot>();
    for (const o of market.offers) { const s = world.spot(o.t); if (s && !seen.has(s.id)) seen.set(s.id, s); }
    return [...seen.values()].sort((a, b) => a.sys.localeCompare(b.sys) || a.name.localeCompare(b.name, "en", { numeric: true }));
  }, [market, world]);
  const shipNow = got?.ships.find((s) => s.id === st.ship);
  // the ship as it flies: with the modules chosen, which add grids and can change what it asks of a place
  const shipFit = useMemo(() => (shipNow ? fitted(shipNow.raw, parseMods(st.mods)) : undefined), [shipNow, st.mods]);
  const shipNeed = useMemo(() => (shipFit ? needOf(shipFit, got?.pads) : undefined), [shipFit, got]);
  const need = st.fit ? shipNeed : undefined;
  const holdOfShip = shipFit?.scu ?? 0;
  useEffect(() => {
    if (!shipHold.current || !holdOfShip) return;
    shipHold.current = false;
    set({ scu: holdOfShip });
  }, [holdOfShip, set]);
  // how fast a round goes: the ship's drive as delivered, else the one most ships have; the rest are the page's assumptions
  const driveName = shipNow?.raw.qd ? shipNow.raw.qdn ?? "" : got?.drive?.n ?? "";
  const pace: Pace | undefined = useMemo(() => {
    const drive = driveOf(shipNow?.raw.qd) ?? driveOf(got?.drive?.v);
    return drive ? { drive, tunnel: st.tunnel, stop: st.stop, handling: got?.loading, jumpRisk: st.jump, today: now.toISOString().slice(0, 10) } : undefined;
  }, [shipNow, got, st.tunnel, st.stop, st.jump, now]);
  // the round trips are the slow part (every length takes a second or two): they follow the fields, a moment behind
  const lazy = useDeferredValue(st), lazyKey = JSON.stringify(lazy);
  const list = useMemo(() => (market && world ? routes(market, world, { ...st, need, pace }) : []), [market, world, saved, need, pace]);
  const round = useMemo(() => (market && world ? loops(market, world, { ...lazy, sort: lazy.lsort, need, pace }, lazy.stops) : []), [market, world, lazyKey, need, pace]);
  const wider = useMemo(() => (market && world && need ? routes(market, world, { ...st, pace }).length : 0), [market, world, saved, need, pace]);
  const prices = useMemo(() => (market && st.commodity ? board(market, st.commodity) : null), [market, st.commodity]);

  const askUex = () => {
    if (!market || live.state === "asking") return;
    asking.current?.abort();
    const ctl = new AbortController();
    asking.current = ctl;
    setLive({ state: "asking" });
    fetch(UEX_LIVE, { signal: ctl.signal, headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`UEX answered HTTP ${r.status}`))))
      .then((j: { status?: unknown; data?: unknown } | null) => {
        // UEX answers HTTP 200 on errors too
        if (!j || j.status !== "ok") throw new Error("UEX answered with an error");
        const next = fromUex(j.data, market, new Date().toISOString());
        setGot((g) => (g ? { ...g, market: next } : g));
        setLive({ state: "idle" });
      })
      .catch((e: Error) => { if (e.name !== "AbortError") setLive({ state: "failed", why: String(e.message ?? e) }); });
  };
  const copyLink = () => {
    navigator.clipboard?.writeText(location.href).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1600); }).catch(() => window.prompt("Copy this link", location.href));
  };

  const best = list[0];
  const summary = best ? <span className="text-fg/85">{best.commodity}: {auec(best.profit)}{copied && <span className="sr-only"> · link copied</span>}</span> : undefined;
  const appBar = (
    <AppBar page="trade" title="Trade routes" summary={summary}
      actions={<>
        <ActionButton icon={<Link2 aria-hidden className="h-3.5 w-3.5" />} label="Copy link" hint="Copy a link to this ship, money and route filter" onClick={copyLink} confirm={copied ? "Link copied" : undefined} />
        <ActionButton icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} label="Reset" hint="Any commodity, any place, the mean price" onClick={() => setSt(DEFAULT)} />
      </>} />
  );
  const banner = err ? <Alert tone="critical" title="Failed to load">{err}</Alert> : undefined;
  if (!got || !market || !world) {
    return (
      <TooltipProvider>
        {appBar}
        <PageShell banner={banner}>{!err && <Card><p className="m-0 text-sm text-muted">Loading prices…</p></Card>}</PageShell>
      </TooltipProvider>
    );
  }

  const ship = got.ships.find((s) => s.id === st.ship);
  const shipOpts: ComboOption[] = got.ships.map((s) => ({ value: s.id, label: `${s.name} · ${num(s.cargo)} SCU${s.most > s.cargo ? `, ${num(s.most)} with modules` : ""}` }));
  const placeOpts: ComboOption[] = places.map((p) => ({ value: p.id, label: p.name, group: p.sys }));
  const spotOpts: ComboOption[] = got.spots.map((p) => ({ value: p.id, label: p.name, group: p.sys }));
  const startName = got.spots.find((p) => p.id === st.start)?.name ?? st.start;
  const comOpts: ComboOption[] = [...market.commodities].sort((a, b) => a.localeCompare(b)).map((c) => ({ value: c, label: c }));
  const systems = [...new Set(places.map((p) => p.sys))];
  const placeName = (id: string) => places.find((p) => p.id === id)?.name ?? id;
  const unknownCommodity = st.commodity && !market.commodities.some((c) => c.toLowerCase() === st.commodity.toLowerCase());
  const priced = market.live ?? market.fetched;
  const pricedAge = age(priced.slice(0, 10), now);

  const rail = (
    <div className="flex flex-col gap-4">
      <div>
        <SectionHeading>Ship and money</SectionHeading>
        <div className="flex flex-col gap-2">
          <Clearable label="ship" value={st.ship} onClear={() => set({ ship: "" })}>
            <Combobox aria-label="Ship" options={shipOpts} value={ship ? st.ship : ""} onValueChange={(id) => { const s = got.ships.find((x) => x.id === id); if (s) set({ ship: id, mods: s.cargo ? "" : modsText(bestMods(s.raw)), scu: s.cargo || s.most }); }} placeholder="Pick a ship for its hold…" />
          </Clearable>
          <label className="flex items-center justify-between gap-2 text-sm" htmlFor="trade-scu"><span>Hold <span className="text-muted">SCU</span></span>
            <NumberField id="trade-scu" min={1} max={MAX_SCU} value={st.scu} onValueChange={(n) => set({ scu: n ?? DEFAULT.scu, ship: n === shipFit?.scu ? st.ship : "" })} className="w-32" />
          </label>
          <label className="flex items-center justify-between gap-2 text-sm" htmlFor="trade-budget"><span>Money <span className="text-muted">aUEC</span></span>
            <NumberField id="trade-budget" min={0} max={MAX_BUDGET} step={10000} value={st.budget || null} placeholder="no limit" onValueChange={(n) => set({ budget: n ?? 0 })} className="w-32" />
          </label>
          <label className="flex items-center justify-between gap-2 text-sm" htmlFor="trade-min" title="Leave out routes, and round trips with a leg, that pay less than this at the chosen price"><span>Least profit <span className="text-muted">aUEC per leg</span></span>
            <NumberField id="trade-min" min={0} max={MAX_BUDGET} step={10000} value={st.min || null} placeholder="any" onValueChange={(n) => set({ min: n ?? 0 })} className="w-32" />
          </label>
          <label className="flex items-center justify-between gap-2 text-sm" htmlFor="trade-minworst" title="Leave out routes, and round trips with a leg, that pay less than this at the month's worst prices: buying at the highest, selling at the lowest."><span>Least worst profit <span className="text-muted">aUEC per leg</span></span>
            <NumberField id="trade-minworst" min={0} max={MAX_BUDGET} step={10000} value={st.minLow || null} placeholder="any" onValueChange={(n) => set({ minLow: n ?? 0 })} className="w-32" />
          </label>
        </div>
        <Checkbox className="mt-2" label={<span className="text-sm">Mix commodities to fill the hold</span>} checked={st.mix} onCheckedChange={(mix) => set({ mix })}
          help="Where a commodity runs short (its stock, or what the buyer takes), the rest of the hold is filled with the other commodities going between the same two places, best-paying first, however little they pay. Off with a commodity picked." />
        {st.ship && !ship && <Note><b>{st.ship}</b> is not in the Lab's ship list; the hold is as typed.</Note>}
        {ship && <Checkbox className="mt-2" label={<span className="text-sm">Only where the {ship.name.replace(/^\S+ /, "")} can load</span>} checked={st.fit} onCheckedChange={(fit) => set({ fit })} />}
        {ship && Array.isArray(ship.raw.mods) && ship.raw.mods.length > 0 && (
          <fieldset className="m-0 mt-2 border-0 p-0">
            <legend className="p-0 text-sm text-muted">Modules</legend>
            {ship.raw.mods.map((m, mi) => {
              const on = modsOf(ship.raw, parseMods(st.mods));
              // one module a bay: a new one takes the place of the bay's other
              const next = modsOf(ship.raw, on.includes(mi) ? on.filter((k) => k !== mi) : [mi, ...on.filter((k) => ship.raw.mods![k].p !== m.p)]);
              return <Checkbox key={mi} className="mt-1" label={<span className="text-sm">{m.n} module <span className="text-muted">+{num(m.scu)} SCU</span></span>}
                checked={on.includes(mi)} onCheckedChange={() => set({ mods: modsText(next), scu: fitted(ship.raw, next).scu || DEFAULT.scu, ship: fitted(ship.raw, next).scu ? st.ship : "" })} />;
            })}
          </fieldset>
        )}
        {ship && shipNeed && <Note>{ship.name}: {needText(shipNeed)}{shipNeed.dock ? "" : ", as the star map lists them"}.</Note>}
      </div>
      <div>
        <SectionHeading>Route</SectionHeading>
        <div className="flex flex-col gap-2">
          <Clearable label="commodity" value={st.commodity} onClear={() => set({ commodity: "" })}>
            <Combobox aria-label="Commodity" options={comOpts} value={unknownCommodity ? "" : market.commodities.find((c) => c.toLowerCase() === st.commodity.toLowerCase()) ?? ""} onValueChange={(c) => set({ commodity: c })} placeholder="Any commodity" />
          </Clearable>
          <Clearable label="start" value={st.from} onClear={() => set({ from: "" })}>
            <Combobox aria-label="Buy at" options={placeOpts} value={st.from} onValueChange={(id) => set({ from: id })} placeholder="Buy anywhere" />
          </Clearable>
          <Clearable label="destination" value={st.to} onClear={() => set({ to: "" })}>
            <Combobox aria-label="Sell at" options={placeOpts} value={st.to} onValueChange={(id) => set({ to: id })} placeholder="Sell anywhere" />
          </Clearable>
          <Clearable label="starting place" value={st.start} onClear={() => set({ start: "" })}>
            <Combobox aria-label="Where you are now" options={spotOpts} value={st.start} onValueChange={(id) => set({ start: id })} placeholder="Where you are now (optional)" />
          </Clearable>
          {st.avoid.length < MAX_AVOID && <Combobox aria-label="Avoid a place" options={placeOpts.filter((o) => !st.avoid.includes(o.value))} value="" onValueChange={(id) => { if (id) set({ avoid: [...st.avoid, id] }); }} placeholder="Avoid a place…" />}
          {st.avoid.length > 0 && (
            <ul className="m-0 flex list-none flex-wrap gap-1 p-0" aria-label="Places avoided">
              {st.avoid.map((id) => (
                <li key={id}><Button size="xs" variant="secondary" title="Stop avoiding this place" aria-label={`Stop avoiding ${placeName(id)}`} onClick={() => set({ avoid: st.avoid.filter((x) => x !== id) })}
                  icon={<X aria-hidden className="h-3 w-3" />}>{placeName(id)}</Button></li>
              ))}
            </ul>
          )}
          <Checkbox label={<span className="text-sm">Stations only</span>} checked={st.hubs} onCheckedChange={(hubs) => set({ hubs })}
            help="Only places where the star map lists a hangar or a loading dock: stations, gateways and cities. Leaves out outposts with open landing pads, where cargo is loaded by hand or with a small freight elevator." />
          <Select aria-label="Star system" value={st.sys || ANY} onValueChange={(v) => set({ sys: v === ANY ? "" : v })}
            options={[{ value: ANY, label: "Any system, jumps too" }, ...systems.map((s) => ({ value: s, label: `Inside ${s}` }))]} />
        </div>
        {unknownCommodity && <Note><b>{st.commodity}</b> has no price reported; routes of every commodity are shown.</Note>}
      </div>
      <div>
        <SectionHeading>Price of the month</SectionHeading>
        <SegmentedControl aria-label="Price of the month" fullWidth size="xs" value={st.basis} onValueChange={(basis) => set({ basis })}
          options={BASES.map((b) => ({ value: b, label: BASIS_LABEL[b], tip: BASIS_TIP[b] }))} />
        <Note>{BASIS_TIP[st.basis]}. The table shows worst and best beside it.</Note>
      </div>
      <div>
        <SectionHeading>Round time</SectionHeading>
        <div className="flex flex-col gap-2">
          <label className="flex items-center justify-between gap-2 text-sm" htmlFor="trade-stop" title="Landing or docking, the terminal, take-off and leaving the atmosphere, at each place. Not in the game files."><span>Each stop <span className="text-muted">s</span></span>
            <NumberField id="trade-stop" min={0} max={MAX_SECS} step={30} value={st.stop} onValueChange={(n) => set({ stop: n ?? DEFAULT.stop })} className="w-32" />
          </label>
          <label className="flex items-center justify-between gap-2 text-sm" htmlFor="trade-leg" title="Leave out routes, and round trips with a leg, whose quantum flight one way takes longer"><span>Longest flight <span className="text-muted">min per leg</span></span>
            <NumberField id="trade-leg" min={0} max={MAX_LEG_MIN} value={st.legMax || null} placeholder="any" onValueChange={(n) => set({ legMax: n ?? 0 })} className="w-32" />
          </label>
          <label className="flex items-center justify-between gap-2 text-sm" htmlFor="trade-tunnel" title="Through a jump point: opening, pull-in and the tunnel. Not in the game files."><span>Each jump <span className="text-muted">s</span></span>
            <NumberField id="trade-tunnel" min={0} max={MAX_SECS} step={30} value={st.tunnel} onValueChange={(n) => set({ tunnel: n ?? DEFAULT.tunnel })} className="w-32" />
          </label>
        </div>
        <Note>{pace ? <>Quantum drive: <b>{driveName}</b>{ship?.raw.qd ? ", as the ship is delivered" : ", the one most ships are delivered with"}. Stop and jump times are estimates; set your own.</> : "No quantum drive data: round times are not worked out."}</Note>
      </div>
      <div>
        <SectionHeading>Risk</SectionHeading>
        <label className="mb-2 flex items-center justify-between gap-2 text-sm" htmlFor="trade-buffer" title="Count on this much less stock and demand than reported: someone may get there first. 20 = plan with four fifths of it."><span>Stock buffer <span className="text-muted">%</span></span>
          <NumberField id="trade-buffer" min={0} max={MAX_BUFFER} step={5} value={st.buffer || null} placeholder="none" onValueChange={(n) => set({ buffer: n ?? 0 })} className="w-32" />
        </label>
        <label className="flex items-center justify-between gap-2 text-sm" htmlFor="trade-jump" title="Taken off a route's Best overall score for every jump to another system. A chosen setting, not game data: it does not know which system is more dangerous."><span>Jump risk <span className="text-muted">% a jump</span></span>
          <NumberField id="trade-jump" min={0} max={MAX_JUMP_RISK} step={5} value={st.jump} onValueChange={(n) => set({ jump: n ?? DEFAULT_JUMP_RISK })} className="w-32" />
        </label>
        <div className="mt-3 flex items-center justify-between gap-2 text-sm"><span id="trade-sort" title={SCORE_TIP}>Best by</span>
          <Select aria-labelledby="trade-sort" size="sm" value={st.sort} onValueChange={(v) => set({ sort: v as Sort })} className="w-48"
            options={(Object.keys(SORT_LABEL) as Sort[]).map((s) => ({ value: s, label: SORT_LABEL[s] }))} />
        </div>
      </div>
    </div>
  );

  const filterText = [st.commodity && !unknownCommodity ? st.commodity : "", st.from ? `from ${placeName(st.from)}` : "", st.to ? `to ${placeName(st.to)}` : "", st.sys ? `inside ${st.sys}` : ""].filter(Boolean).join(", ");
  return (
    <TooltipProvider>
      {appBar}
      <PageShell banner={banner} rail={rail} railTitle="Ship & route">
        <div className="flex min-w-0 flex-col gap-4">
          <Card id="s-routes" title="Routes"
            description={`${list.length === MAX_ROUTES ? `The best ${MAX_ROUTES}` : list.length} route${list.length === 1 ? "" : "s"} for ${num(st.scu)} SCU${st.budget ? ` and ${auec(st.budget)}` : ""}${filterText ? `: ${filterText}` : ""}${need && ship ? `, where the ${ship.name} can load` : ""}. ${st.sort === "score" ? "Best overall first (ranked on the month's worst prices)" : `Best ${SORT_LABEL[st.sort].toLowerCase()} at the ${BASIS_LABEL[st.basis].toLowerCase()} price first`}; profit of the same load at the month's worst, mean and best prices.`}>
            {list.length ? (
              <div className="max-h-[70vh] overflow-auto">
                <table className="w-full border-collapse">
                  <thead className="sticky top-0 z-10 bg-card">
                    <tr className="border-b border-line">
                      <th scope="col" className={th}>Commodity</th><th scope="col" className={th}>Buy at</th><th scope="col" className={th}>Sell at</th>
                      <th scope="col" className={`${th} text-right`}>SCU</th>
                      <th scope="col" className={th} title={RISK_TIP}>Risk</th>
                      <th scope="col" className={`${th} text-right`} title={`Profit at the ${BASIS_LABEL[st.basis].toLowerCase()} price for every hour of rounds`} aria-sort={st.sort === "hour" ? "descending" : undefined}>Per hour</th>
                      <th scope="col" className={`${th} text-right`} title="Load, fly out, unload, fly back empty, with a stop at each end" aria-sort={st.sort === "score" ? "descending" : undefined}>Round</th>
                      <th scope="col" className={`${th} text-right`} title={`Profit at the ${BASIS_LABEL[st.basis].toLowerCase()} price per aUEC invested`}>Return</th>
                      {st.start && <th scope="col" className={`${th} text-right`} title={`The one flight from ${startName} to the buy place`}>To start</th>}
                      <th scope="col" className={`${th} text-right`} title={`What the load costs to buy at the ${BASIS_LABEL[st.basis].toLowerCase()} price`}>Investment</th>
                      {COLS.filter((c) => c !== "last" || st.basis === "last").map((c) => (
                        <th key={c} scope="col" className={`${th} text-right ${c === st.basis ? "text-fg" : ""}`} title={BASIS_TIP[c]} aria-sort={c === st.basis && st.sort === "profit" ? "descending" : undefined}>Profit {COL_LABEL[c]}</th>
                      ))}
                      <th scope="col" className={`${th} text-right`} title="One way: the straight line, the quantum hops and the jump points">Distance</th>
                      <th scope="col" className={`${th} text-right`} title="The older of the two price reports">Reported</th>
                      <th scope="col" className={th}><span className="sr-only">Show only this route</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((r) => {
                      const day = older(r), a = age(day, now), box = Math.min(r.buy.box || 32, r.sell.box || 32);
                      const only = st.commodity.toLowerCase() === r.commodity.toLowerCase() && !!r.at && st.from === r.at.id && !!r.to && st.to === r.to.id;
                      return (
                        <tr key={`${r.buy.c}:${r.buy.t}:${r.sell.t}`} className="border-b border-line/50">
                          <td className={`${tdText} whitespace-nowrap`}>{r.parts ? <b className="font-medium">Mixed load</b> : r.commodity}<Parts r={r} />{box < 32 && <Tag className="ml-1.5" title={`A terminal of this route trades it in boxes of at most ${box} SCU`}>≤ {box} SCU</Tag>}
                            <span className="block font-mono text-xs tabular-nums sm:hidden"><b className={r.profit < 0 ? "text-critical-ink" : "text-fg"}>{signed(r.profit)}</b><span className="text-muted"> · {signed(r.low)} – {signed(r.high)}</span></span></td>
                          <td className={`${tdText} whitespace-nowrap`}>{r.at?.name ?? r.buy.term}<span className="block font-mono text-xs text-muted tabular-nums">{num(r.cost / r.units)}</span></td>
                          <td className={`${tdText} whitespace-nowrap`}>{r.to?.name ?? r.sell.term}{r.at && r.to && r.at.sys !== r.to.sys && <span className="text-muted"> · {r.to.sys}</span>}
                            <span className="block font-mono text-xs text-muted tabular-nums">{num((r.cost + r.profit) / r.units)}</span></td>
                          <td className={`${td} text-right`}>{num(r.units)}{r.cap !== "hold" && <Tag tone="warning" className="ml-1.5" title={CAP_TITLE[r.cap]}>{CAP_TEXT[r.cap]}</Tag>}</td>
                          <td className={`${tdText} whitespace-nowrap`}><RiskTag x={r} /></td>
                          <td className={`${td} text-right ${st.sort === "hour" ? "font-semibold text-fg" : ""}`}>{hourText(r.profit, r.secs)}</td>
                          <td className={`${td} text-right`}>{fmtTime(r.secs)}</td>
                          <td className={`${td} text-right`}>{r.cost > 0 ? `${signed((r.profit / r.cost) * 100)}%` : "—"}</td>
                          {st.start && <td className={`${td} text-right`}><LeadText lead={r.lead} /></td>}
                          <td className={`${td} text-right`}>{num(r.cost)}</td>
                          {COLS.filter((c) => c !== "last" || st.basis === "last").map((c) => {
                            const v = c === "low" ? r.low : c === "mean" ? r.mean : c === "high" ? r.high : r.profit;
                            return <td key={c} className={`${td} text-right ${c === st.basis ? "font-semibold text-fg" : "text-muted"} ${v < 0 ? "!text-critical-ink" : ""}`}
                              title={c === "low" && v < 0 ? "Loses money at the month's worst prices" : undefined}>{signed(v)}</td>;
                          })}
                          <td className={`${td} text-right`}>{fmtDist(r.dist)}{r.hops !== undefined && (r.hops > 1 || !!r.jumps) && <span className="block text-xs text-muted">{fmtHops(r.hops, r.jumps)}</span>}</td>
                          <td className={`${td} text-right ${a !== undefined && a > STALE_DAYS ? "text-warning-ink" : ""}`}>{dayText(day, now)}</td>
                          <td className="px-1 py-1 text-right">
                            {r.at && r.to && !only && <Button size="icon" variant="ghost" aria-label={`Show only ${r.commodity} from ${r.at.name} to ${r.to.name}`} title="Show only this route and its prices"
                              onClick={() => set({ commodity: r.commodity, from: r.at!.id, to: r.to!.id })} icon={<Target aria-hidden className="h-3.5 w-3.5" />} />}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState title="No route pays">{filterText ? `Nothing reported pays for ${filterText} at the ${BASIS_LABEL[st.basis].toLowerCase()} price. Clear a filter, or try another price of the month.` : "No price pair pays with this hold and money."}{need && wider > 0 ? ` ${wider} more route${wider === 1 ? "" : "s"} at places or in boxes the ship cannot use.` : ""}</EmptyState>
            )}
            <Note>
              Prices in aUEC per SCU after each place; <b>Investment</b> is what the load costs to buy. <b>Worst</b> pays the month's highest price and gets its lowest; <b>best</b> the other way round. A terminal's price falls as it fills up and
              rises as it empties, so a large load sold in one go often gets less than the last report. The load is the hold, cut to the stock, to what the buyer took and to the money
              (marked). A <b>mixed load</b>: a commodity short of stock (or of a buyer) is filled up with the others going between the same two places, best-paying first, however little they pay; the prices after the places are the load's average, hover a line for each commodity's own.
              Distance is the straight line from the game map; across systems it runs through the gateways. Profit per Gm counts a hop under 1 Gm as 1 Gm.
              {" "}<b>Round</b> is one full turn: auto-load, quantum out (spool-up and travel per hop, a cooldown between hops, the jump time per jump point), unload, quantum back empty, and a stop at each end.
              A planet in the way that forces an extra hop is not counted, nor the auto-loading fee. <b>Per hour</b> is the profit over that time.
              {" "}<b>Best overall</b> counts profit most, then jumps, then distance and stops: worst-price profit × (worst-price profit ÷ investment), cut by {st.jump} % for every jump to another system,
              by {Math.round((1 - HOP_TRUST) * 100)} % for every quantum hop after the first and by {Math.round((1 - THIN_TRUST) * 100)} % for thin prices, ÷ (round hours)^{TIME_POWER}, so time is little more than a tie-break
              (a round ten times as long loses a fifth). A round trip is scored on its whole profit × return ÷ its legs: one more good leg lifts it, a weak one does not.
              A route that loses at the worst prices comes after every one that does not, one with no known distance last.
              {" "}<b>Risk</b> compares the worst-price profit with the mean; a jump or thin prices are never low. <b>Thin</b>: one price all month at both ends (one report or a steady price, the data cannot tell) or a report over a month old.
              The jump cut is a setting, not game data: piracy and how dangerous a system is are not in the data.
              {st.start ? ` To start is the one flight from ${startName} to the buy place: its time is added once and its jumps are cut like the route's.` : ""}
            </Note>
          </Card>

          <Card id="s-loops" title="Round trips"
            description={`The best loops found over ${st.stops === ANY_STOPS ? `${MIN_STOPS} to ${MAX_STOPS}` : st.stops} places${need && ship ? ` where the ${ship.name} can load` : ""}: sell the hold at each place, fill it again with what pays best to the next, and end where you began.${st.start ? ` From ${startName} each trip begins at its place quickest to reach; "Get there" is that one flight, with a load that pays on the way when there is one.` : " Say where you are now (left) to get the way to each trip's first place."}`}
            action={<span className="flex flex-wrap items-center justify-end gap-2 text-sm">
              <Checkbox label={<span className="text-sm">Different good each leg</span>} checked={st.diff} onCheckedChange={(diff) => set({ diff })} />
              <Select aria-label="Round trips: best by" size="sm" className="w-44" value={st.lsort} onValueChange={(v) => set({ lsort: v as Sort })}
                options={(Object.keys(SORT_LABEL) as Sort[]).map((k) => ({ value: k, label: SORT_LABEL[k] }))} />
              <Select aria-label="Places in a round trip" size="sm" className="w-28" value={String(st.stops)} onValueChange={(v) => set({ stops: Number(v) })}
                options={[{ value: String(ANY_STOPS), label: "Any length" }, ...Array.from({ length: MAX_STOPS - MIN_STOPS + 1 }, (_, k) => ({ value: String(MIN_STOPS + k), label: `${MIN_STOPS + k} places` }))]} /></span>}>
            {round.length ? (
              <ol className="m-0 flex max-h-[70vh] list-none flex-col gap-2 overflow-auto p-0">
                {round.map((l, i) => {
                  const shown = COLS.filter((c) => c !== "last" || st.basis === "last");
                  const of = (x: { low: number; mean: number; high: number; profit: number }, c: Basis) => (c === "low" ? x.low : c === "mean" ? x.mean : c === "high" ? x.high : x.profit);
                  const invested = l.legs.reduce((a, r) => a + r.cost, 0);
                  return (
                    <li key={l.legs.map((x) => `${x.buy.t}:${x.buy.c}`).join(">")} className="inset-panel shrink-0 overflow-x-auto p-2">
                      <table className="w-full border-collapse">
                        <thead>
                          <tr className="border-b border-line">
                            <th scope="col" className={th}><span className="mr-2 font-mono text-muted">{i + 1}</span>Buy at</th><th scope="col" className={th}>Sell at</th><th scope="col" className={th}>Commodity</th>
                            <th scope="col" className={`${th} text-right`}>SCU</th>
                            <th scope="col" className={`${th} text-right`} title={`What the leg's load costs to buy at the ${BASIS_LABEL[st.basis].toLowerCase()} price`}>Investment</th>
                            {shown.map((c) => <th key={c} scope="col" className={`${th} text-right ${c === st.basis ? "text-fg" : ""}`} title={BASIS_TIP[c]}>Profit {COL_LABEL[c]}</th>)}
                            <th scope="col" className={`${th} text-right`}>Return</th>
                            <th scope="col" className={`${th} text-right`} title="The leg's quantum flight; the round's total adds loading and a stop at every place">Time</th>
                            <th scope="col" className={`${th} text-right`}>Per hour</th><th scope="col" className={`${th} text-right`}>Distance</th>
                          </tr>
                        </thead>
                        <tbody>
                          {st.start && (
                            <tr className="border-b border-line/50 bg-line-soft/40">
                              <td className={`${tdText} whitespace-nowrap`}><span className="mr-1.5 text-xs text-muted">Get there</span>{startName}{l.approach && <span className="ml-1.5 font-mono text-xs text-muted tabular-nums">{num(l.approach.cost / l.approach.units)}</span>}</td>
                              <td className={`${tdText} whitespace-nowrap`}><ArrowRight aria-hidden className="mr-1.5 inline h-3 w-3 text-muted" />{l.legs[0].at!.name}{l.approach && <span className="ml-1.5 font-mono text-xs text-muted tabular-nums">{num((l.approach.cost + l.approach.profit) / l.approach.units)}</span>}</td>
                              <td className={`${tdText} whitespace-nowrap ${l.approach ? "" : "text-muted"}`} title={l.approach ? "A load that pays on the way there. Not in the round trip's totals." : undefined}>{l.lead && l.lead.secs === 0 ? "you are there" : l.approach ? l.approach.commodity : "empty"}</td>
                              <td className={`${td} text-right`}>{l.approach ? num(l.approach.units) : "—"}</td>
                              <td className={`${td} text-right`}>{l.approach ? num(l.approach.cost) : "—"}</td>
                              {shown.map((c) => <td key={c} className={`${td} text-right text-muted`}>{l.approach ? signed(of(l.approach, c)) : "—"}</td>)}
                              <td className={`${td} text-right`}>{l.approach && l.approach.cost > 0 ? `${signed((l.approach.profit / l.approach.cost) * 100)}%` : "—"}</td>
                              <td className={`${td} text-right text-muted`}>{l.lead ? (l.lead.secs > 0 ? fmtTime(l.lead.secs) : "—") : <span title="The map has no position for one of the two places">unknown</span>}</td><td className={`${td} text-right text-muted`}>—</td>
                              <td className={`${td} text-right`}>{fmtDist(l.lead?.dist)}{l.lead && (l.lead.hops > 1 || !!l.lead.jumps) && <span className="block text-xs text-muted">{fmtHops(l.lead.hops, l.lead.jumps)}</span>}</td>
                            </tr>
                          )}
                          {l.legs.map((r) => (
                            <tr key={`${r.buy.t}:${r.sell.t}`} className="border-b border-line/50">
                              <td className={`${tdText} whitespace-nowrap`}>{r.at!.name}<span className="ml-1.5 font-mono text-xs text-muted tabular-nums">{num(r.cost / r.units)}</span></td>
                              <td className={`${tdText} whitespace-nowrap`}><ArrowRight aria-hidden className="mr-1.5 inline h-3 w-3 text-muted" />{r.to!.name}{r.at!.sys !== r.to!.sys && <span className="text-muted"> · {r.to!.sys}</span>}
                                <span className="ml-1.5 font-mono text-xs text-muted tabular-nums">{num((r.cost + r.profit) / r.units)}</span></td>
                              <td className={`${tdText} whitespace-nowrap`}>{r.parts ? <><b className="font-medium">Mixed load</b><Parts r={r} /></> : r.commodity}</td>
                              <td className={`${td} text-right`}>{num(r.units)}{r.cap !== "hold" && <Tag tone="warning" className="ml-1.5" title={CAP_TITLE[r.cap]}>{CAP_TEXT[r.cap]}</Tag>}</td>
                              <td className={`${td} text-right`}>{num(r.cost)}</td>
                              {shown.map((c) => <td key={c} className={`${td} text-right ${c === st.basis ? "text-fg" : "text-muted"} ${of(r, c) < 0 ? "!text-critical-ink" : ""}`}>{signed(of(r, c))}</td>)}
                              <td className={`${td} text-right`}>{r.cost > 0 ? `${signed((r.profit / r.cost) * 100)}%` : "—"}</td>
                              <td className={`${td} text-right text-muted`}>{fmtTime(r.fly)}</td><td className={`${td} text-right text-muted`}>—</td>
                              <td className={`${td} text-right`}>{fmtDist(r.dist)}{r.hops !== undefined && (r.hops > 1 || !!r.jumps) && <span className="block text-xs text-muted">{fmtHops(r.hops, r.jumps)}</span>}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr>
                            <th scope="row" colSpan={3} className="px-2 py-1.5 text-left text-[13px] font-semibold">Round trip <span className="font-normal text-muted">· {l.legs.length} places · </span><RiskTag x={l} /></th>
                            <td className={`${td} text-right text-muted`}>{num(l.legs.reduce((a, r) => a + r.units, 0))}</td>
                            <td className={`${td} text-right`} title={`All legs bought: ${num(invested)} aUEC. You need the dearest leg's money at once.`}>{num(l.cost)}</td>
                            {shown.map((c) => <td key={c} className={`${td} text-right font-semibold ${c === st.basis ? "text-fg" : "text-fg/80"} ${of(l, c) < 0 ? "!text-critical-ink" : ""}`}>{signed(of(l, c))}</td>)}
                            <td className={`${td} text-right`}>{l.cost > 0 ? `${signed((l.profit / l.cost) * 100)}%` : "—"}</td>
                            <td className={`${td} text-right font-semibold`}>{fmtTime(l.secs)}</td><td className={`${td} text-right font-semibold text-fg`}>{hourText(l.profit, l.secs)}</td>
                            <td className={`${td} text-right`}>{fmtDist(l.dist)}{l.hops !== undefined && <span className="block text-xs text-muted">{fmtHops(l.hops, l.jumps)}</span>}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <EmptyState title="No round trip">{`No loop over ${st.stops === ANY_STOPS ? "any number of" : st.stops} places pays on every leg${filterText ? ` for ${filterText}` : ""}. Try fewer places, or clear a filter.`}</EmptyState>
            )}
            <Note>
              Every leg carries cargo and no place is passed twice. The round trip's <b>investment</b> is its dearest leg: the money you need at once; its return is the whole profit on that. A start (<b>Buy at</b>) is where the loop begins; a destination (<b>Sell at</b>) is a place it must pass. The money is the same
              for every leg: profit made on the way is not spent. From each place only its {7} best legs are tried, so a better loop through a weak leg can be missed.
            </Note>
          </Card>

          {prices && !unknownCommodity && (
            <Card id="s-prices" title={`${market.commodities.find((c) => c.toLowerCase() === st.commodity.toLowerCase()) ?? st.commodity}: prices`}
              description={market.range === "month" ? "Per SCU at every terminal that trades it: the last month's lowest, mean and highest, and the last report." : "Per SCU at every terminal that trades it."}>
              <div className="grid gap-4 xl:grid-cols-2">
                <div className="min-w-0"><h3 className="m-0 mb-1.5 text-sm font-semibold">Where to buy <span className="font-normal text-muted">cheapest mean first</span></h3><PriceTable rows={prices.buys} side="buy" world={world} now={now} /></div>
                <div className="min-w-0"><h3 className="m-0 mb-1.5 text-sm font-semibold">Where to sell <span className="font-normal text-muted">best mean first</span></h3><PriceTable rows={prices.sells} side="sell" world={world} now={now} /></div>
              </div>
            </Card>
          )}

          <Card id="s-source" title="Where the prices come from"
            action={<Button size="sm" variant="secondary" disabled={live.state === "asking"} onClick={askUex} icon={<RefreshCw aria-hidden className={`h-3.5 w-3.5 ${live.state === "asking" ? "animate-spin" : ""}`} />}>
              {live.state === "asking" ? "Asking UEX…" : "Get current prices"}</Button>}>
            <p className="m-0 text-sm">
              Player reports from <a className="underline" href={market.url || "https://uexcorp.space"} target="_blank" rel="noreferrer">UEX Corp</a>, not game files: {market.commodities.length} commodities
              at {new Set(market.offers.map((o) => o.t)).size} terminals. {market.live
                ? <>Current list asked {dayText(market.live.slice(0, 10), now) === "today" ? "just now" : market.live.slice(0, 10)}; the month's lowest and highest are from the Lab's copy of {market.fetched.slice(0, 10)}.</>
                : <>The Lab's copy is of <b>{market.fetched.slice(0, 10)}</b>{pricedAge ? ` (${pricedAge} day${pricedAge === 1 ? "" : "s"} old)` : ""}.</>}
            </p>
            {live.state === "failed" && <Alert tone="warning" className="mt-2" title="UEX did not answer">{live.why} The Lab's copy stays in use.</Alert>}
            <Note>
              <b>Get current prices</b> asks api.uexcorp.space once from your browser, only when you press it, and sends nothing about you or this page's settings. Places and distances: game map
              {got.mapBuild ? ` ${got.mapBuild}` : ""}. A price here is what a player saw, when they saw it; check the terminal before you spend.
            </Note>
          </Card>
        </div>
      </PageShell>
    </TooltipProvider>
  );
}
