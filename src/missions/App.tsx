// Missions page (missions.html): every contract the game files define, LIVE or PTU, from public/missions(-ptu).json
// (scripts/build_contracts.py), with the StarOrg Codex Blueprints screen's finder language: search, one filter row of
// chips with counts, group by with folds, sort, More filters, three views (Table, Cards, Ladder) and a detail panel.
// The whole view lives in the URL (a link is a share) and in localStorage. Spec: docs/plans/specs/missions-and-blueprints.md.
// Pure parts: ./state.ts (URL / saved state), ./model.ts (rows, filters, sort, variant sets, groups, ladder).
import { Link2, RotateCcw, X } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  compareRange, fixVersionState, fold as foldText, indexMissions, isMissionsData, MISSION_CHANGES, removedOf, versionDiff, versionFilterText, versionsOf, words,
  type MissionIndex,
} from "../contracts/data.ts";
import { CompareView, versionsCaveat } from "../contracts/Versions.tsx";
import { useChannels, type Channel } from "../shared/channels.ts";
import { loadJson, saveJsonDebounced } from "../shared/persist.ts";
import {
  ActionButton, Alert, AppBar, Button, Card, Checkbox, cn, DefList, DetailPanel, EmptyState, flattenGroups, FoldAllButton, FoldedNotice, LOADING_MIN,
  rowsInFolded, Tag, TooltipProvider, useDetailWide, useFolded, useMediaQuery, type AppBarProps, type ListHandle,
} from "../ui/index.ts";
import { CardsView } from "./CardsView.tsx";
import { CAVEATS } from "./caveats.tsx";
import { FilterRow, ListTools, PhoneFilters, TopBar } from "./Controls.tsx";
import { detailSubtitle, Details } from "./Details.tsx";
import { LadderView } from "./LadderView.tsx";
import {
  blueprintNames, buildModel, entryHas, entryPay, addedFacets, facets as facetsOf, filterViews, guildFacets, fmtInt, groupEntries, groupExtra, sortViews, toEntries,
  matchVia, withCurrent, withVariants, type MissionView, type Model,
} from "./model.ts";
import { activeFilters, clearFilters, closesOpen, DEFAULT, isSharedView, LS_KEY, parseState, toQuery, toSaved, type MissionsState, type SelSeen } from "./state.ts";
import { TableView } from "./TableView.tsx";
import { useBackCloses } from "../ui/useBackCloses.ts";
import { useFillHeight } from "../ui/useFillHeight.ts";

