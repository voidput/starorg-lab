// Blueprints page (blueprints.html): every crafting blueprint of the game files with its recipe and the contracts
// whose reward pools can award it, LIVE or PTU (public/blueprints(-ptu).json from scripts/build_contracts.py).
// Spec: docs/plans/specs/missions-and-blueprints.md. Filter rail (Controls.tsx), paged table, detail (Details.tsx) in
// a side panel on wide screens and a Sheet below; the whole view in the URL. Pure parts: model.ts, state.ts, owned.ts.
import { Link2, RotateCcw, X } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  filterBlueprints, indexBlueprints, isBlueprintsData, missionsHref, type BlueprintsData,
} from "../contracts/data.ts";
import { useChannels, type Channel } from "../shared/channels.ts";
import { loadJson, saveJsonDebounced } from "../shared/persist.ts";
import { Alert } from "../ui/Alert.tsx";
import { ActionButton, AppBar, type AppBarProps } from "../ui/AppBar.tsx";
import { Button } from "../ui/Button.tsx";
import { Card, Note } from "../ui/Card.tsx";
import { Checkbox } from "../ui/Checkbox.tsx";
import { DataTable, type Column } from "../ui/DataTable.tsx";
import { DefList, type DefItem } from "../ui/DefList.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { PageShell } from "../ui/PageShell.tsx";
import { SectionHeading } from "../ui/SectionHeading.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { Dash } from "../ui/Table.tsx";
import { Tag } from "../ui/Tag.tsx";
import { TooltipProvider } from "../ui/Tooltip.tsx";
import { useMediaQuery } from "../ui/useMediaQuery.ts";
import { AWARD_TAG, Details } from "./Details.tsx";
import { Controls } from "./Controls.tsx";
import { buildRows, colDef, facets, sizeLabel, sortRows, type BlueprintView } from "./model.ts";
import { loadOwned, saveOwned, toggleOwned } from "./owned.ts";
import {
  clearFilters, DEFAULT, hasView, isFiltered, LS_KEY, parseState, toFilter, toQuery, toSaved, type BlueprintsState, type Saved,
} from "./state.ts";

/** rows mounted at first and per "Show more" */
const PAGE = 300;
/** the detail sits beside the table from here; below it opens in a Sheet */
const DETAIL_QUERY = "(min-width: 80rem)";
const n = (x: number) => x.toLocaleString("en-US");
const MUTED = "text-muted";

const CAVEATS: DefItem[] = [
  { term: "Recipes", tag: "data", children: <>Every blueprint record has one tier. Amounts are <b>SCU</b> for refined resources and <b>units</b> (x) for items; minimum quality is shown where the files state one.</> },
  { term: "No contract awards it", tag: "data", children: <>No released contract in the files names a reward pool holding this blueprint. Other ways to get one (starter set, scenario rewards) are not in the published data.</> },
  { term: "Odds", tag: "hypothesis", children: <>Chance the pool is awarded x the blueprint's weight / the pool's total weight. That assumes one draw per award, which the files do not state. <b>Sure</b>: the pool is awarded at 100 % and holds only this blueprint. <b>Pool</b>: awarded at 100 %, one of several. <b>Chance</b>: awarded below 100 %. <b>Other</b>: on an outcome slot other than success (the slots are not named in the files).</> },
  { term: "Pick and alternatives", tag: "data", children: <>A few recipes need only some of their slots (the detail says "choose 2 of 3"). A recipe with alternatives is marked, not expanded.</> },
  { term: "Quality", children: <>What material quality does to the crafted item is not on this page.</> },
  { term: "Unreleased contracts", tag: "data", children: <>Contracts flagged <b>notForRelease</b> or <b>workInProgress</b> are developer or test content. They do not count towards the Contracts column, its award tag, the source and giver filters or the header numbers; the column adds them as "+N unreleased" and the detail lists them last with an "unreleased" tag (the Missions page hides them by default).</> },
  { term: "Owned", children: <>Your ticks stay in this browser (localStorage) and are never sent anywhere. Blueprint ids are the same on LIVE and PTU, so one list serves both.</> },
];

const rowKey = (v: BlueprintView) => v.id;
const rowActionLabel = (v: BlueprintView) => `Show recipe and contracts of ${v.name}`;

