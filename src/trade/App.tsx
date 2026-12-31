// Trade routes (trade.html): what to buy where and sell where, with no contract: the hold, the money, and the
// commodity prices players report to UEX. Every price has the last report and the last month's lowest / mean / highest,
// so a route shows what it pays at worst, on average and at best, not one number.
// Data: public/trade.json (scripts/build_trade.py), ships from public/hauling.json, places and distances from
// public/map.json. Routes, state and the link: ./model.ts; places: ./world.ts; the rows: ./RouteList.tsx; one route
// opened: ./RouteDetail.tsx with ./detail.ts.
import { ArrowRight, Link2, RefreshCw, RotateCcw, X } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { anchorOf, indexMap } from "../map/data.ts";
import { loadJson, saveJsonDebounced } from "../shared/persist.ts";
import { Alert } from "../ui/Alert.tsx";
import { ActionButton, AppBar } from "../ui/AppBar.tsx";
import { Button } from "../ui/Button.tsx";
import { Card, Note } from "../ui/Card.tsx";
import { Checkbox } from "../ui/Checkbox.tsx";
import { bestMods, fitted, largestBox, modsOf, modsText, onlySize, padOf, parseMods, type CargoData, type Ship as CargoShip } from "../cargo/model.ts";
import { Combobox, type ComboOption } from "../ui/Combobox.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { MoreFilters } from "../ui/MoreFilters.tsx";
import { NumberField } from "../ui/NumberField.tsx";
import { PageShell } from "../ui/PageShell.tsx";
import { SectionHeading } from "../ui/SectionHeading.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { Select } from "../ui/Select.tsx";
import { TabList, TabPanel } from "../ui/Tabs.tsx";
import { Tag } from "../ui/Tag.tsx";
import { TooltipProvider } from "../ui/Tooltip.tsx";
import { useMediaQuery } from "../ui/useMediaQuery.ts";
import {
  age, auec, avoided, LAWLESS_TRUST, PVP_TRUST, PAD_RANKS, BASES, BASIS_LABEL, board, DEFAULT, demandOf, ANY_STOPS, MAX_AVOID, MAX_SKIP, MAX_BUFFER, MAX_LEG_MIN, DEFAULT_JUMP_RISK, MAX_JUMP_RISK, THIN_TRUST, HOP_TRUST, TIME_POWER, driveOf, fmtDist, fmtHops, fmtTime, fromUex, MAX_SECS, type Pace, loops, LS_KEY, MAX_STOPS, MIN_STOPS, MAX_BUDGET, MAX_ROUTES, MAX_SCU, num, parseMarket, parseState, partsOf, routes, SAVED_V, STALE_DAYS, stockOf, toQuery,
  type Ask, type Market, type Need, type Offer, type Route, type Sort, type Spot, type TradeState, type World, openOf, untold, openQuery, riskOf, type OpenAt, type Basis,
} from "./model.ts";
import { BASIS_TIP, dayText, Figures, MarksHelp, Pager, rangeText, RiskTag, short, signed } from "./bits.tsx";
import { backLegs, foldPairs, picks as picksOf, sameRun, sureFirst, wayBack, type Aboard, type Hauler } from "./detail.ts";
import { Fleet } from "./Fleet.tsx";
import { useMyShips } from "../shared/myShips.ts";
import { MyShipsButton } from "../ui/MyShips.tsx";
import { cleanFleet, FLEET_KEY } from "./fleet.ts";
import { RouteDetail } from "./RouteDetail.tsx";
import { Invest, CAP_TEXT, CAP_TITLE, Load, NoRoutes, Picks, routeKey, RouteList, type Limit } from "./RouteList.tsx";
import { UndoBar, type Undone } from "./Undo.tsx";
import { worldOf } from "./world.ts";