export function App() {
  const { list: chans, ready, known } = useChannels("missions");
  const [st, setSt] = useState<MissionsState>(() => parseState(location.search, loadJson(LS_KEY)));
  // a shared link is shown as it is, and saved only once the user changes something (it never overwrites their view)
  const [linked] = useState(() => ({ shared: isSharedView(location.search), m: parseState(location.search).m }));
  const set = useCallback((p: Partial<MissionsState>) => setSt((s) => ({ ...s, ...p })), []);
  const [data, setData] = useState<{ chan: Channel; ix: MissionIndex; model: Model } | null>(null);
  const [err, setErr] = useState("");
  const [switchErr, setSwitchErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [copied, setCopied] = useState(false);
  const cache = useRef(new Map<string, { ix: MissionIndex; model: Model }>());
  const shownRef = useRef<Channel | null>(null);
  shownRef.current = data?.chan ?? null;

  // a channel the index does not have (not baked, or a stale PTU): LIVE
  const chan = ready ? chans.find((c) => c.id === st.channel) : undefined;
  useEffect(() => { if (ready && !chan) set({ channel: chans.find((c) => c.id === "live")?.id ?? chans[0]?.id ?? "live" }); }, [ready, !!chan]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- data: the chosen channel's file, indexed and decoded once, cached (a switch back does not fetch again)
  const file = chan?.file ?? "";
  useEffect(() => {
    if (!file || !chan) return;
    const want = chan;
    const have = cache.current.get(file);
    if (have) { setData({ chan: want, ...have }); setLoading(false); return; }
    const ctl = new AbortController();
    setLoading(true);
    fetch(`${import.meta.env.BASE_URL}${file}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${file}: HTTP ${r.status}`))))
      .then((j: unknown) => {
        if (!isMissionsData(j)) throw new Error(`${file}: not missions data`);
        const ix = indexMissions(j);
        const got = { ix, model: buildModel(ix) };
        cache.current.set(file, got);
        setData({ chan: want, ...got });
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
  useBackCloses({ query: qs, depth: st.m ? 1 : 0, onWalk: (search) => set({ m: parseState(search).m }) });
  const savedJson = JSON.stringify(toSaved(st));
  const firstSaved = useRef(savedJson);
  const touched = useRef(!linked.shared);
  useEffect(() => {
    if (!touched.current && savedJson === firstSaved.current) return;
    touched.current = true;
    saveJsonDebounced(LS_KEY, JSON.parse(savedJson), 200);
  }, [savedJson]);

  // ---- derived: filter (search deferred so typing stays smooth), sort, variant sets, groups, folds
  const ix = data?.ix ?? null;
  const model = data?.model ?? null;
  const views = model?.views ?? [];
  const chains = model?.chains;
  // every filter is read from one deferred copy of the state, so a render never mixes a new filter with an old search
  // (Clear filters with a search set would otherwise look, for one render, like a filter change hiding the open contract)
  const fs = useDeferredValue(st);
  const q = fs.q;
  const filterKey = JSON.stringify([fs.q, fs.giver, fs.faction, fs.guild, fs.added, fs.type, fs.sys, fs.law, fs.pay, fs.paid, fs.norep, fs.maxrep, fs.has, fs.src, fs.dev, fs.bp, fs.ver, fs.vb]);
  const filtered = useMemo(() => (ix ? filterViews(ix, views, fs) : null), [ix, views, filterKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = filtered?.rows ?? [];
  const sorted = useMemo(() => sortViews(rows, st.sort, st.dir), [rows, st.sort, st.dir]);
  const entries = useMemo(() => toEntries(sorted, st.vars, groupExtra(st.group, chains)), [sorted, st.vars, st.group, chains]);
  const groups = useMemo(() => (st.view === "ladder" ? null : groupEntries(entries, st.group, chains)), [entries, st.group, st.view, chains]);
  const fold = useFolded(st.group && st.view !== "ladder" ? `lab:missions:fold:${st.group}` : null);
  const items = useMemo(() => flattenGroups(groups, entries, fold.folded, (e) => e.key), [groups, entries, fold.folded]);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const toggleSet = useCallback((k: string) => setExpanded((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; }), []);
  const tableItems = useMemo(() => withVariants(items, expanded), [items, expanded]);
  const via = useCallback((v: MissionView) => (ix && q.trim() ? matchVia(ix, v, q) : null), [ix, q]);
  const hiddenInFolds = q.trim() ? rowsInFolded(groups, fold.folded) : 0;
  const facetBase = useMemo(() => (ix ? facetsOf(ix.d, { src: st.src, dev: st.dev }) : { givers: [], factions: [], types: [] }), [ix, st.src, st.dev]);
  const addedIn = useMemo(() => addedFacets(views, { src: st.src, dev: st.dev }), [views, st.src, st.dev]);
  const guilds = useMemo(() => guildFacets(views, { src: st.src, dev: st.dev }), [views, st.src, st.dev]);
  const facets = useMemo(() => ({ givers: withCurrent(facetBase.givers, st.giver), factions: withCurrent(facetBase.factions, st.faction), guilds: withCurrent(guilds, st.guild), added: withCurrent(addedIn, st.added) }), [facetBase, guilds, addedIn, st.giver, st.faction, st.guild, st.added]);
  const bpNames = useMemo(() => (ix ? blueprintNames(ix.d) : new Map<string, string>()), [ix]);
  const released = useMemo(() => views.filter((v) => !v.unreleased && v.s !== "b").length, [views]);

  // ---- game versions: a build this file's table lacks (a link from another bake) is dropped from the state
  const vs = useMemo(() => (ix ? versionsOf(ix.d) : null), [ix]);
  useEffect(() => {
    if (!ix) return;
    const p = fixVersionState(st, vs, !!ix.d.seen);
    if (Object.keys(p).length) set(p);
  }, [ix, vs, st.ver, st.vb, st.vfrom, st.vto]); // eslint-disable-line react-hooks/exhaustive-deps
  const range = useMemo(() => compareRange(vs, st.vfrom, st.vto), [vs, st.vfrom, st.vto]);
  // Compare follows the search and filters but not the game-version filter (it is a version view of its own); removed
  // records are not rows, so only the search text applies to them. With unreleased contracts hidden, the changes among
  // them are counted for a one-click "include unreleased".
  const cmp = useMemo(() => {
    if (!ix || !range || st.view !== "compare") return null;
    const f = { ...fs, ver: "" as const, vb: "" };
    const ws = words(fs.q);
    const keepGone = (x: readonly [string, string, ...unknown[]]) => { const n = ` ${foldText(x[1])} `; return ws.every((w) => n.includes(w)); };
    const removed = removedOf(ix.d, vs);
    const run = (rs: readonly MissionView[]) => { const keep = new Set(rs.map((v) => v.i)); return versionDiff(vs, ix.d.seen, ix.d.rows, removed, range.from, range.to, (i) => keep.has(i), keepGone); };
    const diff = run(filterViews(ix, views, f).rows);
    const all = f.dev ? null : run(filterViews(ix, views, { ...f, dev: true }).rows);
    return { diff, hiddenChanged: all ? all.changed.length - diff.changed.length : 0, hiddenAdded: all ? all.added.length - diff.added.length : 0 };
  }, [ix, vs, range, views, filterKey, st.view]); // eslint-disable-line react-hooks/exhaustive-deps
  const diff = cmp?.diff ?? null;

  // ---- selection: the open contract, its entry (variant set) in the list, and whether the filters hide it
  const sel = ix && st.m ? ix.byId.get(st.m) : undefined;
  const unknownM = !!ix && !!st.m && sel === undefined;
  const selEntry = useMemo(() => (st.m ? entries.find((e) => entryHas(e, st.m)) ?? null : null), [entries, st.m]);
  const selHidden = sel !== undefined && !rows.some((v) => v.id === st.m);
  // a filter change that hides the open contract closes it: only when it was in the list before the change (a link
  // may open a hidden one, and clearing some filters while the search still hides it keeps it open)
  const lastSeen = useRef<SelSeen | null>(null);
  useEffect(() => {
    if (!filtered) return;
    const was = lastSeen.current, now = { key: filterKey, m: st.m, hidden: selHidden };
    lastSeen.current = now;
    if (fs.m === st.m && closesOpen(was, now)) set({ m: "" });
  }, [filterKey, filtered, selHidden, set]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = useCallback((id: string) => set({ m: id }), [set]);
  const close = useCallback(() => set({ m: "" }), [set]);

  // ---- layout
  const wide = useDetailWide();
  const roomy = useMediaQuery("(min-width: 90rem)");
  const phone = !useMediaQuery("(min-width: 40rem)");
  const listRef = useRef<ListHandle>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const finderRef = useRef<HTMLDivElement>(null);
  const listTop = useRef<HTMLDivElement>(null);
  const height = useFillHeight(listTop, finderRef, !!filtered);
  const nFilters = activeFilters(st);
  const resetFilters = () => setSt(clearFilters(st));
  const copyLink = () => {
    navigator.clipboard?.writeText(location.href).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1600); }).catch(() => window.prompt("Copy this link", location.href));
  };
  const resetKey = `${filterKey}|${st.sort}|${st.dir}|${st.group}|${st.vars}|${data?.chan.id ?? ""}`;
  // scroll the open contract into view on load (a link) and after a view switch
  const reveal = selEntry?.key ?? null;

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
  const appBar = (
    <AppBar page="missions" title="Missions" version={version}
      actions={<>
        <ActionButton icon={<Link2 aria-hidden className="h-3.5 w-3.5" />} label="Copy link" hint="Copy a link to this exact view: version, search, filters, sort, grouping, view, open contract" onClick={copyLink} confirm={copied ? "Link copied" : undefined} />
        <ActionButton icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} label="Reset" hint="Back to the default filters, sort, grouping and view (keeps LIVE / PTU)" onClick={() => setSt({ ...DEFAULT, channel: st.channel })} />
      </>} />
  );

  if (!ix || !model || !filtered) {
    return (
      <TooltipProvider>
        {appBar}
        <main className={cn(LOADING_MIN, "mx-auto max-w-[1680px] px-4 py-6")}>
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
  // a link from the FPS kit carries several blueprints (any of them): named when one, counted when more
  const bpList = st.bp ? st.bp.split(",") : [];
  const bpKnown = bpList.filter((b) => bpNames.has(b));
  const bpName = bpKnown.length === 1 && bpList.length === 1 ? bpNames.get(bpKnown[0]) : bpKnown.length ? `any of ${bpKnown.length} blueprints` : undefined;
  const hasQ = st.q.trim() !== "";
  const empty = (
    <EmptyState title="No contract matches"
      action={hasQ || nFilters > 0 ? <span className="flex flex-wrap justify-center gap-2">
        {hasQ && <Button size="xs" onClick={() => set({ q: "" })}>Clear search</Button>}
        {nFilters > 0 && <Button size="xs" variant={hasQ ? "ghost" : undefined} onClick={resetFilters}>Clear filters</Button>}
      </span> : undefined}>
      {[hasQ && nFilters > 0 ? "The search and the filters hide every contract." : hasQ ? `Nothing matches "${st.q.trim()}".` : nFilters > 0 ? "The filters hide every contract." : "",
        st.src === "c" && !st.dev ? "Broker entries and unreleased records are hidden: see More filters." : ""].filter(Boolean).join(" ") || undefined}
    </EmptyState>
  );
  const groupIds = groups?.map((g) => g.id) ?? [];
  const foldSwitch = (
    <Checkbox label="Fold variants" help="One row for contracts that differ only by system, place, payout, est. time, timers or difficulty (same title, giver, type, standing, rewards and prerequisites); ×N shows them" checked={st.vars} onCheckedChange={(v) => set({ vars: v })} className="shrink-0" />
  );
  const nVariants = entries.length !== rows.length;
  const nPaid = entries.filter((e) => entryPay(e)).length;

  return (
    <TooltipProvider>
      {appBar}
      <main className="mx-auto flex max-w-[1920px] flex-col gap-3 px-3 py-3 sm:px-4">
        {switchErr && <Alert tone="critical" action={<Button variant="ghost" onClick={() => setSwitchErr("")}>Dismiss</Button>}>{switchErr}</Alert>}
        {unknownM && (
          <Alert tone="warning" title="Contract not in this build" action={<Button size="xs" variant="ghost" onClick={close}>Dismiss</Button>}>
            The link opens contract <span className="font-mono">{st.m}</span>, which the {shown?.label} data ({d.build}) does not have.
          </Alert>
        )}

        <section ref={finderRef} aria-label="Find contracts" className="flex min-w-0 flex-col gap-2.5 rounded-lg border border-line bg-card/70 p-2.5 sm:p-3">
          <TopBar st={st} set={set} searchRef={searchRef} onDown={() => listRef.current?.focusIndex(0)} listId="mi-list" />
          {!phone && <FilterRow st={st} set={set} d={d} counts={filtered.counts} />}
          <div className={phone ? "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2" : "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 border-t border-line-soft pt-2.5"}>
            {phone && (
              <PhoneFilters st={st} set={set} d={d} counts={filtered.counts} facets={facets} nFilters={nFilters} onClear={resetFilters} fold={foldSwitch}>
                {groups && st.view !== "ladder" && groupIds.length > 1 && <FoldAllButton ids={groupIds} fold={fold} />}
              </PhoneFilters>
            )}
            <p className="m-0 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted" aria-live="polite">
              <span title={nVariants ? `${fmtInt(rows.length)} counted with their variants` : undefined}><b className="font-semibold text-fg tabular-nums">{fmtInt(entries.length)}</b> {entries.length === 1 ? "contract" : "contracts"}</span>
              {st.ver && (
                <span className="inline-flex items-center gap-1">
                  <Tag tone="info">{versionFilterText(d.build, st)}</Tag>
                  <Button size="icon" variant="ghost" aria-label="Remove the game-version filter" title="Remove the game-version filter" onClick={() => set({ ver: "", vb: "" })}><X aria-hidden className="h-3.5 w-3.5" /></Button>
                </span>
              )}
              {st.bp && (
                <span className="inline-flex items-center gap-1">
                  <Tag tone="info" title={bpKnown.length > 1 ? bpKnown.map((b) => bpNames.get(b)).join(", ") : undefined}>awards: {bpName ?? st.bp}</Tag>
                  <Button size="icon" variant="ghost" aria-label="Remove the blueprint filter" title="Remove the blueprint filter" onClick={() => set({ bp: "" })}><X aria-hidden className="h-3.5 w-3.5" /></Button>
                </span>
              )}
            </p>
            {!phone && foldSwitch}
            {!phone && (
              <ListTools st={st} set={set} facets={facets} nFilters={nFilters} onClear={resetFilters} vs={vs} seen={!!d.seen}>
                {groups && st.view !== "ladder" && groupIds.length > 1 && <FoldAllButton ids={groupIds} fold={fold} />}
              </ListTools>
            )}
          </div>
          {entries.length > 0 && st.view !== "compare" && (
            <p className="m-0 max-w-[75ch] text-xs text-muted">
              {nPaid === entries.length ? "The files state a payout for every contract here." : <>{nPaid ? `${fmtInt(nPaid)} of these state a payout in the files.` : "None of these states a payout in the files."} The game works out the others when it offers the contract.</>}
            </p>
          )}
          {st.bp && !bpName && <p className="m-0 text-xs text-muted">No contract pool in this build holds blueprint <span className="font-mono">{st.bp}</span>.</p>}
          <FoldedNotice hidden={hiddenInFolds} onExpand={() => fold.expandAll()} noun="contract" />
        </section>

        <div ref={listTop} className={wide && sel !== undefined ? "grid grid-cols-[minmax(0,1fr)_24rem] items-start gap-3" : "min-w-0"}>
          <div className="min-w-0">
            {st.view === "table" && (
              <TableView items={tableItems} st={st} set={set} q={q} onToggleGroup={fold.toggle} expanded={expanded} onToggleSet={toggleSet}
                onOpen={open} listRef={listRef} resetKey={resetKey} reveal={reveal} empty={empty} height={height}
                compact={!roomy || (wide && sel !== undefined)} phone={phone} via={via} />
            )}
            {st.view === "cards" && (
              <CardsView items={items} q={q} sel={st.m} onOpen={open} onToggleGroup={fold.toggle} listRef={listRef} resetKey={resetKey}
                reveal={reveal} empty={<div className="p-3">{empty}</div>} height={height} via={via} />
            )}
            {st.view === "compare" && range && diff && (
              <CompareView v={vs} seen={d.seen} from={range.from} to={range.to} onRange={(p) => set(p)} diff={diff} names={MISSION_CHANGES} noun="contracts"
                row={(i) => d.rows[i]} selected={st.m} onOpen={open}
                srcs={st.src === "b" ? ["b"] : st.src === "all" ? ["c", "l", "b"] : ["c", "l"]}
                scope={`${st.src === "b" ? "broker entries" : st.src === "all" ? "contracts and broker entries" : "contracts"}${st.dev ? "" : " (released)"} the search and filters above let through${st.ver ? " (not the game-version filter)" : ""}`}
                extra={cmp && (cmp.hiddenChanged > 0 || cmp.hiddenAdded > 0) ? (
                  <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] leading-snug text-muted">
                    <span>{[cmp.hiddenAdded > 0 ? `${fmtInt(cmp.hiddenAdded)} more added` : "", cmp.hiddenChanged > 0 ? `${fmtInt(cmp.hiddenChanged)} more changed` : ""].filter(Boolean).join(" and ")} among unreleased contracts (hidden).</span>
                    <Button size="xs" variant="ghost" onClick={() => set({ dev: true })}>Include unreleased</Button>
                  </p>
                ) : undefined}
                label={(i) => { const v = views[i]; return { name: v?.title ?? d.rows[i]?.k ?? "", untitled: v?.untitled, meta: [v?.giver, v?.unreleased ? "unreleased" : "", v?.s === "b" ? "broker entry" : ""].filter(Boolean).join(" · ") }; }} />
            )}
            {st.view === "compare" && !range && <EmptyState title="Nothing to compare">This file has {vs ? "one snapshot only" : "no game-version history"}.</EmptyState>}
            {st.view === "ladder" && (
              <LadderView entries={entries} rows={rows} st={st} set={set} chains={model.chains} givers={facets.givers} q={q} onOpen={open}
                listRef={listRef} height={height} empty={empty} />
            )}
          </div>
          <DetailPanel open={sel !== undefined} onClose={close} title={sel !== undefined ? views[sel]?.title ?? "" : ""}
            subtitle={sel !== undefined && views[sel] ? detailSubtitle(views[sel]) : undefined} focusOnOpen={false} wrapTitle>
            {sel !== undefined && (
              <Details ix={ix} i={sel} q={q} channel={shown?.id ?? "live"} onOpen={open} variants={selEntry?.vars} hidden={selHidden}
                onReveal={nFilters > 0 || hasQ ? () => setSt({ ...clearFilters(st), q: "" }) : undefined} revealLabel={hasQ ? (nFilters > 0 ? "Clear search and filters" : "Clear search") : "Clear filters"} />
            )}
          </DetailPanel>
        </div>

        <Card id="s-how" title="How to read this" description={`What the ${shown?.label ?? ""} game files say, and what this page assumes · ${shown?.label} ${d.build}: ${fmtInt(d.counts.contracts)} contracts, ${fmtInt(d.counts.broker)} broker entries, ${fmtInt(released)} released contracts shown by default`}>
          <DefList items={[...(d.redacted ? [{ term: "Text in this build", tag: "data" as const, children: <>The published {shown?.label} data carries name text only ({d.redacted}). Descriptions are not shown, and contracts whose title key has no published text show their record name.</> }] : []), ...CAVEATS, versionsCaveat(vs, "contract", ["c", "l", "b"])]} />
        </Card>
      </main>
    </TooltipProvider>
  );
}
