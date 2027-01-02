// Shops page, "My list": what to buy and the stops to buy it at, either the fewest or the cheapest (planList in
// model.ts). The map's positions (public/map.json) put the stops in flying order; without them the order is by cost.
// A list that came with a link is shown beside the browser's own until the reader takes it.
import { Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { indexMap } from "../map/data.ts";
import { aUEC } from "../shared/shops.ts";
import { worldOf } from "../trade/world.ts";
import { Alert } from "../ui/Alert.tsx";
import { Button } from "../ui/Button.tsx";
import { Card, InsetPanel, Note } from "../ui/Card.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { NumberField } from "../ui/NumberField.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { Switch } from "../ui/Switch.tsx";
import { cn } from "../ui/tokens.ts";
import { addWant, isOldSale, listText, MAX_N, MAX_WANT, orderStops, parseList, planList, setWant, type Aim, type ShopData, type State, type Want } from "./model.ts";

const LINK = "text-accent-300 underline-offset-2 hover:underline text-left";
type Dist = (a: string, b: string) => number | undefined;

export function ShoppingList({ d, st, set, own, keep, openPlace, openItem }: {
  d: ShopData; st: State; set: (p: Partial<State>) => void; own: Want[]; keep: (l: Want[]) => void; openPlace: (p: string, shop?: string) => void; openItem: (i: string) => void;
}) {
  const shared = !!st.list, list = useMemo(() => (shared ? parseList(st.list) : own), [shared, st.list, own]);
  const change = (l: Want[]) => (shared ? set({ list: listText(l) }) : keep(l));
  const [dist, setDist] = useState<Dist | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    fetch(`${import.meta.env.BASE_URL}map.json`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("map.json"))))
      .then((j: unknown) => { const w = worldOf(indexMap(j)); setDist(() => w.dist); })
      .catch(() => { /* no positions: the stops stay in the order found */ });
    return () => ctl.abort();
  }, []);
  const sysKey = st.sys.join();
  const plans = useMemo(() => {
    const of = (aim: Aim) => planList(d, list, { aim, sys: st.sys, fresh: st.fresh });
    return { stops: of("stops"), price: of("price") };
  }, [d, list, sysKey, st.fresh]); // eslint-disable-line react-hooks/exhaustive-deps
  const plan = plans[st.aim];
  const route = useMemo(() => (dist ? orderStops(plan.stops, dist) : { stops: plan.stops, metres: null }), [plan, dist]);

  const banner = shared && (
    <Alert tone="info" title="A shared shopping list" action={<span className="flex flex-wrap gap-2">
      <Button size="xs" onClick={() => { keep(list.reduce((l, [id, n]) => addWant(l, id, n), own)); set({ list: "" }); }}>{own.length ? "Add to my list" : "Keep as my list"}</Button>
      <Button size="xs" variant="ghost" onClick={() => set({ list: "" })}>Close it</Button>
    </span>}>It came with the link.{new Set([...own, ...list].map((w) => w[0])).size > MAX_WANT ? ` A list holds ${MAX_WANT} different items, so the last ones will not fit on yours.` : ""} Your own list is {own.length ? `kept: ${own.length} ${own.length === 1 ? "item" : "items"}` : "empty"}.</Alert>
  );
  if (!list.length) {
    return <>{banner}<Card><EmptyState title="Your shopping list is empty" action={<Button size="sm" onClick={() => set({ tab: "items" })}>Find items</Button>}>Press + beside an item to add it. The list stays in this browser; Copy link shares it.</EmptyState></Card></>;
  }
  const other = plans[st.aim === "stops" ? "price" : "stops"], stopsText = (k: number) => `${k} ${k === 1 ? "stop" : "stops"}`;
  const apart = plan.total - other.total, more = other.stops.length - plan.stops.length;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {banner}
      <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card id="s-want" title="To buy" action={<Button size="xs" variant="ghost" onClick={() => change([])}>Clear list</Button>}>
          <ul className="m-0 list-none p-0">
            {list.map(([id, n]) => {
              const it = d.byId.get(id);
              return (
                <li key={id} className="flex items-center gap-2 border-b border-line-soft py-1.5 last:border-b-0">
                  <span className="min-w-0 flex-1 text-sm">{it ? <button type="button" className={LINK} onClick={() => openItem(id)}>{it.name}</button> : <span className="text-muted">No longer reported ({id})</span>}
                    {it?.id[0] === "r" && <span className="text-xs text-muted"> rent, per day</span>}</span>
                  <NumberField size="sm" steppers className="w-24 shrink-0" value={n} min={1} max={MAX_N} onValueChange={(v) => { if (v) change(setWant(list, id, v)); }} aria-label={`How many: ${it?.name ?? id}`} />
                  <Button size="xs" variant="ghost" aria-label={`Remove ${it?.name ?? id}`} title="Remove" onClick={() => change(setWant(list, id, 0))}><Trash2 aria-hidden className="h-3.5 w-3.5" /></Button>
                </li>
              );
            })}
          </ul>
        </Card>
        <Card id="s-stops" title="Where to go">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <SegmentedControl<Aim> aria-label="Plan for" value={st.aim} onValueChange={(aim) => set({ aim })} options={[{ value: "stops", label: "Fewest stops" }, { value: "price", label: "Lowest price" }]} />
            <Switch label="Leave out old reports" checked={st.fresh} onCheckedChange={(fresh) => set({ fresh })} />
          </div>
          {plan.stops.length > 0 && <p className="m-0 mt-3 text-sm" aria-live="polite">
            <b className="font-mono tabular-nums">{aUEC(plan.total)}</b> aUEC in {stopsText(plan.stops.length)}.{" "}
            {st.aim === "stops" ? (more > 0 && apart > 0 ? <span className="text-muted">Lowest price saves {aUEC(apart)} with {stopsText(other.stops.length)}.</span> : <span className="text-muted">It is the lowest price too.</span>)
              : more < 0 ? <span className="text-muted">Fewest stops: {stopsText(other.stops.length)} for {aUEC(-apart)} more.</span> : null}
          </p>}
          {!plan.exact && <Note>There are too many ways to buy this list to try them all: this plan is a good one, maybe not the best.</Note>}
          <ol className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
            {route.stops.map((s, i) => (
              <li key={s.place.id}>
                <InsetPanel className="p-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <h3 className="m-0 text-sm font-semibold">{i + 1}. <button type="button" className={LINK} onClick={() => openPlace(s.place.id)}>{s.place.name}</button> <span className="text-xs font-normal text-muted">{s.place.sys}</span></h3>
                    <span className="font-mono text-xs tabular-nums text-muted">{aUEC(s.cost)} aUEC</span>
                  </div>
                  <ul className="m-0 mt-1.5 list-none p-0">
                    {s.buys.map((b) => (
                      <li key={b.it.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-0.5 text-[13px]">
                        <span>{b.n > 1 && <b>{b.n} × </b>}{b.it.name}{b.it.id[0] === "r" && " (rent, per day)"}<span className="text-muted"> · {d.shops[b.sale.shop].name}</span></span>
                        <span className={cn("font-mono tabular-nums", isOldSale(b.sale) && "text-warning-ink")} title={isOldSale(b.sale) ? "Old report: the price may have changed" : undefined}>{aUEC(b.sale.price * b.n)}</span>
                      </li>
                    ))}
                  </ul>
                </InsetPanel>
              </li>
            ))}
          </ol>
          {plan.unsold.length > 0 && <Alert tone="warning" className="mt-3" title="Not in the plan">{plan.unsold.map((x) => x.name).join(", ")}: no {st.fresh ? "recent report of a shop" : "reported shop"}{st.sys.length ? ` in ${st.sys.join(" or ")}` : ""} sells {plan.unsold.length === 1 ? "it" : "them"}.</Alert>}
          {route.stops.length > 1 && <Note>{route.metres !== null ? "Stops are in the order of the shortest straight-line trip, starting at either end." : "Stops are in no flying order: the map's positions are missing."} Prices are for what you buy, not for fuel or time.</Note>}
        </Card>
      </div>
    </div>
  );
}
