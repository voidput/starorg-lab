// Game map page (map.html): system map per star system, surface drill-down, mining / zones / trade layers.
// LIVE / PTU like the other pages; the whole view lives in the URL (a link is a share) and in localStorage.
import { Crosshair, Filter, Globe2, Info, Link2, Maximize2, Minus, Plus, RotateCcw, SlidersHorizontal, Undo2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { amenityIds, amenityLabel, placesWithAmenities } from "./amenities.ts";
import { indexMap, SYSTEMS, type Index, type Loc, type UexItems } from "./data.ts";
import { Controls } from "./Controls.tsx";
import { Details } from "./Details.tsx";
import { HoverCard } from "./HoverCard.tsx";
import { FromYou } from "./FromYou.tsx";
import { fmtDist, latLon } from "./geo.ts";
import { gridFileOf, gridsOf, placesOf } from "./me.ts";
import { oreHeat } from "./mining.ts";
import { shown, surfaceSites, systemScene, unplacedUnder } from "./scene.ts";
import { ArmisticeButton, GuildHallButton } from "./SiteChips.tsx";
import { isSiteId, SITE_FINDS, SITE_SYSTEMS, siteBody, siteFinds, sitesOn, tilesOf, withSites, type Tile } from "./sites.ts";
import { DEFAULT_STATE, mergeState, parseState, toSearch, ZONES, type MapState, type ZoneId } from "./state.ts";
import { SurfaceCanvas } from "./SurfaceCanvas.tsx";
import { loadGrid, oreGeology, parseZones, wetHarvest, type ZoneGrid, type ZonesMeta } from "./zones.ts";
import { SystemCanvas, type CanvasHandle } from "./SystemCanvas.tsx";
import { itemPlaces, offersFor, placesWithType, termLabel } from "./trade.ts";
import { useChannels, type Channel } from "../shared/channels.ts";
import { loadJson, saveJsonDebounced } from "../shared/persist.ts";
import { locate } from "../shared/position/locate.ts";
import { adoptLinkPosition, PositionButton } from "../shared/position/PositionControl.tsx";
import { fmtAge } from "../shared/position/store.ts";
import { useNow, usePosition } from "../shared/position/usePosition.ts";
import { ActionButton, AppBar, type AppBarProps } from "../ui/AppBar.tsx";
import { useAppBarSlot } from "../ui/appBarSlot.ts";
import { Button } from "../ui/Button.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { Tooltip, TooltipProvider } from "../ui/Tooltip.tsx";
import { RAIL_QUERY, useMediaQuery } from "../ui/useMediaQuery.ts";

const SKEY = "starorg:map:v1";
const HEAT = { ore: "--color-warning", trade: "--color-nominal", amenity: "--color-chart-3" };

export function App() {
  const { list: chans, ready: chansReady, known } = useChannels("map");
  const [st, setSt] = useState<MapState>(() => mergeState(loadJson<MapState>(SKEY), parseState(location.search)));
  const set = useCallback((p: Partial<MapState>) => setSt((s) => ({ ...s, ...p })), []);
  // an opt-in share link with a position (#me=x,y,z,<system>): read once, then dropped from the address bar
  useState(() => adoptLinkPosition(st.sys, st.channel, SYSTEMS));
  const chan = chans.find((c) => c.id === st.channel) ?? chans.find((c) => c.id === "live") ?? chans[0];
  const [loadedChan, setLoadedChan] = useState<Channel | null>(null);
  const shownChan = loadedChan ?? chan;
  const [baseIx, setIx] = useState<Index | null>(null);
  // surface sites (map-sites.json): fetched once a system that has them is open, then merged into the index
  const [sitesRaw, setSitesRaw] = useState<{ raw: unknown; err: string } | null>(null);
  const ix = useMemo(() => (baseIx && sitesRaw?.raw ? withSites(baseIx, sitesRaw.raw) : baseIx), [baseIx, sitesRaw]);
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
    fetch(`${import.meta.env.BASE_URL}${file}`, { signal: ctl.signal })
      .then((r) => { if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`); return r.json(); })
      .then((raw: unknown) => {
        const nix = indexMap(raw);
        if (!nix.D.locations.length) throw new Error(`${file}: no locations`);
        // keep what still exists in this bake
        setSt((s) => {
          // a surface site is not in this file: keep it until map-sites.json says whether it exists
          const sel = nix.byId.has(s.sel) || isSiteId(s.sel) ? s.sel : "";
          const surfL = nix.byId.get(s.surf);
          const surf = surfL && (surfL.k === "planet" || surfL.k === "moon") ? s.surf : "";
          const sys = nix.byId.get(sel)?.s ?? (surf ? surfL!.s : s.sys);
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

  const needSites = !!baseIx && SITE_SYSTEMS.includes(st.sys);
  useEffect(() => {
    if (!needSites || sitesRaw) return;
    const ctl = new AbortController();
    fetch(`${import.meta.env.BASE_URL}map-sites.json`, { signal: ctl.signal })
      .then((r) => { if (!r.ok) throw new Error(`map-sites.json: HTTP ${r.status}`); return r.json(); })
      .then((raw: unknown) => setSitesRaw({ raw, err: "" }))
      .catch((e: Error) => { if (e.name !== "AbortError") setSitesRaw({ raw: null, err: String(e.message || e) }); });
    return () => ctl.abort();
  }, [needSites, sitesRaw]);
  // ground maps (geology, terrain height): the list with the sites, a body's image when its surface opens
  const [groundMeta, setGroundMeta] = useState<ZonesMeta | null>(null);
  useEffect(() => {
    if (!needSites || groundMeta) return;
    const ctl = new AbortController();
    fetch(`${import.meta.env.BASE_URL}map-zones.json`, { signal: ctl.signal })
      .then((r) => { if (!r.ok) throw new Error(`map-zones.json: HTTP ${r.status}`); return r.json(); })
      .then((raw: unknown) => { const z = parseZones(raw); if (z) setGroundMeta(z); })
      .catch((e: Error) => { if (e.name !== "AbortError") console.warn(e); });
    return () => ctl.abort();
  }, [needSites, groundMeta]);
  const [zoneGrids, setZoneGrids] = useState<Record<string, ZoneGrid>>({});
  const groundImg = (st.surf && groundMeta?.bodies.get(st.surf)?.img) || "";
  const haveGrid = !!zoneGrids[st.surf];
  useEffect(() => {
    const body = groundImg ? groundMeta?.bodies.get(st.surf) : undefined;
    if (!body || haveGrid) return;
    const ctl = new AbortController(), id = st.surf;
    loadGrid(import.meta.env.BASE_URL, body, ctl.signal)
      .then((g) => setZoneGrids((m) => ({ ...m, [id]: g })))
      .catch((e: Error) => { if (e.name !== "AbortError") console.warn(e); });
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groundImg, haveGrid, st.surf]);
  // a selected site the file does not hold (old link, failed load): drop the selection
  const sitesSettled = !!sitesRaw;
  const selGone = !!ix && sitesSettled && isSiteId(st.sel) && !ix.byId.has(st.sel);
  useEffect(() => { if (selGone) set({ sel: "" }); }, [selGone, set]);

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

  // ---- your position (shared with the snare planner) ----
  const { fix, turns } = usePosition();
  const now = useNow(!!fix);
  // rotating-zone radii are not in map.json: read them from the snare planner's file of the same channel
  const gridFile = fix ? gridFileOf(shownChan.id) : "";
  const [grids, setGrids] = useState<{ file: string; m: Map<string, number> }>({ file: "", m: new Map() });
  useEffect(() => {
    if (!gridFile || grids.file === gridFile) return;
    const ctl = new AbortController();
    fetch(`${import.meta.env.BASE_URL}${gridFile}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: unknown) => setGrids({ file: gridFile, m: gridsOf(j) }))
      .catch((e: Error) => { if (e.name !== "AbortError") setGrids({ file: gridFile, m: new Map() }); });
    return () => ctl.abort();
  }, [gridFile, grids.file]);
  const mePlaces = useMemo(() => (ix && fix ? placesOf(ix, fix.sys, grids.m) : []), [ix, fix?.sys, grids.m]); // eslint-disable-line react-hooks/exhaustive-deps
  const located = useMemo(() => (fix && mePlaces.length ? locate(fix.pos, fix.t, now, mePlaces, turns) : undefined), [fix, mePlaces, now, turns]);
  const meHere = fix && located && fix.sys === st.sys ? located : undefined;
  const meLabel = fix ? `You · ${fmtAge(now - fix.t)}` : "";
  const meFly = useRef(false);
  const centreOnMe = useCallback(() => {
    if (!fix) return;
    meFly.current = true;
    setDetailOpen(false);
    setSt((s) => (s.sys === fix.sys ? s : { ...s, sys: fix.sys as MapState["sys"], surf: "", sel: "" }));
  }, [fix]);
  useEffect(() => {
    if (!meFly.current) return;
    meFly.current = false;
    canvas.current?.showMe();
  });

  // ---- derived ----
  const wide = useMediaQuery(RAIL_QUERY);
  const layers = useMemo(() => new Set(st.layers), [st.layers]);
  const zones = useMemo(() => new Set<ZoneId>(st.zones), [st.zones]);
  const ore = st.tab === "mining" ? st.ore : "";
  const am = useMemo(() => (st.tab === "places" ? st.am : []), [st.tab, st.am]);
  const offers = useMemo(() => (ix && st.tab === "trade" && st.item ? offersFor(items, ix, st.item) : []), [ix, st.tab, st.item, items]);
  const cats = useMemo(() => new Set(st.sc), [st.sc]);
  /** the guild hall finder rings sites only while no other finder is ringing places */
  const siteFinder = !ore && !am.length && !(st.tab === "trade" && (st.item || st.tt));
  const ghOn = st.gh && siteFinder, azOn = st.az && siteFinder;
  const sfOn = useMemo(() => (siteFinder ? st.sf : []), [siteFinder, st.sf]);
  const heat = useMemo(() => {
    if (!ix) return null;
    if (ore) return oreHeat(ix, ore);
    if (st.tab === "trade" && st.item) {
      const m = itemPlaces(offers), best = Math.min(...[...m.values()].filter(isFinite));
      return new Map([...m].map(([k, v]) => [k, isFinite(v) && isFinite(best) && v > 0 ? best / v : 0.3]));
    }
    if (st.tab === "trade" && st.tt) return new Map([...placesWithType(ix, st.tt)].map((k) => [k, 1]));
    if (am.length) return new Map(placesWithAmenities(ix, am).map((l) => [l.id, 1]));
    // both on: the sites that are both (every guild hall site is an armistice zone today)
    if (ghOn || azOn || sfOn.length) return new Map(ix.D.locations.filter((l) => l.site && (!ghOn || l.site.gh) && (!azOn || l.site.az) && sfOn.every((f) => siteFinds(ix, l, f))).map((l) => [l.id, 1]));
    return null;
  }, [ix, ore, st.tab, st.item, st.tt, offers, am, ghOn, azOn, sfOn]);
  /** CSS variable of the highlight colour (canvases resolve it) */
  const heatColor = ore ? HEAT.ore : am.length || ghOn || azOn || sfOn.length ? HEAT.amenity : HEAT.trade;
  /** "only matches": a finder is ringing places and the rest are taken off the map (bodies stay, to place them) */
  const only = st.only && !!heat && heat.size > 0;
  const scene = useMemo(() => {
    if (!ix) return [];
    const keep = new Set<string>([st.sel, ...(heat?.keys() ?? [])]);
    const all = systemScene(ix, st.sys, layers, st.hid, keep, cats);
    return only ? all.filter(({ l }) => keep.has(l.id) || l.k === "star" || l.k === "planet" || l.k === "moon") : all;
  }, [ix, st.sys, layers, st.hid, st.sel, heat, only, cats]);
  const surfBody = ix && st.surf ? ix.byId.get(st.surf) : undefined;
  const sites = useMemo(() => (ix && surfBody ? surfaceSites(ix, surfBody.id).filter((s) => s.l.id === st.sel || heat?.has(s.l.id) || (!only && shown(s.l, layers, st.hid, cats))) : []), [ix, surfBody, layers, st.hid, st.sel, heat, only, cats]);
  // the body's own site data (Nyx I): regions for the globe, every site for the category counts
  const bodySites = useMemo(() => (ix && surfBody ? sitesOn(ix, surfBody.id) : []), [ix, surfBody]);
  const regions = useMemo(() => {
    const sb = ix && surfBody ? siteBody(ix, surfBody.id) : undefined;
    if (!sb || !surfBody) return undefined;
    const R = surfBody.body?.radius ?? surfBody.r;
    return sb.regions.map((r) => { const ll = latLon(r.loc, R); return { n: r.n, lat: ll.lat, lon: ll.lon }; });
  }, [ix, surfBody]);
  const grid = surfBody ? zoneGrids[surfBody.id] : undefined;
  const ground = useMemo(() => {
    if (!grid || !ix || !surfBody) return undefined;
    const hot = ore ? oreGeology(grid.body, ix.minesAt.get(surfBody.id) ?? []).get(ore) : undefined;
    const wetOre = !!ore && !!grid.body.wet && wetHarvest(ix.minesAt.get(surfBody.id) ?? []).ores.has(ore);
    return { grid, relief: st.zn.includes("relief"), geo: st.zn.includes("geo") || !!hot, hot, wet: !!grid.body.wet && (st.zn.includes("wet") || wetOre), moist: st.zn.includes("moist") };
  }, [grid, ix, surfBody, ore, st.zn]);
  const siteBodies = useMemo(() => (ix?.sites ? [...ix.sites.bodies.keys()].map((id) => ix.byId.get(id)).filter((l): l is Loc => !!l && l.s === st.sys).map((l) => ({ id: l.id, n: l.n, n_sites: sitesOn(ix, l.id).length })) : []), [ix, st.sys]);
  const tileCache = useRef(new WeakMap<Loc, Tile[]>());
  const tilesFor = useCallback((l: Loc) => {
    const x = cur.current.ix;
    let t = tileCache.current.get(l);
    if (!t && x) { t = tilesOf(x, l); tileCache.current.set(l, t); }
    return t ?? [];
  }, []);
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
  const near = located?.nearest[0];
  const actions = (
    <>
      <PositionButton sys={st.sys} systems={ix ? SYSTEMS.filter((s) => ix.D.systems.some((x) => x.id === s)) : SYSTEMS} channel={shownChan.id}
        near={near ? { name: near.place.name, d: near.d } : undefined} farOut={located?.farOut}
        onShowSystem={(sys) => set({ sys: sys as MapState["sys"], sel: "", surf: "" })} />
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

  const rail = <Controls ix={ix} st={st} set={set} go={go} items={items} itemsErr={itemsErr} zoneCounts={zoneCounts} ground={groundMeta ?? undefined} />;
  const fromYou = fix && located && ix ? (
    <FromYou ix={ix} fix={fix} channel={shownChan.id} noGrids={!gridFile || (grids.file === gridFile && grids.m.size === 0)} at={located} places={mePlaces} turns={turns} now={now} sel={st.sel} onSelect={(id) => go(id)} onCentre={centreOnMe} />
  ) : null;
  const details = selL ? (
    <Details ix={ix} id={selL.id} am={am} onAmenity={(a) => set({ tab: "places", am: st.tab === "places" && st.am.includes(a) ? st.am.filter((x) => x !== a) : [...(st.tab === "places" ? st.am : []), a] })} onSelect={(id) => go(id)} onFly={fly} onSurface={(b, s) => { onSurface(b, s); setDetailOpen(false); }} inSurface={st.surf} />
  ) : (
    <p className="m-0 text-sm text-muted">Click a place on the map, or search for one, to see what it is, its zones, what you can mine there and its trade terminals.</p>
  );
  const panel = <div className="flex min-w-0 flex-col gap-3">{fromYou}{details}</div>;
  // the surface view of the body the player is over
  const meOver = meHere?.over && surfBody && meHere.over.body.id === surfBody.id ? meHere.over : undefined;
  const tip = (id: string) => <HoverCard ix={ix} id={id} />;
  const unplaced = surfBody ? unplacedUnder(ix, surfBody.id) : [];
  const orbiting = sites.filter((s) => s.orbit);
  const legendHeat = heat && heat.size > 0 && (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted">
      <i aria-hidden className="inline-block h-2.5 w-2.5 rounded-full border-2" style={{ borderColor: `var(${heatColor})` }} />
      {(() => {
        const here = [...heat.keys()].filter((id) => ix.byId.get(id)?.s === st.sys).length;
        const what = ore ? ix.D.mining.ores[ore]?.n ?? ore : am.length ? am.map((a) => amenityLabel(ix, a)).join(" + ") : ghOn || azOn || sfOn.length ? [ghOn && "Guild halls", azOn && "Armistice", ...sfOn.map((f) => SITE_FINDS.find((x) => x.id === f)?.label)].filter(Boolean).join(" + ") : st.item ? st.item : termLabel(st.tt);
        return `${what}: ${here} in ${st.sys}${heat.size > here ? `, ${heat.size - here} elsewhere` : ""}${ore || am.length || ghOn || azOn || sfOn.length ? "" : " (UEX)"}`;
      })()}
    </span>
  );

  const mapH = wide ? "h-[calc(100dvh-var(--hdr,4rem)-2rem)] min-h-[480px]" : "h-[calc(100dvh-var(--hdr,4rem)-1.5rem)] min-h-[420px]";
  return (
    <TooltipProvider>
      {appBar}
      {!wide && slot && createPortal(
        <Button ref={railOpener} variant="secondary" onClick={() => setRailOpen(true)} icon={<SlidersHorizontal aria-hidden className="h-3.5 w-3.5" />} aria-haspopup="dialog" aria-expanded={railOpen} aria-label="Layers and finders" title="Layers and finders">
          <span className="max-sm:sr-only">Layers</span>
        </Button>, slot)}
      <main className={wide ? "mx-auto grid max-w-[1920px] gap-3 px-4 py-4 grid-cols-[20rem_minmax(0,1fr)] xl:grid-cols-[20rem_minmax(0,1fr)_23rem]" : "mx-auto flex max-w-[1680px] flex-col gap-2 px-3 py-3"}>
        {switchErr && <div role="alert" className="card col-span-full flex flex-wrap items-center gap-2 border-critical/40 px-4 py-2 text-sm"><span className="flex-1">{switchErr}</span><Button variant="ghost" onClick={() => setSwitchErr("")}>Dismiss</Button></div>}
        {wide && (
          <aside aria-label="Layers and finders" className={`card min-w-0 self-start overflow-y-auto p-3 sticky top-[calc(var(--hdr,4rem)+1rem)] ${mapH}`}>{rail}</aside>
        )}
        <section aria-label="Map" className={`flex min-w-0 flex-col gap-2 ${mapH}`}>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {surfBody ? (
              <>
                <Button size="xs" icon={<Undo2 aria-hidden className="h-3.5 w-3.5" />} onClick={() => { flyReq.current = surfBody.id; set({ surf: "" }); }}>{st.sys} system</Button>
                <span className="text-sm font-semibold text-fg">{surfBody.n} surface</span>
                <span className="text-xs text-muted">{sites.filter((s) => !s.orbit).length} sites · lat / long in the body's frame</span>
              </>
            ) : (
              <>
                <span className="text-sm font-semibold text-fg">{st.sys} system</span>
                {/* bodies with surface sites (Nyx I): a way in that does not depend on knowing the double-click */}
                {siteBodies.map((b) => (
                  <Button key={b.id} size="xs" variant="primary" icon={<Globe2 aria-hidden className="h-3.5 w-3.5" />} onClick={() => onSurface(b.id)} title={`Open the surface of ${b.n}: settlements, guild halls, outposts`}>
                    {b.n} surface <span className="font-mono font-normal tabular-nums opacity-80">{b.n_sites.toLocaleString("en-US")} sites</span>
                  </Button>
                ))}
              </>
            )}
            <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1">
              {legendHeat}
              <GuildHallButton sites={bodySites} on={st.gh} onChange={(gh) => set({ gh })} />
              <ArmisticeButton sites={bodySites} on={st.az} onChange={(az) => set({ az })} />
              {legendHeat && <Tooltip content={st.only ? "Show the other places again (dimmed)" : "Hide every place that doesn't match"}><Button size="xs" variant="ghost" active={st.only} icon={<Filter aria-hidden className="h-3.5 w-3.5" />} onClick={() => set({ only: !st.only })}>Only matches</Button></Tooltip>}
              <Tooltip content="Zoom in"><Button size="icon" variant="ghost" aria-label="Zoom in" onClick={() => canvas.current?.zoom(1.6)}><Plus aria-hidden className="h-4 w-4" /></Button></Tooltip>
              <Tooltip content="Zoom out"><Button size="icon" variant="ghost" aria-label="Zoom out" onClick={() => canvas.current?.zoom(1 / 1.6)}><Minus aria-hidden className="h-4 w-4" /></Button></Tooltip>
              <Tooltip content={surfBody ? "Whole globe" : "Fit the system"}><Button size="icon" variant="ghost" aria-label={surfBody ? "Whole globe" : "Fit the system"} onClick={() => canvas.current?.fit()}><Maximize2 aria-hidden className="h-4 w-4" /></Button></Tooltip>
              {fix && <Tooltip content={`Centre on your position (${fix.sys})`}><Button size="icon" variant="ghost" aria-label="Centre on me" onClick={centreOnMe}><Crosshair aria-hidden className="h-4 w-4 text-chart-5" /></Button></Tooltip>}
              {!wide && (selL || fix) && <Button ref={detailOpener} size="xs" icon={<Info aria-hidden className="h-3.5 w-3.5" />} onClick={() => setDetailOpen(true)} aria-haspopup="dialog">Details</Button>}
            </div>
          </div>
          {surfBody ? (
            <SurfaceCanvas ref={canvas} body={surfBody} sites={sites} sel={st.sel} heat={heat} heatColor={heatColor} onPick={onPick} tip={tip} className="min-h-0 flex-1"
              regions={regions} tilesOf={bodySites.length ? tilesFor : undefined} ground={ground}
              me={meOver ? { lat: meOver.lat, lon: meOver.lon, label: meLabel } : undefined} />
          ) : (
            <SystemCanvas ref={canvas} ix={ix} sys={st.sys} scene={scene} zones={zones} tilt={st.tilt} om={layers.has("om")} sel={st.sel} heat={heat} heatColor={heatColor}
              me={meHere ? { p: meHere.at, label: meLabel, half: Math.max(2e4, Math.min(5e10, (meHere.nearest[0]?.d ?? 1e6) * 1.5)) } : undefined}
              onPick={onPick} onDrill={(id) => onSurface(id)} tip={tip} className="min-h-0 flex-1" />
          )}
          {meOver && meOver.lon === undefined && (
            <p className="m-0 text-xs text-chart-5">
              Dashed ring: your latitude ({Math.abs(meOver.lat).toFixed(1)}° {meOver.lat >= 0 ? "N" : "S"}). Where on it you are depends on {surfBody!.n}'s turn, which the game files do not give: set the turn by pasting while standing at a known place (From your position).
            </p>
          )}
          {surfBody && (orbiting.length > 0 || unplaced.length > 0) && (
            <p className="m-0 text-xs text-muted">
              {orbiting.length > 0 && <>In orbit (not on the globe): {orbiting.slice(0, 6).map((s, i) => <span key={s.l.id}>{i > 0 && ", "}<button type="button" className="text-fg/85 hover:text-accent-300 hover:underline" onClick={() => go(s.l.id, false)}>{s.l.n}</button></span>)}{orbiting.length > 6 && ` and ${orbiting.length - 6} more`}. </>}
              {unplaced.length > 0 && <>{unplaced.length} more with no position in the game files (listed under the body's details).</>}
            </p>
          )}
          <p className="m-0 text-xs text-muted">
            {ix.D.channel.toUpperCase()} game data {ix.D.build}: star map, bodies and mining spawns from the game files. Places that turn with a planet are drawn where the files put them; in game they move as it turns.
            {bodySites.length > 0 && ix.sites && <> Surface sites of {surfBody!.n}: from the planet's object container, {ix.sites.channel.toUpperCase()} build {ix.sites.build}{ix.sites.build !== ix.D.build ? " (not this build: the layout may have moved since)" : ""}. Zoom in on a site for its tiles; a tile is drawn as a square of its nominal size, the files give no outline.</>}
            {surfBody && SITE_SYSTEMS.includes(st.sys) && sitesRaw?.err && <> Surface sites could not be loaded ({sitesRaw.err}).</>}
          </p>
        </section>
        {wide && (
          <aside aria-label="Selected place and your position" className="card min-w-0 overflow-y-auto p-3 xl:sticky xl:top-[calc(var(--hdr,4rem)+1rem)] xl:max-h-[calc(100dvh-var(--hdr,4rem)-2rem)] xl:self-start max-xl:col-span-2 max-xl:col-start-2">{panel}</aside>
        )}
      </main>
      {!wide && (
        <>
          <Sheet open={railOpen} onOpenChange={setRailOpen} title="Layers & finders" returnFocus={railOpener}>{rail}</Sheet>
          <Sheet open={detailOpen && (!!selL || !!fix)} onOpenChange={setDetailOpen} title={selL?.n ?? "Your position"} side="right" returnFocus={detailOpener}>{panel}</Sheet>
        </>
      )}
    </TooltipProvider>
  );
}
