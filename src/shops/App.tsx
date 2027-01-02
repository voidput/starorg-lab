// Shops (shops.html): find an item and the shops that sell it, see what a place sells, plan a shopping list, and pick
// a refinery. Prices are player reports to UEX (public/shop-items.json, scripts/build_shop_items.py), refinery bonuses
// too (public/resources-uex.json). Pure parts in model.ts; the list in ShoppingList.tsx, refineries in Refineries.tsx.
// The list lives in this browser; a link can carry one. Guide: docs/shops.md.
import { Check, Link2, Plus, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { loadJson, saveJson } from "../shared/persist.ts";
import { aUEC } from "../shared/shops.ts";
import { Alert } from "../ui/Alert.tsx";
import { ActionButton, AppBar } from "../ui/AppBar.tsx";
import { Button } from "../ui/Button.tsx";
import { Card, Note } from "../ui/Card.tsx";
import { DataTable, type Column } from "../ui/DataTable.tsx";
import { DetailPanel, useDetailWide } from "../ui/DetailPanel.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { FacetChips } from "../ui/FacetChips.tsx";
import { Highlight } from "../ui/Highlight.tsx";
import { PageLoading, PageShell } from "../ui/PageShell.tsx";
import { SearchBox } from "../ui/SearchBox.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { Select } from "../ui/Select.tsx";
import { ShopList } from "../ui/ShopList.tsx";
import type { SortDir } from "../ui/sort.ts";
import { TooltipProvider } from "../ui/Tooltip.tsx";
import { cn } from "../ui/tokens.ts";
import { useBackCloses } from "../ui/useBackCloses.ts";
import {
  addWant, DEFAULT, inSystems, isOldSale, itemRows, listText, matches, MAX_WANT, offerOf, parseList, parseState, placeOf, placeRows, rankRows, readShopData, SECTIONS, stockOf,
  SYSTEMS, toQuery, type Item, type ItemRow, type Sale, type ShopData, type State, type Stock, type Tab, type Want,
} from "./model.ts";
import { Refineries } from "./Refineries.tsx";
import { ShoppingList } from "./ShoppingList.tsx";

const KEY = "lab:shops:v1";
const LINK = "text-accent-300 underline-offset-2 hover:underline";
/** rows drawn before "Show all": thousands of rows make typing slow */
const FIRST = 150;
const TABLE_H = "calc(100dvh - var(--hdr, 3.5rem) - 9.5rem)";
const n = (v: number) => v.toLocaleString("en-US");
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function App() {
  const [st, setSt] = useState<State>(() => parseState(location.search));
  const set = useCallback((p: Partial<State>) => setSt((s) => ({ ...s, ...p })), []);
  const [d, setD] = useState<ShopData | null>(null);
  const [err, setErr] = useState("");
  const [retry, setRetry] = useState(0);
  const [copied, setCopied] = useState(false);
  const [own, setOwn] = useState<Want[]>(() => parseList(loadJson<{ list: string }>(KEY).list));
  const keep = useCallback((l: Want[]) => { setOwn(l); saveJson(KEY, { list: listText(l) }); }, []);
  useEffect(() => {
    const ctl = new AbortController();
    setErr("");
    fetch(`${import.meta.env.BASE_URL}shop-items.json`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`shop-items.json: HTTP ${r.status}`))))
      .then((j: unknown) => { const x = readShopData(j); if (!x) throw new Error("shop-items.json: not a price list"); setD(x); })
      .catch((e: Error) => { if (e.name !== "AbortError") setErr(String(e.message ?? e)); });
    return () => ctl.abort();
  }, [retry]);

  const qs = toQuery(st);
  useBackCloses({ query: qs, depth: st.tab === "items" && st.i ? 1 : 0, onWalk: (s) => setSt(parseState(s)) });

  const add = useCallback((id: string) => keep(addWant(own, id)), [own, keep]);
  const openPlace = useCallback((p: string, shop = "") => set({ tab: "places", p, shop, q: "", sec: [], sys: [] }), [set]);
  const openItem = useCallback((i: string) => set({ tab: "items", i, q: "", sec: [], sys: [] }), [set]);

  const copyLink = () => {
    // the list is not in the address while it is this browser's own: the copied link carries it
    const q = toQuery(st.tab === "list" ? { ...st, list: st.list || listText(own) } : st);
    const url = `${location.origin}${location.pathname}${q ? `?${q}` : ""}`;
    navigator.clipboard?.writeText(url).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1600); }).catch(() => window.prompt("Copy this link", url));
  };

  const appBar = (
    <AppBar page="shops" title="Shops"
      summary={d ? <span className="text-fg/85 tabular-nums">{n(d.items.length)} items in {n(d.shops.length)} shops</span> : undefined}
      actions={<>
        <ActionButton icon={<Link2 aria-hidden className="h-3.5 w-3.5" />} label="Copy link" hint={st.tab === "list" ? "Copy a link to this shopping list" : "Copy a link to this exact view"} onClick={copyLink} confirm={copied ? "Link copied" : undefined} />
        <ActionButton icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} label="Reset" hint="Clear the search and filters (keeps your shopping list)" onClick={() => setSt({ ...DEFAULT, tab: st.tab })} />
      </>} />
  );
  if (!d) {
    return (
      <TooltipProvider>
        {appBar}
        {err ? <PageShell banner={<Alert tone="critical" title="Failed to load the shop prices" action={<Button size="xs" onClick={() => setRetry((x) => x + 1)}>Retry</Button>}>{err}</Alert>}>{null}</PageShell>
          : <PageLoading>Loading shops…</PageLoading>}
      </TooltipProvider>
    );
  }
  const search = st.tab === "items" || st.tab === "places";
  const tab = (value: Tab, label: string, title: string, count?: number) => ({
    value, title, "aria-label": count ? `${label}, ${count}` : label, label: <>{label}{count ? <span className="ml-1 font-mono font-normal tabular-nums opacity-75">{count}</span> : null}</>,
  });

  return (
    <TooltipProvider>
      {appBar}
      <PageShell>
        <div className="flex min-w-0 flex-col gap-3">
          <div className="card flex min-w-0 flex-col gap-2 p-2.5 sm:p-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <SegmentedControl<Tab> aria-label="Show" value={st.tab} onValueChange={(t) => set({ tab: t })} className="max-sm:w-full max-sm:[&>*]:flex-auto max-sm:[&>*]:px-1.5"
                options={[tab("items", "Items", "Find an item and who sells it"), tab("places", "Places", "What a city, station or outpost sells"),
                  tab("list", "My list", "A shopping list with the fewest stops", own.length), tab("refineries", "Refineries", "Where to refine an ore")]} />
              {search && <SearchBox value={st.q} onChange={(q) => set({ q })} label={st.tab === "items" ? "Search items" : "Search what this place sells"} className="min-w-[12rem] flex-1 sm:max-w-md"
                placeholder={st.tab === "items" ? "MedPen, multi-tool, helmet, Gladius…" : "Search this place…"} />}
            </div>
            {st.tab !== "refineries" && <Filters d={d} st={st} set={set} />}
          </div>
          {st.tab === "items" && <Items d={d} st={st} set={set} own={own} add={add} openPlace={openPlace} />}
          {st.tab === "places" && <Places d={d} st={st} set={set} own={own} add={add} openItem={openItem} />}
          {st.tab === "list" && <ShoppingList d={d} st={st} set={set} own={own} keep={keep} openPlace={openPlace} openItem={openItem} />}
          {st.tab === "refineries" && <Refineries d={d} st={st} set={set} openPlace={openPlace} />}
        </div>
        <Card title="Where the prices come from">
          <p className="m-0 max-w-[75ch] text-sm">Players report shop prices to <a className={LINK} href="https://uexcorp.space" target="_blank" rel="noreferrer">UEX Corp</a>. They are not in the game files, and nobody can see whether a shop has something in stock right now. This copy is from {DAY.format(new Date(d.fetched))}.</p>
          <Note>Each price shows the day it was last reported. One older than 90 days is marked <b>old report</b>: check it before you fly far. Something missing here may still be loot, a mission reward or craftable.</Note>
        </Card>
      </PageShell>
    </TooltipProvider>
  );
}

