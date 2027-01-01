// Game map page (map.html): system map per star system, surface drill-down, mining / zones / trade layers.
// LIVE / PTU like the other pages; the whole view lives in the URL (a link is a share) and in localStorage.
import { CloudSun, Crosshair, Filter, Image, Info, Link2, MapPin, Maximize2, Minus, Mountain, PanelLeftClose, PanelLeftOpen, Plus, RotateCcw, SlidersHorizontal, SunMoon, Triangle, X } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { amenityIds, amenityLabel, placesWithAmenities } from "./amenities.ts";
import { indexMap, SYSTEMS, type Index, type Loc, type SystemId, type UexItems } from "./data.ts";
import { Controls } from "./Controls.tsx";
import { Details } from "./Details.tsx";
import { HoverCard } from "./HoverCard.tsx";
import { FromYou } from "./FromYou.tsx";
import { fmtDist, latLon } from "./geo.ts";
import { gridFileOf, gridsOf, placesOf } from "./me.ts";
import { isPointId, pointAt, pointId, pointLoc, withPoints } from "./point.ts";
import { useWaypoints } from "./useWaypoints.ts";
import { WaypointList } from "./WaypointList.tsx";
import { addWaypoints, encodeWaypoints, MAX_WAYPOINTS, nextName, type Waypoint } from "./waypoints.ts";
import { oreHeat } from "./mining.ts";
import { shown, surfaceSites, systemScene, unplacedUnder } from "./scene.ts";
import { parseLoot, type LootMeta } from "./loot.ts";
import { ArmisticeButton, GuildHallButton } from "./SiteChips.tsx";
import { isSiteId, SITE_EAGER, SITE_FINDS, SITE_SYSTEMS, siteBody, siteFinds, sitesOn, tilesOf, withSites, type Tile } from "./sites.ts";
import { DEFAULT_STATE, mergeState, parseState, toSearch, ZONES, type MapState, type ZoneId } from "./state.ts";
// the globe, its relief drawing and the site tiles load when a surface is first opened
const SurfaceCanvas = lazy(() => import("./SurfaceCanvas.tsx").then((m) => ({ default: m.SurfaceCanvas })));
import { useGlobeImage, useGlobeIndex } from "./globeLoad.ts";
import { localHour, nextSun, sunHeight, sunOver } from "./sky.ts";
import { DaylightBox, WeatherBox, type Spot } from "./SkyPanel.tsx";
import { fmtAlt, fmtTexel } from "./terrain.ts";
import { useTerrain, useTerrainIndex } from "./terrainLoad.ts";
import { loadGrid, oreGeology, parseZones, wetHarvest, type ZoneGrid, type ZonesMeta } from "./zones.ts";
import { SystemCanvas, type CanvasHandle } from "./SystemCanvas.tsx";
import { itemPlaces, offersFor, placesWithType, termLabel } from "./trade.ts";
import { useChannels, type Channel } from "../shared/channels.ts";
import { linkMiss, missText, type LinkMiss } from "../shared/linkMiss.ts";
import { loadJson, saveJsonDebounced } from "../shared/persist.ts";
import { guessSystem, locate, turnAt } from "../shared/position/locate.ts";
import { adoptLinkPosition, PositionButton } from "../shared/position/PositionControl.tsx";
import { fmtAge } from "../shared/position/store.ts";
import { useNow, usePosition } from "../shared/position/usePosition.ts";
import { clockTurn } from "../snares/lib/spin.ts";
import { ActionButton, AppBar, type AppBarProps } from "../ui/AppBar.tsx";
import { useAppBarSlot } from "../ui/appBarSlot.ts";
import { Button } from "../ui/Button.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { Select } from "../ui/Select.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { Tooltip, TooltipProvider } from "../ui/Tooltip.tsx";
import { UndoBar, useUndo } from "../ui/Undo.tsx";
import { loadedDepth, useBackCloses } from "../ui/useBackCloses.ts";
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
  // what each site can be looted for, and its contracts (map-site-loot.json): the map works without it
  const [loot, setLoot] = useState<LootMeta | null>(null);
  const placesIx = useMemo(() => (baseIx && sitesRaw?.raw ? withSites(baseIx, sitesRaw.raw, loot) : baseIx), [baseIx, sitesRaw, loot]);
  // waypoints: the browser's own, the ones a link brought, and the one a link selects (point.ts, waypoints.ts)
  const wp = useWaypoints();
  const undo = useUndo();
  const point = isPointId(st.sel) ? st.sel : "";
  const savedSel = wp.list.find((w) => w.id === point);
  /** the selected waypoint's name as typed: the saved one, else the one it was shared with, else the link's */
  const pn = (savedSel ?? wp.shared.find((w) => w.id === point))?.n ?? st.pn;
  const ix = useMemo(() => (placesIx ? withPoints(placesIx, [...wp.list, ...wp.shared, ...(point ? [{ id: point, n: pn }] : [])]) : placesIx), [placesIx, wp.list, wp.shared, point, pn]);
  const [err, setErr] = useState("");
  const [switchErr, setSwitchErr] = useState("");
  /** the link names an ore this data lacks */
  const [oreMiss, setOreMiss] = useState<LinkMiss>();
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
        if (!cur.current.ix) { const asked = parseState(location.search).ore; setOreMiss(linkMiss(asked, !!asked && !!nix.D.mining.ores[asked], "")); }
        // keep what still exists in this bake
        setSt((s) => {
          // a surface site is not in this file: keep it until map-sites.json says whether it exists
          const spot = pointLoc(nix, s.sel);
          const sel = nix.byId.has(s.sel) || isSiteId(s.sel) || spot ? s.sel : "";
          const surfL = nix.byId.get(s.surf);
          const surf = surfL && (surfL.k === "planet" || surfL.k === "moon") ? s.surf : "";
          const sys = nix.byId.get(sel)?.s ?? spot?.s ?? (surf ? surfL!.s : s.sys);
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

  // Nyx: with the system (its settlements have names to search); Stanton / Pyro: once a surface or a site is open
  const needSites = !!baseIx && (SITE_EAGER.includes(st.sys) || (SITE_SYSTEMS.includes(st.sys) && (!!st.surf || isSiteId(st.sel))));
  const needZones = !!baseIx && SITE_EAGER.includes(st.sys);
  useEffect(() => {
    if (!needSites || sitesRaw) return;
    const ctl = new AbortController();
    fetch(`${import.meta.env.BASE_URL}map-sites.json`, { signal: ctl.signal })
      .then((r) => { if (!r.ok) throw new Error(`map-sites.json: HTTP ${r.status}`); return r.json(); })
      .then((raw: unknown) => setSitesRaw({ raw, err: "" }))
      .catch((e: Error) => { if (e.name !== "AbortError") setSitesRaw({ raw: null, err: String(e.message || e) }); });
    return () => ctl.abort();
  }, [needSites, sitesRaw]);
  useEffect(() => {
    if (!needZones || loot) return;
    const ctl = new AbortController();
    fetch(`${import.meta.env.BASE_URL}map-site-loot.json`, { signal: ctl.signal })
      .then((r) => { if (!r.ok) throw new Error(`map-site-loot.json: HTTP ${r.status}`); return r.json(); })
      .then((raw: unknown) => { const m = parseLoot(raw); if (m) setLoot(m); })
      .catch((e: Error) => { if (e.name !== "AbortError") console.warn(e); });
    return () => ctl.abort();
  }, [needZones, loot]);
  // ground maps (geology, terrain height): the list with the sites, a body's image when its surface opens
  const [groundMeta, setGroundMeta] = useState<ZonesMeta | null>(null);
  useEffect(() => {
    if (!needZones || groundMeta) return;
    const ctl = new AbortController();
    fetch(`${import.meta.env.BASE_URL}map-zones.json`, { signal: ctl.signal })
      .then((r) => { if (!r.ok) throw new Error(`map-zones.json: HTTP ${r.status}`); return r.json(); })
      .then((raw: unknown) => { const z = parseZones(raw); if (z) setGroundMeta(z); })
      .catch((e: Error) => { if (e.name !== "AbortError") console.warn(e); });
    return () => ctl.abort();
  }, [needZones, groundMeta]);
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
  useEffect(() => { if (ix) saveJsonDebounced(SKEY, st); }, [ix, st]);

  // ---- your position (shared with the snare planner) ----
  const { fix, turns } = usePosition();
  const now = useNow(!!fix || (st.day && !!st.surf));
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
  const located = useMemo(() => (fix && mePlaces.length ? locate(fix.pos, fix.t, now, mePlaces, turns, 5, clockTurn) : undefined), [fix, mePlaces, now, turns]);
  const meHere = fix && located && fix.sys === st.sys ? located : undefined;
  const meLabel = fix ? `You · ${fmtAge(now - fix.t)}` : "";
  // "find me": asked for by the button or a paste, carried out once the fix is placed (zone sizes loaded) and the
  // right view is up: the surface of the body the player is over, else the system view
  const meFly = useRef(false);
  const centreOnMe = useCallback(() => { meFly.current = true; setDetailOpen(false); setPanelShut(false); }, []);
  useEffect(() => {
    if (!meFly.current) return;
    if (!fix) { meFly.current = false; return; }
    if (!ix || !located || (gridFile && grids.file !== gridFile)) return;
    const over = located.over?.body.id ?? "";
    const open = over && ix.world.has(over) ? over : "";
    if (st.sys !== fix.sys || st.surf !== open) {
      setSt((s) => ({ ...s, sys: fix.sys as MapState["sys"], surf: open, sel: s.sys === fix.sys ? s.sel : "" }));
      return;
    }
    // the surface view loads on first use: asked again on the next tick of the clock
    if (!canvas.current) return;
    meFly.current = false;
    canvas.current.showMe();
  });
  /** which system a pasted point is in: the one whose places it is clearly nearest */
  const guessSys = useCallback((pos: [number, number, number]) => {
    const x = cur.current.ix;
    return x ? guessSystem(pos, Object.fromEntries(SYSTEMS.map((s) => [s, placesOf(x, s, new Map())]))) : undefined;
  }, []);
  // the star over the body the player is over, now: their local time, day or night, next sunrise and sunset
  const meSky = useMemo(() => {
    const o = located?.over;
    if (!o || o.lon === undefined || !o.body.spin || !o.body.pos || !ix || !fix) return undefined;
    const star = ix.star.get(fix.sys as MapState["sys"]), at = star && ix.world.get(star.id);
    const turn = turnAt(turns, o.body, now) ?? clockTurn({ id: o.body.id, spin: o.body.spin }, now);
    if (!at || turn === undefined) return undefined;
    const sun = sunOver(o.body.pos, at, turn);
    return { hour: localHour(sun, o.lon), up: sunHeight(sun, o.lat, o.lon) > 0, next: nextSun(sun, o.lat, o.lon, o.body.spin), day: o.body.spin };
  }, [located, ix, fix, turns, now]);

  // ---- derived ----
  const wide = useMediaQuery(RAIL_QUERY);
  // room for the details beside the map; under it they open as a sheet so they are never below the fold
  const roomy = useMediaQuery("(min-width: 1280px)");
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
  // relief from the game's own height maps (public/terrain): a small copy first, the full map after it
  const reliefIx = useTerrainIndex();
  // the full height map (up to 8 MB) only once the view has closed in on this body, and never with data saver on
  const [detailFor, setDetailFor] = useState("");
  const surfId = surfBody?.id ?? "";
  const wantDetail = useCallback(() => { if (!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData) setDetailFor(surfId); }, [surfId]);
  const { terrain, err: reliefErr, loadingFull } = useTerrain(reliefIx, surfId, surfBody?.body?.radius ?? surfBody?.r ?? 0, detailFor === surfId);
  const hasRelief = useCallback((id: string) => !!reliefIx?.bodies[id], [reliefIx]);
  const reliefOn = st.zn.includes("relief");
  // colour picture, clouds and weather settings of the body (public/globe)
  const globeIx = useGlobeIndex();
  const globeMeta = surfId ? globeIx?.bodies[surfId] : undefined;
  const photo = useGlobeImage((st.photo && globeMeta?.img) || "", globeIx?.build);
  const clouds = useGlobeImage((st.wx && globeMeta?.clouds) || "", globeIx?.build);
  // day and night: the star's place over the body, now or `ahead` hours on
  const [ahead, setAhead] = useState(0);
  useEffect(() => setAhead(0), [surfId, st.day]);
  const sunAt = now + ahead * 3_600_000;
  const ownTurn = !!surfId && !!turns[surfId];
  const sun = useMemo(() => {
    const pos = surfBody && ix?.world.get(surfBody.id), star = surfBody && ix?.bySystem.get(surfBody.s)?.find((l) => l.k === "star");
    const at = star && ix?.world.get(star.id), rot = surfBody?.body?.rot;
    if (!st.day || !surfBody || !pos || !at || !rot) return undefined;
    const turn = turnAt(turns, { id: surfBody.id, name: surfBody.n, kind: surfBody.k, spin: rot }, sunAt) ?? clockTurn({ id: surfBody.id, spin: rot }, sunAt);
    return turn === undefined ? undefined : sunOver(pos, at, turn);
  }, [st.day, surfBody, ix, turns, sunAt]);
  const sites = useMemo(() => (ix && surfBody ? surfaceSites(ix, surfBody.id).filter((s) => s.l.id === st.sel || heat?.has(s.l.id) || !!s.l.pt || (!only && shown(s.l, layers, st.hid, cats))) : []), [ix, surfBody, layers, st.hid, st.sel, heat, only, cats]);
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
  // every planet and moon of the system that has a surface to open: relief, or places on it
  const surfaces = useMemo(() => {
    if (!ix) return [];
    const count = new Map<string, number>();
    for (const l of ix.D.locations) if (l.tw && l.loc && !l.pt) count.set(l.tw, (count.get(l.tw) ?? 0) + 1);
    const ok = (l: Loc) => ix.world.has(l.id) && (!!reliefIx?.bodies[l.id] || !!count.get(l.id));
    const bodies = (ix.bySystem.get(st.sys) ?? []).filter((l) => l.k === "planet" || l.k === "moon");
    const byId = (a: Loc, b: Loc) => a.id.localeCompare(b.id, "en", { numeric: true });
    const opt = (l: Loc, group: string) => ({ value: l.id, group, short: l.n, label: <span className="inline-flex w-full items-baseline justify-between gap-3">{l.n}<span className="font-mono text-xs text-muted tabular-nums">{(count.get(l.id) ?? 0).toLocaleString("en-US")}{reliefIx?.bodies[l.id] ? "" : " · no relief"}</span></span> });
    return [
      ...bodies.filter((l) => l.k === "planet" && ok(l)).sort(byId).map((l) => opt(l, "Planets")),
      ...bodies.filter((l) => l.k === "moon" && ok(l)).sort(byId).map((l) => opt(l, `Moons of ${ix.byId.get(l.p ?? "")?.n ?? st.sys}`)),
    ];
  }, [ix, st.sys, reliefIx]);
  const tileCache = useRef(new WeakMap<Loc, Tile[]>());
  const tilesFor = useCallback((l: Loc) => {
    const x = cur.current.ix;
    let t = tileCache.current.get(l);
    if (!t && x) { t = tilesOf(x, l); tileCache.current.set(l, t); }
    return t ?? [];
  }, []);
  const zoneCounts = useMemo(() => {
    const out = { arm: 0, mon: 0, jam: 0, ad: 0 } as Record<ZoneId, number>;
    for (const l of ix?.bySystem.get(st.sys) ?? []) for (const z of ZONES) if (l[z.id] && ix!.world.has(l.id)) out[z.id]++;
    return out;
  }, [ix, st.sys]);

  // ---- selection / camera ----
  const canvas = useRef<CanvasHandle>(null);
  const flyReq = useRef("");
  const [detailOpen, setDetailOpen] = useState(() => loadedDepth() > (st.surf ? 1 : 0));
  // Back closes the details, then the planet's surface. On a phone the details are a sheet over the map: a place can be
  // selected with it shut
  const over = (st.surf ? 1 : 0) + ((roomy ? !!st.sel : detailOpen && (!!st.sel || !!fix)) ? 1 : 0);
  useBackCloses({
    query: toSearch({ ...st, pn }), depth: over, ready: !!ix,
    onWalk: (search, depth) => {
      const { sys = st.sys, sel = "", pn = "", surf = "" } = parseState(search);
      set({ sys, sel, pn, surf });
      setDetailOpen(depth > (surf ? 1 : 0));
    },
  });
  const [railOpen, setRailOpen] = useState(false);
  const [railShown, setRailShown] = useState(true);
  /** the floating details were closed with nothing selected (your position only): the info button brings them back */
  const [panelShut, setPanelShut] = useState(false);
  useEffect(() => { if (st.sel) setPanelShut(false); }, [st.sel]);
  const go = useCallback((id: string, fly = true) => {
    const x = cur.current.ix;
    const l = x?.byId.get(id);
    if (!l) { set({ sel: "" }); return; }
    setSt((s) => {
      const keepSurf = s.surf && (l.tw === s.surf || l.id === s.surf);
      return { ...s, sel: id, sys: l.s, surf: keepSurf ? s.surf : "" };
    });
    if (fly) { flyReq.current = id; setRailOpen(false); }
    if (!roomyRef.current) setDetailOpen(true);
  }, [set]);
  const roomyRef = useRef(roomy);
  roomyRef.current = roomy;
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

  /** from the search or a list: a place on the ground opens its planet's surface, where it can be seen among the rest */
  const goSeen = useCallback((id: string) => {
    const x = cur.current.ix, l = x?.byId.get(id);
    if (!l?.tw || !l.loc || !x?.byId.has(l.tw)) { go(id); return; }
    set({ sys: l.s });
    onSurface(l.tw, id);
    setRailOpen(false);
    if (!roomyRef.current) setDetailOpen(true);
  }, [go, onSurface, set]);

  // placing a waypoint: the next click on the ground drops it, saved in this browser
  const [marking, setMarking] = useState(false);
  useEffect(() => setMarking(false), [st.surf]);
  useEffect(() => {
    if (!marking) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMarking(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [marking]);
  const onMark = (lat: number, lon: number, alt: number) => {
    if (!surfBody) return;
    setMarking(false);
    const id = pointId(surfBody.id, pointAt(lat, lon, surfBody.body?.radius ?? surfBody.r, alt)), n = nextName(wp.list);
    wp.update((l) => addWaypoints(l, [{ id, n }]));
    set({ sel: id, pn: n });
    if (!roomyRef.current) setDetailOpen(true);
  };

  const removeWaypoint = (id: string) => {
    const at = wp.list.findIndex((w) => w.id === id), w = wp.list[at];
    if (!w) return;
    wp.update((l) => l.filter((x) => x.id !== id));
    if (st.sel === id) set({ sel: "", pn: "" });
    undo.offer(`Removed ${ix?.byId.get(id)?.n ?? "the waypoint"}.`, () => wp.update((l) => (l.some((x) => x.id === id) ? l : [...l.slice(0, at), w, ...l.slice(at)])));
  };
  /** a link that shows these waypoints, on the globe of the first */
  const waypointLink = (list: Waypoint[]) => {
    const first = ix?.byId.get(list[0]?.id ?? ""), q = new URLSearchParams({ channel: shownChan.id, sys: first?.s ?? st.sys, ...(first?.tw ? { surf: first.tw } : {}) });
    return `${location.origin}${location.pathname}?${q}#${encodeWaypoints(list)}`;
  };
  const newShared = wp.shared.filter((w) => ix?.byId.has(w.id) && !wp.list.some((x) => x.id === w.id)).length;
  const room = MAX_WAYPOINTS - wp.list.length;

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
        near={near ? { name: near.place.name, d: near.d } : undefined} farOut={located?.farOut} guessSys={guessSys} onPasted={centreOnMe}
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

  const rail = <Controls ix={ix} st={st} set={set} go={goSeen} items={items} itemsErr={itemsErr} zoneCounts={zoneCounts} ground={groundMeta ?? undefined}
    waypoints={<WaypointList ix={ix} list={wp.list} kept={wp.kept} sel={st.sel} onOpen={goSeen} onRemove={removeWaypoint} linkTo={waypointLink} />} />;
  const fromYou = fix && located && ix ? (
    <FromYou ix={ix} fix={fix} channel={shownChan.id} noGrids={!gridFile || (grids.file === gridFile && grids.m.size === 0)} at={located} places={mePlaces} turns={turns} now={now} sel={st.sel} sky={meSky} clock={clockTurn} onSelect={(id) => go(id)} onCentre={centreOnMe} />
  ) : null;
  const details = selL ? (
    <Details ix={ix} id={selL.id} am={am} onAmenity={(a) => set({ tab: "places", am: st.tab === "places" && st.am.includes(a) ? st.am.filter((x) => x !== a) : [...(st.tab === "places" ? st.am : []), a] })} onSelect={(id) => go(id)} onFly={fly} onSurface={(b, s) => { onSurface(b, s); setDetailOpen(false); }} inSurface={st.surf} hasRelief={hasRelief}
      point={selL.pt ? {
        name: pn, onCopy: copyLink, copied, saved: !!savedSel, full: room <= 0,
        onName: (n) => { if (savedSel) wp.update((l) => l.map((w) => (w.id === selL.id ? { ...w, n } : w))); else wp.renameShared(selL.id, n); set({ pn: n }); },
        onSave: () => wp.update((l) => addWaypoints(l, [{ id: selL.id, n: pn }])), onRemove: () => removeWaypoint(selL.id),
      } : undefined} />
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

  // the map fills the window under the header; search / layers, the tools and the selected place float over it
  // no backdrop blur over the globe: it would be blurred anew with every frame the globe moves
  const PANEL = `rounded-lg border border-line/80 shadow-[0_10px_32px_rgb(0_0_0/0.45)] ${surfBody ? "bg-void/90" : "bg-void/80 backdrop-blur-md"}`;
  const hasPanel = !!selL || !!fromYou;
  const dock = wide && railShown, floatDetails = roomy && hasPanel && !panelShut;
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
        {surfBody && terrain === undefined && reliefIx && <p className="m-0">No height map for {surfBody.n} in the game files (gas giant or city planet).</p>}
        {surfBody && globeIx?.build && (
          <p className="m-0">
            {globeMeta?.img ? `Picture: the in-game star map's own colours of ${surfBody.n}. ` : `No colour picture of ${surfBody.n} in the game files: colours show altitude. `}
            Weather settings and clouds: LIVE {globeIx.build}. Ground is shaded, not raised. Drag moves, right drag turns and tilts, double click flies in.
          </p>
        )}
        <p className="m-0">Star map, bodies and mining spawns from the game files. Places that turn with a planet are drawn where the files put them; in game they move as it turns.</p>
        {bodySites.length > 0 && ix.sites && <p className="m-0">Surface sites of {surfBody!.n}: from the planet's object container, {ix.sites.channel.toUpperCase()} build {ix.sites.build}{ix.sites.build !== ix.D.build ? " (not this build: the layout may have moved since)" : ""}. Zoom in on a site for its tiles; a tile is drawn as a square of its nominal size, the files give no outline.</p>}
        {surfBody && SITE_SYSTEMS.includes(st.sys) && sitesRaw?.err && <p className="m-0">Surface sites could not be loaded ({sitesRaw.err}).</p>}
      </div>
    </details>
  );
  const railFull = (
    <div className="flex flex-col gap-3">
      {rail}
      {surfBody && (
        <p className="m-0 border-t border-line/60 pt-2 text-xs text-muted">
          <span className="text-fg/85">{sites.filter((x) => !x.orbit && !x.l.pt).length.toLocaleString("en-US")} sites on {surfBody.n}</span> · lat / long in the body's frame.{" "}
          {orbiting.length > 0 && <>In orbit (not on the globe): {orbiting.slice(0, 6).map((x, i) => <span key={x.l.id}>{i > 0 && ", "}<button type="button" className="text-fg/85 hover:text-accent-300 hover:underline" onClick={() => go(x.l.id, false)}>{x.l.n}</button></span>)}{orbiting.length > 6 && ` and ${orbiting.length - 6} more`}. </>}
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
  const spotSite = sites.find((s) => s.l.id === st.sel && !s.orbit);
  // times and wind for the selected place, else for where the player is
  const spot: Spot | undefined = spotSite ? { name: spotSite.l.n, lat: spotSite.ll.lat, lon: spotSite.ll.lon }
    : meOver && meOver.lon !== undefined ? { name: "your position", lat: meOver.lat, lon: meOver.lon } : undefined;
  const siteChips = bodySites.some((l) => l.site?.gh || l.site?.az);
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
            <Suspense fallback={<p className="absolute inset-0 m-0 grid place-items-center font-mono text-sm text-muted">Loading the surface view…</p>}>
            <SurfaceCanvas ref={canvas} body={surfBody} sites={sites} sel={st.sel} heat={heat} heatColor={heatColor} onPick={onPick} onMark={marking ? onMark : undefined} tip={tip} className="h-full w-full"
              regions={regions} tilesOf={bodySites.length ? tilesFor : undefined} ground={ground}
              terrain={reliefErr ? undefined : terrain} relief={reliefOn} peaks={st.peaks} meta={globeMeta} photo={st.photo && globeMeta?.img ? photo : undefined} clouds={st.wx && globeMeta?.clouds ? clouds : undefined} sun={sun} padLeft={dock ? 344 : 0} onDetail={wantDetail} loadingFull={loadingFull}
              me={meOver ? { lat: meOver.lat, lon: meOver.lon, label: meLabel } : undefined} />
            </Suspense>
          ) : (
            <SystemCanvas ref={canvas} ix={ix} sys={st.sys} scene={scene} zones={zones} tilt={st.tilt} om={layers.has("om")} sel={st.sel} heat={heat} heatColor={heatColor}
              me={meHere ? { p: meHere.at, label: meLabel, half: Math.max(2e4, Math.min(5e10, (meHere.nearest[0]?.d ?? 1e6) * 1.5)) } : undefined}
              onPick={onPick} onDrill={(id) => onSurface(id)} tip={tip} className="h-full w-full" />
          )}
        </section>

        {dock && <aside aria-label="Search, layers and finders" className={`${PANEL} absolute top-3 bottom-3 left-3 w-80 overflow-y-auto p-3`}>{railFull}</aside>}

        {/* where you are: system, then the planet or moon; under it what a finder is ringing */}
        <div className="pointer-events-none absolute top-3 right-[calc(var(--map-r)+0.75rem)] left-[calc(var(--map-l)+0.75rem)] flex flex-wrap items-start gap-2 max-sm:top-2 max-sm:right-14 max-sm:left-2">
          <div className={`${PANEL} pointer-events-auto flex items-center gap-1 p-1`}>
            {wide && tool(railShown ? "Hide search and layers" : "Show search and layers", railShown ? <PanelLeftClose aria-hidden className={ic} /> : <PanelLeftOpen aria-hidden className={ic} />, () => setRailShown((v) => !v))}
            <SegmentedControl<SystemId> aria-label="Star system" value={st.sys} onValueChange={(sys) => set({ sys, sel: "", surf: "" })} className="border-0 bg-transparent"
              options={SYSTEMS.map((x) => ({ value: x, label: x, disabled: !(ix.bySystem.get(x)?.length) }))} />
            {surfaces.length > 0 && (
              <Select aria-label="Planet or moon surface" size="sm" className="w-44 max-sm:w-32" value={st.surf} onValueChange={(id) => { if (id) onSurface(id); else { flyReq.current = st.surf; set({ surf: "" }); } }}
                options={[{ value: "", label: `${st.sys} system (whole map)`, short: "Open a surface…" }, ...surfaces]} />
            )}
          </div>
          {(legendHeat || siteChips) && (
            <div className={`${PANEL} pointer-events-auto flex min-h-10 flex-wrap items-center gap-x-2 gap-y-1 px-2 py-1`}>
              {legendHeat}
              <GuildHallButton sites={bodySites} on={st.gh} onChange={(gh) => set({ gh })} />
              <ArmisticeButton sites={bodySites} on={st.az} onChange={(az) => set({ az })} />
              {legendHeat && <Button size="xs" variant="ghost" active={st.only} icon={<Filter aria-hidden className="h-3.5 w-3.5" />} onClick={() => set({ only: !st.only })} title={st.only ? "Show the other places again (dimmed)" : "Hide every place that doesn't match"}>Only matches</Button>}
            </div>
          )}
          {marking && <div role="status" className={`${PANEL} pointer-events-auto flex items-center gap-2 border-accent/50 px-3 py-1.5 text-sm`}><span>Click the ground to place a waypoint. Drag still moves the globe.</span><Button size="xs" variant="ghost" onClick={() => setMarking(false)}>Cancel</Button></div>}
          {wp.shared.length > 0 && (
            <div role="status" className={`${PANEL} pointer-events-auto flex flex-wrap items-center gap-2 border-accent/50 px-3 py-1.5 text-sm`}>
              <span>{newShared === 0 ? "The waypoints of this link are on your list already, or cannot be placed." : `Shared with you: ${newShared} waypoint${newShared === 1 ? "" : "s"}.${newShared > room ? ` Your list has room for ${room}.` : ""}`}</span>
              {newShared > 0 && room > 0 && <Button size="xs" variant="primary" onClick={wp.keep}>Save to my waypoints</Button>}
              <Button size="xs" variant="ghost" onClick={wp.dismiss}>{newShared ? "Dismiss" : "Close"}</Button>
            </div>
          )}
          {oreMiss && !st.ore && <div role="status" className={`${PANEL} pointer-events-auto flex items-center gap-2 border-warning/50 px-3 py-1.5 text-sm`}><span className="min-w-0 break-words">{missText(oreMiss, shownChan.label)}</span><Button size="xs" variant="ghost" onClick={() => setOreMiss(undefined)}>Dismiss</Button></div>}
          {switchErr && <div role="alert" className={`${PANEL} pointer-events-auto flex items-center gap-2 border-critical/50 px-3 py-1.5 text-sm`}><span>{switchErr}</span><Button size="xs" variant="ghost" onClick={() => setSwitchErr("")}>Dismiss</Button></div>}
          {surfBody && reliefErr && <div role="alert" className={`${PANEL} pointer-events-auto px-3 py-2 text-xs text-warning`}>Couldn't load the relief of {surfBody.n} ({reliefErr}).</div>}
          {surfBody && (st.day || st.wx) && <div className="flex w-full">
            <div className={`${PANEL} pointer-events-auto flex max-h-[60dvh] w-72 max-w-full flex-col gap-3 overflow-y-auto p-3 max-sm:max-h-[30dvh]`}>
              {st.day && <DaylightBox body={surfBody.n} rot={surfBody.body?.rot} sun={sun} own={ownTurn} ahead={ahead} onAhead={setAhead} at={sunAt} spot={spot} />}
              {st.wx && globeIx && <WeatherBox body={surfBody.n} wx={globeMeta?.wx} clouds={!!globeMeta?.clouds} spot={spot} />}
            </div>
          </div>}
          {meOver && meOver.lon === undefined && (
            <p className={`${PANEL} pointer-events-auto m-0 max-w-md px-3 py-2 text-xs text-chart-5`}>
              Dashed ring: your latitude ({Math.abs(meOver.lat).toFixed(1)}° {meOver.lat >= 0 ? "N" : "S"}). Where on it you are depends on {surfBody!.n}'s turn, which the game files do not give: set the turn by pasting while standing at a known place (From your position).
            </p>
          )}
        </div>

        {/* map tools */}
        <div className="absolute top-3 right-3 flex flex-col gap-2 max-sm:top-2 max-sm:right-2">
          {surfBody && terrain !== undefined && (
            <div role="group" aria-label="Relief" className={`${PANEL} flex flex-col gap-0.5 p-1`}>
              {tool(reliefOn ? "Hide the relief (plain globe)" : "Show the relief: altitude tint, hill shading, contour lines", <Mountain aria-hidden className={ic} />, () => set({ zn: reliefOn ? st.zn.filter((z) => z !== "relief") : [...st.zn, "relief"] }), { active: reliefOn })}
              {tool(st.peaks ? "Hide the high points" : "Mark the high points on screen with their altitude", <Triangle aria-hidden className={ic} />, () => set({ peaks: !st.peaks }), { active: st.peaks && reliefOn, disabled: !reliefOn })}
            </div>
          )}
          {surfBody && (
            <div role="group" aria-label="Picture, daylight and weather" className={`${PANEL} flex flex-col gap-0.5 p-1`}>
              {tool(!globeMeta?.img ? `No colour picture of ${surfBody.n} in the game files` : st.photo ? "Show altitude colours instead of the picture" : "Show the colour picture", <Image aria-hidden className={ic} />, () => set({ photo: !st.photo }), { active: st.photo && !!globeMeta?.img, disabled: !globeMeta?.img })}
              {tool(st.day ? "Hide daylight" : "Show daylight: day and night right now, sunrise and sunset", <SunMoon aria-hidden className={ic} />, () => set({ day: !st.day }), { active: st.day })}
              {tool(st.wx ? "Hide weather" : "Show weather: clouds, wind, temperature, rain and snow", <CloudSun aria-hidden className={ic} />, () => set({ wx: !st.wx }), { active: st.wx })}
            </div>
          )}
          {surfBody && (
            <div role="group" aria-label="Waypoints" className={`${PANEL} p-1`}>
              {tool(marking ? "Stop placing a waypoint" : "Place a waypoint", <MapPin aria-hidden className={ic} />, () => setMarking((v) => !v), { active: marking })}
            </div>
          )}
          <div role="group" aria-label="Zoom" className={`${PANEL} flex flex-col gap-0.5 p-1`}>
            {tool("Zoom in", <Plus aria-hidden className={ic} />, () => canvas.current?.zoom(1.6))}
            {tool("Zoom out", <Minus aria-hidden className={ic} />, () => canvas.current?.zoom(1 / 1.6))}
            {tool(surfBody ? "Whole globe" : "Fit the system", <Maximize2 aria-hidden className={ic} />, () => canvas.current?.fit())}
            {fix && tool(`Centre on your position (${fix.sys})`, <Crosshair aria-hidden className={`${ic} text-chart-5`} />, centreOnMe)}
          </div>
          {hasPanel && !floatDetails && (
            <div className={`${PANEL} p-1`}>
              <Tooltip content={selL ? `Details of ${selL.n}` : "Your position"} side="left"><Button ref={detailOpener} size="icon" variant="ghost" aria-label={selL ? `Details of ${selL.n}` : "Your position"} aria-haspopup={roomy ? undefined : "dialog"} active onClick={() => (roomy ? setPanelShut(false) : setDetailOpen(true))}><Info aria-hidden className={ic} /></Button></Tooltip>
            </div>
          )}
        </div>

        {floatDetails && (
          <aside aria-label="Selected place and your position" className={`${PANEL} absolute top-3 right-[3.75rem] max-h-[calc(100%-1.5rem)] w-[23rem] overflow-y-auto p-3`}>
            <Button size="icon" variant="ghost" aria-label={selL ? "Close the details" : "Hide your position"} className="float-right -mt-1 -mr-1" onClick={() => (selL ? set({ sel: "" }) : setPanelShut(true))}><X aria-hidden className={ic} /></Button>
            {panel}
          </aside>
        )}
      </main>
      {!wide && <Sheet open={railOpen} onOpenChange={setRailOpen} title="Search, layers & finders" returnFocus={railOpener}>{railFull}</Sheet>}
      {!roomy && <Sheet open={detailOpen && hasPanel} onOpenChange={setDetailOpen} title={selL?.n ?? "Your position"} side="right" returnFocus={detailOpener}>{panel}</Sheet>}
      <UndoBar last={undo.last} onDone={undo.done} />
    </TooltipProvider>
  );
}
