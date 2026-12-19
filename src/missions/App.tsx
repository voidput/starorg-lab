// Missions page (missions.html): every contract the game files define, LIVE or PTU, from public/missions(-ptu).json
// (scripts/build_contracts.py). Filter rail, sortable paged table, detail panel; the whole view lives in the URL
// (a link is a share) and in localStorage. Spec: docs/plans/specs/missions-and-blueprints.md.
// Pure parts: ./state.ts (URL / saved state), ./model.ts (row views, sort, facets), ../contracts/data.ts.
import { Link2, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { filterMissions, indexMissions, isMissionsData, pageOf, type MissionIndex } from "../contracts/data.ts";
import { useChannels, type Channel } from "../shared/channels.ts";
import { loadJson, saveJsonDebounced } from "../shared/persist.ts";
import { Alert } from "../ui/Alert.tsx";
import { ActionButton, AppBar, type AppBarProps } from "../ui/AppBar.tsx";
import { useAppBarSlot } from "../ui/appBarSlot.ts";
import { Button } from "../ui/Button.tsx";
import { Card, Note } from "../ui/Card.tsx";
import { DataTable, type Column } from "../ui/DataTable.tsx";
import { DefList } from "../ui/DefList.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { Dash } from "../ui/Table.tsx";
import { Tag } from "../ui/Tag.tsx";
import { TooltipProvider } from "../ui/Tooltip.tsx";
import { RAIL_QUERY, useMediaQuery } from "../ui/useMediaQuery.ts";
import { CAVEATS } from "./caveats.tsx";
import { Controls } from "./Controls.tsx";
import { Details } from "./Details.tsx";
import { blueprintNames, buildRows, COLS, facets as facetsOf, fmtInt, sortRows, withCurrent, type MissionView } from "./model.ts";
import { activeFilters, clearFilters, DEFAULT, isSharedView, LS_KEY, parseState, toFilter, toQuery, toSaved, type MissionsState, type SortKey } from "./state.ts";

/** rows mounted at first and per "Show more" (the table never mounts thousands at once) */
const PAGE = 200;
const MORE = 300;
/** the detail panel sits beside the table from here; below it opens as a Sheet */
const PANEL_QUERY = "(min-width: 80rem)";

const COL_HELP: Partial<Record<SortKey, string>> = {
  sys: "Systems of the contract's places and of its location variants (any of them)",
  law: "Lawful or illegal, as the files flag it",
  pay: "Payout the files state (fixed rewards, broker entries). Most contracts use a calculated reward with no amount in the files.",
  rep: "Reputation gained on success, all positive amounts added up (hover a cell for each faction); calc = a calculated reputation with no amount in the files",
  standing: "Lowest standing a standing rule asks for (the contract's own window first)",
  bp: "Distinct blueprints its reward pools can award; SURE = a pool at 100 % holding only that blueprint",
  items: "Item reward entries",
};

function columns(): Column<MissionView>[] {
  const view: Record<SortKey, Omit<Column<MissionView>, "key" | "sortValue" | "firstDir" | "help">> = {
    title: {
      header: "Contract", sticky: true,
      cell: (v) => (
        <span data-row-id={v.id} className="inline-flex min-w-0 max-w-[26rem] items-center gap-1.5">
          <span className={v.untitled ? "truncate font-mono text-muted" : "truncate font-sans text-fg"}>{v.title}</span>
          {v.untitled && <Tag dashed title="The game builds this title at run time: the record name is shown">record</Tag>}
          {v.unreleased && <Tag tone="warning" title="notForRelease / workInProgress">unreleased</Tag>}
          {v.s === "b" && <Tag tone="warning" dashed title="Broker entry: an older mission record no contract points at">broker</Tag>}
        </span>
      ),
      cellTitle: (v) => (v.untitled ? `${v.title} (record name)` : v.title),
    },
    giver: { header: "Giver", align: "left", cell: (v) => v.giver ?? <Dash />, cellClass: () => "font-sans text-fg/85 max-w-[13rem] truncate", cellTitle: (v) => v.giver ?? undefined },
    type: { header: "Type", align: "left", hideBelow: "sm", cell: (v) => v.type ?? <Dash />, cellClass: () => "font-sans text-muted max-w-[9rem] truncate", cellTitle: (v) => v.type ?? undefined },
    sys: { header: "System", align: "left", cell: (v) => (v.sys.length ? <span className="inline-flex gap-1">{v.sys.map((s) => <Tag key={s}>{s}</Tag>)}</span> : <Dash />) },
    law: { header: "Law", align: "left", hideBelow: "sm", cell: (v) => (v.law === 0 ? <Tag tone="nominal">lawful</Tag> : v.law === 1 ? <Tag tone="critical">illegal</Tag> : <Dash />) },
    pay: {
      header: "Payout", divider: true,
      cell: (v) => (v.pay !== null
        ? <>{fmtInt(v.pay)}{v.payMax !== null && v.payMax !== v.pay && <span className="text-muted">–{fmtInt(v.payMax)}</span>} <span className="text-muted">{v.cur || "aUEC"}</span></>
        : v.calc ? <span className="font-sans text-muted">calculated</span> : <Dash />),
      cellTitle: (v) => (v.pay === null && v.calc ? "Calculated reward: the game files carry no amount for it" : undefined),
    },
    rep: { header: "Rep", cell: (v) => (v.rep ? `+${fmtInt(v.rep)}` : v.crep ? <span className="font-sans text-muted">calc</span> : <Dash />), cellTitle: (v) => v.repTitle || undefined },
    standing: { header: "Standing", align: "left", hideBelow: "sm", cell: (v) => v.standing ?? <Dash />, cellClass: () => "font-sans", cellTitle: (v) => (v.minRep != null ? `${fmtInt(v.minRep)} reputation` : undefined) },
    bp: { header: "Blueprints", divider: true, cell: (v) => (v.bps ? <span className="inline-flex items-center justify-end gap-1.5">{v.best === "sure" && <Tag tone="nominal" title="A pool at 100 % holding only one blueprint">Guaranteed</Tag>}{v.bps}</span> : <Dash />) },
    items: { header: "Items", hideBelow: "sm", cell: (v) => (v.items ? v.items : <Dash />) },
  };
  return COLS.map((c) => ({ key: c.key, sortValue: c.sort, firstDir: c.text ? 1 : -1, help: COL_HELP[c.key], ...view[c.key] }));
}
const COLUMNS = columns();
const rowKey = (v: MissionView) => v.id;
const rowActionLabel = (v: MissionView) => `Open ${v.untitled ? "record " : ""}${v.title}`;
/** the table row of a contract (its title cell carries data-row-id) */
const rowEl = (id: string) => document.querySelector(`[data-row-id="${CSS.escape(id)}"]`)?.closest("tr") ?? null;

export function App() {
  const { list: chans, ready, known } = useChannels("missions");
  const [st, setSt] = useState<MissionsState>(() => parseState(location.search, loadJson(LS_KEY)));
  // a shared link is shown as it is, and saved only once the user changes something (it never overwrites their view)
  const [linked] = useState(() => ({ shared: isSharedView(location.search), m: parseState(location.search).m }));
  const set = useCallback((p: Partial<MissionsState>) => setSt((s) => ({ ...s, ...p })), []);
  const [data, setData] = useState<{ chan: Channel; ix: MissionIndex } | null>(null);
  const [err, setErr] = useState("");
  const [switchErr, setSwitchErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [copied, setCopied] = useState(false);
  const cache = useRef(new Map<string, MissionIndex>());
  const shownRef = useRef<Channel | null>(null);
  shownRef.current = data?.chan ?? null;

  // a channel the index does not have (not baked, or a stale PTU): LIVE
  const chan = ready ? chans.find((c) => c.id === st.channel) : undefined;
  useEffect(() => { if (ready && !chan) set({ channel: chans.find((c) => c.id === "live")?.id ?? chans[0]?.id ?? "live" }); }, [ready, !!chan]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- data: the chosen channel's file, cached (a switch back does not fetch again)
  const file = chan?.file ?? "";
  useEffect(() => {
    if (!file || !chan) return;
    const want = chan;
    const have = cache.current.get(file);
    if (have) { setData({ chan: want, ix: have }); setLoading(false); return; }
    const ctl = new AbortController();
    setLoading(true);
    fetch(`${import.meta.env.BASE_URL}${file}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${file}: HTTP ${r.status}`))))
      .then((j: unknown) => {
        if (!isMissionsData(j)) throw new Error(`${file}: not missions data`);
        const ix = indexMissions(j);
        cache.current.set(file, ix);
        setData({ chan: want, ix });
        setErr(""); setSwitchErr("");
      })
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        const msg = String(e.message || e), was = shownRef.current;
        if (was) { setSwitchErr(`Couldn't load ${want.label} data (${msg}); still showing ${was.label}.`); set({ channel: was.id }); }
        else setErr(msg);
      })
      .finally(() => { if (!ctl.signal.aborted) setLoading(false); });
    return () => ctl.abort();
  }, [file, nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- URL and this browser follow the state (defaults left out of the URL)
  const qs = toQuery(st);
  useEffect(() => { history.replaceState(null, "", `${location.pathname}${qs ? `?${qs}` : ""}${location.hash}`); }, [qs]);
  const savedJson = JSON.stringify(toSaved(st));
  const firstSaved = useRef(savedJson);
  const touched = useRef(!linked.shared);
  useEffect(() => {
    if (!touched.current && savedJson === firstSaved.current) return;
    touched.current = true;
    saveJsonDebounced(LS_KEY, JSON.parse(savedJson), 200);
  }, [savedJson]);

  // ---- derived
  const ix = data?.ix ?? null;
  const views = useMemo(() => (ix ? buildRows(ix) : []), [ix]);
  const facetBase = useMemo(() => (ix ? facetsOf(ix.d, { src: st.src, dev: st.dev }) : { givers: [], factions: [], types: [] }), [ix, st.src, st.dev]);
  const facets = useMemo(() => ({
    givers: withCurrent(facetBase.givers, st.giver),
    factions: withCurrent(facetBase.factions, st.faction),
    types: withCurrent(facetBase.types, st.type),
  }), [facetBase, st.giver, st.faction, st.type]);
  const bpNames = useMemo(() => (ix ? blueprintNames(ix.d) : new Map<string, string>()), [ix]);
  const fst = useDeferredValue(st);
  const filterKey = JSON.stringify(toFilter(fst));
  const matched = useMemo(() => (ix ? filterMissions(ix, JSON.parse(filterKey)) : []), [ix, filterKey]);
  const list = useMemo(() => sortRows(matched.map((i) => views[i]).filter(Boolean), fst.sort, fst.dir), [matched, views, fst.sort, fst.dir]);
  const pageKey = `${filterKey}|${fst.sort}|${fst.dir}|${data?.chan.id ?? ""}`;
  const [lim, setLim] = useState({ key: "", n: PAGE });
  // a contract opened from a link: mount the rows down to it (first view only) so it shows selected
  const linkPos = linked.m && st.m === linked.m && !lim.key ? list.findIndex((v) => v.id === linked.m) : -1;
  const limit = lim.key === pageKey ? lim.n : Math.max(PAGE, linkPos + 1);
  const page = useMemo(() => pageOf(list, limit), [list, limit]);
  const released = useMemo(() => views.filter((v) => !v.unreleased && v.s !== "b").length, [views]);

  const sel = ix && st.m ? ix.byId.get(st.m) : undefined;
  const unknownM = !!ix && !!st.m && sel === undefined;
  const opener = useRef<HTMLElement | null>(null);
  const focusPanel = useRef(false);
  const open = useCallback((id: string) => {
    if (document.activeElement instanceof HTMLElement && document.activeElement.closest("tr")) { opener.current = document.activeElement; focusPanel.current = true; }
    set({ m: id });
  }, [set]);
  const openRow = useCallback((v: MissionView) => open(v.id), [open]);
  const close = useCallback(() => set({ m: "" }), [set]);

  // scroll a linked contract's row into view once its rows are mounted
  const scrolled = useRef(false);
  const selMounted = linkPos >= 0 && linkPos < limit;
  useEffect(() => {
    if (scrolled.current || !selMounted || !linked.m) return;
    scrolled.current = true;
    requestAnimationFrame(() => rowEl(linked.m)?.scrollIntoView({ block: "center" }));
  }, [selMounted, linked.m]);

  // ---- layout
  const wide = useMediaQuery(RAIL_QUERY);
  const panel = useMediaQuery(PANEL_QUERY);
  const slot = useAppBarSlot();
  const [railOpen, setRailOpen] = useState(false);
  const railOpener = useRef<HTMLButtonElement>(null);

  // wide panel: focus moves into it when a row opens it (Escape or Close returns to the row)
  const panelClose = useRef<HTMLButtonElement>(null);
  const panelOpen = wide && panel && sel !== undefined;
  useEffect(() => { if (panelOpen && focusPanel.current) { focusPanel.current = false; panelClose.current?.focus(); } }, [panelOpen, st.m]);
  const closePanel = useCallback(() => {
    const back = opener.current;
    set({ m: "" });
    if (back && back.isConnected) requestAnimationFrame(() => back.focus());
  }, [set]);
  useEffect(() => {
    if (!panelOpen) return;
    const on = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[role=dialog],[role=listbox]")) closePanel(); };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [panelOpen, closePanel]);

  const nFilters = activeFilters(st);
  const resetFilters = () => setSt(clearFilters(st));
  const copyLink = () => {
    navigator.clipboard?.writeText(location.href).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1600); }).catch(() => window.prompt("Copy this link", location.href));
  };

  const shown = data?.chan;
  const version: AppBarProps["version"] = {
    value: shown?.id ?? st.channel,
    onChange: (id) => { setSwitchErr(""); if (id !== st.channel) set({ channel: id }); },
    hint: "Game data for the whole page. Blueprint links open the same version.",
    options: [...known, ...chans.filter((c) => !known.some((x) => x.id === c.id))].map((c) => {
      const have = chans.find((x) => x.id === c.id);
      return { id: c.id, label: have?.label ?? c.label, disabled: !have, title: have ? `${have.label} game data ${have.build ?? ""}` : `${c.label}: not baked yet` };
    }),
    note: <span title="game data build">{ix?.d.build ?? chan?.build ?? ""}{loading && ix ? ` · loading ${chan?.label}…` : ""}</span>,
  };
  const summary = ix ? <span className="text-fg/85">{fmtInt(list.length)} of {fmtInt(views.length)} contracts{copied && <span className="sr-only"> · link copied</span>}</span> : undefined;
  const appBar = (
    <AppBar page="missions" title="Missions" version={version} summary={summary}
      actions={<>
        <ActionButton icon={<Link2 aria-hidden className="h-3.5 w-3.5" />} label="Copy link" hint="Copy a link to this exact view: version, filters, sort, open contract" onClick={copyLink} confirm={copied ? "Link copied" : undefined} />
        <ActionButton icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} label="Reset" hint="Back to the default filters and sort (keeps LIVE / PTU)" onClick={() => setSt({ ...DEFAULT, channel: st.channel })} />
      </>} />
  );

  if (!ix) {
    return (
      <TooltipProvider>
        {appBar}
        <main className="mx-auto max-w-[1680px] px-4 py-6">
          {err ? (
            <Alert tone="critical" title="Couldn't load the contract data" className="max-w-2xl"
              action={<>
                <Button onClick={() => { setErr(""); setNonce((n) => n + 1); }}>Retry</Button>
                {st.channel !== "live" && chans.some((c) => c.id === "live") && <Button variant="ghost" onClick={() => { setErr(""); set({ channel: "live" }); }}>Load LIVE instead</Button>}
              </>}>
              <span className="font-mono text-xs">{err}</span>
            </Alert>
          ) : <Card><p className="m-0 text-sm text-muted" role="status">Loading game data…</p></Card>}
        </main>
      </TooltipProvider>
    );
  }

  const d = ix.d;
  const rail = <Controls st={st} set={set} facets={facets} onClear={resetFilters} heading={wide} />;
  const detail = sel !== undefined ? <Details ix={ix} i={sel} channel={shown?.id ?? "live"} onOpen={open} /> : null;
  const showPanel = wide && panel && !!detail;
  const bpName = st.bp ? bpNames.get(st.bp) : undefined;
  const gridCols = wide ? (showPanel ? "grid-cols-[17.5rem_minmax(0,1fr)_23rem]" : "grid-cols-[17.5rem_minmax(0,1fr)]") : "grid-cols-1";
  const sticky = "sticky top-[calc(var(--hdr,4rem)+1rem)] max-h-[calc(100dvh-var(--hdr,4rem)-2rem)] self-start overflow-y-auto";

  return (
    <TooltipProvider>
      {appBar}
      {!wide && slot && createPortal(
        <Button ref={railOpener} variant="secondary" onClick={() => setRailOpen(true)} icon={<SlidersHorizontal aria-hidden className="h-3.5 w-3.5" />}
          aria-haspopup="dialog" aria-expanded={railOpen} aria-label={`Filters${nFilters ? ` (${nFilters} on)` : ""}`} title="Filters">
          <span className="max-sm:sr-only">Filters</span>{nFilters > 0 && <span className="tabular-nums text-accent-300">{nFilters}</span>}
        </Button>, slot)}
      <main className={`mx-auto grid max-w-[1920px] gap-4 px-3 py-3 sm:px-4 sm:py-4 ${gridCols}`}>
        {switchErr && (
          <Alert tone="critical" className="col-span-full" action={<Button variant="ghost" onClick={() => setSwitchErr("")}>Dismiss</Button>}>{switchErr}</Alert>
        )}
        {wide && <aside aria-label="Filters" className={`card min-w-0 p-3 ${sticky}`}>{rail}</aside>}

        <div className="flex min-w-0 flex-col gap-4">
          {unknownM && (
            <Alert tone="warning" title="Contract not in this build" action={<Button size="xs" variant="ghost" onClick={close}>Dismiss</Button>}>
              The link opens contract <span className="font-mono">{st.m}</span>, which the {shown?.label} data ({d.build}) does not have.
            </Alert>
          )}
          <Card id="s-contracts" title="Contracts"
            description={<>{shown?.label} {d.build} · {fmtInt(d.counts.contracts)} contracts, {fmtInt(d.counts.broker)} broker entries · {fmtInt(released)} released contracts shown by default</>}>
            <div className="mb-2 flex min-h-7 flex-wrap items-center gap-2 text-xs text-muted">
              <span aria-live="polite" className="tabular-nums"><b className="text-fg">{fmtInt(list.length)}</b> {list.length === 1 ? "contract matches" : "contracts match"}</span>
              {st.bp && (
                <span className="inline-flex items-center gap-1">
                  <Tag tone="info">awards: {bpName ?? st.bp}</Tag>
                  <Button size="icon" variant="ghost" aria-label="Remove the blueprint filter" title="Remove the blueprint filter" onClick={() => set({ bp: "" })}><X aria-hidden className="h-3.5 w-3.5" /></Button>
                </span>
              )}
              {!wide && nFilters > 0 && <Button size="xs" variant="ghost" className="ml-auto" onClick={resetFilters}>Clear filters</Button>}
            </div>
            {st.bp && !bpName && <Note className="mb-2 mt-0">No contract pool in this build holds blueprint <span className="font-mono">{st.bp}</span>.</Note>}
            <DataTable
              caption="Contracts from the game files" columns={COLUMNS} rows={page.rows} rowKey={rowKey} presorted
              sort={{ key: st.sort, dir: st.dir === "asc" ? 1 : -1 }} onSortChange={(x) => set({ sort: x.key as SortKey, dir: x.dir > 0 ? "asc" : "desc" })}
              rowState={(v) => (v.id === st.m ? "selected" : undefined)}
              onRowClick={openRow} rowActionLabel={rowActionLabel}
              maxHeight={wide ? "calc(100dvh - var(--hdr, 4rem) - 9rem)" : "70vh"}
              empty={<EmptyState title="No contract matches these filters" action={nFilters > 0 ? <Button size="xs" onClick={resetFilters}>Clear filters</Button> : undefined}>
                {st.src === "c" && !st.dev ? "Broker entries and unreleased records are hidden: see Source and include unreleased." : undefined}
              </EmptyState>}
            />
            {page.more > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button onClick={() => setLim({ key: pageKey, n: limit + MORE })}>Show {fmtInt(Math.min(MORE, page.more))} more</Button>
                <span className="text-xs text-muted tabular-nums">{fmtInt(page.rows.length)} of {fmtInt(list.length)} shown</span>
              </div>
            )}
            <Note>
              Click a contract for its offer, requirements, rewards and blueprint odds. Payouts are stated amounts only; most contracts use a calculated reward the files carry no amount for.
              Untitled rows show their <span className="font-mono">record name</span>: the game builds their title at run time.
            </Note>
          </Card>
          <Card id="s-how" title="How to read this" description={`What the ${shown?.label ?? ""} game files say, and what this page assumes`}>
            <DefList items={d.redacted ? [{ term: "Text in this build", tag: "data" as const, children: <>The published {shown?.label} data carries name text only ({d.redacted}). Descriptions are not shown, and contracts whose title key has no published text show their record name.</> }, ...CAVEATS] : CAVEATS} />
          </Card>
        </div>

        {showPanel && (
          <aside aria-label="Selected contract" className={`card min-w-0 p-3 ${sticky}`}>
            <div className="mb-1 flex justify-end">
              <Button ref={panelClose} size="icon" variant="ghost" aria-label="Close the contract detail" title="Close (Escape)" onClick={closePanel}><X aria-hidden className="h-4 w-4" /></Button>
            </div>
            {detail}
          </aside>
        )}
      </main>
      {!wide && <Sheet open={railOpen} onOpenChange={setRailOpen} title="Filters" returnFocus={railOpener}>{rail}</Sheet>}
      {!panel && (
        <Sheet open={!!detail} onOpenChange={(o) => { if (!o) close(); }} title="Contract" side="right" returnFocus={opener}>{detail}</Sheet>
      )}
    </TooltipProvider>
  );
}
