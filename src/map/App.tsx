// Game map page (map.html): system map per star system, surface drill-down, mining / zones / trade layers.
// LIVE / PTU like the other pages; the whole view lives in the URL (a link is a share) and in localStorage.
import { CircleDot, Filter, Info, Link2, Maximize2, Minus, Mountain, PanelLeftClose, PanelLeftOpen, Plus, RotateCcw, SlidersHorizontal, Triangle, X } from "lucide-react";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { indexMap, mergePlaces, SYSTEMS, type Index, type SystemId, type UexItems } from "./data.ts";
import { amenityIds, amenityLabel, placesWithAmenities } from "./amenities.ts";
import { Controls } from "./Controls.tsx";
import { Details } from "./Details.tsx";
import { HoverCard } from "./HoverCard.tsx";
import { oreHeat } from "./mining.ts";
import { shown, surfaceSites, systemScene, unplacedUnder } from "./scene.ts";
import { DEFAULT_STATE, mergeState, parseState, toSearch, ZONES, type MapState, type ZoneId } from "./state.ts";
import { SurfaceCanvas } from "./SurfaceCanvas.tsx";
import { SystemCanvas, type CanvasHandle } from "./SystemCanvas.tsx";
import { fmtAlt, fmtTexel } from "./terrain.ts";
import { useTerrain, useTerrainIndex } from "./terrainLoad.ts";
import { itemPlaces, offersFor, placesWithType, termLabel } from "./trade.ts";
import { useChannels, type Channel } from "../shared/channels.ts";
import { loadJson, saveJsonDebounced } from "../shared/persist.ts";
import { ActionButton, AppBar, type AppBarProps } from "../ui/AppBar.tsx";
import { useAppBarSlot } from "../ui/appBarSlot.ts";
import { Button } from "../ui/Button.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { Select } from "../ui/Select.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { Tooltip, TooltipProvider } from "../ui/Tooltip.tsx";
import { RAIL_QUERY, useMediaQuery } from "../ui/useMediaQuery.ts";

const SKEY = "starorg:map:v1";
const HEAT = { ore: "--color-warning", trade: "--color-nominal", amenity: "--color-chart-3" };

