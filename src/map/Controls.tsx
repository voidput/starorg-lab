// Settings rail: system, search, layers / zones (Places), ore finder (Mining), UEX terminals + item prices (Trade).
import { amenityGroups, placesWithAmenities, quickAmenities } from "./amenities.ts";
import type { Index, UexItems } from "./data.ts";
import { fmtShare, MINE_KINDS, MINE_LABEL, oreOptions, rankOre } from "./mining.ts";
import { layerCounts, searchOptions } from "./scene.ts";
import { SiteCats, SiteFinders } from "./SiteChips.tsx";
import { GroundPanel } from "./GroundPanel.tsx";
import type { ZonesMeta } from "./zones.ts";
import { sitesOn } from "./sites.ts";
import { LAYERS, ZONES, type LayerId, type MapState, type Tab, type ZoneId } from "./state.ts";
import { fmtAuec, offersFor, placesWithType, snapDate, TERM_TYPES } from "./trade.ts";
import { Checkbox } from "../ui/Checkbox.tsx";
import { Combobox } from "../ui/Combobox.tsx";
import { Note } from "../ui/Card.tsx";
import { SectionHeading } from "../ui/SectionHeading.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { Select } from "../ui/Select.tsx";
import { Switch } from "../ui/Switch.tsx";
import { Button } from "../ui/Button.tsx";
import { ChevronDown } from "lucide-react";
import { useMemo, type ReactNode } from "react";

interface Props {
  ix: Index;
  st: MapState;
  set(p: Partial<MapState>): void;
  /** select a place (switching system if needed) and fly to it */
  go(id: string): void;
  items: UexItems | null;
  itemsErr: string;
  zoneCounts: Record<ZoneId, number>;
  /** ground maps (geology, terrain) of the bodies that have one */
  ground?: ZonesMeta;
  /** the saved waypoints, under the search */
  waypoints?: ReactNode;
}

const Swatch = ({ v }: { v: string }) => <i aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: `var(${v})` }} />;

export function Controls({ ix, st, set, go, items, itemsErr, zoneCounts, ground, waypoints }: Props) {
  const groundBody = st.surf ? ground?.bodies.get(st.surf) : undefined;
  const search = useMemo(() => searchOptions(ix, st.sys, st.hid), [ix, st.sys, st.hid]);
  const counts = useMemo(() => layerCounts(ix, st.sys, st.hid), [ix, st.sys, st.hid]);
  const surfSites = useMemo(() => (st.surf ? sitesOn(ix, st.surf) : []), [ix, st.surf]);
  const layers = new Set(st.layers);
  const zones = new Set(st.zones);
  const toggle = <T extends string>(list: T[], id: T, on: boolean) => (on ? [...list.filter((x) => x !== id), id] : list.filter((x) => x !== id));

  return (
    <div className="flex flex-col gap-3">
      <div>
        <label htmlFor="map-search" className="sr-only">Find a place in {st.sys}</label>
        <Combobox id="map-search" aria-label={`Find a place in ${st.sys}`} placeholder={`Search ${st.sys}: places, moons, stations…`} options={search} value={st.sel && ix.byId.get(st.sel)?.s === st.sys ? st.sel : ""} onValueChange={(id) => id && go(id)} />
      </div>
      {waypoints}
      <SegmentedControl<Tab> aria-label="Panel" fullWidth value={st.tab} onValueChange={(tab) => set({ tab })}
        options={[{ value: "places", label: "Places" }, { value: "mining", label: "Mining" }, { value: "trade", label: "Trade" }]} />

      {groundBody && <GroundPanel body={ix.byId.get(st.surf)?.n ?? st.surf} zone={groundBody} providers={ix.minesAt.get(st.surf) ?? []} ores={ix.D.mining.ores}
        zn={st.zn} onZn={(zn) => set({ zn })} ore={st.tab === "mining" ? st.ore : ""} />}
      {st.tab === "places" && (
        <>
          {surfSites.length > 0 && <SiteFinders ix={ix} sites={surfSites} on={st.sf} onChange={(sf) => set({ sf })} />}
          {surfSites.length > 0 && <SiteCats body={ix.byId.get(st.surf)?.n ?? st.surf} sites={surfSites} shown={st.sc} onShown={(sc) => set({ sc })} />}
          <AmenityFinder ix={ix} st={st} set={set} go={go} />
          <Fold title="Layers" meta={`${LAYERS.filter((l) => layers.has(l.id)).length} of ${LAYERS.length} on${st.hid ? " · hidden shown" : ""}`}>
            <div role="group" aria-label="Layers" className="flex flex-col">
              {LAYERS.map((l) => (
                <Checkbox key={l.id} checked={layers.has(l.id)} onCheckedChange={(on) => set({ layers: toggle<LayerId>(st.layers, l.id, on) })} help={l.hint}
                  label={<span className={`inline-flex items-center gap-2 ${counts[l.id] ? "" : "opacity-55"}`} title={counts[l.id] ? undefined : `None in ${st.sys}`}><Swatch v={l.color} />{l.label} <span className="font-mono text-xs text-muted tabular-nums">{counts[l.id]}</span></span>} />
              ))}
            </div>
            <div className="mt-1 flex gap-1.5">
              <Button size="xs" variant="ghost" onClick={() => set({ layers: LAYERS.map((l) => l.id) })}>All</Button>
              <Button size="xs" variant="ghost" onClick={() => set({ layers: ["bodies"] })}>Bodies only</Button>
            </div>
            <div className="mt-2"><Switch label="Show places hidden on the in-game map" checked={st.hid} onCheckedChange={(hid) => set({ hid })} /></div>
          </Fold>
          <Fold title="Zones & view" meta={st.zones.length || st.tilt ? [st.zones.length ? `${st.zones.length} on` : "", st.tilt ? "tilted" : ""].filter(Boolean).join(" · ") : "off"}>
            <div role="group" aria-label="Zones" className="flex flex-col">
            {ZONES.map((z) => (
              <Checkbox key={z.id} checked={zones.has(z.id)} onCheckedChange={(on) => set({ zones: toggle<ZoneId>(st.zones, z.id, on) })} help={z.hint}
                label={<span className="inline-flex items-center gap-2"><Swatch v={z.color} />{z.label} <span className="font-mono text-xs text-muted tabular-nums">{zoneCounts[z.id]}</span></span>} />
            ))}
            </div>
            <Note>Radii from the star map records. Armistice and jammer zones are kilometres wide: zoom in to a station to see them.</Note>
            <div className="mt-2"><Switch label="Tilt the view" checked={st.tilt} onCheckedChange={(tilt) => set({ tilt })} /></div>
          </Fold>
          <Note>Hover a place for what it has. Drag to pan, wheel or pinch to zoom, right-drag or shift-drag to turn. Double-click a planet or moon for its surface; there it flies in.</Note>
        </>
      )}

      {st.tab === "mining" && <MiningPanel ix={ix} st={st} set={set} go={go} />}
      {st.tab === "trade" && <TradePanel ix={ix} st={st} set={set} go={go} items={items} itemsErr={itemsErr} />}
    </div>
  );
}

