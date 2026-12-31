// Time to kill page (ttk.html). Every game version's data (LIVE, PTU) is loaded at once: each build picks its
// own, so builds compare across patches as well as across ships and loadouts. Maths: ../ttkmodel.ts.
import { ImageDown, Link2, RotateCcw } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { TtkData } from "../ttkmodel.ts";
import { isStock, readBuilds } from "../build/codec.ts";
import type { LoadoutData } from "../build/schema.ts";
import { secs } from "../shared/format.ts";
import { useChannels } from "../shared/channels.ts";
import { Alert } from "../ui/Alert.tsx";
import { ActionButton, AppBar } from "../ui/AppBar.tsx";
import { PageLoading, PageShell } from "../ui/PageShell.tsx";
import { TooltipProvider } from "../ui/Tooltip.tsx";
import { UndoBar, useUndo } from "../ui/Undo.tsx";
import { addBuild, applyBuildAct, type BuildAct } from "./actions.ts";
import { BuildsSection } from "./BuildsSection.tsx";
import { buildResults, rankTime } from "./calc.ts";
import { ComponentsTable } from "./ComponentsTable.tsx";
import { exportImage } from "./exportImage.ts";
import { gunBaseOf, GunsTable } from "./GunsTable.tsx";
import { HowCounted } from "./HowCounted.tsx";
import { MissilesTable, SIZES } from "./MissilesTable.tsx";
import { missText, type LinkMiss } from "../shared/linkMiss.ts";
import { freshState, initialState, resetAll, saveSoon, setUrl, shareUrl, toSaved } from "./persist.ts";
import { ShipsTable } from "./ShipsTable.tsx";
import { BUILD_COLORS, chLabel, MAXB, NAMES, setBuildChannel, shipNameIn, sizeOrAll, sizesOf, type DataSets, type St } from "./state.ts";
import { Answer } from "./Answer.tsx";
import { TargetPanel } from "./TargetPanel.tsx";

const SECTIONS = [["s-guns", "Builds"], ["s-guntab", "Guns"], ["s-parts", "Components"], ["s-ships", "Ships"], ["s-missiles", "Missiles"], ["s-gloss", "How it's counted"]] as const;