export function App() {
  const { list: chans, ready: chansReady, known } = useChannels("map");
  const [st, setSt] = useState<MapState>(() => mergeState(loadJson<MapState>(SKEY), parseState(location.search)));
  const set = useCallback((p: Partial<MapState>) => setSt((s) => ({ ...s, ...p })), []);
  const chan = chans.find((c) => c.id === st.channel) ?? chans.find((c) => c.id === "live") ?? chans[0];
  const [loadedChan, setLoadedChan] = useState<Channel | null>(null);
  const shownChan = loadedChan ?? chan;
  const [ix, setIx] = useState<Index | null>(null);
  const [err, setErr] = useState("");
  const [switchErr, setSwitchErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [nonce, setNonce] = useState(0);
  const cur = useRef<{ ix: Index | null; loaded: Channel | null }>({ ix: null, loaded: null });
  cur.current = { ix, loaded: loadedChan };

  // ---- data ----
  const file = chansReady ? chan.file : "";
  useEffect(() => {
    if (!file) return;
    if (cur.current.ix && cur.current.loaded?.file === file) { setLoading(false); return; }
    const want = chan;
    const ctl = new AbortController();
    setLoading(true);
    // places only the planet containers hold (Nyx I's settlements); the map works without them
    const extra = fetch(`${import.meta.env.BASE_URL}terrain/places.json`, { signal: ctl.signal }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    Promise.all([fetch(`${import.meta.env.BASE_URL}${file}`, { signal: ctl.signal }).then((r) => { if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`); return r.json(); }), extra])
      .then(([raw, places]: [unknown, unknown]) => {
        mergePlaces(raw, places);
        const nix = indexMap(raw);
        if (!nix.D.locations.length) throw new Error(`${file}: no locations`);
        // keep what still exists in this bake
        setSt((s) => {
          const sel = nix.byId.has(s.sel) ? s.sel : "";
          const surfL = nix.byId.get(s.surf);
          const surf = surfL && (surfL.k === "planet" || surfL.k === "moon") ? s.surf : "";
          const sys = sel ? nix.byId.get(sel)!.s : surf ? surfL!.s : s.sys;
          const ore = s.ore && nix.D.mining.ores[s.ore] ? s.ore : "";
          const known = amenityIds(nix), am = s.am.filter((a) => known.has(a));
          return { ...s, sel, surf, sys, ore, am: am.length === s.am.length ? s.am : am, channel: want.id };
        });
        setIx(nix);
        setLoadedChan(want);
        setErr("");
        setSwitchErr("");
      })
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        const msg = String(e.message || e), was = cur.current.loaded;
        if (cur.current.ix && was) { setSwitchErr(`Couldn't load ${want.label} data (${msg}); still showing ${was.label}.`); set({ channel: was.id }); }
        else setErr(msg);
      })
      .finally(() => { if (!ctl.signal.aborted) setLoading(false); });
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, nonce]);

  // UEX item prices: loaded once, when the trade panel (or a shared item link) needs them
  const [items, setItems] = useState<UexItems | null>(null);
  const [itemsErr, setItemsErr] = useState("");
  const needItems = st.tab === "trade" || !!st.item;
  useEffect(() => {
    if (!needItems || items) return;
    const ctl = new AbortController();
    fetch(`${import.meta.env.BASE_URL}map-uex.json`, { signal: ctl.signal })
      .then((r) => { if (!r.ok) throw new Error(`map-uex.json: HTTP ${r.status}`); return r.json(); })
      .then((j: UexItems) => { setItems({ ...j, items: Array.isArray(j?.items) ? j.items : [] }); setItemsErr(""); })
      .catch((e: Error) => { if (e.name !== "AbortError") setItemsErr(String(e.message || e)); });
    return () => ctl.abort();
  }, [needItems, items]);

  // ---- URL + saved view ----
  useEffect(() => {
    if (!ix) return;
    const next = `${location.pathname}?${toSearch(st)}${location.hash}`;
    if (next !== `${location.pathname}${location.search}${location.hash}`) history.replaceState(null, "", next);
    saveJsonDebounced(SKEY, st);
  }, [ix, st]);

  // ---- derived ----
  const wide = useMediaQuery(RAIL_QUERY);
  // room for the details beside the map; under it they open as a sheet so they are never below the fold
  const roomy = useMediaQuery("(min-width: 1280px)");
  const layers = useMemo(() => new Set(st.layers), [st.layers]);
  const zones = useMemo(() => new Set<ZoneId>(st.zones), [st.zones]);
  const ore = st.tab === "mining" ? st.ore : "";
  const am = useMemo(() => (st.tab === "places" ? st.am : []), [st.tab, st.am]);
  const offers = useMemo(() => (ix && st.tab === "trade" && st.item ? offersFor(items, ix, st.item) : []), [ix, st.tab, st.item, items]);
  const heat = useMemo(() => {
    if (!ix) return null;
    if (ore) return oreHeat(ix, ore);
    if (st.tab === "trade" && st.item) {
      const m = itemPlaces(offers), best = Math.min(...[...m.values()].filter(isFinite));
      return new Map([...m].map(([k, v]) => [k, isFinite(v) && isFinite(best) && v > 0 ? best / v : 0.3]));
    }
    if (st.tab === "trade" && st.tt) return new Map([...placesWithType(ix, st.tt)].map((k) => [k, 1]));
    if (am.length) return new Map(placesWithAmenities(ix, am).map((l) => [l.id, 1]));
    return null;
  }, [ix, ore, st.tab, st.item, st.tt, offers, am]);
  /** CSS variable of the highlight colour (canvases resolve it) */
  const heatColor = ore ? HEAT.ore : am.length ? HEAT.amenity : HEAT.trade;
  /** "only matches": a finder is ringing places and the rest are taken off the map (bodies stay, to place them) */
  const only = st.only && !!heat && heat.size > 0;
  const scene = useMemo(() => {
    if (!ix) return [];
    const keep = new Set<string>([st.sel, ...(heat?.keys() ?? [])]);
    const all = systemScene(ix, st.sys, layers, st.hid, keep);
    return only ? all.filter(({ l }) => keep.has(l.id) || l.k === "star" || l.k === "planet" || l.k === "moon") : all;
  }, [ix, st.sys, layers, st.hid, st.sel, heat, only]);
  const surfBody = ix && st.surf ? ix.byId.get(st.surf) : undefined;
  const reliefIx = useTerrainIndex();
  const { terrain, err: reliefErr } = useTerrain(reliefIx, surfBody?.id ?? "", surfBody?.body?.radius ?? surfBody?.r ?? 0);
  const hasRelief = useCallback((id: string) => !!reliefIx?.bodies[id], [reliefIx]);
  const sites = useMemo(() => (ix && surfBody ? surfaceSites(ix, surfBody.id).filter((s) => s.l.id === st.sel || heat?.has(s.l.id) || (!only && shown(s.l, layers, st.hid) && (!st.pads || !!s.l.pads))) : []), [ix, surfBody, layers, st.hid, st.sel, st.pads, heat, only]);
  // every planet and moon of the system that has a surface to open: relief, or places on it
  const surfaces = useMemo(() => {
    if (!ix) return [];
    const count = new Map<string, number>();
    for (const l of ix.D.locations) if (l.tw && l.loc) count.set(l.tw, (count.get(l.tw) ?? 0) + 1);
    const ok = (l: { id: string }) => ix.world.has(l.id) && (!!reliefIx?.bodies[l.id] || !!count.get(l.id));
    const bodies = (ix.bySystem.get(st.sys) ?? []).filter((l) => l.k === "planet" || l.k === "moon");
    const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id, "en", { numeric: true });
    const opt = (l: (typeof bodies)[number], group: string) => ({ value: l.id, group, short: l.n, label: <span className="inline-flex w-full items-baseline justify-between gap-3">{l.n}<span className="font-mono text-xs text-muted tabular-nums">{count.get(l.id) ?? 0}{reliefIx?.bodies[l.id] ? "" : " · no relief"}</span></span> });
    return bodies.filter((l) => l.k === "planet").sort(byId).flatMap((p) => [
      ...(ok(p) ? [opt(p, "Planets")] : []),
    ]).concat(bodies.filter((l) => l.k === "moon" && ok(l)).sort(byId).map((m) => opt(m, `Moons of ${ix.byId.get(m.p ?? "")?.n ?? st.sys}`)));
  }, [ix, st.sys, reliefIx]);
  const padSites = useMemo(() => (ix && surfBody ? ix.D.locations.filter((l) => l.tw === surfBody.id && l.pads).length : 0), [ix, surfBody]);
  const zoneCounts = useMemo(() => {
    const out = { arm: 0, mon: 0, jam: 0 } as Record<ZoneId, number>;
    for (const l of ix?.bySystem.get(st.sys) ?? []) for (const z of ZONES) if (l[z.id] && ix!.world.has(l.id)) out[z.id]++;
    return out;
  }, [ix, st.sys]);

  // ---- selection / camera ----
  const canvas = useRef<CanvasHandle>(null);
  const flyReq = useRef("");
  const [detailOpen, setDetailOpen] = useState(false);
  const [railOpen, setRailOpen] = useState(false);
  const [railShown, setRailShown] = useState(true);
  const go = useCallback((id: string, fly = true) => {
    const x = cur.current.ix;
    const l = x?.byId.get(id);
    if (!l) { set({ sel: "" }); return; }
    setSt((s) => {
      const keepSurf = s.surf && (l.tw === s.surf || l.id === s.surf);
      return { ...s, sel: id, sys: l.s, surf: keepSurf ? s.surf : "" };
    });
    if (fly) { flyReq.current = id; setRailOpen(false); }
    if (!wideRef.current) setDetailOpen(true);
  }, [set]);
  const wideRef = useRef(wide);
  wideRef.current = wide;
  useEffect(() => {
    const id = flyReq.current;
    if (!id) return;
    flyReq.current = "";
    canvas.current?.flyTo(id);
  });
  /** camera to a place (leaving a surface it isn't on) */
  const fly = useCallback((id: string) => {
    flyReq.current = id;
    setDetailOpen(false);
    setSt((s) => ({ ...s, surf: s.surf && cur.current.ix?.byId.get(id)?.tw !== s.surf && id !== s.surf ? "" : s.surf }));
  }, []);
  const onPick = useCallback((id: string) => (id ? go(id, false) : set({ sel: "" })), [go, set]);
  const onSurface = useCallback((body: string, site?: string) => {
    set({ surf: body, sel: site ?? cur.current.ix?.byId.get(body)?.id ?? body });
    if (site) flyReq.current = site;
  }, [set]);

  const copyLink = () => {
    navigator.clipboard?.writeText(location.href).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); }).catch(() => {});
  };
  const [copied, setCopied] = useState(false);
  const slot = useAppBarSlot();
  const railOpener = useRef<HTMLButtonElement>(null);
  const detailOpener = useRef<HTMLButtonElement>(null);

  const version: AppBarProps["version"] = {
    value: shownChan.id,
    onChange: (id) => { setSwitchErr(""); set({ channel: id }); },
    options: [...known, ...chans.filter((c) => !known.some((x) => x.id === c.id))].map((c) => {
      const have = chans.find((x) => x.id === c.id);
      return { id: c.id, label: have?.label ?? c.label, disabled: !have, title: have ? `${have.label} game data ${have.build ?? ""}` : `${c.label}: not baked yet` };
    }),
    note: <span title="game data build">{ix?.D.build ?? chan.build ?? ""}{loading && ix ? ` · loading ${chan.label}…` : ""}</span>,
  };
  const actions = (
    <>
      <ActionButton icon={<Link2 aria-hidden className="h-3.5 w-3.5" />} label="Copy link" onClick={copyLink} confirm={copied ? "Link copied" : undefined} hint="Copy a link to this exact view (system, place, layers, finders)" />
      <ActionButton icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} label="Reset" onClick={() => { setSt({ ...DEFAULT_STATE, channel: shownChan.id }); flyReq.current = ""; canvas.current?.fit(); }} hint="Back to the default view (keeps LIVE / PTU)" />
    </>
  );
  const selL = ix?.byId.get(st.sel);
  const summary = ix ? <span className="text-fg/85">{st.sys}{surfBody ? ` › ${surfBody.n}` : ""}{selL && selL.id !== surfBody?.id ? ` · ${selL.n}` : ""}</span> : undefined;
  const appBar = <AppBar page="map" title="Map" version={version} summary={summary} actions={actions} />;

  if (!ix) {
    return (
      <TooltipProvider>
        {appBar}
        <main className="mx-auto max-w-[1680px] px-4 py-10">
          {err ? (
            <div role="alert" className="card max-w-xl border-critical/40 p-5">
              <p className="m-0 font-orbitron text-sm font-bold uppercase tracking-wider text-critical-ink">Couldn't load map data</p>
              <p className="mt-2 font-mono text-xs text-muted">{err}</p>
              <div className="mt-3 flex gap-2">
                <Button onClick={() => setNonce((n) => n + 1)}>Retry</Button>
                {chan.id !== "live" && chans.some((c) => c.id === "live") && <Button variant="ghost" onClick={() => set({ channel: "live" })}>Load LIVE instead</Button>}
              </div>
            </div>
          ) : <p className="font-mono text-sm text-muted">Loading game data…</p>}
        </main>
      </TooltipProvider>
    );
  }

  const rail = <Controls ix={ix} st={st} set={set} go={go} items={items} itemsErr={itemsErr} zoneCounts={zoneCounts} />;
  const details = selL ? (
    <Details ix={ix} id={selL.id} am={am} onAmenity={(a) => set({ tab: "places", am: st.tab === "places" && st.am.includes(a) ? st.am.filter((x) => x !== a) : [...(st.tab === "places" ? st.am : []), a] })} onSelect={(id) => go(id)} onFly={fly} onSurface={(b, s) => { onSurface(b, s); setDetailOpen(false); }} inSurface={st.surf} hasRelief={hasRelief} />
  ) : (
    <p className="m-0 text-sm text-muted">Click a place on the map, or search for one, to see what it is, its zones, what you can mine there and its trade terminals.</p>
  );
  const tip = (id: string) => <HoverCard ix={ix} id={id} />;
  const unplaced = surfBody ? unplacedUnder(ix, surfBody.id) : [];
  const orbiting = sites.filter((s) => s.orbit);
  const legendHeat = heat && heat.size > 0 && (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted">
      <i aria-hidden className="inline-block h-2.5 w-2.5 rounded-full border-2" style={{ borderColor: `var(${heatColor})` }} />
      {(() => {
        const here = [...heat.keys()].filter((id) => ix.byId.get(id)?.s === st.sys).length;
        const what = ore ? ix.D.mining.ores[ore]?.n ?? ore : am.length ? am.map((a) => amenityLabel(ix, a)).join(" + ") : st.item ? st.item : termLabel(st.tt);
        return `${what}: ${here} in ${st.sys}${heat.size > here ? `, ${heat.size - here} elsewhere` : ""}${ore || am.length ? "" : " (UEX)"}`;
      })()}
    </span>
  );

  // the map fills the window under the header; search / layers, the tools and the selected place float over it
  const PANEL = "card backdrop-blur-md";
  const dock = wide && railShown, floatDetails = roomy && !!selL;
  const about = (
    <details className="group border-t border-line/60 pt-2 text-xs text-muted">
      <summary className="cursor-pointer list-none rounded hover:text-fg focus-visible:outline-2 focus-visible:outline-accent-400 pointer-coarse:py-2 [&::-webkit-details-marker]:hidden">
        <span className="underline decoration-dotted underline-offset-2">About this data</span> · {ix.D.channel.toUpperCase()} {ix.D.build}
      </summary>
      <div className="mt-1.5 flex flex-col gap-1.5">
        {surfBody && terrain && (
          <p className="m-0">
            Relief: the game's own global height map of {surfBody.n} ({reliefIx?.build ? `LIVE ${reliefIx.build}` : "game files"}), {fmtAlt(terrain.lo)} to {fmtAlt(terrain.hi)}, one sample every {fmtTexel(terrain.texel)} at the equator.
            It shows ranges, basins and plains; the game adds finer ground on top, so a single ridge or a landing spot's slope is not in it.{terrain.m.sea ? " Blue: at or under 0 m on a body with an ocean." : ""}
          </p>
        )}
        {surfBody && sites.some((x) => x.l.gen) && (
          <p className="m-0">
            {surfBody.n}'s settlements, camps, caves and regions are read from the planet's own container in the game archive{reliefIx?.build ? ` (LIVE ${reliefIx.build})` : ""}: the star map lists them without a position. A place's details give its landing pads, when it is built with any.
          </p>
        )}
        {surfBody && terrain === undefined && reliefIx && <p className="m-0">No height map for {surfBody.n} in the game files (gas giant or city planet).</p>}
        <p className="m-0">Star map, bodies and mining spawns from the game files. Places that turn with a planet are drawn where the files put them; in game they move as it turns.</p>
      </div>
    </details>
  );
  const railFull = (
    <div className="flex flex-col gap-3">
      {rail}
      {surfBody && (orbiting.length > 0 || unplaced.length > 0) && (
        <p className="m-0 border-t border-line/60 pt-2 text-xs text-muted">
          <span className="text-fg/85">{sites.filter((x) => !x.orbit).length} places on {surfBody.n}.</span>{" "}
          {orbiting.length > 0 && <>In orbit (not on the globe): {orbiting.map((x, i) => <span key={x.l.id}>{i > 0 && ", "}<button type="button" className="text-fg/85 hover:text-accent-300 hover:underline" onClick={() => go(x.l.id, false)}>{x.l.n}</button></span>)}. </>}
          {unplaced.length > 0 && <>{unplaced.length} more with no position in the game files (listed under the body's details).</>}
        </p>
      )}
      {about}
    </div>
  );
  const tool = (label: string, icon: React.ReactNode, onClick: () => void, opts: { active?: boolean; disabled?: boolean } = {}) => (
    <Tooltip content={label} side="left"><Button size="icon" variant="ghost" aria-label={label} aria-pressed={opts.active} active={opts.active} disabled={opts.disabled} onClick={onClick}>{icon}</Button></Tooltip>
  );
  const ic = "h-4 w-4";
  return (
    <TooltipProvider>
      <a href="#map" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-accent focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-white">Skip to the map</a>
      {appBar}
      {!wide && slot && createPortal(
        <Button ref={railOpener} variant="secondary" onClick={() => setRailOpen(true)} icon={<SlidersHorizontal aria-hidden className="h-3.5 w-3.5" />} aria-haspopup="dialog" aria-expanded={railOpen} aria-label="Search, layers and finders" title="Search, layers and finders">
          <span className="max-sm:sr-only">Search & layers</span>
        </Button>, slot)}
      <main className="relative h-[calc(100dvh-var(--hdr,4rem))] min-h-[460px] overflow-hidden bg-void"
        style={{ "--map-l": dock ? "21.5rem" : "0px", "--map-r": floatDetails ? "27.25rem" : "3.5rem" } as React.CSSProperties}>
        <section id="map" tabIndex={-1} aria-label="Map" className="absolute inset-0">
          <h2 className="sr-only">{surfBody ? `${surfBody.n} surface` : `${st.sys} system`}</h2>
          {surfBody ? (
            <SurfaceCanvas ref={canvas} body={surfBody} sites={sites} sel={st.sel} heat={heat} heatColor={heatColor} onPick={onPick} tip={tip} terrain={reliefErr ? undefined : terrain} relief={st.relief} peaks={st.peaks} className="h-full w-full" />
          ) : (
            <SystemCanvas ref={canvas} ix={ix} sys={st.sys} scene={scene} zones={zones} tilt={st.tilt} om={layers.has("om")} sel={st.sel} heat={heat} heatColor={heatColor}
              onPick={onPick} onDrill={(id) => onSurface(id)} tip={tip} className="h-full w-full" />
          )}
        </section>

        {dock && <aside aria-label="Search, layers and finders" className={`${PANEL} absolute top-3 bottom-3 left-3 w-80 overflow-y-auto p-3`}>{railFull}</aside>}

        {/* where you are: system, then the planet or moon */}
        <div className="pointer-events-none absolute top-3 right-[calc(var(--map-r)+0.75rem)] left-[calc(var(--map-l)+0.75rem)] flex flex-wrap items-start gap-2 max-sm:right-14 max-sm:left-2 max-sm:top-2">
          <div className={`${PANEL} pointer-events-auto flex items-center gap-1 p-1`}>
            {wide && tool(railShown ? "Hide search and layers" : "Show search and layers", railShown ? <PanelLeftClose aria-hidden className={ic} /> : <PanelLeftOpen aria-hidden className={ic} />, () => setRailShown((v) => !v))}
            <SegmentedControl<SystemId> aria-label="Star system" value={st.sys} onValueChange={(sys) => set({ sys, sel: "", surf: "" })} className="border-0 bg-transparent"
              options={SYSTEMS.map((x) => ({ value: x, label: x, disabled: !(ix.bySystem.get(x)?.length) }))} />
            {surfaces.length > 0 && (
              <Select aria-label="Planet or moon surface" size="sm" className="w-44 max-sm:w-32" value={st.surf} onValueChange={(id) => { if (id) onSurface(id); else { flyReq.current = st.surf; set({ surf: "" }); } }}
                options={[{ value: "", label: `${st.sys} system (whole map)`, short: "Open a surface…" }, ...surfaces]} />
            )}
          </div>
          {legendHeat && <div className={`${PANEL} pointer-events-auto flex min-h-10 items-center gap-2 px-3 py-1`}>{legendHeat}<Button size="xs" variant="ghost" active={st.only} icon={<Filter aria-hidden className="h-3.5 w-3.5" />} onClick={() => set({ only: !st.only })} title={st.only ? "Show the other places again (dimmed)" : "Hide every place that doesn't match"}>Only matches</Button></div>}
          {switchErr && <div role="alert" className={`${PANEL} pointer-events-auto flex items-center gap-2 border-critical/50 px-3 py-1.5 text-sm`}><span>{switchErr}</span><Button size="xs" variant="ghost" onClick={() => setSwitchErr("")}>Dismiss</Button></div>}
          {surfBody && reliefErr && <div role="alert" className={`${PANEL} pointer-events-auto px-3 py-2 text-xs text-warning`}>Couldn't load the relief of {surfBody.n} ({reliefErr}).</div>}
        </div>

        {/* map tools */}
        <div className="absolute top-3 right-3 flex flex-col gap-2 max-sm:top-2 max-sm:right-2">
          {surfBody && (terrain !== undefined || padSites > 0) && (
            <div role="group" aria-label="Surface layers" className={`${PANEL} flex flex-col gap-0.5 p-1`}>
              {terrain !== undefined && tool(st.relief ? "Hide the relief (plain globe)" : "Show the relief: altitude tint, hill shading, contour lines", <Mountain aria-hidden className={ic} />, () => set({ relief: !st.relief }), { active: st.relief })}
              {terrain !== undefined && tool(st.peaks ? "Hide the high points" : "Mark the high points on screen with their altitude", <Triangle aria-hidden className={ic} />, () => set({ peaks: !st.peaks }), { active: st.peaks && st.relief, disabled: !st.relief })}
              {padSites > 0 && tool(st.pads ? "Show every place again" : `Only the ${padSites} places built with a landing pad`, <CircleDot aria-hidden className={ic} />, () => set({ pads: !st.pads }), { active: st.pads })}
            </div>
          )}
          <div role="group" aria-label="Zoom" className={`${PANEL} flex flex-col gap-0.5 p-1`}>
            {tool("Zoom in", <Plus aria-hidden className={ic} />, () => canvas.current?.zoom(1.6))}
            {tool("Zoom out", <Minus aria-hidden className={ic} />, () => canvas.current?.zoom(1 / 1.6))}
            {tool(surfBody ? "Whole globe" : "Fit the system", <Maximize2 aria-hidden className={ic} />, () => canvas.current?.fit())}
          </div>
          {!roomy && selL && (
            <div className={`${PANEL} p-1`}>
              <Tooltip content={`Details of ${selL.n}`} side="left"><Button ref={detailOpener} size="icon" variant="ghost" aria-label={`Details of ${selL.n}`} aria-haspopup="dialog" active onClick={() => setDetailOpen(true)}><Info aria-hidden className={ic} /></Button></Tooltip>
            </div>
          )}
        </div>

        {floatDetails && (
          <aside aria-label="Selected place" className={`${PANEL} absolute top-3 right-[3.75rem] max-h-[calc(100%-1.5rem)] w-[23rem] overflow-y-auto p-3`}>
            <Button size="icon" variant="ghost" aria-label="Close the details" className="float-right -mt-1 -mr-1" onClick={() => set({ sel: "" })}><X aria-hidden className={ic} /></Button>
            {details}
          </aside>
        )}
      </main>
      {!wide && <Sheet open={railOpen} onOpenChange={setRailOpen} title="Search, layers & finders" returnFocus={railOpener}>{railFull}</Sheet>}
      {!roomy && <Sheet open={detailOpen && !!selL} onOpenChange={setDetailOpen} title={selL?.n ?? "Place"} side="right" returnFocus={detailOpener}>{details}</Sheet>}
    </TooltipProvider>
  );
}