/** a section of the rail that stays shut until asked for: its heading says what is on inside */
function Fold({ title, meta, children }: { title: string; meta: string; children: ReactNode }) {
  return (
    <details className="group border-t border-line/60 pt-2">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded focus-visible:outline-2 focus-visible:outline-accent-400 pointer-coarse:py-1.5 [&::-webkit-details-marker]:hidden">
        <SectionHeading as="h2" className="mb-0">{title}</SectionHeading>
        <span className="inline-flex items-center gap-1.5 text-xs text-muted">{meta}<ChevronDown aria-hidden className="h-3.5 w-3.5 transition-transform duration-200 group-open:rotate-180" /></span>
      </summary>
      <div className="mt-2">{children}</div>
    </details>
  );
}

function AmenityFinder({ ix, st, set, go }: Pick<Props, "ix" | "st" | "set" | "go">) {
  const groups = useMemo(() => amenityGroups(ix), [ix]);
  const hits = useMemo(() => placesWithAmenities(ix, st.am)
    .sort((a, b) => Number(a.s !== st.sys) - Number(b.s !== st.sys) || a.s.localeCompare(b.s) || a.n.localeCompare(b.n, "en", { numeric: true })), [ix, st.am, st.sys]);
  const quick = useMemo(() => quickAmenities(ix), [ix]);
  const picked = new Set(st.am);
  const flip = (id: string, on: boolean) => set({ am: on ? [...st.am.filter((x) => x !== id), id] : st.am.filter((x) => x !== id) });
  if (!groups.length) return null;
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="mb-1 p-0"><SectionHeading as="h2" className="mb-0">Find by amenity</SectionHeading></legend>
      <div role="group" aria-label="Common amenities" className="flex flex-wrap gap-1">
        {quick.map((o) => (
          <Button key={o.id} size="xs" active={picked.has(o.id)} onClick={() => flip(o.id, !picked.has(o.id))} title={`Ring the ${o.n} places with: ${o.label}`}>
            {o.label} <span className="font-mono font-normal text-muted tabular-nums">{o.n}</span>
          </Button>
        ))}
      </div>
      <details className="group mt-1">
        <summary className="cursor-pointer select-none rounded px-1 py-1 text-xs text-muted hover:text-fg pointer-coarse:py-2.5">
          All {groups.reduce((n, g) => n + g.opts.length, 0)} amenities (hangars, pads, shops…)
        </summary>
        <div className="mt-1 flex flex-col gap-1.5">
          {groups.map((g) => (
            <div key={g.label} role="group" aria-label={g.label} className="flex flex-col">
              <span className="text-xs text-muted">{g.label}</span>
              {g.opts.map((o) => (
                <Checkbox key={o.id} checked={picked.has(o.id)} onCheckedChange={(on) => flip(o.id, on)}
                  label={<span className="inline-flex items-baseline gap-2">{o.label} <span className="font-mono text-xs text-muted tabular-nums">{o.n}</span></span>} />
              ))}
            </div>
          ))}
          <Note>From the game's star map records, all systems. It flags freight elevators, loading docks and refineries; it has no flag for auto-loading.</Note>
        </div>
      </details>
      {st.am.length > 0 && (
        <>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="text-xs text-muted">{st.am.length > 1 ? "Places with all of them" : "Places with it"} · {hits.length}</span>
            <Button size="xs" variant="ghost" onClick={() => set({ am: [] })}>Clear</Button>
          </div>
          {hits.length === 0 && <Note>No place has all of these.</Note>}
          <ol className="m-0 flex max-h-72 list-none flex-col overflow-y-auto p-0 text-xs">
            {hits.map((l) => (
              <li key={l.id}>
                <button type="button" onClick={() => go(l.id)} className="flex w-full items-baseline justify-between gap-2 rounded px-1 py-1 text-left hover:bg-elevated/60 pointer-coarse:py-2.5">
                  <span className="min-w-0 truncate text-fg/90">{l.n}</span>
                  <span className="shrink-0 text-muted">{l.s}{!ix.world.has(l.id) && " · not on map"}</span>
                </button>
              </li>
            ))}
          </ol>
          <Switch label="Only show these on the map" checked={st.only} onCheckedChange={(only) => set({ only })} />
        </>
      )}
    </fieldset>
  );
}

