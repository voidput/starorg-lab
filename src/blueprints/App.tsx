// Blueprints page (blueprints.html): every crafting blueprint of the game files with its recipe and the contracts
// whose reward pools can award it, LIVE or PTU (public/blueprints(-ptu).json from scripts/build_contracts.py; the same
// channel's missions file adds factions, standing and contract types). After the StarOrg Codex Blueprints screen: one
// toolbar (Toolbar.tsx) over three views, Table (TableView.tsx), Collection (CollectionView.tsx) and Plan
// (PlanView.tsx), sharing one selection, mode, search, filters, sort and grouping; the detail (Details.tsx) in a side
// panel on wide screens and a Sheet below. The whole view in the URL and localStorage (state.ts); pure parts in
// model.ts, state.ts, owned.ts. Guide: docs/missions-and-blueprints.md.
import { Columns2, Link2, RotateCcw } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  BLUEPRINT_CHANGES, compareRange, fixVersionState, fold as foldText, indexBlueprints, isBlueprintsData, isMissionsData, removedOf, versionDiff, versionsOf, words,
  type BlueprintKind, type BlueprintsData,
} from "../contracts/data.ts";
import { CompareView, versionsCaveat } from "../contracts/Versions.tsx";
import { contractExtras, type ContractExtra } from "../contracts/extras.ts";
import { useChannels, type Channel } from "../shared/channels.ts";
import { loadJson, saveJsonDebounced } from "../shared/persist.ts";
import { Alert } from "../ui/Alert.tsx";
import { ActionButton, AppBar, type AppBarProps } from "../ui/AppBar.tsx";
import { Button } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { DefList, type DefItem } from "../ui/DefList.tsx";
import { DetailPanel, useDetailWide } from "../ui/DetailPanel.tsx";
import { useBackCloses } from "../ui/useBackCloses.ts";
import { EmptyState } from "../ui/EmptyState.tsx";
import { FoldedNotice, useFolded } from "../ui/Groups.tsx";
import { byLabelOrder, flattenGroups, groupBy, ofStat, pickOne, rowsInFolded } from "../ui/listing.ts";
import { PageLoading, PageShell } from "../ui/PageShell.tsx";
import { OwnMark } from "../ui/Progress.tsx";
import { sortByKeys, sortKeysFor } from "../ui/sort.ts";
import { TooltipProvider } from "../ui/Tooltip.tsx";
import { useFillHeight } from "../ui/useFillHeight.ts";
import type { ListHandle } from "../ui/useRowNav.ts";
import { n } from "./bits.tsx";
import { CollectionView } from "./CollectionView.tsx";
import { Details, Facts } from "./Details.tsx";
import {
  buildRows, contractList, contractTexts, F, facetCounts, facets, foldContracts, groupSpec, passing, progress, revealPatch, scan, setNotes, SORT_FIELDS, SORT_TIE,
  specLine, type BlueprintView, type GroupBy,
} from "./model.ts";
import { OwnedImport, type ImportState } from "./OwnedImport.tsx";
import { applyImport, importDiff, loadOwned, ownedFile, ownedFileName, readOwnedFile, saveOwned, toggleOwned } from "./owned.ts";
import { PlanView } from "./PlanView.tsx";
import {
  clearFilters, DEFAULT, hasView, isFiltered, LS_KEY, parseState, toFilter, toQuery, toSaved, type BlueprintsState, type Saved,
} from "./state.ts";
import { TableView, type Stat } from "./TableView.tsx";
import { Toolbar } from "./Toolbar.tsx";