type Set = (p: Partial<State>) => void;

function Filters({ d, st, set }: { d: ShopData; st: State; set: Set }) {
  const secKey = st.sec.join(), sysKey = st.sys.join(), items = st.tab === "items";
  const bySec = useMemo(() => count(itemRows(d, { q: st.q, sec: st.sec, sys: st.sys }, "sec"), (r) => [r.it.sec]), [d, st.q, sysKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const bySys = useMemo(() => count(itemRows(d, { q: st.q, sec: st.sec, sys: st.sys }, "sys"), (r) => [...new Set(r.it.sales.map((s) => placeOf(d, s).sys))]), [d, st.q, secKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
      <FacetChips label="System" selected={st.sys} onChange={(sys) => set({ sys })} options={SYSTEMS.map((s) => ({ value: s as string, label: s, title: `Shops in ${s}`, n: items ? bySys.get(s) ?? 0 : undefined }))} />
      {st.tab !== "list" && <FacetChips label="Type" selected={st.sec} onChange={(sec) => set({ sec })} options={SECTIONS.map((s) => ({ value: s as string, label: s, n: items ? bySec.get(s) ?? 0 : undefined }))} />}
    </div>
  );
}
function count(rows: ItemRow[], of: (r: ItemRow) => string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) for (const k of of(r)) m.set(k, (m.get(k) ?? 0) + 1);
  return m;
}

const Rent = ({ it }: { it: Item }) => (it.id[0] === "r" ? <span className="font-normal text-muted"> rent, per day</span> : null);

export function AddButton({ it, own, add, words }: { it: Item; own: readonly Want[]; add: (id: string) => void; /** spelled out (the item's own panel) */ words?: boolean }) {
  const on = own.find((w) => w[0] === it.id), full = !on && own.length >= MAX_WANT;
  return (
    <Button size="xs" variant={words ? "secondary" : "ghost"} disabled={full} title={full ? `The list holds ${MAX_WANT} different items` : "Put it on your shopping list"} aria-label={`Add ${it.name} to your list${on ? `, ${on[1]} on it` : ""}`}
      onClick={(e) => { e.stopPropagation(); add(it.id); }}>
      {words ? <><Plus aria-hidden className="h-3.5 w-3.5" /> {on ? `Add one more (${on[1]} on your list)` : "Add to my list"}</>
        : on ? <><Check aria-hidden className="h-3.5 w-3.5 text-nominal-ink" /> {on[1]}</> : <><Plus aria-hidden className="h-3.5 w-3.5" /> <span className="max-sm:hidden">List</span></>}
    </Button>
  );
}
const Price = ({ s }: { s: Sale }) => <span className={isOldSale(s) ? "text-warning-ink" : undefined} title={isOldSale(s) ? "Old report: the price may have changed" : undefined}>{aUEC(s.price)}</span>;

function Items({ d, st, set, own, add, openPlace }: { d: ShopData; st: State; set: Set; own: Want[]; add: (id: string) => void; openPlace: (p: string, shop?: string) => void }) {
  const wide = useDetailWide();
  const [sort, setSort] = useState<{ key: string; dir: SortDir }>({ key: "", dir: 1 });
  const secKey = st.sec.join(), sysKey = st.sys.join(), view = `${st.q}|${secKey}|${sysKey}`;
  const [all, setAll] = useState("");
  const rows = useMemo(() => {
    const r = rankRows(itemRows(d, { q: st.q, sec: st.sec, sys: st.sys }), st.q);
    const by: Record<string, (x: ItemRow) => string | number> = { name: (x) => x.it.name.toLowerCase(), type: (x) => x.it.type, price: (x) => x.best.price, shops: (x) => x.shops };
    const key = by[sort.key];
    return key ? [...r].sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; }) : r;
  }, [d, st.q, secKey, sysKey, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = d.byId.get(st.i);
  const cols = useMemo((): Column<ItemRow>[] => [
    { key: "name", header: "Item", sticky: true, sortValue: (r) => r.it.name, cellTitle: (r) => r.it.name, cell: (r) => <span className="font-sans text-[13px] font-medium"><Highlight text={r.it.name} q={st.q} /><Rent it={r.it} /></span> },
    { key: "type", header: "Type", align: "left", hideBelow: "md", sortValue: (r) => r.it.type, cell: (r) => r.it.type, cellClass: () => "font-sans text-muted" },
    { key: "price", header: "From", help: "Lowest reported price, aUEC", sortValue: (r) => r.best.price, cell: (r) => <Price s={r.best} /> },
    { key: "where", header: "Cheapest at", align: "left", hideBelow: "sm", cell: (r) => { const p = placeOf(d, r.best); return <>{p.name} <span className="text-muted">{p.sys}</span></>; }, cellClass: () => "font-sans" },
    { key: "shops", header: "Shops", firstDir: -1, sortValue: (r) => r.shops, cell: (r) => n(r.shops) },
    { key: "add", header: <span className="sr-only">Shopping list</span>, cell: (r) => <AddButton it={r.it} own={own} add={add} /> },
  ], [d, st.q, own, add]);
  const shown = all === view ? rows : rows.slice(0, FIRST);
  return (
    <div className={wide && open ? "grid grid-cols-[minmax(0,1fr)_minmax(24rem,30rem)] items-start gap-3" : "min-w-0"}>
      <div className="min-w-0">
        <p className="m-0 mb-1.5 text-xs text-muted" aria-live="polite">{n(rows.length)} {rows.length === 1 ? "item" : "items"}{rows.length > shown.length && <>, first {FIRST} shown. <button type="button" className={LINK} onClick={() => setAll(view)}>Show all</button></>}</p>
        <DataTable<ItemRow> caption="Items: name, type, lowest price, where, number of shops" columns={cols} rows={shown} rowKey={(r) => r.it.id} presorted sort={sort} onSortChange={setSort}
          rowState={(r) => (r.it.id === st.i ? "selected" : undefined)} onRowClick={(r) => set({ i: r.it.id === st.i ? "" : r.it.id })} rowActionLabel={(r) => `Shops that sell ${r.it.name}`} maxHeight={TABLE_H}
          empty={<EmptyState title={st.q.trim() ? `No shop is reported to sell "${st.q.trim()}"` : "Nothing matches these filters"}
            action={<Button size="xs" onClick={() => set({ q: "", sec: [], sys: [] })}>Clear search and filters</Button>}>
            {st.sys.length || st.sec.length ? "Try it without the filters." : "It may be loot, a mission reward or craftable, or nobody has reported it yet."}
          </EmptyState>} />
      </div>
      <DetailPanel open={!!open} onClose={() => set({ i: "" })} title={open ? `${open.name}${open.id[0] === "r" ? " (rent)" : ""}` : ""} subtitle={open ? `${open.sec} · ${open.type}` : undefined} focusOnOpen={false} wrapTitle>
        {open && <ItemShops key={open.id} d={d} it={open} sys={st.sys} own={own} add={add} openPlace={openPlace} />}
      </DetailPanel>
    </div>
  );
}

function ItemShops({ d, it, sys, own, add, openPlace }: { d: ShopData; it: Item; sys: string[]; own: Want[]; add: (id: string) => void; openPlace: (p: string, shop?: string) => void }) {
  const at = it.sales.filter((s) => inSystems(d, s, sys));
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <AddButton it={it} own={own} add={add} words />
        {it.href && <a className={cn(LINK, "text-sm")} href={it.href}>{it.sec === "Ships and vehicles" ? "Ship page" : "Compare it with others"}</a>}
      </div>
      {at.length ? <ShopList offers={at.map((s) => offerOf(d, s))} fetched={d.fetched} label={`Shops selling ${it.name}`} onShop={(o) => o.at && openPlace(o.at, o.shop)} />
        : <p className="m-0 text-sm text-muted">No shop in {sys.join(" or ")} is reported to sell it. It is sold in {[...new Set(it.sales.map((s) => placeOf(d, s).sys))].join(" and ")}.</p>}
    </div>
  );
}

function Places({ d, st, set, own, add, openItem }: { d: ShopData; st: State; set: Set; own: Want[]; add: (id: string) => void; openItem: (i: string) => void }) {
  const [sort, setSort] = useState<{ key: string; dir: SortDir }>({ key: "name", dir: 1 });
  const [all, setAll] = useState("");
  const sysKey = st.sys.join(), secKey = st.sec.join();
  const rows = useMemo(() => placeRows(d).filter((p) => !st.sys.length || st.sys.includes(p.place.sys)), [d, sysKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const at = rows.find((r) => r.place.id === st.p) ?? rows[0];
  const shop = at?.shops.find((s) => d.shops[s].name === st.shop) ?? null;
  const stock = useMemo(() => {
    if (!at) return [];
    const r = stockOf(d, at.place.id, shop).filter((x) => (!st.sec.length || st.sec.includes(x.it.sec)) && matches(x.it, st.q));
    const by: Record<string, (x: Stock) => string | number> = { name: (x) => x.it.name.toLowerCase(), type: (x) => x.it.type, shop: (x) => d.shops[x.sale.shop].name, price: (x) => x.sale.price };
    const key = by[sort.key] ?? by.name;
    return r.sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; });
  }, [d, at, shop, st.q, secKey, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const cols = useMemo((): Column<Stock>[] => [
    { key: "name", header: "Item", sticky: true, sortValue: (r) => r.it.name, cellTitle: (r) => r.it.name, cell: (r) => <span className="font-sans text-[13px] font-medium"><Highlight text={r.it.name} q={st.q} /><Rent it={r.it} /></span> },
    { key: "type", header: "Type", align: "left", hideBelow: "md", sortValue: (r) => r.it.type, cell: (r) => r.it.type, cellClass: () => "font-sans text-muted" },
    { key: "shop", header: "Shop", align: "left", hideBelow: "sm", sortValue: (r) => d.shops[r.sale.shop].name, cell: (r) => d.shops[r.sale.shop].name, cellClass: () => "font-sans" },
    { key: "price", header: "Price", help: "aUEC, last reported", sortValue: (r) => r.sale.price, cell: (r) => <Price s={r.sale} /> },
    { key: "best", header: "Elsewhere", align: "left", hideBelow: "sm", help: "The lowest price reported anywhere", cellClass: () => "font-sans",
      cell: (r) => (r.it.sales.length === 1 ? <span className="text-muted">only here</span> : r.best ? <span className="text-nominal-ink">lowest price</span> : <span className="text-muted">from {aUEC(r.it.sales[0].price)}</span>) },
    { key: "add", header: <span className="sr-only">Shopping list</span>, cell: (r) => <AddButton it={r.it} own={own} add={add} /> },
  ], [d, st.q, own, add]);
  if (!at) return <Card><EmptyState title="No shops there" action={<Button size="xs" onClick={() => set({ sys: [] })}>Clear the system filter</Button>} /></Card>;
  const view = `${at.place.id}|${shop}|${st.q}|${secKey}`, shown = all === view ? stock : stock.slice(0, FIRST);
  const pick = (p: string) => set({ p, shop: "" });
  const groups = SYSTEMS.map((s) => ({ s, rows: rows.filter((r) => r.place.sys === s) })).filter((g) => g.rows.length);
  return (
    <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <div className="lg:hidden">
        <Select aria-label="Place" value={at.place.id} onValueChange={pick} className="w-full" options={groups.flatMap((g) => g.rows.map((r) => ({ value: r.place.id, label: r.place.name, group: g.s })))} />
      </div>
      <nav aria-label="Places with shops" className="card overflow-y-auto p-2 max-lg:hidden" style={{ maxHeight: TABLE_H }}>
        {groups.map((g) => (
          <div key={g.s} className="mb-2 last:mb-0">
            <h3 className="m-0 px-2 py-1 text-xs font-medium text-muted">{g.s}</h3>
            <ul className="m-0 list-none p-0">
              {g.rows.map((r) => (
                <li key={r.place.id}>
                  <button type="button" aria-current={r.place.id === at.place.id ? "true" : undefined} onClick={() => pick(r.place.id)}
                    className={cn("flex w-full items-baseline justify-between gap-2 rounded-md px-2 py-1 text-left text-[13px] hover:bg-elevated", r.place.id === at.place.id && "bg-elevated font-medium text-accent-300")}>
                    <span className="min-w-0 truncate" title={r.place.name}>{r.place.name}</span>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted" title={`${r.items} items`}>{r.items}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <Card id="s-place" title={at.place.name} description={`${at.place.sys} · ${at.shops.length} ${at.shops.length === 1 ? "shop" : "shops"}, ${n(at.items)} items`}
        action={<a className={cn(LINK, "text-xs")} href={`./map.html?channel=live&sys=${at.place.sys}&sel=${encodeURIComponent(at.place.id)}`}>On the map</a>}>
        {at.shops.length > 1 && <div className="mb-3"><FacetChips label="Shop" multiple={false} selected={shop === null ? [] : [String(shop)]} onChange={(v) => set({ shop: v[0] ? d.shops[Number(v[0])].name : "" })}
          options={at.shops.map((s) => ({ value: String(s), label: d.shops[s].name }))} /></div>}
        {stock.length > shown.length && <p className="m-0 mb-1.5 text-xs text-muted">{n(stock.length)} items, first {FIRST} shown. <button type="button" className={LINK} onClick={() => setAll(view)}>Show all</button></p>}
        <DataTable<Stock> caption={`What ${at.place.name} sells: item, type, shop, price, lowest price elsewhere`} columns={cols} rows={shown} rowKey={(r) => `${r.it.id}|${r.sale.shop}`} presorted sort={sort} onSortChange={setSort}
          onRowClick={(r) => openItem(r.it.id)} rowActionLabel={(r) => `All shops that sell ${r.it.name}`}
          empty={<EmptyState title={`Nothing here matches${st.q.trim() ? ` "${st.q.trim()}"` : ""}`} action={<Button size="xs" onClick={() => set(st.q.trim() ? { tab: "items" } : { sec: [] })}>{st.q.trim() ? "Search every shop" : "Clear the type filter"}</Button>} />} />
      </Card>
    </div>
  );
}