function MiningPanel({ ix, st, set, go }: Pick<Props, "ix" | "st" | "set" | "go">) {
  const opts = useMemo(() => [{ value: "", label: "No ore picked" }, ...oreOptions(ix.D.mining)], [ix]);
  // this system's places first (each kind keeps its share order)
  const hits = useMemo(() => (st.ore ? rankOre(ix.D.mining, st.ore) : []).map((h, i) => ({ h, i })).sort((a, b) => Number(a.h.s !== st.sys) - Number(b.h.s !== st.sys) || a.i - b.i).map(({ h }) => h), [ix, st.ore, st.sys]);
  const spots = st.ore ? ix.D.mining.spots[st.ore] ?? [] : [];
  return (
    <div className="flex flex-col gap-2">
      <div>
        <label htmlFor="map-ore" className="mb-1 block text-xs text-muted">Ore finder</label>
        <Combobox id="map-ore" aria-label="Pick an ore" placeholder="Pick an ore…" options={opts} value={st.ore} onValueChange={(ore) => set({ ore })} />
      </div>
      {!st.ore && <Note>Pick an ore to ring every planet, moon and field it spawns at on the map, ranked by spawn share. Click a planet or moon for its full ore list.</Note>}
      {st.ore && MINE_KINDS.map((k) => {
        const rows = hits.filter((h) => h.kind === k);
        if (!rows.length) return null;
        return (
          <div key={k}>
            <SectionHeading as="h3" className="mb-1">{MINE_LABEL[k]} · {rows.length}</SectionHeading>
            <ol className="m-0 flex list-none flex-col p-0 text-xs">
              {rows.map((h) => (
                <li key={h.key + h.kind}>
                  <button type="button" disabled={!h.at} onClick={() => h.at && go(h.at)}
                    title={h.at ? undefined : "No single place on the map: the provider is shared (Lagrange points, asteroid fields)"}
                    className="flex w-full items-baseline justify-between gap-2 rounded px-1 py-1 text-left enabled:hover:bg-elevated/60 disabled:cursor-default pointer-coarse:py-2.5">
                    <span className="min-w-0 truncate text-fg/90">{h.place}{h.s && h.s !== st.sys ? <span className="text-muted"> · {h.s}</span> : null}{!h.at && <span className="text-muted"> · not on map</span>}</span>
                    <span className="shrink-0 font-mono text-muted tabular-nums">{h.min}–{h.max}% · <b className="font-medium text-fg">{fmtShare(h.share)}</b></span>
                  </button>
                </li>
              ))}
            </ol>
          </div>
        );
      })}
      {spots.length > 0 && <Note>Also placed by hand at: {spots.map((s) => s.place).join(", ")}.</Note>}
      {st.ore && <Note>Spawn share sums the game's group × rock probabilities over a place's spawn groups. Ship, ROC and hand groups are not normalised against each other: compare within one list only.</Note>}
    </div>
  );
}

