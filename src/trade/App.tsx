// Trade routes (trade.html): what to buy where and sell where, with no contract: the hold, the money, and the
// commodity prices players report to UEX. Every price has the last report and the last month's lowest / mean / highest,
// so a route shows what it pays at worst, on average and at best, not one number.
// Data: public/trade.json (scripts/build_trade.py), ships from public/hauling.json, places and distances from
// public/map.json. Routes, state and the link: ./model.ts; places: ./world.ts.
import { ArrowRight, Link2, RefreshCw, RotateCcw, Target, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { indexMap } from "../map/data.ts";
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
  age, auec, PAD_RANKS, BASES, BASIS_LABEL, board, DEFAULT, demandOf, fmtDist, fromUex, loops, LS_KEY, MAX_STOPS, MIN_STOPS, MAX_BUDGET, MAX_ROUTES, MAX_SCU, num, parseMarket, parseState, routes, STALE_DAYS, stockOf, toQuery,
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
const SORT_LABEL: Record<Sort, string> = { profit: "Profit", gm: "Profit per Gm", margin: "Profit per aUEC spent" };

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
interface Loaded { market: Market; ships: Ship[]; world: World; mapBuild: string; pads: CargoData["pads"] }

const dayText = (day: string, now: Date) => {
  const a = age(day, now);
  return a === undefined ? "—" : a === 0 ? "today" : a === 1 ? "1 day" : `${a} days`;
};
/** the older of a route's two reports */
const older = (r: Route) => [r.buy.day, r.sell.day].filter(Boolean).sort()[0] ?? "";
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
        setGot({ market: parseMarket(t), ships, world: worldOf(indexMap(m)), mapBuild: typeof mb === "string" ? mb : "", pads: c?.pads });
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
  const list = useMemo(() => (market && world ? routes(market, world, { ...st, need }) : []), [market, world, saved, need]);
  const round = useMemo(() => (market && world ? loops(market, world, { ...st, need }, st.stops) : []), [market, world, saved, need]);
  const wider = useMemo(() => (market && world && need ? routes(market, world, st).length : 0), [market, world, saved, need]);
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
        </div>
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
        <div className="mt-3 flex items-center justify-between gap-2 text-sm"><span id="trade-sort">Best by</span>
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
            description={`${list.length === MAX_ROUTES ? `The best ${MAX_ROUTES}` : list.length} route${list.length === 1 ? "" : "s"} for ${num(st.scu)} SCU${st.budget ? ` and ${auec(st.budget)}` : ""}${filterText ? `: ${filterText}` : ""}${need && ship ? `, where the ${ship.name} can load` : ""}. Best ${SORT_LABEL[st.sort].toLowerCase()} at the ${BASIS_LABEL[st.basis].toLowerCase()} price first; profit of the same load at the month's worst, mean and best prices.`}>
            {list.length ? (
              <div className="max-h-[70vh] overflow-auto">
                <table className="w-full border-collapse">
                  <thead className="sticky top-0 z-10 bg-card">
                    <tr className="border-b border-line">
                      <th scope="col" className={th}>Commodity</th><th scope="col" className={th}>Buy at</th><th scope="col" className={th}>Sell at</th>
                      <th scope="col" className={`${th} text-right`}>SCU</th>
                      <th scope="col" className={`${th} text-right`} title={`What the load costs to buy at the ${BASIS_LABEL[st.basis].toLowerCase()} price`}>Investment</th>
                      {COLS.filter((c) => c !== "last" || st.basis === "last").map((c) => (
                        <th key={c} scope="col" className={`${th} text-right ${c === st.basis ? "text-fg" : ""}`} title={BASIS_TIP[c]} aria-sort={c === st.basis && st.sort === "profit" ? "descending" : undefined}>Profit {COL_LABEL[c]}</th>
                      ))}
                      <th scope="col" className={`${th} text-right`} title={`Profit at the ${BASIS_LABEL[st.basis].toLowerCase()} price per aUEC invested`}>Return</th>
                      <th scope="col" className={`${th} text-right`}>Distance</th>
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
                          <td className={`${tdText} whitespace-nowrap`}>{r.commodity}{box < 32 && <Tag className="ml-1.5" title={`A terminal of this route trades it in boxes of at most ${box} SCU`}>≤ {box} SCU</Tag>}
                            <span className="block font-mono text-xs tabular-nums sm:hidden"><b className={r.profit < 0 ? "text-critical-ink" : "text-fg"}>{signed(r.profit)}</b><span className="text-muted"> · {signed(r.low)} – {signed(r.high)}</span></span></td>
                          <td className={`${tdText} whitespace-nowrap`}>{r.at?.name ?? r.buy.term}<span className="ml-1.5 font-mono text-xs text-muted tabular-nums">{num(r.cost / r.units)}</span></td>
                          <td className={`${tdText} whitespace-nowrap`}>{r.to?.name ?? r.sell.term}{r.at && r.to && r.at.sys !== r.to.sys && <span className="text-muted"> · {r.to.sys}</span>}
                            <span className="ml-1.5 font-mono text-xs text-muted tabular-nums">{num((r.cost + r.profit) / r.units)}</span></td>
                          <td className={`${td} text-right`}>{num(r.units)}{r.cap !== "hold" && <Tag tone="warning" className="ml-1.5" title={CAP_TITLE[r.cap]}>{CAP_TEXT[r.cap]}</Tag>}</td>
                          <td className={`${td} text-right`}>{num(r.cost)}</td>
                          {COLS.filter((c) => c !== "last" || st.basis === "last").map((c) => {
                            const v = c === "low" ? r.low : c === "mean" ? r.mean : c === "high" ? r.high : r.profit;
                            return <td key={c} className={`${td} text-right ${c === st.basis ? "font-semibold text-fg" : "text-muted"} ${v < 0 ? "!text-critical-ink" : ""}`}>{signed(v)}</td>;
                          })}
                          <td className={`${td} text-right`}>{r.cost > 0 ? `${signed((r.profit / r.cost) * 100)}%` : "—"}</td>
                          <td className={`${td} text-right`}>{fmtDist(r.dist)}</td>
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
              (marked). Distance is the straight line from the game map; across systems it runs through the gateways. Profit per Gm counts a hop under 1 Gm as 1 Gm.
            </Note>
          </Card>

          <Card id="s-loops" title="Round trips"
            description={`The best loops over ${st.stops} places${need && ship ? ` where the ${ship.name} can load` : ""}: sell the hold at each place, fill it again with what pays best to the next, and end where you began.`}
            action={<span className="flex items-center gap-2 text-sm"><span id="trade-stops" className="text-muted">Places</span>
              <SegmentedControl aria-label="Places in a round trip" size="xs" value={String(st.stops)} onValueChange={(v) => set({ stops: Number(v) })}
                options={Array.from({ length: MAX_STOPS - MIN_STOPS + 1 }, (_, i) => ({ value: String(MIN_STOPS + i), label: String(MIN_STOPS + i), title: MIN_STOPS + i === 2 ? "There and back" : undefined }))} /></span>}>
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
                            <th scope="col" className={`${th} text-right`}>Return</th><th scope="col" className={`${th} text-right`}>Distance</th>
                          </tr>
                        </thead>
                        <tbody>
                          {l.legs.map((r) => (
                            <tr key={`${r.buy.t}:${r.sell.t}`} className="border-b border-line/50">
                              <td className={`${tdText} whitespace-nowrap`}>{r.at!.name}<span className="ml-1.5 font-mono text-xs text-muted tabular-nums">{num(r.cost / r.units)}</span></td>
                              <td className={`${tdText} whitespace-nowrap`}><ArrowRight aria-hidden className="mr-1.5 inline h-3 w-3 text-muted" />{r.to!.name}{r.at!.sys !== r.to!.sys && <span className="text-muted"> · {r.to!.sys}</span>}
                                <span className="ml-1.5 font-mono text-xs text-muted tabular-nums">{num((r.cost + r.profit) / r.units)}</span></td>
                              <td className={`${tdText} whitespace-nowrap`}>{r.commodity}</td>
                              <td className={`${td} text-right`}>{num(r.units)}{r.cap !== "hold" && <Tag tone="warning" className="ml-1.5" title={CAP_TITLE[r.cap]}>{CAP_TEXT[r.cap]}</Tag>}</td>
                              <td className={`${td} text-right`}>{num(r.cost)}</td>
                              {shown.map((c) => <td key={c} className={`${td} text-right ${c === st.basis ? "text-fg" : "text-muted"} ${of(r, c) < 0 ? "!text-critical-ink" : ""}`}>{signed(of(r, c))}</td>)}
                              <td className={`${td} text-right`}>{r.cost > 0 ? `${signed((r.profit / r.cost) * 100)}%` : "—"}</td>
                              <td className={`${td} text-right`}>{fmtDist(r.dist)}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr>
                            <th scope="row" colSpan={3} className="px-2 py-1.5 text-left text-[13px] font-semibold">Round trip</th>
                            <td className={`${td} text-right text-muted`}>{num(l.legs.reduce((a, r) => a + r.units, 0))}</td>
                            <td className={`${td} text-right`} title={`All legs bought: ${num(invested)} aUEC. You need the dearest leg's money at once.`}>{num(l.cost)}</td>
                            {shown.map((c) => <td key={c} className={`${td} text-right font-semibold ${c === st.basis ? "text-fg" : "text-fg/80"} ${of(l, c) < 0 ? "!text-critical-ink" : ""}`}>{signed(of(l, c))}</td>)}
                            <td className={`${td} text-right`}>{l.cost > 0 ? `${signed((l.profit / l.cost) * 100)}%` : "—"}</td>
                            <td className={`${td} text-right`}>{fmtDist(l.dist)}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <EmptyState title="No round trip">{`No loop over ${st.stops} places pays on every leg${filterText ? ` for ${filterText}` : ""}. Try fewer places, or clear a filter.`}</EmptyState>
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
