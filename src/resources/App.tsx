// Mining and resources page (resources.html): every mined mineral and every tradable resource of the game files,
// LIVE or PTU (public/resources(-ptu).json from scripts/build_resources.py). After the StarOrg Codex Commodities
// screen: tabs over one search. Planets (Planets.tsx, planets.ts): what spawns on each body, by biome. Mining: where each mineral spawns, the quality it rolls there, how hard the
// rock is, what it refines into. Resources: group, density, raw and refined forms, volatility, cargo items. A third
// tab, Refining (Refining.tsx): refinery yield bonuses per ore, player-reported to UEX (public/resources-uex.json,
// scripts/build_refineries.py), with the game's refining methods. A fourth, Calculator (RockCalc.tsx, rockcalc.ts):
// can a ship's laser setup break a rock, and what it yields, from the heads, modules and gadgets of the game files. The
// detail (Details.tsx) in a side panel on wide screens and a Sheet below. The whole view in the URL (state.ts); pure
// parts in data.ts. Guide: docs/mining-and-resources.md.
import { Link2, RotateCcw } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useChannels, type Channel } from "../shared/channels.ts";
import { Alert } from "../ui/Alert.tsx";
import { ActionButton, AppBar, type AppBarProps } from "../ui/AppBar.tsx";
import { Button } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { DataTable, type Column } from "../ui/DataTable.tsx";
import { DefList, type DefItem } from "../ui/DefList.tsx";
import { DetailPanel, useDetailWide } from "../ui/DetailPanel.tsx";
import { useBackCloses } from "../ui/useBackCloses.ts";
import { EmptyState } from "../ui/EmptyState.tsx";
import { FacetChips } from "../ui/FacetChips.tsx";
import { Highlight } from "../ui/Highlight.tsx";
import { PageLoading, PageShell } from "../ui/PageShell.tsx";
import { SearchBox } from "../ui/SearchBox.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { sortByKeys, sortKeysFor } from "../ui/sort.ts";
import { Dash } from "../ui/Table.tsx";
import { Tag } from "../ui/Tag.tsx";
import { TooltipProvider } from "../ui/Tooltip.tsx";
import {
  filterMinerals, filterResources, findMineral, findResource, GRADE_LABEL, hasOnly, HIGH, kindLabel, KINDS, MINERAL_SORT, mineralRows, normalizeResourcesData,
  numText, ONLY, pctText, RESOURCE_SORT, resourceRows, SYSTEMS, type MineralRow, type ResourceRow, type ResourcesData,
} from "./data.ts";
import { Boundary } from "./Boundary.tsx";
import { CALC_NOTES } from "./calcNotes.tsx";
import { GRADE_INK, MineralDetails, ResourceDetails } from "./Details.tsx";
import { normalizeRefineryData, type RefineryData } from "./refining.ts";
import { filterPlanets } from "./planets.ts";
import { calcOnMineralPatch } from "./rockcalc.ts";
import { clearFilters, DEFAULT, isFiltered, parseState, tabPatch, toQuery, type ResourcesState, type Tab } from "./state.ts";

// the Refining and Calculator tabs load on first view: the Mining tab, the page's default, uses none of their code
const RefiningTab = lazy(() => import("./Refining.tsx").then((m) => ({ default: m.RefiningTab })));
const PlanetsTab = lazy(() => import("./Planets.tsx").then((m) => ({ default: m.PlanetsTab })));
const RockCalcTab = lazy(() => import("./RockCalc.tsx").then((m) => ({ default: m.RockCalcTab })));

const n = (v: number) => v.toLocaleString("en-US");