function TradePanel({ ix, st, set, go, items, itemsErr }: Pick<Props, "ix" | "st" | "set" | "go" | "items" | "itemsErr">) {
  const uex = ix.D.uex;
  const typeOpts = useMemo(() => [{ value: "", label: "No terminal type" }, ...TERM_TYPES.map((t) => ({ value: t.id, label: `${t.label} (${placesWithType(ix, t.id).size})` }))], [ix]);
  const itemOpts = useMemo(() => [{ value: "", label: "No item picked" }, ...(items?.items ?? []).map(([n]) => ({ value: n, label: n }))], [items]);
  const offers = useMemo(() => (st.item ? offersFor(items, ix, st.item) : []), [items, ix, st.item]);
  if (!uex) return <Note>No UEX snapshot in this bake.</Note>;
  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 rounded-md border border-warning/40 bg-warning/10 px-2.5 py-1.5 text-xs text-fg/90">
        <b className="font-semibold text-warning-ink">UEX community data</b>, snapshot {snapDate(uex.fetched)}, not from the game files.
        {uex.channel !== ix.D.channel && <> PTU has no UEX snapshot: these are the {uex.channel.toUpperCase()} terminals.</>}
        {" "}It lists terminals, not commodity prices.
      </p>
      <div>
        <label htmlFor="map-tt" className="mb-1 block text-xs text-muted">Places with a terminal of type</label>
        <Select id="map-tt" aria-label="Terminal type" options={typeOpts} value={st.tt} onValueChange={(tt) => set({ tt, item: "" })} />
      </div>
      <div>
        <label htmlFor="map-item" className="mb-1 block text-xs text-muted">Item price finder (UEX {items ? snapDate(items.fetched) : "…"})</label>
        {itemsErr ? <Note className="text-critical-ink">Couldn't load UEX item prices: {itemsErr}</Note>
          : <Combobox id="map-item" aria-label="Pick an item" placeholder={items ? "Search items…" : "Loading items…"} options={itemOpts} value={st.item} onValueChange={(item) => set({ item, tt: "" })} />}
      </div>
      {st.tt && !st.item && (() => {
        const ids = [...placesWithType(ix, st.tt)].map((id) => ix.byId.get(id)!).filter(Boolean)
          .sort((a, b) => Number(a.s !== st.sys) - Number(b.s !== st.sys) || a.s.localeCompare(b.s) || a.n.localeCompare(b.n));
        return (
          <ol className="m-0 flex list-none flex-col p-0 text-xs">
            {ids.map((l) => (
              <li key={l.id}>
                <button type="button" onClick={() => go(l.id)} className="flex w-full items-baseline justify-between gap-2 rounded px-1 py-1 text-left hover:bg-elevated/60 pointer-coarse:py-2.5">
                  <span className="min-w-0 truncate text-fg/90">{l.n}</span>
                  <span className="shrink-0 text-muted">{l.s}{(ix.termsAt.get(l.id) ?? []).filter((t) => t.t === st.tt).length > 1 ? ` · ${(ix.termsAt.get(l.id) ?? []).filter((t) => t.t === st.tt).length} terminals` : ""}</span>
                </button>
              </li>
            ))}
          </ol>
        );
      })()}
      {st.item && (
        <ol className="m-0 flex list-none flex-col p-0 text-xs">
          {offers.length === 0 && <li className="text-muted">No UEX price for it.</li>}
          {offers.slice(0, 60).map((o) => {
            const at = o.terminal?.at, loc = at ? ix.byId.get(at) : undefined;
            return (
              <li key={o.tid}>
                <button type="button" disabled={!at} onClick={() => at && go(at)} className="flex w-full items-baseline justify-between gap-2 rounded px-1 py-1 text-left enabled:hover:bg-elevated/60 disabled:cursor-default pointer-coarse:py-2.5">
                  <span className="min-w-0 truncate text-fg/90">{o.terminal?.shop ?? o.terminal?.n ?? `terminal ${o.tid}`}{loc ? <span className="text-muted"> · {loc.n}{loc.s !== st.sys ? `, ${loc.s}` : ""}</span> : null}</span>
                  <span className="shrink-0 font-mono tabular-nums text-fg">{fmtAuec(o.buy)}{o.sell ? <span className="text-muted"> / sells {fmtAuec(o.sell)}</span> : null}</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {!st.item && !st.tt && <Note>Pick a terminal type or an item to ring the places on the map. Click a station or city for its terminal list. Commodity prices aren't in the snapshot; the game's star map also flags commodity trading and refineries under Amenities.</Note>}
    </div>
  );
}