const CAVEATS: DefItem[] = [
  { term: "Where from", tag: "data", children: <><b>Guaranteed</b>: a released contract's pool is awarded at 100 % and holds only this blueprint. <b>From a pool</b>: awarded at 100 %, one blueprint of several. <b>By chance</b>: the pool is awarded below 100 %, or sits on an outcome slot other than success (the files do not name those slots; such a badge reads "Other outcome"). <b>No known mission</b>: no released contract in the files names a pool with it; starter sets, shops and events are not in the published data.</> },
  { term: "Odds per run", tag: "hypothesis", children: <>Chance the pool is awarded x the blueprint's weight / the pool's total weight. That assumes one draw per award, which the files do not state, so the per-run figure is marked ≈.</> },
  { term: "Search", children: <>Every word must match the blueprint (name, record, type, maker, materials) or a released contract that awards it (title, giver, star system, and once the missions file is loaded its factions and type). "via" names the contract the search found it by.</> },
  { term: "Standing and factions", tag: "data", children: <>Read from the same game version's missions file, loaded after this page. The standing is the lowest one the contract's rules ask for, as the Missions page shows it. Until the file is in (or if it fails) these lines are left out.</> },
  { term: "Recipes", tag: "data", children: <>Every blueprint record has one tier. Amounts are <b>SCU</b> for refined resources and <b>units</b> (x) for items; minimum quality is shown where the files state one. A few recipes need only some of their slots ("choose 2 of 3").</> },
  { term: "Unreleased contracts", tag: "data", children: <>Contracts flagged <b>notForRelease</b> or <b>workInProgress</b> are developer or test content. They do not count towards Where from, the contract counts, the giver and system filters or the Plan's Missions list; the detail lists them last with an "unreleased" tag.</> },
  { term: "Owned", children: <>Your ticks stay in this browser (localStorage) and are never sent anywhere. Blueprint ids are the same on LIVE and PTU, so one list serves both. Export saves them as a JSON file; Import reads one back and shows what changes before writing.</> },
];

const missionsFileOf = (file: string) => file.replace(/^blueprints/, "missions");

export function App() {
  const { list: chans, ready, known } = useChannels("blueprints");
  const [st, setSt] = useState<BlueprintsState>(() => parseState(location.search, loadJson<Saved>(LS_KEY)));
  const set = useCallback((p: Partial<BlueprintsState>) => setSt((s) => ({ ...s, ...p })), []);
  const [data, setDataChan] = useState<{ chan: Channel; d: BlueprintsData } | null>(null);
  const [err, setErr] = useState("");
  const [switchErr, setSwitchErr] = useState("");
  const shownRef = useRef<Channel | null>(null);
  shownRef.current = data?.chan ?? null;
  const [linked] = useState(() => ({ shared: hasView(location.search), bp: parseState(location.search).bp }));
  const [retry, setRetry] = useState(0);
  const [copied, setCopied] = useState(false);
  const [owned, setOwned] = useState<Set<string>>(loadOwned);
  const [extras, setExtras] = useState<{ file: string; x: Map<string, ContractExtra> } | null>(null);
  const [imp, setImp] = useState<ImportState | null>(null);
  const cache = useRef(new Map<string, BlueprintsData>());
  const fileInput = useRef<HTMLInputElement>(null);
  const listRef = useRef<ListHandle>(null);
  const finderRef = useRef<HTMLDivElement>(null);
  const listTop = useRef<HTMLDivElement>(null);
  const wide = useDetailWide();
  // every list fills the window below the toolbar (measured again when the view or the data changes)
  const height = useFillHeight(listTop, finderRef, `${!!data}|${st.view}`, 240);

  // a channel the index does not have (not baked): LIVE
  const chan = ready ? chans.find((c) => c.id === st.channel) : undefined;
  useEffect(() => { if (ready && !chan) set({ channel: chans.find((c) => c.id === "live")?.id ?? chans[0]?.id ?? "live" }); }, [ready, !!chan]); // eslint-disable-line react-hooks/exhaustive-deps

  // load the chosen channel's file (cached: a switch back does not fetch again); retry bumps `retry`
  const file = chan?.file ?? "";
  useEffect(() => {
    if (!file || !chan) return;
    const want = chan;
    const have = cache.current.get(file);
    if (have) { setDataChan({ chan: want, d: have }); setErr(""); return; }
    const ctl = new AbortController();
    setErr("");
    fetch(`${import.meta.env.BASE_URL}${file}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${file}: HTTP ${r.status}`))))
      .then((j: unknown) => {
        if (!isBlueprintsData(j)) throw new Error(`${file}: not blueprint data`);
        cache.current.set(file, j);
        setDataChan({ chan: want, d: j });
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

  // the same channel's missions file, after the blueprints: factions, standing and type of each contract
  const shown = data?.d ?? null;
  const shownFile = data?.chan.file ?? "";
  const mFile = shownFile ? missionsFileOf(shownFile) : "";
  useEffect(() => {
    if (!mFile || !shown || extras?.file === mFile) return;
    const ctl = new AbortController();
    const ids = new Set((Array.isArray(shown.missions) ? shown.missions : []).map((m) => m.id));
    fetch(`${import.meta.env.BASE_URL}${mFile}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j: unknown) => { if (isMissionsData(j)) setExtras({ file: mFile, x: contractExtras(j, ids) }); })
      .catch(() => { /* left out: the page works without it (How to read this says so) */ });
    return () => ctl.abort();
  }, [mFile, shown]); // eslint-disable-line react-hooks/exhaustive-deps
  const ex = extras && extras.file === mFile ? extras.x : null;

  // URL follows the state (defaults left out); the view (not the link-only bp / pc / m) is remembered in this browser
  const qs = toQuery(st);
  // Plan: a contract, and a blueprint over it, close one at a time
  const planPick = st.view === "plan" && !!st.pc;
  useBackCloses({ query: qs, depth: (planPick ? 1 : 0) + (st.bp ? 1 : 0), onWalk: (search) => { const { bp, pc } = parseState(search); set({ bp, pc }); } });
  const savedView = toSaved(st).view ?? "";
  const firstView = useRef(savedView);
  const touched = useRef(!linked.shared);
  useEffect(() => {
    if (!touched.current && savedView === firstView.current) return;
    touched.current = true;
    saveJsonDebounced(LS_KEY, { view: savedView } satisfies Saved, 200);
  }, [savedView]);

  const setOwnSet = useCallback((next: Set<string>) => { saveOwned(next); setOwned(next); }, []);
  const setOwn = useCallback((id: string, on: boolean) => setOwned((s) => { const next = toggleOwned(s, id, on); saveOwned(next); return next; }), []);
  useEffect(() => {
    const on = (e: StorageEvent) => { if (e.key === null || e.key.startsWith("lab:blueprints:owned")) setOwned(loadOwned()); };
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  }, []);

  // ---- data, filters, sort, groups
  const shownChan = data?.chan;
  const loading = !!chan && !!shownChan && shownChan.id !== chan.id;
  const ix = useMemo(() => (shown ? indexBlueprints(shown) : null), [shown]);
  const views = useMemo(() => (ix ? buildRows(ix) : []), [ix]);
  const fc = useMemo(() => (ix ? facets(ix, views) : null), [ix, views]);
  const chay = useMemo(() => (shown ? contractTexts(shown, ex) : []), [shown, ex]);

  const fst = useDeferredValue(st);
  const filterKey = JSON.stringify(toFilter(fst));
  const sc = useMemo(() => (ix ? scan(ix, views, JSON.parse(filterKey), owned, chay) : null), [ix, views, owned, chay, filterKey]);
  const visible = useMemo(() => (sc ? passing(views, sc) : []), [views, sc]);
  const counts = useMemo(() => (sc ? facetCounts(views, sc, owned) : { mode: { all: 0, owned: 0, missing: 0 }, kind: new Map(), where: new Map(), ver: new Map() }), [views, sc, owned]);
  const sorted = useMemo(() => sortByKeys(visible, sortKeysFor(SORT_FIELDS, { key: fst.sort, dir: fst.dir }, SORT_TIE)), [visible, fst.sort, fst.dir]);
  const groupKey: GroupBy = st.view === "collection" ? st.group || "kind" : st.group;
  const isOwned = useCallback((v: BlueprintView) => owned.has(v.id), [owned]);
  const groups = useMemo(() => {
    if (!groupKey) return null;
    const g = groupSpec(groupKey);
    return groupBy<BlueprintView, Stat>(sorted, { key: g.key, order: g.order ?? byLabelOrder([g.other.id]), other: g.other, stat: ofStat(isOwned) });
  }, [sorted, groupKey, isOwned]);
  const fold = useFolded(groupKey ? `lab:blueprints:fold:${groupKey}` : null);
  const items = useMemo(() => flattenGroups(groups, sorted, fold.folded, (v) => v.id), [groups, sorted, fold.folded]);
  const hidden = st.q.trim() ? rowsInFolded(groups, fold.folded) : 0;
  const collProg = useMemo(() => (sc && st.view === "collection" ? progress(passing(views, sc, F.own | F.kind), owned) : null), [sc, views, owned, st.view]);
  const planContracts = useMemo(() => (ix && sc && st.view === "plan" && st.list === "missions"
    ? contractList(ix, passing(views, sc, F.q | F.own), owned, fst.q, chay, fst.own) : null), [ix, sc, views, owned, fst.q, fst.own, chay, st.view, st.list]);
  const planSets = useMemo(() => (ix && planContracts ? foldContracts(ix.d, planContracts) : null), [ix, planContracts]);
  const planNotes = useMemo(() => (ix && planSets ? setNotes(ix.d, planSets, ex) : null), [ix, planSets, ex]);

  // ---- game versions: a build this file's table lacks (a link from another bake) is dropped from the state
  const vs = useMemo(() => (shown ? versionsOf(shown) : null), [shown]);
  useEffect(() => {
    if (!shown) return;
    const p = fixVersionState(st, vs, !!shown.seen);
    if (Object.keys(p).length) set(p);
  }, [shown, vs, st.ver, st.vb, st.vfrom, st.vto]); // eslint-disable-line react-hooks/exhaustive-deps
  const range = useMemo(() => compareRange(vs, st.vfrom, st.vto), [vs, st.vfrom, st.vto]);
  // Compare follows the mode, search and filters but not the game-version filter (it is a version view of its own);
  // removed records are not rows, so only the search text applies to them
  const diff = useMemo(() => {
    if (!ix || !sc || !range || st.view !== "compare") return null;
    const keep = new Set(passing(views, sc, F.ver).map((v) => v.i));
    const ws = words(fst.q);
    return versionDiff(vs, ix.d.seen, ix.d.rows, removedOf(ix.d, vs), range.from, range.to, (i) => keep.has(i),
      (x) => { const t = ` ${foldText(x[1])} `; return ws.every((w) => t.includes(w)); });
  }, [ix, sc, views, vs, range, fst.q, st.view]);

  const selRow = ix && st.bp ? ix.byId.get(st.bp) : undefined;
  const sel = selRow !== undefined ? views[selRow] : undefined;
  const mIdx = ix && st.m ? ix.missionById.get(st.m) : undefined;
  const mission = mIdx !== undefined ? shown?.missions[mIdx] : undefined;
  const label = shownChan?.label ?? chan?.label ?? st.channel.toUpperCase();
  const shownId = shownChan?.id ?? st.channel;

  // the group a blueprint sits in, unfolded (a jump or a link to it)
  const unfoldFor = useCallback((v: BlueprintView) => {
    if (!groupKey) return;
    const k = groupSpec(groupKey).key(v);
    const gid = k == null || k === "" ? groupSpec(groupKey).other.id : typeof k === "string" ? k : k.id;
    if (fold.folded.has(gid)) fold.set(gid, false);
  }, [groupKey, fold]);

  // bring the selection into view once the list shows it: set by a jump, a link and a view switch; the effect below
  // waits until the deferred filters have caught up (the list then holds the row), then scrolls the list to it (the
  // selected blueprint, or in the Plan's Missions list the picked contract)
  const pendingReveal = useRef(false);
  const revealKey = st.view === "plan" && st.list === "missions"
    ? planSets?.find((x) => x.vars.some((c) => c.id === st.pc))?.id ?? ""
    : st.bp;
  const revealRef = useRef(revealKey);
  revealRef.current = revealKey;
  // a view switch (Table / Collection / Plan, Open in Plan, Show in Table, the Plan's list) shows the selection
  const viewKey = `${st.view}|${st.list}`;
  const firstViewKey = useRef(viewKey);
  useEffect(() => {
    if (viewKey === firstViewKey.current) return;
    firstViewKey.current = viewKey;
    if (st.bp || st.pc) {
      const i = st.bp ? ix?.byId.get(st.bp) : undefined;
      if (i !== undefined) unfoldFor(views[i]);
      pendingReveal.current = true;
    }
  }, [viewKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // show another blueprint: clear only what hides it, unfold its group, scroll the list to it
  const jumpTo = useCallback((id: string) => {
    const i = ix?.byId.get(id);
    const v = i !== undefined ? views[i] : undefined;
    if (!ix || !v) return;
    set({ ...revealPatch(ix, v, toFilter(st), owned, chay), bp: id });
    unfoldFor(v);
    pendingReveal.current = true;
  }, [ix, views, st, owned, chay, set, unfoldFor]);

  // a filter that hides the selected blueprint closes it; a blueprint opened by a link is shown (what hides it cleared)
  const visibleIds = useMemo(() => new Set(visible.map((v) => v.id)), [visible]);
  const linkDone = useRef(false);
  useEffect(() => {
    if (!ix || !sc || !fst.bp || st.bp !== fst.bp) return;
    const i = ix.byId.get(fst.bp);
    if (i === undefined) return;
    const inContract = st.view === "plan" && st.list === "missions" && !!planContracts?.find((c) => c.id === st.pc)?.awards.some((a) => a.v.id === fst.bp);
    if (visibleIds.has(fst.bp) || inContract) {
      if (!linkDone.current && fst.bp === linked.bp) {
        linkDone.current = true;
        unfoldFor(views[i]);
        pendingReveal.current = true;
      }
      return;
    }
    if (!linkDone.current && fst.bp === linked.bp) { linkDone.current = true; jumpTo(fst.bp); return; }
    set({ bp: "" });
  }, [ix, sc, visibleIds, fst.bp, st.bp, planContracts]); // eslint-disable-line react-hooks/exhaustive-deps
  // a picked contract no longer listed: unpicked
  useEffect(() => {
    if (planContracts && st.pc && fst.pc === st.pc && !planContracts.some((c) => c.id === st.pc)) set({ pc: "" });
  }, [planContracts]); // eslint-disable-line react-hooks/exhaustive-deps

  // (declared after the effects that ask for a reveal: they run first in the same commit)
  const caughtUp = fst === st;
  useEffect(() => {
    if (!pendingReveal.current || !caughtUp) return;
    let raf = 0, tries = 0;
    const go = () => {
      const k = revealRef.current;
      if (!pendingReveal.current) return;
      if (!k || listRef.current?.scrollToKey(k, "nearest")) { pendingReveal.current = false; return; }
      // the list may need a frame more (the Collection measures its tiles per line first)
      if (++tries < 12) raf = requestAnimationFrame(go); else pendingReveal.current = false;
    };
    go();
    return () => cancelAnimationFrame(raf);
  });
  const open = useCallback((v: BlueprintView) => setSt((s) => ({ ...s, bp: s.bp === v.id && s.view !== "table" ? "" : v.id })), []);
  const onKind = useCallback((k: BlueprintKind) => setSt((s) => ({ ...s, kind: pickOne(s.kind, k) })), []);

  const doExport = () => {
    const url = URL.createObjectURL(new Blob([ownedFile(owned)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url; a.download = ownedFileName();
    document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const onFile = (f: File | undefined) => {
    if (!f) return;
    f.text().then((text) => {
      const r = readOwnedFile(text);
      if (!r.ok) { setImp({ file: f.name, ok: false, error: r.error }); return; }
      setImp({ file: f.name, ok: true, ids: r.ids, skipped: r.skipped, diff: importDiff(owned, r.ids, new Set(ix?.byId.keys() ?? [])) });
    }).catch(() => setImp({ file: f.name, ok: false, error: "The file could not be read." }));
  };

  const copyLink = () => {
    navigator.clipboard?.writeText(location.href).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1600); }).catch(() => window.prompt("Copy this link", location.href));
  };

  const version: AppBarProps["version"] = {
    value: chan?.id ?? st.channel,
    onChange: (id) => { setSwitchErr(""); if (id !== st.channel) set({ channel: id }); },
    hint: "Game data for the whole page. Contract links open the Missions page on the same version.",
    options: [...known, ...chans.filter((c) => !known.some((x) => x.id === c.id))].map((c) => {
      const have = chans.find((x) => x.id === c.id);
      return { id: c.id, label: have?.label ?? c.label, disabled: !have, title: have ? `${have.label} game data ${have.build ?? ""}` : `${c.label}: not baked yet` };
    }),
    note: <span title="game data build">{shown?.build ?? chan?.build ?? ""}{loading ? ` · loading ${chan?.label}…` : ""}</span>,
  };
  const summary = shown ? (
    <span className="text-fg/85 tabular-nums" aria-live="polite">{n(visible.length)} of {n(views.length)} blueprints{copied && <span className="sr-only"> · link copied</span>}</span>
  ) : undefined;
  const appBar = (
    <AppBar page="blueprints" title="Blueprints" version={version} summary={summary}
      actions={<>
        <ActionButton icon={<Link2 aria-hidden className="h-3.5 w-3.5" />} label="Copy link" hint="Copy a link to this exact view: version, view, filters, sort and the open blueprint" onClick={copyLink} confirm={copied ? "Link copied" : undefined} />
        <ActionButton icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} label="Reset" hint="Back to the default view, filters and sort (keeps LIVE / PTU and your owned ticks)" onClick={() => setSt({ ...DEFAULT, channel: st.channel })} />
      </>} />
  );

  const failed = err ? (
    <Alert tone="critical" title="Failed to load the blueprint data" action={<Button size="xs" onClick={() => setRetry((x) => x + 1)}>Retry</Button>}>{err}</Alert>
  ) : switchErr ? (
    <Alert tone="critical" action={<Button size="xs" variant="ghost" onClick={() => setSwitchErr("")}>Dismiss</Button>}>{switchErr}</Alert>
  ) : undefined;

  if (!shown || !ix || !fc || !sc) {
    return (
      <TooltipProvider>
        {appBar}
        {err ? <PageShell banner={failed}>{null}</PageShell> : <PageLoading>Loading blueprints…</PageLoading>}
      </TooltipProvider>
    );
  }

  const notices: ReactNode[] = [];
  if (st.bp && selRow === undefined) notices.push(
    <Alert key="bp" tone="warning" title="Blueprint not in this build" action={<Button size="xs" variant="ghost" onClick={() => set({ bp: "" })}>Dismiss</Button>}>
      The linked blueprint (<span className="font-mono text-xs">{st.bp}</span>) is not in {label} {shown.build}. Try the other game version.
    </Alert>,
  );
  if (st.m && mIdx === undefined) notices.push(
    <Alert key="m" tone="warning" title="Contract not in this build" action={<Button size="xs" variant="ghost" onClick={() => set({ m: "" })}>Show all blueprints</Button>}>
      No contract with blueprint rewards has the id <span className="font-mono text-xs">{st.m}</span> in {label} {shown.build}.
    </Alert>,
  );

  const resetKey = `${filterKey}|${fst.sort}|${fst.dir}|${groupKey}|${st.view}|${st.list}`;
  // nothing listed: say what hides the rows (mode, search, filters) and offer the way out of each
  const hasQ = st.q.trim() !== "", filtered = isFiltered(st), byMode = st.own !== "";
  const why = [byMode && `the ${st.own === "owned" ? "Owned" : "Not owned"} mode`, hasQ && "the search", filtered && "the filters"].filter(Boolean) as string[];
  const emptyOf = (title: string, none?: string) => (
    <EmptyState title={title}
      action={why.length ? <span className="flex flex-wrap justify-center gap-2">
        {hasQ && <Button size="xs" onClick={() => set({ q: "" })}>Clear search</Button>}
        {filtered && <Button size="xs" variant={hasQ ? "ghost" : undefined} onClick={() => set(clearFilters(st))}>Clear filters</Button>}
        {byMode && <Button size="xs" variant={hasQ || filtered ? "ghost" : undefined} onClick={() => set({ own: "" })}>Show all</Button>}
      </span> : undefined}>
      {why.length ? `Hidden by ${why.length > 1 ? `${why.slice(0, -1).join(", ")} and ${why[why.length - 1]}` : why[0]}.` : none}
    </EmptyState>
  );
  const empty = emptyOf("No blueprint matches");
  // the Plan's Missions list: the same ways out (the mode, the search and the filters decide which blueprints count)
  const emptyMissions = <div className="px-3 py-6">{emptyOf(st.own === "missing" ? "No released contract awards a listed blueprint you still lack" : st.own === "owned" ? "No released contract awards a listed blueprint you own" : "No released contract awards the listed blueprints")}</div>;
  const via = st.q.trim() ? sc.via : null;
  const groupIds = groups ? groups.map((g) => g.id) : [];
  const toggleGroup = fold.toggle;
  const detailOpen = !!sel && st.view !== "plan";

  let body: ReactNode;
  if (st.view === "plan") {
    body = (
      <PlanView ix={ix} views={views} items={items} rows={sorted} sets={planSets} st={st} set={set} sel={sel} owned={owned} onOwn={setOwn}
        via={via} channel={shownId} extras={ex} onToggleGroup={toggleGroup} onJump={jumpTo} handleRef={listRef} resetKey={resetKey}
        empty={empty} emptyMissions={emptyMissions} notes={planNotes} height={height} topRef={listTop} />
    );
  } else {
    const list = st.view === "compare" ? (
      range && diff ? (
        <CompareView v={vs} seen={ix.d.seen} from={range.from} to={range.to} onRange={(p) => set(p)} diff={diff} names={BLUEPRINT_CHANGES} noun="blueprints"
          row={(i) => ix.d.rows[i]} selected={st.bp} onOpen={(id) => set({ bp: id })} scope={`the blueprints the mode, search and filters above let through${st.ver ? " (not the game-version filter)" : ""}`}
          label={(i) => { const v = views[i]; return { name: v?.name ?? "", meta: v ? specLine(v) : undefined }; }} />
      ) : <EmptyState title="Nothing to compare">This file has {vs ? "one snapshot only" : "no game-version history"}.</EmptyState>
    ) : st.view === "collection" && collProg ? (
      <CollectionView ix={ix} groups={groups ?? []} prog={collProg} kinds={st.kind} onKind={onKind} owned={owned} onOwn={setOwn} via={via} q={st.q}
        folded={fold.folded} onToggleGroup={toggleGroup} selected={st.bp} onOpen={open} handleRef={listRef} resetKey={resetKey}
        empty={empty} height={height} listTopRef={listTop} />
    ) : (
      <TableView ix={ix} items={items} owned={owned} onOwn={setOwn} via={via} q={st.q} sort={{ key: st.sort, dir: st.dir }} onSort={(s) => set({ sort: s.key, dir: s.dir })}
        onToggleGroup={toggleGroup} selected={st.bp} onOpen={open} handleRef={listRef} resetKey={resetKey} empty={empty} height={height} />
    );
    const o = sel ? owned.has(sel.id) : false;
    body = (
      <div className={wide && detailOpen ? "grid grid-cols-[minmax(0,1fr)_minmax(24rem,30rem)] items-start gap-3" : "min-w-0"}>
        <div ref={st.view === "table" || st.view === "compare" ? listTop : undefined} className="min-w-0">{list}</div>
        <DetailPanel open={detailOpen} onClose={() => set({ bp: "" })} title={sel?.name ?? "Blueprint"} subtitle={sel ? specLine(sel) : undefined} focusOnOpen={false} wrapTitle
          actions={sel && <>
            <OwnMark variant="badge" state={o ? "owned" : "missing"} onToggle={() => setOwn(sel.id, !o)} hint={`Mark ${sel.name} as ${o ? "not owned" : "owned"}`} className="h-8 px-0.5" />
            <Button size="icon" variant="ghost" aria-label="Open in Plan" title="Open in Plan" onClick={() => set({ view: "plan" })}><Columns2 aria-hidden className="h-4 w-4" /></Button>
          </>}>
          {sel && (
            <div className="flex flex-col gap-4">
              <Facts v={sel} q={st.q} />
              <Details key={sel.id} ix={ix} views={views} v={sel} owned={owned} channel={shownId} extras={ex} q={st.q} onJump={jumpTo} />
            </div>
          )}
        </DetailPanel>
      </div>
    );
  }

  return (
    <TooltipProvider>
      {appBar}
      <PageShell banner={failed || notices.length ? <div className="flex flex-col gap-2">{failed}{notices}</div> : undefined}>
        <div className="flex min-w-0 flex-col gap-3">
          <div ref={finderRef} className="min-w-0"><Toolbar st={st} set={set} counts={counts} fc={fc} prog={{ owned: counts.mode.owned, total: counts.mode.all }} mission={mission} data={shown}
            groupIds={groupIds} fold={fold} onSearchDown={() => listRef.current?.focusIndex(0)}
            onExport={doExport} onImport={() => fileInput.current?.click()} ownedTotal={owned.size}
            notice={<FoldedNotice hidden={hidden} onExpand={() => fold.expandAll()} className="border-l border-line-soft pl-3" />} /></div>
          {body}
        </div>
        <Card id="s-how" title="How to read this" description={`${label} ${shown.build} · ${n(shown.counts.awarded)} of ${n(shown.counts.blueprints)} blueprints can be awarded by a released contract${shown.counts.awardedUnreleased ? `, ${n(shown.counts.awardedUnreleased)} more only by unreleased ones` : ""}. Every number comes from the game files as baked; the marks say which lines are read straight from them and which are inferred.`}>
          <DefList items={[
            ...CAVEATS,
            versionsCaveat(vs, "blueprint"),
            ...(shown.counts.obtain ? [] : [{ term: "Other sources", tag: "data" as const, children: <>The item-obtain dump was missing for this build, so other sources of crafted items are not shown.</> }]),
          ]} />
        </Card>
      </PageShell>
      <input ref={fileInput} type="file" accept=".json,application/json" className="hidden" aria-hidden tabIndex={-1}
        onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
      <OwnedImport state={imp} ix={ix} onClose={() => setImp(null)}
        onApply={(mode) => { if (imp?.ok) setOwnSet(applyImport(owned, imp.ids, mode)); setImp(null); }} />
    </TooltipProvider>
  );
}