const CAVEATS: DefItem[] = [
  { term: "Where found", tag: "data", children: <>One row per body or belt and rock that holds the mineral, from the spawn presets. <b>Most common</b> orders them by mining kind, then spawn weight; the weight compares only between rows of one kind (hand groups weigh in the tens, ship groups below 1).</> },
  { term: "Biomes", tag: "data", children: <>Only Hurston, microTech, Arial, Pyro I, Monox and Bloom have named biomes, each with multipliers per spawn; Nyx I ties each spawn to a ground or plant cover. For every other body the files list what spawns and give no place. "Look for" is the scenery the files build the biome from.</> },
  { term: "Biome multipliers", tag: "hypothesis", children: <>The files give the numbers without saying what they do. Read here as: 0 does not spawn, 1 as elsewhere on the body, 2 twice the chance; the biome's own multiplier times the one for the spawn.</> },
  { term: "Quality", tag: "data", children: <>Each mineral has a base curve (lowest and highest roll, mean, spread) and may have a place override. A row rolls the override naming its body, else the one naming its star system, else the base curve. Lagrange points and asteroid clusters name no system, so where a system override exists their curve is marked <b>?</b>.</> },
  { term: `≥ ${HIGH} (est.)`, tag: "hypothesis", children: <>The share of rolls at {HIGH} or more, assuming whole-number rolls on a normal curve cut to the curve's range. The files give the curve, not the share. A rock's <b>quality scale</b> below 1 is marked * and not applied: the files do not say how the game uses it.</> },
  { term: "Difficulty", tag: "hypothesis", children: <>Points from three rock numbers: resistance (under 0.2 none, under 0.6 one, else two), instability (under 100, under 500) and window thinness (under 0.6, under 1.5). Under a quarter of the points is Easy, under 60 % Medium, else Hard. A guide for comparing rocks, not a game value.</> },
  { term: "Hand-placed spots", tag: "data", children: <>Rocks placed by a location's slot presets rather than by a body's spawn groups. The slot share is the share of the spawn point's slots that place the rock. The files name the preset, not always the place.</> },
  { term: "Refining", tag: "data", children: <>The files name the refined form of each raw resource and the refinery's nine methods with their rating words. Method yields, costs and times are worked out on the game servers and are not shown.</> },
  { term: "Refinery bonuses", tag: "hypothesis", tagLabel: "player-reported", children: <>The Refining tab and the <b>Best refineries</b> lines: the extra (or lost) refined yield in percent a refinery gives one ore, as players report it to UEX Corp (uexcorp.space). Not in the game files: the game servers set it. Each row carries the date it was last confirmed and the page the date of the snapshot; a patch can change them. Each row's date is the date it was last updated on UEX. UEX's 1–3 method ratings are shown beside the game's words; yield and cost are marked where they differ, speed is not compared (the game ranks the nine times 1–9).</> },
  ...CALC_NOTES.map((x) => ({ term: x.term, tag: x.tag, tagLabel: x.tagLabel, children: x.text })),
  { term: "Not here", children: <>Prices (player-reported, not game files), refinery workload, and the value of a rock.</> },
];

export function App() {
  const { list: chans, ready, known } = useChannels("resources");
  const [st, setSt] = useState<ResourcesState>(() => parseState(location.search));
  const set = useCallback((p: Partial<ResourcesState>) => setSt((s) => ({ ...s, ...p })), []);
  const [data, setData] = useState<{ chan: Channel; d: ResourcesData } | null>(null);
  const [err, setErr] = useState("");
  const [switchErr, setSwitchErr] = useState("");
  const [retry, setRetry] = useState(0);
  const [copied, setCopied] = useState(false);
  const shownRef = useRef<Channel | null>(null);
  shownRef.current = data?.chan ?? null;
  const cache = useRef(new Map<string, ResourcesData>());
  const wide = useDetailWide();
  // UEX refinery bonuses: one small file for every channel (UEX reports the LIVE servers only)
  const [uex, setUex] = useState<RefineryData | null>(null);
  const [uexErr, setUexErr] = useState("");
  const [uexRetry, setUexRetry] = useState(0);
  useEffect(() => {
    const ctl = new AbortController();
    setUexErr("");
    fetch(`${import.meta.env.BASE_URL}resources-uex.json`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`resources-uex.json: HTTP ${r.status}`))))
      .then((j: unknown) => { const u = normalizeRefineryData(j); if (!u) throw new Error("resources-uex.json: not refinery data"); setUex(u); })
      .catch((e: Error) => { if (e.name !== "AbortError") setUexErr(String(e.message ?? e)); });
    return () => ctl.abort();
  }, [uexRetry]);

  // a channel the index does not have (not baked): LIVE
  const chan = ready ? chans.find((c) => c.id === st.channel) : undefined;
  useEffect(() => { if (ready && !chan) set({ channel: chans.find((c) => c.id === "live")?.id ?? chans[0]?.id ?? "live" }); }, [ready, !!chan]); // eslint-disable-line react-hooks/exhaustive-deps

  // load the chosen channel's file (cached: a switch back does not fetch again)
  const file = chan?.file ?? "";
  useEffect(() => {
    if (!file || !chan) return;
    const want = chan;
    const have = cache.current.get(file);
    if (have) { setData({ chan: want, d: have }); setErr(""); return; }
    const ctl = new AbortController();
    setErr("");
    fetch(`${import.meta.env.BASE_URL}${file}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${file}: HTTP ${r.status}`))))
      .then((j: unknown) => {
        const d = normalizeResourcesData(j);
        if (!d) throw new Error(`${file}: not mining and resources data`);
        cache.current.set(file, d);
        setData({ chan: want, d });
        setSwitchErr("");
      })
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        const msg = String(e.message ?? e), was = shownRef.current;
        if (was) { setSwitchErr(`Couldn't load ${want.label} data (${msg}); still showing ${was.label}.`); set({ channel: was.id }); }
        else setErr(msg);
      });
    return () => ctl.abort();
  }, [file, retry]); // eslint-disable-line react-hooks/exhaustive-deps

  // the URL follows the state (defaults left out)
  const qs = toQuery(st);
  const detail = st.tab === "mining" ? st.m : st.tab === "resources" ? st.r : "";
  useBackCloses({ query: qs, depth: detail ? 1 : 0, onWalk: (search) => { const { tab, m, r } = parseState(search); set({ tab, m, r }); } });

  const d = data?.d ?? null;
  const shownChan = data?.chan;
  const loading = !!chan && !!shownChan && shownChan.id !== chan.id;
  const mRows = useMemo(() => (d ? mineralRows(d) : []), [d]);
  const rRows = useMemo(() => (d ? resourceRows(d) : []), [d]);
  const groups = useMemo(() => [...new Set(rRows.map((r) => r.group))].sort((a, b) => a.localeCompare(b)), [rRows]);

  const kindKey = st.kind.join(","), sysKey = st.sys.join(","), groupKey = st.group.join(","), onlyKey = st.only.join(",");
  const mf = useMemo(() => ({ q: st.q, kind: st.kind, sys: st.sys }), [st.q, kindKey, sysKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const rf = useMemo(() => ({ q: st.q, group: st.group, only: st.only }), [st.q, groupKey, onlyKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const minerals = useMemo(() => sortByKeys(filterMinerals(mRows, mf), sortKeysFor(MINERAL_SORT, { key: st.sort, dir: st.dir }, ["name"])), [mRows, mf, st.sort, st.dir]);
  const resources = useMemo(() => sortByKeys(filterResources(rRows, rf), sortKeysFor(RESOURCE_SORT, { key: st.rsort, dir: st.rdir }, ["name"])), [rRows, rf, st.rsort, st.rdir]);
  const bodies = useMemo(() => filterPlanets(d?.planets ?? [], { q: st.q, sys: st.sys }), [d, st.q, sysKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const bodyBase = useMemo(() => filterPlanets(d?.planets ?? [], { q: st.q, sys: st.sys }, "sys"), [d, st.q, sysKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // chip counts: the rows the other filters leave
  const kindBase = useMemo(() => filterMinerals(mRows, mf, "kind"), [mRows, mf]);
  const sysBase = useMemo(() => filterMinerals(mRows, mf, "sys"), [mRows, mf]);
  const groupBase = useMemo(() => filterResources(rRows, rf, "group"), [rRows, rf]);
  const onlyBase = useMemo(() => filterResources(rRows, rf, "only"), [rRows, rf]);

  // a link may name a mineral by its resource or an ore key: the open one is whatever that finds
  const mineral = d && st.m ? findMineral(d, st.m) : undefined;
  const resource = d && st.r ? findResource(d, st.r) : undefined;
  const label = shownChan?.label ?? chan?.label ?? st.channel.toUpperCase();
  const shownId = shownChan?.id ?? st.channel;

  const showResource = useCallback((id: string) => set({ tab: "resources", r: id, q: "", group: [], only: [] }), [set]);
  const showMineral = useCallback((id: string) => set({ tab: "mining", m: id, q: "", kind: [], sys: [] }), [set]);
  const showPlace = useCallback((p: string) => set({ ...tabPatch("planets"), p, q: "", sys: [] }), [set]);
  const showRefining = useCallback((ore: string) => set({ ...tabPatch("refining"), rv: "ore", ore }), [set]);
  /** the Calculator on a mineral (its charge window); the rock's scanner values stay the player's */
  const showCalc = useCallback((id: string) => set(calcOnMineralPatch(id)), [set]);

  const copyLink = () => {
    navigator.clipboard?.writeText(location.href).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1600); }).catch(() => window.prompt("Copy this link", location.href));
  };

  const mCols = useMemo((): Column<MineralRow>[] => [
    { key: "name", header: "Mineral", sticky: true, sortValue: MINERAL_SORT.name, cellTitle: (r) => r.name,
      cell: (r) => <span className="font-sans text-[13px] font-medium"><Highlight text={r.name} q={st.q} /></span> },
    { key: "kind", header: "Kind", align: "left", sortValue: MINERAL_SORT.kind, help: "How it is mined: by hand, with a ROC, or with a ship",
      cell: (r) => (r.kinds.length ? r.kinds.map(kindLabel).join(", ") : <Dash />), cellClass: () => "font-sans" },
    { key: "tier", header: "Tier", align: "left", hideBelow: "md", sortValue: MINERAL_SORT.tier, help: "The quality curve's tier in the files",
      cell: (r) => (r.tier ? <Highlight text={r.tier} q={st.q} /> : <Dash />), cellClass: () => "font-sans text-muted" },
    { key: "places", header: "Places", firstDir: -1, sortValue: MINERAL_SORT.places, help: "Bodies and belts that spawn it (one per rock)",
      cell: (r) => (r.places ? n(r.places) : <Dash />), cellTitle: (r) => (r.systems.length ? r.systems.join(", ") : undefined) },
    { key: "spots", header: "Spots", firstDir: -1, hideBelow: "sm", sortValue: MINERAL_SORT.spots, help: "Hand-placed spots that place it",
      cell: (r) => (r.spots ? n(r.spots) : <Dash />) },
    { key: "high", header: `Best ≥ ${HIGH}`, firstDir: -1, sortValue: MINERAL_SORT.high,
      help: `The best place's estimated share of rolls at ${HIGH} or more. * the best place scales quality below 1 or its curve is not known, so the share may be lower.`,
      cell: (r) => (r.bestHigh === null ? <Dash /> : <span className={r.uncertain ? "text-muted" : undefined}>{pctText(r.bestHigh)}{r.uncertain ? "*" : ""}</span>) },
    { key: "diff", header: "Difficulty", align: "left", hideBelow: "sm", sortValue: MINERAL_SORT.diff, help: "The hardest rock it is found in: an estimate from resistance, instability and the charge window",
      cell: (r) => (r.difficulty ? <span className={GRADE_INK[r.difficulty]}>{GRADE_LABEL[r.difficulty]}</span> : <Dash />), cellClass: () => "font-sans" },
    { key: "refined", header: "Refines into", align: "left", hideBelow: "md", sortValue: MINERAL_SORT.refined,
      cell: (r) => (r.refined ? <Highlight text={r.refined} q={st.q} /> : <span className="text-muted">sold as it is</span>), cellClass: () => "font-sans" },
  ], [st.q]);

  const rCols = useMemo((): Column<ResourceRow>[] => [
    { key: "name", header: "Resource", sticky: true, sortValue: RESOURCE_SORT.name, cellTitle: (r) => r.name,
      cell: (r) => <span className="font-sans text-[13px] font-medium"><Highlight text={r.name} q={st.q} /></span> },
    { key: "group", header: "Group", align: "left", sortValue: RESOURCE_SORT.group,
      cell: (r) => <><Highlight text={r.group} q={st.q} />{r.sub && <span className="text-muted"> · <Highlight text={r.sub} q={st.q} /></span>}</>, cellClass: () => "font-sans" },
    { key: "tags", header: "Marks", align: "left", hideBelow: "sm",
      cell: (r) => <span className="inline-flex gap-1">{r.raw && <Tag tone="info" title="A raw form: it refines into something">Raw</Tag>}{r.volatile && <Tag tone="critical" title="Volatile cargo: it decays while carried and can explode">Volatile</Tag>}{r.mined && !r.raw && <Tag title="Mined, or refined from something mined">Mined</Tag>}</span> },
    { key: "link", header: "Refining", align: "left", hideBelow: "md", sortValue: RESOURCE_SORT.link, help: "→ what it refines into; ← what refines into it",
      cell: (r) => (r.link ? <Highlight text={r.link} q={st.q} /> : <Dash />), cellClass: () => "font-sans text-muted" },
    { key: "density", header: "Density", firstDir: -1, hideBelow: "md", sortValue: RESOURCE_SORT.density, help: "Grams per cm³; a dash where the record keeps the default 1",
      cell: (r) => (r.density !== null ? numText(r.density, 2) : <Dash />) },
    { key: "bps", header: "Blueprints", firstDir: -1, sortValue: RESOURCE_SORT.bps, help: "Crafting blueprints whose recipe names it",
      cell: (r) => (r.bps ? n(r.bps) : <Dash />) },
  ], [st.q]);

  const version: AppBarProps["version"] = {
    value: chan?.id ?? st.channel,
    onChange: (id) => { setSwitchErr(""); if (id !== st.channel) set({ channel: id }); },
    hint: "Game data for the whole page. Links to the Map and Blueprints pages open the same version.",
    options: [...known, ...chans.filter((c) => !known.some((x) => x.id === c.id))].map((c) => {
      const have = chans.find((x) => x.id === c.id);
      return { id: c.id, label: have?.label ?? c.label, disabled: !have, title: have ? `${have.label} game data ${have.build ?? ""}` : `${c.label}: not baked yet` };
    }),
    note: <span title="game data build">{d?.build ?? chan?.build ?? ""}{loading ? ` · loading ${chan?.label}…` : ""}</span>,
  };
  const mining = st.tab === "mining", refining = st.tab === "refining", calc = st.tab === "calc", planets = st.tab === "planets";
  // tabs without the list, search and filters
  const other = refining || calc || planets;
  const summary = d ? (
    <span className="text-fg/85 tabular-nums" aria-live="polite">
      {calc ? "Rock calculator" : planets ? `${n(bodies.length)} of ${n(d.planets?.length ?? 0)} places` : refining ? (uex ? `${n(uex.stations.length)} refineries, UEX` : "Refinery bonuses") : mining ? `${n(minerals.length)} of ${n(mRows.length)} minerals` : `${n(resources.length)} of ${n(rRows.length)} resources`}{copied && <span className="sr-only"> · link copied</span>}
    </span>
  ) : undefined;
  const appBar = (
    <AppBar page="resources" title="Mining and resources" version={version} summary={summary}
      actions={<>
        <ActionButton icon={<Link2 aria-hidden className="h-3.5 w-3.5" />} label="Copy link" hint="Copy a link to this exact view: version, tab, search, filters, sort and the open row" onClick={copyLink} confirm={copied ? "Link copied" : undefined} />
        <ActionButton icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} label="Reset" hint="Back to the default view, filters and sort (keeps LIVE / PTU)" onClick={() => setSt({ ...DEFAULT, channel: st.channel })} />
      </>} />
  );
  const failed = err ? (
    <Alert tone="critical" title="Failed to load the mining and resources data" action={<Button size="xs" onClick={() => setRetry((x) => x + 1)}>Retry</Button>}>{err}</Alert>
  ) : switchErr ? (
    <Alert tone="critical" action={<Button size="xs" variant="ghost" onClick={() => setSwitchErr("")}>Dismiss</Button>}>{switchErr}</Alert>
  ) : undefined;

  if (!d) {
    return (
      <TooltipProvider>
        {appBar}
        {err ? <PageShell banner={failed}>{null}</PageShell> : <PageLoading>Loading mining and resources…</PageLoading>}
      </TooltipProvider>
    );
  }

  const notices: ReactNode[] = [];
  if (!other && mining && st.m && !mineral) notices.push(
    <Alert key="m" tone="warning" title="Mineral not in this build" action={<Button size="xs" variant="ghost" onClick={() => set({ m: "" })}>Dismiss</Button>}>
      Nothing mined matches <span className="font-mono text-xs">{st.m}</span> in {label} {d.build}. Try the other game version.
    </Alert>,
  );
  if (!other && !mining && st.r && !resource) notices.push(
    <Alert key="r" tone="warning" title="Resource not in this build" action={<Button size="xs" variant="ghost" onClick={() => set({ r: "" })}>Dismiss</Button>}>
      No resource has the record <span className="font-mono text-xs">{st.r}</span> in {label} {d.build}. Try the other game version.
    </Alert>,
  );

  const hasQ = st.q.trim() !== "", filtered = isFiltered(st);
  const empty = (
    <EmptyState title={mining ? "No mineral matches" : "No resource matches"}
      action={hasQ || filtered ? <span className="flex flex-wrap justify-center gap-2">
        {hasQ && <Button size="xs" onClick={() => set({ q: "" })}>Clear search</Button>}
        {filtered && <Button size="xs" variant={hasQ ? "ghost" : undefined} onClick={() => set(clearFilters(st))}>Clear filters</Button>}
      </span> : undefined}>
      {hasQ && filtered ? "Hidden by the search and the filters." : hasQ ? "Hidden by the search." : filtered ? "Hidden by the filters." : undefined}
    </EmptyState>
  );

  const detailOpen = other ? false : mining ? !!mineral : !!resource;
  const title = mining ? mineral?.name ?? "Mineral" : resource?.name ?? "Resource";
  const list = mining ? (
    <DataTable<MineralRow> caption={`Minerals: name, mining kind, tier, places, spots, best share of rolls at ${HIGH} or more, difficulty, refined form`}
      columns={mCols} rows={minerals} rowKey={(r) => r.id} presorted sort={{ key: st.sort, dir: st.dir }} onSortChange={(s) => set({ sort: s.key, dir: s.dir })}
      rowState={(r) => (mineral && r.id === mineral.id ? "selected" : undefined)}
      onRowClick={(r) => set({ m: mineral && r.id === mineral.id ? "" : r.id })} rowActionLabel={(r) => `Open ${r.name}: where it is mined and its quality`}
      maxHeight="calc(100dvh - var(--hdr, 3.5rem) - 9.5rem)" empty={empty} />
  ) : (
    <DataTable<ResourceRow> caption="Resources: name, group, marks, refining, density, blueprints"
      columns={rCols} rows={resources} rowKey={(r) => r.id} presorted sort={{ key: st.rsort, dir: st.rdir }} onSortChange={(s) => set({ rsort: s.key, rdir: s.dir })}
      rowState={(r) => (resource && r.id === resource.id ? "selected" : undefined)}
      onRowClick={(r) => set({ r: resource && r.id === resource.id ? "" : r.id })} rowActionLabel={(r) => `Open ${r.name}: forms, cargo and refining`}
      maxHeight="calc(100dvh - var(--hdr, 3.5rem) - 9.5rem)" empty={empty} />
  );

  return (
    <TooltipProvider>
      {appBar}
      <PageShell banner={failed || notices.length ? <div className="flex flex-col gap-2">{failed}{notices}</div> : undefined}>
        <div className="flex min-w-0 flex-col gap-3">
          <div className="card flex min-w-0 flex-col gap-2 p-2.5 sm:p-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <SegmentedControl<Tab> aria-label="Show" value={st.tab} onValueChange={(tab) => set(tabPatch(tab))} className="max-sm:w-full max-sm:[&>*]:flex-auto max-sm:[&>*]:px-1.5"
                options={[
                  { value: "mining", label: <>Mining <span className="font-mono font-normal tabular-nums opacity-75 max-sm:hidden">{n(mRows.length)}</span></>, "aria-label": `Mining, ${n(mRows.length)} minerals` },
                  { value: "planets", label: "Planets", title: "What spawns on each planet, moon and belt, by biome" },
                  { value: "resources", label: <>Resources <span className="font-mono font-normal tabular-nums opacity-75 max-sm:hidden">{n(rRows.length)}</span></>, "aria-label": `Resources, ${n(rRows.length)}` },
                  { value: "refining", label: "Refining", title: "Refinery yield bonuses per ore (UEX, player-reported) and the refining methods" },
                  { value: "calc", label: <>Calc<span className="max-sm:hidden">ulator</span></>, "aria-label": "Calculator", title: "Can your ship's lasers break a rock, and what it yields" },
                ]} />
              {(!other || planets) && <SearchBox value={st.q} onChange={(q) => set({ q })} label={mining ? "Search minerals" : planets ? "Search places, biomes and what spawns" : "Search resources"} className="min-w-[12rem] flex-1 sm:max-w-md"
                placeholder={mining ? "Mineral, place, system, tier…" : planets ? "Planet, biome, mineral, plant or scanner number…" : "Resource, group, cargo item…"} />}
            </div>
            {planets ? (
              <FacetChips label="System" selected={st.sys} onChange={(sys) => set({ sys })}
                options={SYSTEMS.map((s) => ({ value: s as string, label: s, title: `Places in ${s}`, n: bodyBase.filter((p) => p.sys === s).length }))} />
            ) : other ? null : mining ? (
              <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
                <FacetChips label="Kind" selected={st.kind} onChange={(kind) => set({ kind })}
                  options={KINDS.map((k) => ({ value: k.id as string, label: k.label, title: k.hint, n: kindBase.filter((r) => r.kinds.includes(k.id)).length }))} />
                <FacetChips label="System" selected={st.sys} onChange={(sys) => set({ sys })}
                  options={SYSTEMS.map((s) => ({ value: s as string, label: s, title: `A body or belt in ${s} spawns it`, n: sysBase.filter((r) => r.systems.includes(s)).length }))} />
              </div>
            ) : (
              <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
                <FacetChips label="Group" selected={st.group} onChange={(group) => set({ group })}
                  options={groups.map((g) => ({ value: g, label: g, n: groupBase.filter((r) => r.group === g).length }))} />
                <FacetChips label="Only" selected={st.only} onChange={(only) => set({ only })}
                  options={ONLY.map((o) => ({ value: o.id as string, label: o.label, title: o.hint, n: onlyBase.filter((r) => st.only.filter((x) => x !== o.id).every((x) => hasOnly(r, x)) && hasOnly(r, o.id)).length }))} />
              </div>
            )}
          </div>
          {calc ? (
            <Boundary what="the Calculator" resetKey={`calc|${shownId}`}>
              <Suspense fallback={<Card><p className="m-0 text-sm text-muted" role="status">Loading the Calculator…</p></Card>}>
                <RockCalcTab d={d} uex={uex} st={st} set={set} onMineral={showMineral} onRefining={showRefining} />
              </Suspense>
            </Boundary>
          ) : planets ? (
            <Boundary what="the Planets tab" resetKey={`planets|${shownId}|${st.p}`}>
              <Suspense fallback={<Card><p className="m-0 text-sm text-muted" role="status">Loading the Planets tab…</p></Card>}>
                <PlanetsTab d={d} channel={shownId} st={st} set={set} onMineral={showMineral} onResource={showResource} />
              </Suspense>
            </Boundary>
          ) : refining ? (
            <Boundary what="the Refining tab" resetKey={`ref|${shownId}|${uex ? "u" : ""}`}>
              <Suspense fallback={<Card><p className="m-0 text-sm text-muted" role="status">Loading the Refining tab…</p></Card>}>
                <RefiningTab u={uex} err={uexErr} d={d} channel={shownId} st={st} set={set} onMineral={showMineral} onResource={showResource} onRetry={() => setUexRetry((x) => x + 1)} />
              </Suspense>
            </Boundary>
          ) : (
            <div className={wide && detailOpen ? "grid grid-cols-[minmax(0,1fr)_minmax(26rem,34rem)] items-start gap-3" : "min-w-0"}>
              <div id="res-results" className="min-w-0"><Boundary what={mining ? "the mineral list" : "the resource list"} resetKey={`${shownId}|${st.tab}`}>{list}</Boundary></div>
              <DetailPanel open={detailOpen} onClose={() => set(mining ? { m: "" } : { r: "" })} title={title} focusOnOpen={false} wrapTitle>
                <Boundary what="these details" resetKey={`${shownId}|${mining ? mineral?.id : resource?.id}`}>
                  {mining && mineral && <MineralDetails key={mineral.id} d={d} m={mineral} channel={shownId} onResource={showResource} uex={uex} onRefining={showRefining} onCalc={showCalc} onPlace={showPlace} />}
                  {!mining && resource && <ResourceDetails key={resource.id} d={d} r={resource} channel={shownId} onResource={showResource} onMineral={showMineral} uex={uex} onRefining={showRefining} />}
                </Boundary>
              </DetailPanel>
            </div>
          )}
        </div>
        <Card id="s-how" title="How to read this"
          description={`${label} ${d.build} · ${n(d.counts.minerals)} minerals at ${n(d.counts.places)} places and ${n(d.counts.spots)} spots, ${n(d.counts.resources)} resources. Every number comes from the game files as baked, except the refinery bonuses (UEX, player-reported${uex?.fetched ? `, snapshot ${uex.fetched.slice(0, 10)}` : ""}), the calculator's verdict (an estimate on the SC-ORG-BOT's rules) and its kg per ore (an estimate from your scan); the rock's mass, resistance and instability are what your scanner shows, entered by you or read from your screenshot on your device for you to check; the marks say which lines are read straight from them and which are worked out.`}>
          <DefList items={[
            ...CAVEATS,
            ...(d.counts.physics ? [] : [{ term: "Rock physics", tag: "data" as const, children: <>The mining physics were missing for this build, so resistance, instability and difficulty are not shown.</> }]),
          ]} />
        </Card>
      </PageShell>
    </TooltipProvider>
  );
}