const UEX_LIVE = "https://api.uexcorp.space/2.0/commodities_prices_all";
const th = "px-2 py-1.5 text-left text-xs font-medium text-muted";
const td = "px-2 py-1.5 font-mono text-[13px] tabular-nums whitespace-nowrap";
const tdText = "px-2 py-1.5 text-[13px]";
const ANY = "any";
const SORT_LABEL: Record<Sort, string> = { profit: "Profit", score: "Best overall", hour: "Profit per hour", gm: "Profit per Gm", margin: "Profit margin" };
const PRICE_TEXT: Record<Basis, string> = { low: "the month's worst prices", mean: "the month's mean prices", high: "the month's best prices", last: "the last reported prices" };
const SORT_SHORT: Record<Sort, string> = { profit: "Profit", score: "Best overall", hour: "Per hour", gm: "Per Gm", margin: "Margin" };
/** the page's tabs; `tab` in the link, absent = routes */
const VIEWS = ["routes", "ships", "trips", "prices", "about"] as const;
type View = (typeof VIEWS)[number];
const TRIPS_A_PAGE = 2;
const openAt = (r: Route, load?: Aboard): OpenAt => ({ commodity: r.commodity, at: r.at?.id ?? "", dest: r.to?.id ?? "", load });
/** how many opened routes this tab's history has on top of the page: Back closes them one by one, the close button all at once */
const depth = () => Number((history.state as { trade?: unknown } | null)?.trade) || 0;
/** how many routes fit the window under the tabs, so a page of them needs little or no scrolling */
function useRowsThatFit(): number {
  const [n, setN] = useState(6);
  useEffect(() => {
    const fit = () => setN(window.innerWidth < 1024 ? 8 : Math.min(15, Math.max(4, Math.floor((window.innerHeight - 500) / 98))));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return n;
}
const SCORE_TIP = "Profit first, then jumps, then distance and stops: worst-price profit × return on investment, cut per jump to another system, a little per extra quantum hop and for thin prices; time is a tie-break";

/** the routes between two places whatever the page's filters */
const between = (m: Market, w: World, ask: Ask, at: string, dest: string) => routes(m, w, { ...ask, commodity: "", from: at, to: dest, sys: "", min: 0, minLow: 0, legMax: 0 });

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
    <div className="max-h-[max(14rem,calc(50dvh-10rem))] xl:max-h-[calc(100dvh-20rem)] overflow-auto">
      <table className="w-full border-collapse">
        <thead className="sticky top-0 bg-card">
          <tr className="border-b border-line">
            <th scope="col" className={th}>{side === "buy" ? "Buy at" : "Sell at"}</th><th scope="col" className={th}>System</th>
            <th scope="col" className={`${th} text-right`}>Lowest</th><th scope="col" className={`${th} text-right`}>Mean</th><th scope="col" className={`${th} text-right`}>Highest</th>
            <th scope="col" className={`${th} text-right`}>Last report</th>
            <th scope="col" className={`${th} text-right`} title={side === "buy" ? "SCU on offer: last report, and the month's lowest when that was less" : "SCU the terminal took: last report, else the month's mean"}>{side === "buy" ? "Stock" : "Demand"}</th>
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
                <td className={`${td} text-right`}>{side === "buy" && !o.stock ? <span className="text-warning-ink" title="None left in the last report">sold out</span> : amount ? num(amount) : "—"}{side === "buy" && o.stockLow > 0 && o.stockLow < o.stock && <span className="block text-xs text-muted">low {num(o.stockLow)}</span>}</td>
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
  const [fleet, setFleet] = useState<string[]>(() => cleanFleet(loadJson(FLEET_KEY)));
  // what was just taken away can be put back
  const [undone, setUndone] = useState<Undone | null>(null);
  const undoId = useRef(0);
  const offerUndo = (text: string, undo: () => void) => setUndone({ id: ++undoId.current, text, undo });
  const undoDone = useCallback(() => setUndone(null), []);
  const keepFleet = (ids: string[]) => {
    const was = fleet, put = (list: string[]) => { const f = cleanFleet(list); setFleet(f); saveJsonDebounced(FLEET_KEY, { ships: f }, 0); return f; };
    const f = put(ids), off = was.filter((id) => !f.includes(id)).length;
    if (off) offerUndo(f.length ? `${off} ship${off === 1 ? "" : "s"} taken off your list` : "Your ship list is empty now", () => put(was));
  };
  // the list all pages share: offered to an empty My ships tab, and whenever it is loaded anew while the page is open
  const names = useMyShips(), first = useRef(names);
  const fresh = names !== first.current && names.length > 0;
  const sent = useMemo(() => (names.length && (fresh || !fleet.length) ? names.map((name) => ({ name, code: "" })) : undefined), [names]);
  const set = useCallback((p: Partial<TradeState>) => setSt((s) => ({ ...s, ...p })), []);
  const [got, setGot] = useState<Loaded | null>(null);
  // a link that names a ship and no hold means the ship's hold (with its modules), known once the ships are loaded
  const shipHold = useRef((() => { const q = new URLSearchParams(location.search); return q.has("ship") && !q.has("scu"); })());
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [live, setLive] = useState<{ state: "idle" | "asking" | "failed"; why?: string }>({ state: "idle" });
  const asking = useRef<AbortController | null>(null);
  const [opened, setOpenedRoute] = useState<Route | null>(null);
  /** the load to open the route with when it is not the planned one: goods aboard already, or a round that carries some past a stop */
  const [aboard, setAboard] = useState<Aboard>();
  // an opened route is in the address, so a reload keeps it and Back closes it. `want` = asked for by the address, not worked out yet
  const [want, setWant] = useState(() => openOf(location.search));
  const [gone, setGone] = useState(false);
  const [walked, setWalked] = useState(0);
  const openedFrom = useRef<HTMLElement | null>(null);
  /** the close button was pressed: wherever going back through the opened routes ends, none is shown */
  const closing = useRef(false);
  /** a ship the opened route is looked at in, while the page stays on its own; "" = none */
  const [trial, setTrial] = useState("");
  const setOpened = useCallback((r: Route | null, load?: Aboard) => {
    const n = depth();
    // the route goes once the history is back at the page: emptied before, its entry would lose the route and Forward could not reopen it
    if (!r && n) { closing.current = true; history.go(-n); return; }
    setOpenedRoute(r); setAboard(load); setWant(null); setGone(false); setTrial("");
    if (!r) return;
    if (!n) openedFrom.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    history.pushState({ trade: n + 1 }, "", location.href);
  }, []);
  useEffect(() => {
    const walk = () => { const o = closing.current ? null : openOf(location.search); closing.current = false; setWant(o); setTrial(""); if (!o) { setOpenedRoute(null); setAboard(undefined); } setWalked((n) => n + 1); };
    window.addEventListener("popstate", walk);
    return () => window.removeEventListener("popstate", walk);
  }, []);
  // closed: back to the row it was opened from, once the dialog has let go of the focus
  const isOpen = opened !== null, wasOpen = useRef(false);
  useEffect(() => {
    if (isOpen) { wasOpen.current = true; return; }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    const from = openedFrom.current;
    openedFrom.current = null;
    // opened by a link: there is no row to go back to, so the page's tabs
    const timer = window.setTimeout(() => { (from?.isConnected && from !== document.body ? from : document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]'))?.focus(); }, 30);
    return () => window.clearTimeout(timer);
  }, [isOpen]);
  // not part of the saved settings: another tab must not work the routes out again
  const [view, setView] = useState<View>(() => { const t = new URLSearchParams(location.search).get("tab"); return VIEWS.find((v) => v === t) ?? "routes"; });
  useEffect(() => { if (fresh) setView("ships"); }, [names, fresh]);
  // the route fields stand on the bar where there is room, else among the filters
  const wide = useMediaQuery("(min-width: 64rem)");
  // on a phone the ship and the filters fold into one line, so the routes come first
  const roomy = useMediaQuery("(min-width: 40rem)");
  const [barOpen, setBarOpen] = useState(() => untold(st));
  const [page, setPage] = useState(0);
  const [unfolded, setUnfolded] = useState<string[]>([]);
  // with no ship and no money said the list is an example, safest first, until the player picks an order
  const [ranked, setRanked] = useState(false);
  const isNew = untold(st), example = isNew && !ranked;
  useEffect(() => { if (isNew) setBarOpen(true); }, [isNew]);
  const [tripPage, setTripPage] = useState(0);
  const [priceOf, setPriceOf] = useState("");
  const rows = useRowsThatFit();
  // the round trips are slow to work out: only once their tab was opened
  const [trips, setTrips] = useState(view === "trips");
  useEffect(() => { if (view === "trips") setTrips(true); }, [view]);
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

  const saved = JSON.stringify(st), openKey = want ? openQuery(want) : opened?.at && opened.to ? openQuery(openAt(opened, aboard)) : "";
  useEffect(() => {
    const s = JSON.parse(saved) as TradeState;
    saveJsonDebounced(LS_KEY, { ...s, v: SAVED_V }, 200);
    const q = new URLSearchParams(toQuery(s));
    if (view !== "routes") q.set("tab", view);
    const text = [q.toString(), openKey].filter(Boolean).join("&");
    history.replaceState(history.state, "", `${location.pathname}${text ? `?${text}` : ""}${location.hash}`);
  }, [saved, view, openKey, walked]);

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
  // a hold typed in with no ship: any box; a ship: the largest its grids take
  const boxMax = useMemo(() => (shipFit ? largestBox(shipFit) : 0), [shipFit]);
  const today = now.toISOString().slice(0, 10);
  // without waiting for the unloading, only the loading takes time; the fee is the same
  const boxTimes = useMemo(() => {
    const l = got?.loading;
    return !l || st.unload ? l : { ...l, unload: 0, box: Object.fromEntries(Object.entries(l.box).map(([k, v]) => [k, [v[0], 0, ...v.slice(2)]])) };
  }, [got, st.unload]);
  const pace: Pace | undefined = useMemo(() => {
    const drive = driveOf(shipNow?.raw.qd) ?? driveOf(got?.drive?.v);
    return drive ? { drive, tunnel: st.tunnel, stop: st.stop, handling: boxTimes, jumpRisk: st.jump, today, box: boxMax } : undefined;
  }, [shipNow, got, st.tunnel, st.stop, st.jump, today, boxTimes, boxMax]);
  // the round trips are the slow part (every length takes a second or two): they follow the fields, a moment behind
  const lazy = useDeferredValue(st), lazyKey = JSON.stringify(lazy);
  // staying in one system from a known place means staying in that place's system
  const startSys = got?.spots.find((p) => p.id === st.start)?.sys ?? "", home = st.stay && !st.sys ? startSys : "";
  const askOf = (s: TradeState): Ask => ({ ...s, sys: s.sys || (s.stay ? startSys : ""), avoid: avoided(s), need: s.fit ? shipNeed : undefined, pace });
  // the examples are taken from the runs that are best overall, which counts the risk: few of those that pay most are safe
  const ask: Ask = useMemo(() => { const a = askOf(JSON.parse(saved) as TradeState); return example ? { ...a, sort: "score" } : a; }, [saved, startSys, shipNeed, pace, example]);
  const list = useMemo(() => (market && world ? routes(market, world, ask) : []), [market, world, ask]);
  // both places picked: the loads between them are the list, not variants of one row
  const pair = !!st.from && !!st.to;
  const folds = useMemo(() => { const l = example ? sureFirst(list) : list; return pair ? l.map((route) => ({ route, more: [] })) : foldPairs(l); }, [list, example, pair]);
  const noneLow = useMemo(() => list.length > 3 && !list.some((r) => riskOf(r) === "low"), [list]);
  const top = useMemo(() => (list.length > 3 ? picksOf(list) : []), [list]);
  useEffect(() => { setPage(0); setTripPage(0); setUnfolded([]); }, [saved, example]);
  useEffect(() => {
    if (!want || !market || !world || shipHold.current) return;
    const name = want.commodity.toLowerCase(), of = want.at ? between(market, world, ask, want.at, want.dest) : list;
    const r = of.find((x) => x.commodity.toLowerCase() === name) ?? of[0] ?? null;
    setWant(null); setOpenedRoute(r); setAboard(r ? want.load : undefined); setGone(!r);
  }, [want, market, world, ask, list]);
  // what to carry on the way back, whatever the filter of commodity and places
  const legs = useMemo(() => (market && world ? backLegs(market, world, { ...lazy, sys: lazy.sys || home, avoid: avoided(lazy), need, pace }) : null), [market, world, lazyKey, home, need, pace]);
  const back = useCallback((r: Route) => (legs ? wayBack(legs, r) : undefined), [legs]);
  // every ship as the comparison flies it: the one picked with its modules, the others as delivered; Wikelo's
  // editions of a ship haul like the ship itself and would only fill the list
  const fitOn = st.fit, tunnel = st.tunnel, stop = st.stop, jumpRisk = st.jump;
  const haulers: Hauler[] = useMemo(() => (got?.ships ?? []).filter((s) => s.id === shipFit?.id || !/ Wikelo .*Special$/.test(s.name)).map((s) => {
    const raw = shipFit && s.id === shipFit.id ? shipFit : s.cargo ? s.raw : fitted(s.raw, bestMods(s.raw)), drive = driveOf(s.raw.qd) ?? driveOf(got?.drive?.v);
    return { id: s.id, name: s.name, scu: raw.scu, need: fitOn ? needOf(raw, got?.pads) : undefined, pace: drive && { drive, tunnel, stop, jumpRisk, handling: boxTimes, today, box: largestBox(raw) } };
  }), [got, shipFit, fitOn, tunnel, stop, jumpRisk, boxTimes, today]);
  // an opened route is worked out again when the ship or a setting changes under it
  const tried = trial ? haulers.find((h) => h.id === trial) : undefined;
  const askNow: Ask = useMemo(() => (tried ? { ...ask, scu: tried.scu, need: tried.need, pace: tried.pace } : ask), [ask, tried]);
  const openNow = useMemo(() => {
    if (!opened || !market || !world || !opened.at || !opened.to) return opened;
    return sameRun(between(market, world, askNow, opened.at.id, opened.to.id), opened) ?? opened;
  }, [opened, market, world, askNow]);
  // the way back in the ship looked at: only the flight between the two places
  const triedBack = useMemo(() => (tried && market && world && opened?.at && opened.to ? between(market, world, { ...askNow, start: "" }, opened.to.id, opened.at.id)[0] : undefined), [tried, market, world, askNow, opened]);
  const round = useMemo(() => (market && world && trips ? loops(market, world, { ...lazy, sys: lazy.sys || home, avoid: avoided(lazy), sort: lazy.lsort, need, pace }, lazy.stops) : []), [market, world, lazyKey, home, need, pace, trips]);
  const wider = useMemo(() => (market && world && need ? routes(market, world, { ...ask, need: undefined }).length : 0), [market, world, ask, need]);
  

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

  /** a ship as the comparison flies it, for its grids */
  const shipOf = (id: string) => { const s = got?.ships.find((x) => x.id === id), h = haulers.find((x) => x.id === id); return s && h ? { raw: s.cargo ? s.raw : fitted(s.raw, bestMods(s.raw)), name: s.name, limit: !!h.need?.box } : undefined; };
  const best = folds[0]?.route;
  // the prices tab: the commodity picked there, else the one the routes are filtered by, else the best route's
  const known = (n: string) => market?.commodities.find((c) => c.toLowerCase() === n.toLowerCase());
  const priceName = known(priceOf) ?? known(st.commodity) ?? best?.commodity ?? market?.commodities[0] ?? "";
  const prices = useMemo(() => (market && view === "prices" && priceName ? board(market, priceName, st.basis) : null), [market, view, priceName, st.basis]);
  /** the settings of a ship as delivered, or with the modules that give it a hold */
  const inShip = (id: string): Partial<TradeState> => { const s = got?.ships.find((x) => x.id === id); return s ? { ship: id, mods: s.cargo ? "" : modsText(bestMods(s.raw)), scu: s.cargo || s.most } : {}; };
  const pickShip = (id: string) => set(inShip(id));
  const reset = () => { const was = st; setSt(DEFAULT); offerUndo("Ship, money and filters are back to the start", () => setSt(was)); };
  const skip = (name: string) => { const was = st.skip; offerUndo(`${name} is left out of every route`, () => set({ skip: was })); set({ skip: [...st.skip.filter((x) => x.toLowerCase() !== name.toLowerCase()), name].slice(-MAX_SKIP) }); };
  /** the next page starts at its first row, also when the buttons were far below it */
  const turn = (to: (p: number) => void, card: string) => (p: number) => { to(p); window.requestAnimationFrame(() => { const el = document.getElementById(card); if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: "start" }); }); };
  const summary = best ? <span className="text-fg/85">{best.commodity}: {auec(best.profit)}{copied && <span className="sr-only"> · link copied</span>}</span> : undefined;
  const appBar = (
    <AppBar page="trade" title="Trade routes" summary={summary}
      actions={<>
        <MyShipsButton on="On this page your cargo ships go to the My ships tab, which finds the best round for each." />
        <ActionButton icon={<Link2 aria-hidden className="h-3.5 w-3.5" />} label="Copy link" hint="Copy a link to this ship, money and route filter" onClick={copyLink} confirm={copied ? "Link copied" : undefined} />
        <ActionButton icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} label="Reset" hint="Takes off the ship, the money and every filter" onClick={reset} />
      </>} />
  );
  const banner = err ? <Alert tone="critical" title="Failed to load">{err}</Alert>
    : gone ? <Alert tone="warning" title="The route in this link no longer pays" action={<Button size="xs" onClick={() => setGone(false)}>Close</Button>}>Prices or stock have changed, or this ship cannot load there. These are the best runs now.</Alert> : undefined;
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

  // every filter set away from the default that is not on the bar itself, each with a way back to the default
  const chips: { key: string; label: string; clear: Partial<TradeState> }[] = [
    ...(wide ? [] : [st.commodity && { key: "c", label: st.commodity, clear: { commodity: "" } }, st.from && { key: "from", label: `From ${placeName(st.from)}`, clear: { from: "" } }, st.to && { key: "to", label: `To ${placeName(st.to)}`, clear: { to: "" } }]),
    st.start && { key: "start", label: `Now at ${startName}`, clear: { start: "" } },
    st.sys && { key: "sys", label: `Inside ${st.sys}`, clear: { sys: "" } },
    !st.legal && { key: "legal", label: "Contraband shown", clear: { legal: true } },
    st.known && { key: "known", label: "Reported demand only", clear: { known: false } },
    !st.calm && { key: "calm", label: "PvP spots shown", clear: { calm: true } },
    st.hubs && { key: "hubs", label: "Stations only", clear: { hubs: false } },
    !st.mix && { key: "mix", label: "One commodity a route", clear: { mix: true } },
    ship && !st.fit && { key: "fit", label: "Ship's limits ignored", clear: { fit: true } },
    st.min && { key: "min", label: `At least ${short(st.min)}`, clear: { min: 0 } },
    st.minLow && { key: "minLow", label: `Worst case at least ${short(st.minLow)}`, clear: { minLow: 0 } },
    ...st.avoid.map((id) => ({ key: `a:${id}`, label: `Not ${placeName(id)}`, clear: { avoid: st.avoid.filter((x) => x !== id) } })),
    ...st.skip.map((n) => ({ key: `s:${n}`, label: `No ${n}`, clear: { skip: st.skip.filter((x) => x !== n) } })),
  ].filter((c) => typeof c === "object");
  const timesOn = (["basis", "stop", "legMax", "tunnel", "unload", "buffer", "jump"] as const).filter((k) => st[k] !== DEFAULT[k]).length;
  const routeFields = (
    <>
          <Clearable label="commodity" value={st.commodity} onClear={() => set({ commodity: "" })}>
            <Combobox aria-label="Commodity" options={comOpts} value={unknownCommodity ? "" : market.commodities.find((c) => c.toLowerCase() === st.commodity.toLowerCase()) ?? ""} onValueChange={(c) => set({ commodity: c })} placeholder="Any commodity" />
          </Clearable>
          <Clearable label="start" value={st.from} onClear={() => set({ from: "" })}>
            <Combobox aria-label="Buy at" options={placeOpts} value={st.from} onValueChange={(id) => set({ from: id })} placeholder="Buy anywhere" />
          </Clearable>
          <Clearable label="destination" value={st.to} onClear={() => set({ to: "" })}>
            <Combobox aria-label="Sell at" options={placeOpts} value={st.to} onValueChange={(id) => set({ to: id })} placeholder="Sell anywhere" />
          </Clearable>
    </>
  );
  const clearFilters: Partial<TradeState> = { start: "", sys: "", legal: true, known: false, calm: true, hubs: false, mix: true, fit: true, min: 0, minLow: 0, avoid: [], skip: [], ...(wide ? {} : { commodity: "", from: "", to: "" }) };
  const bar = (
    <section aria-label="Ship and filters" className={`card flex min-w-0 flex-col gap-2 ${roomy ? "p-3" : "px-3 py-1"}`}>
      {!roomy && <button type="button" aria-expanded={barOpen} aria-controls="trade-bar" onClick={() => setBarOpen((o) => !o)} className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded text-left text-sm">
        <span className="min-w-0 flex-1 truncate"><b className="font-semibold">{ship?.name ?? "Any ship"}</b><span className="text-muted">{` · ${num(st.scu)} SCU · ${st.budget ? `${short(st.budget)} aUEC` : "any money"}${st.stay ? " · one system" : ""}${chips.length ? ` · ${chips.length} filter${chips.length === 1 ? "" : "s"}` : ""}`}</span></span>
        <span className="shrink-0 text-xs font-semibold text-accent-300">{barOpen ? "Done" : "Change"}</span></button>}
      {(roomy || barOpen) && <div id="trade-bar" className={`flex min-w-0 flex-col gap-2 ${roomy ? "" : "pb-2"}`}>
      {isNew && view !== "prices" && view !== "about" && <div><h2 className="m-0 text-base font-semibold">Which ship do you fly, and how much can you spend?</h2>
        <p className="m-0 mt-0.5 max-w-[75ch] text-sm text-muted">Until you say, this page works with {num(DEFAULT.scu)} SCU of hold and no limit on money.</p></div>}
      <div className="grid grid-cols-2 items-center gap-2 lg:grid-cols-[minmax(0,1.5fr)_9.5rem_11rem_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="col-span-2 min-w-0 lg:col-span-1"><Clearable label="ship" value={st.ship} onClear={() => set({ ship: "" })}>
          <Combobox aria-label="Ship" options={shipOpts} value={ship ? st.ship : ""} onValueChange={pickShip} placeholder="Pick a ship for its hold…" />
        </Clearable></div>
        <label className="flex min-w-0 items-center gap-2 text-xs text-muted" htmlFor="trade-scu" title="Hold in SCU">SCU
          <NumberField id="trade-scu" min={1} max={MAX_SCU} value={st.scu} onValueChange={(n) => set({ scu: n ?? DEFAULT.scu, ship: n === shipFit?.scu ? st.ship : "" })} className="w-full min-w-0" />
        </label>
        <label className="flex min-w-0 items-center gap-2 text-xs text-muted" htmlFor="trade-budget" title="Money to spend in aUEC">Money
          <NumberField id="trade-budget" min={0} max={MAX_BUDGET} step={10000} value={st.budget || null} placeholder="no limit" onValueChange={(n) => set({ budget: n ?? 0 })} className="w-full min-w-0" />
        </label>
        {wide && routeFields}
      </div>
      <div className={`min-w-0 flex-wrap items-center gap-2 ${isNew && !roomy ? "hidden" : "flex"}`}>
        <MoreFilters label="Filters" active={chips.length} onClear={() => set(clearFilters)}>
          <div className="flex flex-col gap-2">
          {!wide && routeFields}
          <Clearable label="starting place" value={st.start} onClear={() => set({ start: "" })}>
            <Combobox aria-label="Where you are now" options={spotOpts} value={st.start} onValueChange={(id) => set({ start: id })} placeholder="Where you are now (optional)" />
          </Clearable>
          {st.avoid.length < MAX_AVOID && <Combobox aria-label="Avoid a place" options={placeOpts.filter((o) => !st.avoid.includes(o.value))} value="" onValueChange={(id) => { if (id) set({ avoid: [...st.avoid, id] }); }} placeholder="Avoid a place…" />}
          <Select aria-label="Star system" value={st.sys || ANY} onValueChange={(v) => set({ sys: v === ANY ? "" : v })}
            options={[{ value: ANY, label: st.stay ? "Any one system" : "Any system, jumps too" }, ...systems.map((s) => ({ value: s, label: `Inside ${s}` }))]} />
          <label className="flex items-center justify-between gap-2 text-sm" htmlFor="trade-min" title="Leave out routes, and round trips with a leg, that pay less than this at the chosen price"><span>Least profit <span className="text-muted">aUEC per leg</span></span>
            <NumberField id="trade-min" min={0} max={MAX_BUDGET} step={10000} value={st.min || null} placeholder="any" onValueChange={(n) => set({ min: n ?? 0 })} className="w-32" />
          </label>
          <label className="flex items-center justify-between gap-2 text-sm" htmlFor="trade-minworst" title="Leave out routes, and round trips with a leg, that pay less than this at the month's worst prices: buying at the highest, selling at the lowest."><span>Least worst profit <span className="text-muted">aUEC per leg</span></span>
            <NumberField id="trade-minworst" min={0} max={MAX_BUDGET} step={10000} value={st.minLow || null} placeholder="any" onValueChange={(n) => set({ minLow: n ?? 0 })} className="w-32" />
          </label>
          <Checkbox label={<span className="text-sm">No contraband</span>} checked={st.legal} onCheckedChange={(legal) => set({ legal })}
            help="Leaves out what a jurisdiction's own record in the game files prohibits or controls, such as Neon or Osoian Hides. A run that stays inside Pyro is kept: the jurisdictions there list none. A commodity you pick by name is always shown." />
          <Checkbox label={<span className="text-sm">Only buyers with reported demand</span>} checked={st.known} onCheckedChange={(known) => set({ known })}
            help="Most buyers have a price in UEX but no figure for how much they take. Those are marked “demand ?” and score lower the larger the load; this leaves them out." />
          <Checkbox label={<span className="text-sm">No PvP hotspots</span>} checked={st.calm} onCheckedChange={(calm) => set({ calm })}
            help="Leaves out places players report as heavy PvP: Chawla's Beach and Ashland. The list is kept by hand, so other places can be dangerous too; add your own with Avoid a place. One you pick by name is always shown." />
          <Checkbox label={<span className="text-sm">Stations only</span>} checked={st.hubs} onCheckedChange={(hubs) => set({ hubs })}
            help="Only places where the star map lists a hangar or a loading dock: stations, gateways and cities. Leaves out outposts with open landing pads, where cargo is loaded by hand or with a small freight elevator." />
        <Checkbox label={<span className="text-sm">Mix commodities to fill the hold</span>} checked={st.mix} onCheckedChange={(mix) => set({ mix })}
          help="Where a commodity runs short (its stock, or what the buyer takes), the rest of the hold is filled with the other commodities going between the same two places, best-paying first, however little they pay. Off with a commodity picked." />
        {ship && <Checkbox label={<span className="text-sm">Only where the {ship.name.replace(/^\S+ /, "")} can load</span>} checked={st.fit} onCheckedChange={(fit) => set({ fit })} />}
        {ship && shipNeed && <Note className="mt-0">{ship.name}: {needText(shipNeed)}{shipNeed.dock ? "" : ", as the star map lists them"}.</Note>}
          </div>
        </MoreFilters>
        <span className="mx-1"><Checkbox label={<span className="text-sm">Stay in one system</span>} checked={st.stay} onCheckedChange={(stay) => set({ stay })}
          help="No jump to another system, loaded or empty. Any system can win; pick one under Filters, or say there where you are now, to stay in that one." /></span>
        <MoreFilters label="Prices, time & risk" active={timesOn} clearLabel="Back to the defaults" onClear={() => set({ basis: DEFAULT.basis, stop: DEFAULT.stop, legMax: 0, tunnel: DEFAULT.tunnel, unload: true, buffer: 0, jump: DEFAULT.jump })}>
          <div className="flex flex-col gap-4">
      <div>
        <SectionHeading>Price of the month</SectionHeading>
        <SegmentedControl aria-label="Price of the month" fullWidth size="xs" value={st.basis} onValueChange={(basis) => set({ basis })}
          options={BASES.map((b) => ({ value: b, label: BASIS_LABEL[b], tip: BASIS_TIP[b] }))} />
        <Note>{BASIS_TIP[st.basis]}. {st.basis === "low" ? "Every profit is the worst case, and loads count on the month's lowest stock; under it, what the best prices would pay." : "The list shows worst to best under it."}</Note>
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
        <Checkbox className="mt-2" label={<span className="text-sm">Wait for the unloading</span>} checked={st.unload} onCheckedChange={(unload) => set({ unload })}
          help="Counts the auto-unloading time at the place you sell. Turn it off if you do not wait for it." />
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
      </div>
          </div>
        </MoreFilters>
        {ship && Array.isArray(ship.raw.mods) && ship.raw.mods.length > 0 && (
          <fieldset className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 border-0 p-0">
            <legend className="sr-only">Modules</legend>
            {ship.raw.mods.map((m, mi) => {
              const on = modsOf(ship.raw, parseMods(st.mods));
              // one module a bay: a new one takes the place of the bay's other
              const next = modsOf(ship.raw, on.includes(mi) ? on.filter((k) => k !== mi) : [mi, ...on.filter((k) => ship.raw.mods![k].p !== m.p)]);
              return <Checkbox key={mi} label={<span className="text-sm">{m.n} module <span className="text-muted">+{num(m.scu)} SCU</span></span>}
                checked={on.includes(mi)} onCheckedChange={() => set({ mods: modsText(next), scu: fitted(ship.raw, next).scu || DEFAULT.scu, ship: fitted(ship.raw, next).scu ? st.ship : "" })} />;
            })}
          </fieldset>
        )}
        {chips.map((c) => <Button key={c.key} size="xs" variant="secondary" aria-label={`Remove filter: ${c.label}`} title="Remove this filter" onClick={() => set(c.clear)} icon={<X aria-hidden className="h-3 w-3" />}>{c.label}</Button>)}
      </div>
      </div>}
      {st.ship && !ship && <Note className="mt-0"><b>{st.ship}</b> is not in the Lab's ship list; the hold is as typed.</Note>}
      {unknownCommodity && <Note className="mt-0"><b>{st.commodity}</b> has no price reported, so no route carries it.</Note>}
    </section>
  );

  /** the address that opens a route over this page as it stands */
  const linkTo = (r: Route) => { const q = toQuery(tried ? { ...st, ...inShip(tried.id) } : st).slice(1), o = openQuery(openAt(r, aboard)); return `${location.origin}${location.pathname}?${q ? `${q}&` : ""}${o}`; };
  // what leaves routes out, to say so when none is left
  const limits: Limit[] = [
    st.budget && { key: "budget", label: `Money ${auec(st.budget)}`, clear: { budget: 0 } },
    st.commodity && { key: "c", label: st.commodity, clear: { commodity: "" } },
    st.from && { key: "from", label: `Buy at ${placeName(st.from)}`, clear: { from: "" } },
    st.to && { key: "to", label: `Sell at ${placeName(st.to)}`, clear: { to: "" } },
    st.stay && { key: "stay", label: home ? `Stay in ${home}` : "Stay in one system", clear: { stay: false } },
    st.legMax && { key: "leg", label: `No flight over ${st.legMax} min`, clear: { legMax: 0 } },
    st.buffer && { key: "buffer", label: `${st.buffer} % stock buffer`, clear: { buffer: 0 } },
    need && ship && { key: "fits", label: `Only where the ${ship.name} can load`, clear: { fit: false } },
    ...chips.filter((c) => !["c", "from", "to", "start", "legal", "calm", "fit"].includes(c.key)),
  ].filter((l) => typeof l === "object");
  return (
    <TooltipProvider>
      {appBar}
      <PageShell banner={banner}>
        {bar}
        <div className="flex min-w-0 flex-col gap-3">
          <TabList name="trade" label="Trade routes" className="flex gap-3.5 overflow-x-auto border-b border-line-soft whitespace-nowrap sm:gap-5" value={view} onChange={setView}
            tabs={[{ id: "routes", label: "Routes", badge: roomy ? folds.length : undefined }, { id: "ships", label: "My ships", badge: fleet.length || undefined }, { id: "trips", label: "Round trips" }, { id: "prices", label: "Prices" }, { id: "about", label: "About" }]} />
          <TabPanel name="trade" id={view} className="flex min-w-0 flex-col gap-4">
          {view === "ships" && <Fleet fleet={fleet} onFleet={keepFleet} sent={sent} rows={wide ? Math.max(5, rows) : 5} haulers={haulers} current={st.ship} market={market} world={world} ask={ask}
            onOpen={(id, r, load) => { if (id !== st.ship || st.scu !== shipFit?.scu) pickShip(id); setOpened(r, load); }} />}
          {view === "routes" && <Card id="s-routes">
            {list.length > 0 && <p className="m-0 mb-3 max-w-[75ch] text-xs text-muted">{example && <b className="font-semibold text-fg">Examples, safest first. </b>}{`${list.length === MAX_ROUTES ? `The best ${folds.length}` : folds.length} run${folds.length === 1 ? "" : "s"} for ${num(st.scu)} SCU${st.budget ? ` and ${auec(st.budget)}` : ""}${st.sys || home ? ` inside ${st.sys || home}` : ""}${need && ship ? ` that the ${ship.name} can load` : ""}. Profit at ${PRICE_TEXT[st.basis]}, from player reports (UEX, ${market.live ? "just now" : market.fetched.slice(0, 10)}).${noneLow ? " None is low risk." : ""}`}</p>}
            {list.length ? (
              <>
                {page === 0 && !example && <Picks picks={top} onOpen={setOpened} />}
                <div className="mb-3 flex flex-wrap items-center gap-2 text-sm"><span className="text-muted" title={SCORE_TIP}>Best by</span>
                  <div className="min-w-0 max-w-full overflow-x-auto"><SegmentedControl aria-label="Best by" size="xs" value={example ? ("" as Sort) : st.sort} onValueChange={(sort) => { setRanked(true); set({ sort }); }}
                    options={(Object.keys(SORT_SHORT) as Sort[]).map((k) => ({ value: k, label: SORT_SHORT[k], tip: k === "score" ? SCORE_TIP : SORT_LABEL[k] }))} /></div>
                </div>
                <RouteList sort={st.sort} wide={wide} list={folds.slice(page * rows, (page + 1) * rows)} unfolded={unfolded} onUnfold={(key) => setUnfolded((u) => (u.includes(key) ? u.filter((x) => x !== key) : [...u, key]))} first={page * rows} hold={st.scu} pace={pace} back={back} start={st.start ? startName : ""} now={now} onOpen={setOpened} onSkip={skip} />
                <Pager page={page} pages={Math.ceil(folds.length / rows)} total={folds.length} what="routes" onPage={turn(setPage, "s-routes")} />
                <MarksHelp />
              </>
            ) : (
              <NoRoutes limits={limits} count={(clear) => routes(market, world, askOf({ ...st, ...clear })).length} onClear={set}
                onAll={() => set({ ...clearFilters, commodity: "", from: "", to: "", budget: 0, stay: false, legMax: 0, buffer: 0 })} />
            )}
          </Card>}

          {view === "trips" && <Card id="s-loops" title="Round trips"
            description={`The best loops found over ${st.stops === ANY_STOPS ? `${MIN_STOPS} to ${MAX_STOPS}` : st.stops} places${need && ship ? ` where the ${ship.name} can load` : ""}: sell the hold at each place, fill it again with what pays best to the next, and end where you began.${st.start ? ` From ${startName} each trip begins at its place quickest to reach; "Get there" is that one flight, with a load that pays on the way when there is one.` : " Say where you are now (Filters) to get the way to each trip's first place."}`}
            action={<span className="flex flex-wrap items-center justify-end gap-2 text-sm">
              <Checkbox label={<span className="text-sm">Different good each leg</span>} checked={st.diff} onCheckedChange={(diff) => set({ diff })} />
              <Select aria-label="Round trips: best by" size="sm" className="w-44" value={st.lsort} onValueChange={(v) => set({ lsort: v as Sort })}
                options={(Object.keys(SORT_LABEL) as Sort[]).map((k) => ({ value: k, label: SORT_LABEL[k] }))} />
              <Select aria-label="Places in a round trip" size="sm" className="w-28" value={String(st.stops)} onValueChange={(v) => set({ stops: Number(v) })}
                options={[{ value: String(ANY_STOPS), label: "Any length" }, ...Array.from({ length: MAX_STOPS - MIN_STOPS + 1 }, (_, k) => ({ value: String(MIN_STOPS + k), label: `${MIN_STOPS + k} places` }))]} /></span>}>
            {round.length ? (
              <><ol className="m-0 flex list-none flex-col gap-2 p-0">
                {round.slice(tripPage * TRIPS_A_PAGE, (tripPage + 1) * TRIPS_A_PAGE).map((l, i) => {
                  const range = (x: { profit: number; low: number; high: number }) => <span className={`block text-xs font-normal ${x.low < 0 ? "text-critical-ink" : "text-muted"}`}>{rangeText(x)}</span>;
                  return (
                    <li key={l.legs.map((x) => `${x.buy.t}:${x.buy.c}`).join(">")} className="inset-panel p-3">
                      <div className="mb-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                        <span className="text-sm font-semibold"><span className="mr-2 font-mono text-xs font-normal text-muted">{tripPage * TRIPS_A_PAGE + i + 1}</span>{l.legs.length} places</span><RiskTag x={l} />
                        <Figures x={l} by={st.lsort} dist={`${fmtDist(l.dist)} · ${fmtHops(l.hops, l.jumps)}`} />
                      </div>
                      {st.start && (
                        <p className="m-0 border-t border-line-soft py-1.5 text-[13px] text-muted">Get there: {startName} <ArrowRight aria-label="to" className="mx-1 inline h-3 w-3" /> {l.legs[0].at!.name}, {l.lead ? l.lead.secs > 0 ? `${fmtTime(l.lead.secs)}, ` : "you are there" : "way unknown, "}
                          {l.lead && l.lead.secs === 0 ? "" : l.approach ? <button type="button" className="rounded text-fg underline decoration-line underline-offset-2 hover:text-accent-300" title="A load that pays on the way there. Not in the round trip's totals." onClick={() => setOpened(l.approach!)}>{num(l.approach.units)} {l.approach.commodity}, +{short(l.approach.profit)}</button> : "empty"}</p>
                      )}
                      <ol className="m-0 list-none p-0">
                        {l.legs.map((r) => (
                          <li key={`${r.buy.t}:${r.sell.t}`} className="border-t border-line-soft">
                            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-1.5 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_5.5rem_7rem_4.5rem]">
                              <button type="button" onClick={() => setOpened(r)} title="Open this leg" className="min-w-0 rounded text-left text-sm hover:text-accent-300 pointer-coarse:min-h-11">
                                <span className="truncate">{r.at!.name}</span><ArrowRight aria-label="to" className="mx-1.5 inline h-3 w-3 text-muted" /><span>{r.to!.name}</span>{r.at!.sys !== r.to!.sys && <span className="text-xs text-muted"> {r.to!.sys}</span>}
                              </button>
                              <div className="flex min-w-0 items-center gap-1.5 max-md:col-span-2 max-md:row-start-2"><Load r={r} />{r.cap !== "hold" && <Tag tone="warning" title={CAP_TITLE[r.cap]}>{CAP_TEXT[r.cap]}</Tag>}</div>
                              <div className="font-mono tabular-nums max-md:col-span-2 max-md:row-start-3"><Invest r={r} leg /></div>
                              <span className="text-right font-mono text-sm tabular-nums" title="Profit of this leg, and the month's worst to best">{short(r.profit)}{range(r)}</span>
                              <span className="text-right font-mono text-xs text-muted tabular-nums max-md:hidden" title={`Quantum flight, ${fmtDist(r.dist)}`}>{fmtTime(r.fly)}</span>
                            </div>
                          </li>
                        ))}
                      </ol>
                    </li>
                  );
                })}
              </ol>
              <Pager page={tripPage} pages={Math.ceil(round.length / TRIPS_A_PAGE)} total={round.length} what="round trips" onPage={turn(setTripPage, "s-loops")} /></>
            ) : (
              <EmptyState title="No round trip">{`No loop over ${st.stops === ANY_STOPS ? "any number of" : st.stops} places pays on every leg with these filters. Try fewer places, or take a filter off.`}</EmptyState>
            )}
          </Card>}

          {prices && (
            <Card id="s-prices" title={`${priceName}: prices`} action={<Combobox aria-label="Commodity to show the prices of" options={comOpts} value={priceName} onValueChange={setPriceOf} placeholder="Pick a commodity" />}
              description={market.range === "month" ? "Per SCU at every terminal that trades it: the last month's lowest, mean and highest, and the last report." : "Per SCU at every terminal that trades it."}>
              <div className="grid gap-4 xl:grid-cols-2">
                <div className="min-w-0"><h3 className="m-0 mb-1.5 text-sm font-semibold">Where to buy <span className="font-normal text-muted">{BASIS_LABEL[st.basis].toLowerCase()} price, cheapest first</span></h3><PriceTable rows={prices.buys} side="buy" world={world} now={now} /></div>
                <div className="min-w-0"><h3 className="m-0 mb-1.5 text-sm font-semibold">Where to sell <span className="font-normal text-muted">{BASIS_LABEL[st.basis].toLowerCase()} price, best first</span></h3><PriceTable rows={prices.sells} side="sell" world={world} now={now} /></div>
              </div>
            </Card>
          )}

          {view === "about" && <><Card id="s-how" title="How it is counted">

              <Note>
                <b>Profit</b> is at the {BASIS_LABEL[st.basis].toLowerCase()} price with the auto-loading fee taken off; under it the same load at the month's worst prices (pay the highest, get the lowest) and at its best. Fuel and landing are not counted.
                A terminal's price falls as it fills up and rises as it empties, so a large load sold in one go often gets less than the last report. The load is the hold, cut to the stock, to what the buyer took and to the money (marked).
                A load of several commodities: one short of stock (or of a buyer) is filled up with the others going between the same two places, best-paying first.
              </Note>
              <Note>
                <b>Round</b> is one full turn: auto-load, quantum out (spool-up and travel per hop, a cooldown between hops, the jump time per jump point), {st.unload ? "unload, " : ""}quantum back empty, and a stop at each end. Loading goes in the largest boxes both terminals trade and the ship takes.
                A planet in the way that forces an extra hop is not counted. <b>Per hour</b> is the profit over that round, empty way back included; <b>way back</b> is the best load for it, and what both ways loaded pay an hour. Distance is the straight line from the game map; across systems it runs through the gateways. Per Gm counts a hop under 1 Gm as 1 Gm.
              </Note>
              <Note>
                <b>Best overall</b> counts profit most, then jumps, then distance and stops: worst-price profit × (worst-price profit ÷ money needed), cut by {st.jump} % for every jump to another system,
                by {Math.round((1 - HOP_TRUST) * 100)} % for every quantum hop after the first, by {Math.round((1 - THIN_TRUST) * 100)} % for thin prices and by the size of the load when a buyer has no demand reported (what the buyers that have one would take of it: most of a small load, about half of 1,440 SCU), by {Math.round((1 - LAWLESS_TRUST) * 100)} % when an end is in Pyro, which has no law, by {Math.round((1 - PVP_TRUST) * 100)} % at a known PvP spot, ÷ (round hours)^{TIME_POWER}, so time is little more than a tie-break.
                A round trip is scored on its whole profit × return ÷ its legs. A route that loses at the worst prices comes after every one that does not, one with no known distance last.
              </Note>
              <Note>
                <b>Risk</b> compares the worst-price profit with the mean: low from three quarters up, high under 40 % or at a loss; a jump, thin prices, an unreported demand or an end in Pyro are never low, a known PvP spot is always high. Only low and high get a badge; every route names its reasons. <b>Thin</b>: one price all month at both ends, or a report over a month old.
                The jump cut is a setting, and the PvP spots (Chawla's Beach, Ashland) are player reports kept by hand: how dangerous a place is, is not in the game data. A seller with no stock in its last report counts as sold out and is left out; one with stock may still be empty when you get there.
              </Note>
            <Note>
              Every leg carries cargo and no place is passed twice. The round trip's <b>investment</b> is its dearest leg: the money you need at once. A start (<b>Buy at</b>) is where the loop begins; a destination (<b>Sell at</b>) is a place it must pass. The money is the same
              for every leg: profit made on the way is not spent. From each place only its 7 best legs are tried, so a better loop through a weak leg can be missed.
            </Note>
            <Note>
              <b>My ships</b>: the round of up to 6 places that earns that ship the most profit, or the most an hour, any leg flown empty when that pays better. Every circle of places counts, not only the best legs. Goods stay aboard past a stop when they pay more further on and the hold has room; for that part the round is the best found, not proven the best. More places mean more profit in a longer round; per hour compares them. The figures are for a first round:
              flying it again and again empties the seller and fills the buyer, and how fast they recover is not in the data. Neither weighs risk; rank by Best overall, or filter, for that.
            </Note>
          </Card>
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
          </Card></>}
          </TabPanel>
        </div>
      </PageShell>
      {openNow && (
        <RouteDetail key={opened ? `${opened.at?.id}>${opened.to?.id}>${opened.commodity}` : ""} route={openNow} run={opened ?? openNow} back={tried ? triedBack : back(openNow)} market={market} world={world} ask={askNow} pace={askNow.pace} haulers={haulers} fleet={fleet} now={now} aboard={aboard}
          trying={tried ? { name: tried.name, page: ship ? `the ${ship.name}` : `${num(st.scu)} SCU` } : undefined} onLoad={setAboard}
          onUse={(take) => { if (take) pickShip(trial); setTrial(""); setAboard(undefined); }}
          ship={tried ? shipOf(tried.id) : shipFit && st.scu === shipFit.scu ? { raw: shipFit, name: ship?.name ?? shipFit.name, limit: !!shipNeed?.box } : undefined}
          link={linkTo(openNow)} onClose={() => setOpened(null)} onOpen={(r, load) => { setOpened(r, load); setTrial(trial); }} onShip={(id) => { setAboard(undefined); setTrial(id === st.ship && st.scu === shipFit?.scu ? "" : id); }}
          onOnly={() => { set({ from: openNow.at?.id ?? "", to: openNow.to?.id ?? "" }); setOpened(null); }}
          onSkip={(name) => { skip(name); setOpened(null); }}
          onAvoid={(id) => { const was = { avoid: st.avoid, from: st.from, to: st.to }; offerUndo(`${placeName(id)} is avoided`, () => set(was)); set({ avoid: [...st.avoid.filter((x) => x !== id), id].slice(-MAX_AVOID), from: st.from === id ? "" : st.from, to: st.to === id ? "" : st.to }); setOpened(null); }} />
      )}
      <UndoBar last={undone} onDone={undoDone} />
    </TooltipProvider>
  );
}