export function App() {
  const { list: chanList, ready } = useChannels("ttk");
  const { list: loadList, ready: loadReady } = useChannels("loadout");
  const [DS, setDS] = useState<DataSets | null>(null);
  const [err, setErr] = useState("");
  const [st, setSt] = useState<St | null>(null);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  /** the link names a ship this data lacks */
  const [miss, setMiss] = useState<LinkMiss>();
  const [droppedB, setDroppedB] = useState(0);
  const [bNotes, setBNotes] = useState<string[]>([]);

  // load every game version once the channel index is in
  const chanKey = chanList.map((c) => `${c.id}:${c.file}`).join(",");
  // shared builds (?b=) that change guns also need the loadout bake of their channel (slot keys -> stations)
  // read once: the URL loses ?b= as soon as the link is applied, which must not re-run the load
  const [bChans] = useState(() => [...new Set(readBuilds(location.search, MAXB).filter((b) => !isStock(b)).map((b) => b.ch))].sort().join(","));
  const loadKey = bChans ? loadList.map((c) => `${c.id}:${c.file}`).join(",") : "";
  useEffect(() => {
    if (!ready || (bChans && !loadReady)) return;
    const ctl = new AbortController();
    const loadouts = Promise.all(loadList.filter((c) => bChans.split(",").includes(c.id)).map(async (c) => {
      try {
        const r = await fetch(`${import.meta.env.BASE_URL}${c.file}`, { signal: ctl.signal });
        const d = r.ok ? (await r.json()) as LoadoutData : null;
        return d && Array.isArray(d.ships) && d.items ? [c.id, d] as const : null;
      } catch { return null; }
    }));
    Promise.all(chanList.map(async (c) => {
      try {
        const r = await fetch(`${import.meta.env.BASE_URL}${c.file}`, { signal: ctl.signal });
        const d = r.ok ? (await r.json()) as TtkData : null;
        return d && Array.isArray(d.ships) && Array.isArray(d.guns) && Array.isArray(d.missiles) && d.shieldRules ? [c.id, d] as const : null;
      } catch (e) { if ((e as Error).name === "AbortError") throw e; return null; }
    })).then(async (loaded) => {
      const ds: DataSets = {};
      for (const x of loaded) if (x) ds[x[0]] = x[1];
      if (!Object.keys(ds).length) { setErr("Error: no ttk data"); return; }
      const ld: Record<string, LoadoutData> = {};
      for (const x of await loadouts) if (x) ld[x[0]] = x[1];
      const init = initialState(ds, ld);
      setDS(ds);
      setSt(init.st);
      setMiss(init.miss);
      setDroppedB(init.dropped);
      setBNotes(Array.isArray(init.notes) ? init.notes : []);
      if (init.shared) setUrl(init.st.ship, init.st.channel);
    }).catch((e) => { if ((e as Error).name !== "AbortError") setErr(String(e)); });
    return () => ctl.abort();
  }, [ready, chanKey, loadReady, loadKey, bChans]);

  const chans = useMemo(() => (DS ? chanList.filter((c) => DS[c.id]) : []), [DS, chanList]);
  const dsRef = useRef(DS); dsRef.current = DS;
  const chRef = useRef(chans); chRef.current = chans;

  const set = useCallback((p: Partial<St>) => setSt((s) => (s ? { ...s, ...p } : s)), []);
  const edit = useCallback((fn: (d: St) => void) => setSt((s) => { if (!s) return s; const d = structuredClone(s); fn(d); return d; }), []);
  const act = useCallback((i: number, a: BuildAct) => edit((d) => applyBuildAct(dsRef.current!, chRef.current, d, i, a)), [edit]);
  const newBuild = useCallback(() => edit((d) => addBuild(dsRef.current!, d)), [edit]);
  const setShip = useCallback((name: string) => set({ ship: name }), [set]);
  const setHull = useCallback((v: number | null) => edit((d) => { if (v == null) delete d.hull[d.ship]; else d.hull[d.ship] = Math.max(0, v); }), [edit]);
  /** one game version for everything: the target, the tables and every build */
  const setChannel = useCallback((ch: string) => edit((d) => {
    const ds = dsRef.current!;
    if (!ds[ch] || (ch === d.channel && d.builds.every((x) => x.ch === ch))) return;
    const from = d.channel, was = d.ship;
    // the target keeps its identity across a rename (by id), else the first ship
    d.ship = shipNameIn(ds, from, was, ch) ?? ds[ch].ships[0].name;
    if (d.ship !== was && d.gensOff[was] != null && d.gensOff[d.ship] == null) d.gensOff[d.ship] = d.gensOff[was];
    if (d.ship !== was && d.hull[was] != null && d.hull[d.ship] == null) d.hull[d.ship] = d.hull[was];
    d.channel = ch;
    for (const x of d.builds) setBuildChannel(ds, d, x, ch);
  }), [edit]);

  // ?ship= / ?channel= follow the target and the page version after the first render (a shared link is dropped then)
  const urlArmed = useRef(false);
  useEffect(() => {
    if (!st) return;
    if (!urlArmed.current) { urlArmed.current = true; return; }
    setUrl(st.ship, st.channel);
  }, [st?.ship, st?.channel]);

  // remember everything (debounced), as the old page did after each change
  useEffect(() => {
    if (!st || !DS) return;
    const d = DS[st.channel];
    saveSoon(toSaved(st, {
      gSize: sizeOrAll(st.gSize, sizesOf(d.guns.map((g) => g.size))),
      sSize: sizeOrAll(st.sSize, sizesOf(d.ships.map((x) => x.size))),
      mSize: SIZES.includes(st.mSize) ? st.mSize : "",
      gBase: gunBaseOf(DS, st).gBase,
    }));
  }, [st, DS]);

  const results = useMemo(() => (DS && st ? buildResults(DS, st) : null), [DS, st]);
  // the four tables run a few hundred simulations: they follow the settings a moment later
  const tst = useDeferredValue(st);

  const share = useCallback(async () => {
    if (!st) return;
    const url = shareUrl(st);
    try { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 1600); }
    catch { window.prompt("Copy this link", url); }
  }, [st]);
  const saveImg = useCallback(() => {
    if (!DS || !st) return;
    exportImage(DS, chans, st, () => { setSaved(true); window.setTimeout(() => setSaved(false), 1600); });
  }, [DS, st, chans]);

  const undo = useUndo();
  const reset = () => {
    if (!DS || !st) { resetAll(); return; }
    const was = st;
    setSt(freshState(DS));
    setMiss(undefined); setDroppedB(0); setBNotes([]);
    undo.offer("Target, builds and settings are back to the start", () => setSt(was));
  };

  const ok = DS && st && tst && results;
  const mixed = !!st && st.builds.some((x) => x.ch !== st.channel);
  const summary = ok ? (
    <span className="flex flex-wrap gap-x-3">
      {st.builds.map((_, i) => (
        <span key={i} className="whitespace-nowrap"><span style={{ color: BUILD_COLORS[i] }}>{NAMES[i]}:</span> <span className="text-fg">{secs(rankTime(results.res[i], results.wantHull))}</span></span>
      ))}
      {copied && <span className="sr-only">Link copied</span>}
      {saved && <span className="sr-only">Image saved</span>}
    </span>
  ) : null;

  // gone once another ship is picked
  const missed = miss && miss.shown === st?.ship ? miss : undefined;
  return (
    <TooltipProvider>
      <AppBar
        page="ttk" title="Time to kill" sections={SECTIONS} summary={summary}
        version={ok ? {
          value: st.channel, onChange: setChannel,
          // a click on the pressed version puts builds on mixed versions back on it, as the old switch did
          onReselect: () => { if (mixed) setChannel(st.channel); },
          hint: "Game data for everything: the target, the tables and every build. A build can still be flipped on its own to compare patches.",
          options: chans.map((c) => ({ id: c.id, label: c.label, mixed: c.id === st.channel && mixed, title: `Use ${c.label} game data ${c.build ?? ""} for everything: the target, the tables and every build` })),
        } : undefined}
        actions={<>
          <ActionButton icon={<Link2 aria-hidden className="h-3.5 w-3.5" />} label="Share link" hint="Copy a link that opens this page with the same target, settings and builds" onClick={share} disabled={!ok} confirm={copied ? "Link copied" : undefined} />
          <ActionButton icon={<ImageDown aria-hidden className="h-3.5 w-3.5" />} label="Save image" hint="Download a PNG summary of the target and every build's times, to post or send" onClick={saveImg} disabled={!ok} confirm={saved ? "Saved" : undefined} />
          <ActionButton icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} label="Reset all" hint="Back to the starting target, builds and settings" onClick={reset} />
        </>}
      />
      <UndoBar last={undo.last} onDone={undo.done} />
      {ok ? (
        <PageShell railTitle="Target and rules" rail={<TargetPanel DS={DS} chans={chans} st={st} set={set} setShip={setShip} setHull={setHull} />}
          banner={missed || droppedB > 0 || bNotes.length > 0 ? (<div className="flex flex-col gap-2">
            {missed && <Alert tone="warning" title="Ship not found">{missText(missed, chLabel(chans, st.channel))}</Alert>}
            {(droppedB > 0 || bNotes.length > 0) && <Alert tone="warning" title={droppedB > 0 ? "Some shared builds were left out" : "Some gun changes in the shared builds were not applied"}>
              {droppedB > 0 && <>{droppedB} of the link's builds could not be read or name a ship this game data lacks (at most {MAXB} builds).</>}
              {bNotes.length > 0 && <ul className="mt-1 list-disc pl-5">{bNotes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
            </Alert>}
          </div>) : undefined}>
          <Answer DS={DS} chans={chans} st={st} results={results} setShip={setShip} />
          <BuildsSection DS={DS} chans={chans} st={st} results={results} set={set} act={act} addBuild={newBuild} />
          <GunsTable DS={DS} chans={chans} st={st} tst={tst} set={set} />
          <ComponentsTable DS={DS} chans={chans} st={st} tst={tst} set={set} />
          <ShipsTable DS={DS} chans={chans} st={st} tst={tst} set={set} setShip={setShip} />
          <MissilesTable DS={DS} chans={chans} st={st} tst={tst} set={set} />
          <HowCounted r={DS[st.channel].shieldRules} label={chLabel(chans, st.channel)} />
        </PageShell>
      ) : err ? (
        <PageShell banner={<Alert tone="critical" title="Failed to load">{err}</Alert>}>{null}</PageShell>
      ) : <PageLoading rail>Loading game data…</PageLoading>}
    </TooltipProvider>
  );
}