export function App() {
  const { list: chans, ready, known } = useChannels("blueprints");
  const [st, setSt] = useState<BlueprintsState>(() => parseState(location.search, loadJson<Saved>(LS_KEY)));
  const set = useCallback((p: Partial<BlueprintsState>) => setSt((s) => ({ ...s, ...p })), []);
  // the data shown and the channel it is from (a failed switch keeps showing the old channel, labelled as such)
  const [data, setDataChan] = useState<{ chan: Channel; d: BlueprintsData } | null>(null);
  const [err, setErr] = useState("");
  const [switchErr, setSwitchErr] = useState("");
  const shownRef = useRef<Channel | null>(null);
  shownRef.current = data?.chan ?? null;
  // a shared link is shown as it is and only saved once the user changes something
  const [linked] = useState(() => ({ shared: hasView(location.search), bp: parseState(location.search).bp }));
  const [retry, setRetry] = useState(0);
  const [copied, setCopied] = useState(false);
  const [owned, setOwned] = useState<Set<string>>(loadOwned);
  const cache = useRef(new Map<string, BlueprintsData>());
  const opener = useRef<HTMLElement | null>(null);
  const wide = useMediaQuery(DETAIL_QUERY);

  // a channel the index does not have (not baked): LIVE
  const chan = ready ? chans.find((c) => c.id === st.channel) : undefined;
  useEffect(() => { if (ready && !chan) set({ channel: chans.find((c) => c.id === "live")?.id ?? chans[0]?.id ?? "live" }); }, [ready, !!chan]);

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
        // a failed switch: back to the channel still shown, with a dismissible note
        if (was) { setSwitchErr(`Couldn't load ${want.label} data (${msg}); still showing ${was.label}.`); set({ channel: was.id }); }
        else setErr(msg);
      });
    return () => ctl.abort();
  }, [file, retry]); // eslint-disable-line react-hooks/exhaustive-deps

  // URL follows the state (defaults left out); the view (not the link-only bp / m) is remembered in this browser
  const qs = toQuery(st);
  useEffect(() => { history.replaceState(null, "", `${location.pathname}${qs ? `?${qs}` : ""}${location.hash}`); }, [qs]);
  const savedView = toSaved(st).view ?? "";
  const firstView = useRef(savedView);
  const touched = useRef(!linked.shared);
  useEffect(() => {
    if (!touched.current && savedView === firstView.current) return;
    touched.current = true;
    saveJsonDebounced(LS_KEY, { view: savedView } satisfies Saved, 200);
  }, [savedView]);

  const setOwn = useCallback((id: string, on: boolean) => setOwned((s) => { const next = toggleOwned(s, id, on); saveOwned(next); return next; }), []);
  // another tab ticked something: follow it
  useEffect(() => {
    const on = (e: StorageEvent) => { if (e.key === null || e.key.startsWith("lab:blueprints:owned")) setOwned(loadOwned()); };
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  }, []);

  const shown = data?.d ?? null;
  const shownChan = data?.chan;
  const loading = !!chan && !!shownChan && shownChan.id !== chan.id;
  const ix = useMemo(() => (shown ? indexBlueprints(shown) : null), [shown]);
  const fc = useMemo(() => (ix ? facets(ix) : null), [ix]);
  const views = useMemo(() => (ix ? buildRows(ix, owned) : []), [ix, owned]);
  const f = useDeferredValue(st);
  const list = useMemo(() => {
    if (!ix) return [];
    const keep = new Set(filterBlueprints(ix, toFilter(f), owned));
    return sortRows(views.filter((v) => keep.has(v.i)), f.sort, f.dir);
  }, [ix, views, owned, f]);

  // paging: PAGE rows, more on demand; back to PAGE when the filter or sort changes
  const pageKey = toQuery({ ...st, bp: "" });
  // key null until the user asks for more rows (the default view's pageKey is "")
  const [lim, setLim] = useState<{ key: string | null; n: number }>({ key: null, n: PAGE });
  // a blueprint opened from a link: mount the rows down to it (first view only) so it shows selected
  const linkPos = linked.bp && st.bp === linked.bp && lim.key === null ? list.findIndex((v) => v.id === linked.bp) : -1;
  const limit = lim.key === pageKey ? lim.n : Math.max(PAGE, linkPos + 1);
  const page = list.slice(0, limit);
  const more = list.length - page.length;

  const selRow = ix && st.bp ? ix.byId.get(st.bp) : undefined;
  const sel = selRow !== undefined ? views[selRow] : undefined;
  const mIdx = ix && st.m ? ix.missionById.get(st.m) : undefined;
  const mission = mIdx !== undefined ? shown?.missions[mIdx] : undefined;
  // label and links follow the data shown, not the channel being loaded
  const label = shownChan?.label ?? chan?.label ?? st.channel.toUpperCase();
  const shownId = shownChan?.id ?? st.channel;
  const scrolled = useRef(false);
  const selMounted = linkPos >= 0 && linkPos < limit;
  useEffect(() => {
    if (scrolled.current || !selMounted || !linked.bp) return;
    scrolled.current = true;
    requestAnimationFrame(() => document.querySelector(`[data-row-id="${CSS.escape(linked.bp)}"]`)?.closest("tr")?.scrollIntoView({ block: "center" }));
  }, [selMounted, linked.bp]);

  const open = useCallback((v: BlueprintView) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSt((s) => ({ ...s, bp: v.id }));
  }, []);

  const columns = useMemo((): Column<BlueprintView>[] => {
    const c = (key: string) => ({ key, sortValue: colDef(key)?.sort, firstDir: colDef(key)?.firstDir });
    return [
      { ...c("name"), header: "Name", sticky: true, cellTitle: (v) => v.name,
        cell: (v) => <span data-row-id={v.id}>{v.name}{v.noName && <Tag dashed tone="warning" className="ml-1.5" title="The blueprint states no display name">no name</Tag>}</span> },
      { key: "own", header: "Owned", align: "center", help: "Tick what you own (kept in this browser only)",
        cell: (v) => (
          // relative: the sr-only label is absolutely positioned and must stay inside the table's scroll frame
          <span className="relative inline-flex justify-center pointer-coarse:min-w-11" onClick={(e) => e.stopPropagation()}>
            <Checkbox label={<span className="sr-only">Owned: {v.name}</span>} checked={v.owned} onCheckedChange={(on) => setOwn(v.id, on)} className="gap-0 pointer-coarse:min-w-11 pointer-coarse:justify-center" />
          </span>
        ) },
      { ...c("src"), header: "Contracts", help: "Released contracts whose reward pools can award it, and the surest award among them: Guaranteed, From a pool, By chance or Other outcome. Unreleased contracts are added apart.",
        cell: (v) => v.best || v.dev ? (
          <span className="inline-flex items-center justify-end gap-1.5">
            {v.best ? <><span>{n(v.contracts)}</span><Tag tone={AWARD_TAG[v.best.cls].tone} title={AWARD_TAG[v.best.cls].tip}>{AWARD_TAG[v.best.cls].label}</Tag></> : <Dash />}
            {v.dev > 0 && <span className="font-sans text-xs text-muted" title="notForRelease / workInProgress contracts: developer or test content">+{n(v.dev)} unreleased</span>}
          </span>
        ) : <Dash /> },
      { ...c("kind"), header: "Kind", align: "left", cell: (v) => v.kindLabel, cellClass: () => `font-sans ${MUTED} max-w-[8rem] truncate` },
      { ...c("type"), header: "Type", align: "left", cell: (v) => v.type || <Dash />, cellClass: () => "font-sans max-w-[8rem] truncate", cellTitle: (v) => v.type || undefined },
      { ...c("size"), header: "Size", align: "center", help: "Item size; armour shows its class", cell: (v) => sizeLabel(v) || <Dash /> },
      { ...c("maker"), header: "Maker", align: "left", cell: (v) => v.maker || <Dash />, cellClass: () => "font-sans max-w-[9rem] truncate", cellTitle: (v) => v.maker ? `${v.maker} (${v.makerCode})` : undefined },
      { ...c("time"), header: "Craft time", cell: (v) => v.craft || <Dash /> },
      { ...c("mats"), header: "Materials", align: "left", help: "SCU for refined resources, x for item units", cell: (v) => v.mats || <Dash />,
        cellClass: () => `font-sans max-w-[16rem] truncate ${MUTED}`, cellTitle: (v) => v.mats || undefined },
    ];
  }, [setOwn]);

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
    <span className="text-fg/85 tabular-nums">{n(list.length)} of {n(views.length)} blueprints{copied && <span className="sr-only"> · link copied</span>}</span>
  ) : undefined;
  const appBar = (
    <AppBar page="blueprints" title="Blueprints" version={version} summary={summary}
      actions={<>
        <ActionButton icon={<Link2 aria-hidden className="h-3.5 w-3.5" />} label="Copy link" hint="Copy a link to this exact view: version, filters, sort and the open blueprint" onClick={copyLink} confirm={copied ? "Link copied" : undefined} />
        <ActionButton icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} label="Reset" hint="Back to the default filters and sort (keeps LIVE / PTU and your owned ticks)" onClick={() => setSt({ ...DEFAULT, channel: st.channel })} />
      </>} />
  );

  const failed = err ? (
    <Alert tone="critical" title="Failed to load the blueprint data" action={<Button size="xs" onClick={() => setRetry((x) => x + 1)}>Retry</Button>}>{err}</Alert>
  ) : switchErr ? (
    <Alert tone="critical" action={<Button size="xs" variant="ghost" onClick={() => setSwitchErr("")}>Dismiss</Button>}>{switchErr}</Alert>
  ) : undefined;

  if (!shown || !ix || !fc) {
    return (
      <TooltipProvider>
        {appBar}
        <PageShell banner={failed}>
          {!err && <Card><p className="m-0 text-sm text-muted" role="status">Loading blueprints…</p></Card>}
        </PageShell>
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

  const detail = sel && selRow !== undefined
    ? <Details key={sel.id} ix={ix} row={selRow} channel={shownId} owned={sel.owned} onOwned={(on) => setOwn(sel.id, on)} /> : null;

  const table = (
    <Card id="s-blueprints" title="Blueprints"
      description={`Every crafting blueprint in the files · ${label} ${shown.build} · ${n(shown.counts.awarded)} of ${n(shown.counts.blueprints)} can be awarded by a released contract${shown.counts.awardedUnreleased ? `, ${n(shown.counts.awardedUnreleased)} more only by unreleased ones` : ""} · click a row for its recipe and contracts`}>
      {mission && (
        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted">Awarded by</span>
          <span className="inline-flex items-center gap-1 rounded-md border border-accent/50 py-0.5 pr-0.5 pl-2 text-fg">
            <a className="hover:text-accent-300 hover:underline" href={missionsHref({ m: mission.id, dev: mission.nr ? "1" : undefined, channel: shownId })}>{mission.t ?? <span className="font-mono">{mission.k}</span>}</a>
            <Button size="icon" variant="ghost" aria-label="Remove the contract filter" title="Remove the contract filter" onClick={() => set({ m: "" })}><X aria-hidden className="h-3.5 w-3.5" /></Button>
          </span>
        </div>
      )}
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted" aria-live="polite">
        <span className="tabular-nums"><b className="font-semibold text-fg">{n(list.length)}</b> of {n(views.length)} blueprints{more > 0 ? ` · first ${n(page.length)} shown` : ""}</span>
        {isFiltered(st) && <Button size="xs" variant="ghost" onClick={() => set(clearFilters(st))}>Clear filters</Button>}
      </div>
      <DataTable
        caption="Crafting blueprints: name, owned, contracts, kind, type, size, maker, craft time, materials"
        columns={columns} rows={page} rowKey={rowKey} presorted
        sort={{ key: st.sort, dir: st.dir }} onSortChange={(x) => set({ sort: x.key, dir: x.dir })}
        rowState={(v) => (v.id === st.bp ? "selected" : undefined)}
        onRowClick={open} rowActionLabel={rowActionLabel}
        empty={<EmptyState title="No blueprint matches these filters" action={<Button size="xs" onClick={() => set(clearFilters(st))}>Clear filters</Button>} />}
      />
      {more > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button size="xs" onClick={() => setLim({ key: pageKey, n: limit + PAGE })}>Show {n(Math.min(PAGE, more))} more</Button>
          <span className="text-xs text-muted tabular-nums">{n(more)} not shown yet</span>
        </div>
      )}
      <Note>Contract tags: <Tag tone="nominal">Guaranteed</Tag> <Tag tone="info">From a pool</Tag> <Tag tone="warning">By chance</Tag> <Tag>Other outcome</Tag> = the surest award any released contract gives; "+N unreleased" counts developer or test contracts apart (see How to read this). The owned ticks stay in this browser.</Note>
    </Card>
  );

  return (
    <TooltipProvider>
      {appBar}
      <PageShell banner={failed || notices.length ? <div className="flex flex-col gap-2">{failed}{notices}</div> : undefined}
        railTitle="Filters" rail={<Controls st={st} set={set} fc={fc} ownedCount={owned.size} />}>
        <div className={wide && sel ? "grid grid-cols-[minmax(0,1fr)_22rem] items-start gap-4" : "grid min-w-0"}>
          {table}
          {wide && sel && (
            <aside aria-label="Selected blueprint" className="card sticky top-[calc(var(--hdr,4rem)+1rem)] max-h-[calc(100dvh-var(--hdr,4rem)-2rem)] min-w-0 overflow-y-auto p-3">
              <SectionHeading as="h2" action={<Button size="icon" variant="ghost" aria-label="Close the detail" title="Close" onClick={() => set({ bp: "" })}><X aria-hidden className="h-4 w-4" /></Button>}>
                <span className="font-sans text-sm normal-case tracking-normal text-fg [overflow-wrap:anywhere]">{sel.name}</span>
              </SectionHeading>
              {detail}
            </aside>
          )}
        </div>
        <Card id="s-how" title="How to read this" description={`${label} ${shown.build}. Every number on this page comes from the game files as baked; the marks say which lines are read straight from them and which are inferred.`}>
          <DefList items={[
            ...CAVEATS,
            ...(shown.counts.obtain ? [] : [{ term: "Other sources", tag: "data" as const, children: <>The item-obtain dump was missing for this build, so other sources of crafted items are not shown.</> }]),
          ]} />
        </Card>
      </PageShell>
      {!wide && (
        <Sheet open={!!sel} onOpenChange={(o) => { if (!o) set({ bp: "" }); }} title={sel?.name ?? "Blueprint"} side="right"
          returnFocus={opener}>
          {detail}
        </Sheet>
      )}
    </TooltipProvider>
  );
}
