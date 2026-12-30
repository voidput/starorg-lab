import { linkMiss, missText, type LinkMiss } from "../shared/linkMiss.ts";
import { Alert } from "../ui/Alert.tsx";
import { RotateCcw } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { engagement, lockBreak, lockCheck, pullAmp, salvo, shipSignal, type Model, type Pose, type SalvoOpts, type SalvoCM } from "../cm.ts";
import { FlaresNeeded } from "./charts/FlaresNeeded.tsx";
import { Ladder } from "./charts/Ladder.tsx";
import { Timeline } from "./charts/Timeline.tsx";
import { CompareTable, MATRIX_DEFAULT, type MatrixView } from "./CompareTable.tsx";
import { Controls, MODEL_DEFAULT, type ModelView } from "./Controls.tsx";
import { Glossary } from "./Glossary.tsx";
import { Levers } from "./Levers.tsx";
import { baseEM, baseIR, cmName, indexOrdnance, k, launchFor, launcherFor, pct, salvoGap, salvoSize, shortMis, SIGNAME, type Index, type Mode } from "./lib.ts";
import { ATK_KEYS, GEN_KEYS, loadSaved, SAVE_VERSION, savedNum, SHIP_KEYS, writeSaved, type Saved } from "./persist.ts";
import {
  changedFrom, missileFor, modeRebase, nameFor, readUrl, resolveSel, salvoBase, targetBase, useSliders, useUrlSync,
  type Rebase, type Sel, type SliderKey, type SliderState,
} from "./state.ts";
import { useChannels, type Channel } from "../shared/channels.ts";
import { ActionButton, AppBar, type AppBarProps } from "../ui/AppBar.tsx";
import { PageShell } from "../ui/PageShell.tsx";
import { Badge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { Card, Note } from "../ui/Card.tsx";
import { StatKPITile } from "../ui/StatKPITile.tsx";
import { cn, INK, type Status } from "../ui/tokens.ts";
import { TooltipProvider } from "../ui/Tooltip.tsx";

const NAV = [["s-verdict", "Verdict"], ["s-need", "Flares needed"], ["s-ladder", "Ladder"], ["s-time", "Over time"], ["s-beat", "How to beat it"], ["s-compare", "Compare"], ["s-gloss", "Glossary"]] as const;
type View = ModelView & MatrixView;
const VIEW_DEFAULT: View = { ...MODEL_DEFAULT, ...MATRIX_DEFAULT };
const EMPTY_SEL: Sel = { ship: "", atk: "", mis: "", dec: "", noi: "" };

/** saved view settings → typed view (unknown / bad values keep the default) */
function viewFromSaved(sv: Saved): View {
  const v = sv.v ?? {}, out: View = { ...VIEW_DEFAULT };
  for (const key of ["irScale", "emScale", "csScale"] as const) { const x = savedNum(v[key]); if (x !== undefined && x > 0) out[key] = x; }
  // saves before v2 hold the old defaults (roll "flare", no amplifier on the pull), not choices: drop them
  const cur = (sv.sv ?? 1) >= 2;
  if (cur && (v.roll === "flare" || v.roll === "stack")) out.roll = v.roll;
  if (cur && typeof v.ampPull === "boolean") out.ampPull = v.ampPull;
  if (typeof sv.amp === "boolean") out.amp = sv.amp;
  if (v.falloff === "logistic" || v.falloff === "hard") out.falloff = v.falloff;
  if (v.decSig === "type" || v.decSig === "base") out.decSig = v.decSig;
  if (v.nFrame === "world" || v.nFrame === "ship") out.nFrame = v.nFrame;
  if (v.nMode === "lure" || v.nMode === "damp") out.nMode = v.nMode;
  if (v.mode === "scm" || v.mode === "nav" || v.mode === "all") out.mode = v.mode;
  for (const key of ["coneFull", "cml", "kin", "reacq"] as const) if (typeof v[key] === "boolean") out[key] = v[key] as boolean;
  if (typeof v.fShip === "string") out.fShip = v.fShip;
  if (typeof v.fSize === "string" && /^[1-6]?$/.test(v.fSize)) out.fSize = v.fSize;
  if (v.fKind === "" || v.fKind === "missile" || v.fKind === "torpedo") out.fKind = v.fKind;
  if (v.fSig === "" || v.fSig === "Infrared" || v.fSig === "Electromagnetic" || v.fSig === "CrossSection") out.fSig = v.fSig;
  if (v.fCM === "decoy" || v.fCM === "noise") out.fCM = v.fCM;
  if (typeof v.sortKey === "string") out.sortKey = v.sortKey;
  if (v.sortDir === 1 || v.sortDir === -1) out.sortDir = v.sortDir;
  return out;
}

export function App() {
  const { list: chans, ready: chansReady, known } = useChannels("ordnance");
  const [wantChannel, setWantChannel] = useState(() => readUrl().channel ?? loadSaved().channel ?? "live");
  const chan = chans.find((c) => c.id === wantChannel) ?? chans.find((c) => c.id === "live") ?? chans[0];
  /** channel whose data is on screen (differs from `chan` while a switch loads, or after one fails) */
  const [loadedChan, setLoadedChan] = useState<Channel | null>(null);
  const shown = loadedChan ?? chan;
  /** the link names a ship this data lacks (`id`: the ship shown instead) */
  const [miss, setMiss] = useState<LinkMiss & { id: string }>();
  const [switchErr, setSwitchErr] = useState<{ id: string; label: string; msg: string } | null>(null);

  const [ix, setIx] = useState<Index | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [sel, setSel] = useState<Sel>(EMPTY_SEL);
  const [view, setViewState] = useState<View>(VIEW_DEFAULT);
  const [sliders, dispatch] = useSliders();
  const setView = useCallback((p: Partial<View>) => setViewState((v) => ({ ...v, ...p })), []);

  // current selection (+ display names) for re-resolving after a channel switch
  const cur = useRef<{ ix: Index | null; sel: Sel; v: SliderState["v"]; base: SliderState["base"]; loaded: Channel | null; mode: Mode }>({ ix: null, sel: EMPTY_SEL, v: sliders.v, base: sliders.base, loaded: null, mode: VIEW_DEFAULT.mode });
  cur.current = { ix, sel, v: sliders.v, base: sliders.base, loaded: loadedChan, mode: view.mode };

  const applyRebase = (rb: Rebase) => dispatch({ t: "rebase", vals: rb.vals, base: rb.base, max: rb.max, min: rb.min });

  // ---- load the channel's data file (refetch on switch / retry) ----
  const file = chansReady ? chan.file : "";
  useEffect(() => {
    if (!file) return;
    // switching back to the channel already on screen (e.g. after a failed switch): nothing to load
    if (cur.current.ix && cur.current.loaded?.file === file) { setLoading(false); return; }
    const want = chan;
    const ctl = new AbortController();
    setLoading(true);
    fetch(`${import.meta.env.BASE_URL}${file}`, { signal: ctl.signal })
      .then((r) => { if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`); return r.json(); })
      .then((raw: unknown) => {
        const nix = indexOrdnance(raw);
        const prev = cur.current;
        if (!prev.ix) {
          // first load: URL params > saved settings > defaults
          const q = readUrl(), sv = loadSaved(), sview = viewFromSaved(sv);
          const { sel: ns, rebase } = resolveSel(nix, {
            ship: q.ship ?? sv.ship, shipName: nameFor(q.ship, sv.ship, sv.shipName),
            atk: q.atk ?? (sv.atk !== undefined ? sv.atk : null), atkName: nameFor(q.atk, sv.atk, sv.atkName),
            mis: q.mis ?? sv.mis,
          }, sview.mode);
          const lost = linkMiss(q.ship, !!q.ship && nix.ship.has(q.ship), nix.ship.get(ns.ship)?.name ?? ns.ship);
          setMiss(lost && { ...lost, id: ns.ship });
          applyRebase(rebase);
          const vals: Partial<Record<SliderKey, number>> = {};
          const put = (key: SliderKey, x: unknown) => { const n = savedNum(x); if (n !== undefined) vals[key] = n; };
          for (const key of GEN_KEYS) put(key, sv.v?.[key]);
          const sameShip = sv.ship === ns.ship || (sv.shipName !== undefined && sv.shipName === nix.ship.get(ns.ship)?.name);
          if (sameShip) {
            for (const key of SHIP_KEYS) put(key, sv.t?.[key]);
            if (sv.dec !== undefined && (sv.dec === "" || nix.cm.has(sv.dec))) ns.dec = sv.dec;
            if (sv.noi !== undefined && (sv.noi === "" || nix.cm.has(sv.noi))) ns.noi = sv.noi;
          }
          if (sv.mis === ns.mis && (sv.atk ?? "") === ns.atk) { put("n", sv.n); put("vol", sv.vol); put("vgap", sv.vgap); }
          dispatch({ t: "setMany", vals });
          setViewState(sview);
          setSel(ns);
        } else {
          // channel switch: keep ship / attacker / missile by id, else display name, else defaults
          const { sel: ns, rebase } = resolveSel(nix, {
            ship: prev.sel.ship, shipName: prev.ix.ship.get(prev.sel.ship)?.name,
            atk: prev.sel.atk, atkName: prev.ix.ship.get(prev.sel.atk)?.name, mis: prev.sel.mis,
          }, prev.mode);
          applyRebase(rebase);
          // same ship (id or name): keep its signal / countermeasure settings; same attacker + missile: keep the salvo
          const vals: Partial<Record<SliderKey, number>> = {};
          const sameShip = ns.ship === prev.sel.ship || nix.ship.get(ns.ship)?.name === prev.ix.ship.get(prev.sel.ship)?.name;
          if (sameShip) {
            // only values the user changed: untouched sliders take the new channel's baseline
            for (const key of SHIP_KEYS) if (prev.base[key] === undefined || prev.v[key] !== prev.base[key]) vals[key] = prev.v[key];
            if (prev.sel.dec === "" || nix.cm.has(prev.sel.dec)) ns.dec = prev.sel.dec;
            if (prev.sel.noi === "" || nix.cm.has(prev.sel.noi)) ns.noi = prev.sel.noi;
          }
          const sameAtk = ns.atk === prev.sel.atk || (ns.atk !== "" && nix.ship.get(ns.atk)?.name === prev.ix.ship.get(prev.sel.atk)?.name);
          if (sameAtk && ns.mis === prev.sel.mis) for (const key of ATK_KEYS) if (prev.base[key] === undefined || prev.v[key] !== prev.base[key]) vals[key] = prev.v[key];
          dispatch({ t: "setMany", vals });
          setSel(ns);
        }
        setIx(nix);
        setLoadedChan(want);
        setErr("");
        setSwitchErr(null);
      })
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        const msg = String(e.message || e), was = cur.current.loaded;
        if (cur.current.ix && was) {
          // failed switch: keep the data on screen, put the switch back, say so
          setSwitchErr({ id: want.id, label: want.label, msg });
          setWantChannel(was.id);
        } else setErr(msg);
      })
      .finally(() => { if (!ctl.signal.aborted) setLoading(false); });
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, nonce]);

  // ---- selection handlers (rebase the sliders that depend on them) ----
  const onShip = useCallback((id: string) => {
    const x = cur.current.ix; if (!x || !x.ship.has(id)) return;
    const tb = targetBase(x, id, cur.current.mode);
    applyRebase(tb);
    setSel((s) => ({ ...s, ship: id, dec: tb.dec, noi: tb.noi }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const onPick = useCallback((id: string) => { onShip(id); window.scrollTo({ top: 0, behavior: "smooth" }); }, [onShip]);
  const onAtk = useCallback((id: string) => {
    const x = cur.current.ix; if (!x) return;
    const mis = missileFor(x, id, cur.current.sel.mis);
    applyRebase(salvoBase(x, id, mis));
    setSel((s) => ({ ...s, atk: id, mis }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const onMis = useCallback((id: string) => {
    const x = cur.current.ix; if (!x) return;
    applyRebase(salvoBase(x, cur.current.sel.atk, id));
    setSel((s) => ({ ...s, mis: id }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const onMode = useCallback((mode: Mode) => {
    const c = cur.current; if (!c.ix || mode === c.mode) return;
    applyRebase(modeRebase(c.ix, c.sel.ship, c.mode, mode, c.v));
    setViewState((v) => ({ ...v, mode }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const onDec = useCallback((id: string) => setSel((s) => ({ ...s, dec: id })), []);
  const onNoi = useCallback((id: string) => setSel((s) => ({ ...s, noi: id })), []);

  const resetAll = () => {
    writeSaved({ channel: shown.id });
    if (!ix) return;
    dispatch({ t: "init" });
    setViewState(VIEW_DEFAULT);
    const { sel: ns, rebase } = resolveSel(ix, {});
    applyRebase(rebase);
    setSel(ns);
  };

  // ---- URL + persistence ----
  useUrlSync(ix ? sel.ship : "", sel.atk, sel.mis, shown.id);
  const v = sliders.v;
  const savedJson = useMemo(() => {
    if (!ix || !sel.ship) return "";
    const pick = (keys: SliderKey[]) => Object.fromEntries(keys.map((key) => [key, v[key]]));
    const data: Saved = {
      channel: shown.id, ship: sel.ship, shipName: ix.ship.get(sel.ship)?.name, atk: sel.atk, atkName: sel.atk ? ix.ship.get(sel.atk)?.name : "",
      mis: sel.mis, dec: sel.dec, noi: sel.noi, ...changedFrom(v, sliders.base, ATK_KEYS), amp: view.amp, sv: SAVE_VERSION,
      v: {
        ...pick(GEN_KEYS), irScale: view.irScale, emScale: view.emScale, csScale: view.csScale, roll: view.roll, ampPull: view.ampPull, falloff: view.falloff, decSig: view.decSig, nFrame: view.nFrame, nMode: view.nMode,
        coneFull: view.coneFull, cml: view.cml, kin: view.kin, reacq: view.reacq, mode: view.mode,
        fShip: view.fShip, fSize: view.fSize, fKind: view.fKind, fSig: view.fSig, fCM: view.fCM, sortKey: view.sortKey, sortDir: view.sortDir,
      },
      t: changedFrom(v, sliders.base, SHIP_KEYS), // only edits: untouched sliders follow a re-baked baseline
    };
    return JSON.stringify(data);
  }, [ix, sel, v, sliders.base, view, shown.id]);
  // debounced write, flushed when the page is hidden / unloaded so a quick refresh keeps the last change
  const pendingSave = useRef("");
  useEffect(() => {
    if (!savedJson) return;
    pendingSave.current = savedJson;
    const id = window.setTimeout(() => { writeSaved(JSON.parse(savedJson) as Saved); pendingSave.current = ""; }, 150);
    return () => clearTimeout(id);
  }, [savedJson]);
  useEffect(() => {
    const flush = () => { if (pendingSave.current) { writeSaved(JSON.parse(pendingSave.current) as Saved); pendingSave.current = ""; } };
    const onVis = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVis);
    return () => { window.removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", onVis); };
  }, []);

  // ---- model inputs (memoised so charts / matrix only recompute on real change) ----
  const s = ix?.ship.get(sel.ship), m = ix?.mis.get(sel.mis);
  const md = useMemo<Model>(() => ({
    minScale: 1000, minScaleBy: { ir: view.irScale, em: view.emScale, cs: view.csScale }, ampOnLock: view.amp, roll: view.roll, ampOnPull: view.ampPull, falloffMode: view.falloff, decoySigSource: view.decSig,
    noiseFrame: view.nFrame, noiseMode: view.nMode, lockAngleIsFull: view.coneFull,
  }), [view.irScale, view.emScale, view.csScale, view.amp, view.roll, view.ampPull, view.falloff, view.decSig, view.nFrame, view.nMode, view.coneFull]);
  // the sliders hold the signal the missile sees (master mode applied): t has no per-slot parts, so shipSignal(t) = slider
  const t = useMemo(() => (s ? { ...s, ir: v.irA, em: v.emA, emParts: undefined, irParts: undefined, mult: { ir: 1, em: 1, cs: s.mult.cs * v.csM } } : undefined), [s, v.irA, v.emA, v.csM]);
  const p = useMemo<Pose>(() => ({ az: v.az, el: v.el, emPct: 1, irPct: 1, mode: view.mode }), [v.az, v.el, view.mode]);
  const lim = ix && m ? launchFor(ix, sel.atk, m) : undefined;
  const rackDelay = lim?.rackDelay ?? 0;
  const sSize = salvoSize(v.vol, lim?.ctl.maxArmed ?? 4), sGap = salvoGap(lim?.ctl.cooldown ?? 4, m?.armTime);
  const lDec = view.cml && s ? launcherFor(s, sel.dec) : undefined, lNoi = view.cml && s ? launcherFor(s, sel.noi) : undefined;
  const o = useMemo<SalvoOpts>(() => ({
    range: v.range, closure: v.clos, accel: v.acc, goal: v.goal / 100, n: v.n, interval: 0, volley: sSize, volleyGap: sGap, rackDelay,
    decBurst: v.flB, noiBurst: v.nsB, lockQuality: v.lq / 100, shipSpeed: v.spd, offBoresight: v.obs,
    launcher: lDec || lNoi ? { decoy: lDec, noise: lNoi } : undefined, kinematics: view.kin, reacquire: view.reacq,
  }), [v.range, v.clos, v.acc, v.goal, v.n, sSize, sGap, rackDelay, v.flB, v.nsB, v.lq, v.spd, v.obs, lDec, lNoi, view.kin, view.reacq]);
  const bEM = s ? baseEM(s, view.mode) : 0, bIR = s ? baseIR(s, view.mode) : 0;
  const emPct = bEM > 0 ? v.emA / bEM : 1, irPct = bIR > 0 ? v.irA / bIR : 1;
  const relPose = useMemo<Pose>(() => ({ az: v.az, el: v.el, emPct, irPct, mode: view.mode }), [v.az, v.el, emPct, irPct, view.mode]);
  const tablePose = useDeferredValue(relPose);
  const tableMd = useDeferredValue(md);
  const tableLq = useDeferredValue(v.lq / 100);

  const version: AppBarProps["version"] = {
    value: shown.id,
    onChange: (id) => { setSwitchErr(null); setWantChannel(id); },
    options: [...known, ...chans.filter((c) => !known.some((x) => x.id === c.id))].map((c) => {
      const have = chans.find((x) => x.id === c.id);
      return { id: c.id, label: have?.label ?? c.label, disabled: !have, title: have ? `${have.label} game data ${have.build ?? ""}` : `${c.label}: not baked yet` };
    }),
    note: <span title="game data build">{ix?.D.build ?? chan.build ?? ""}{loading && ix ? ` · loading ${chan.label}…` : ""}</span>,
  };
  const resetAction = (
    <ActionButton icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} label="Reset all" onClick={resetAll}
      hint="Clear saved settings and return everything to baselines / defaults (keeps LIVE / PTU)" />
  );
  const appBar = (summary?: AppBarProps["summary"]) => (
    <AppBar page="ordnance" title="Missiles & countermeasures" version={version} sections={NAV} summary={summary} actions={resetAction} />
  );

  if (!ix || !s || !m || !t) {
    return (
      <TooltipProvider>
        {appBar()}
        <main className="mx-auto max-w-[1680px] px-4 py-10">
          {err ? (
            <div role="alert" className="card max-w-xl border-critical/40 p-5">
              <p className="m-0 font-orbitron text-sm font-bold uppercase tracking-wider text-critical-ink">Couldn't load ordnance data</p>
              <p className="mt-2 font-mono text-xs text-muted">{err}</p>
              <div className="mt-3 flex gap-2">
                <Button onClick={() => setNonce((n) => n + 1)}>Retry</Button>
                {chan.id !== "live" && chans.some((c) => c.id === "live") && <Button variant="ghost" onClick={() => setWantChannel("live")}>Load LIVE instead</Button>}
              </div>
            </div>
          ) : <p className="font-mono text-sm text-muted">Loading game data…</p>}
        </main>
      </TooltipProvider>
    );
  }

  // ---- live results ----
  const dec = ix.cm.get(sel.dec), noi = ix.cm.get(sel.noi);
  const sig = shipSignal(t, m.signal, p), lock = lockCheck(m, sig, md);
  const r = salvo(m, sig, dec, v.fl, noi, v.ns, md, o);
  const baseSig = shipSignal(s, m.signal, p);
  const inRange = r.gate ? r.gate.inRange : true, inCone = r.gate ? r.gate.inCone : true;
  const kin = engagement(m, o.range, o.closure);
  const atkShip = ix.ship.get(sel.atk);
  const brk = lockBreak(m, { range: o.range, crossSpeed: v.spd * Math.abs(Math.sin((v.az * Math.PI) / 180)), attackerTurn: atkShip?.turn?.yaw ?? 0 }, md);
  const vols = Math.ceil(o.n / Math.max(1, sSize));
  const lastV = o.n - (vols - 1) * Math.min(sSize, o.n);
  const hitStatus: Status = r.hits > 0.5 ? "critical" : r.hits > 0.05 ? "warning" : "nominal";
  const hp = t.shield + t.armor;
  const need = (sc?: SalvoCM) => (!sc ? "" : `${isFinite(sc.needed) ? sc.needed : "∞"}/${sc.stock}`);
  const buildLine = `${shown.label} game data ${ix.D.build} · ${ix.D.missiles.length} missiles/torpedoes · ${ix.D.ships.length} ships`;

  const summary = (
    <div id="sum" className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs tabular-nums">
      <Badge variant={r.locks ? "critical" : "nominal"}>{r.locks ? "locks" : "no lock"}</Badge>
      <span className="text-fg/85">{o.n}× {shortMis(m.name)} → <b className={cn("font-medium", INK[hitStatus])}>{r.hits.toFixed(1)} hits</b></span>
      {r.decoy && <span className="text-fg/85">flares <b className={cn("font-medium", r.decoy.stock >= r.decoy.needed ? INK.nominal : INK.critical)}>{need(r.decoy)}</b></span>}
      {r.noise && <span className="text-fg/85">noise <b className={cn("font-medium", r.noise.stock >= r.noise.needed ? INK.nominal : INK.critical)}>{need(r.noise)}</b></span>}
    </div>
  );

  const cmTile = (lab: string, c: typeof dec, sc?: SalvoCM) => {
    if (!c || !sc) return <StatKPITile key={lab} title={lab} value="—" subtitle="none" />;
    const pl = sc.plan, enough = sc.stock >= sc.needed;
    const can = isFinite(pl.burst);
    const st: Status = !can ? "critical" : enough && sc.pPress >= o.goal - 1e-9 ? "nominal" : "warning";
    return (
      <StatKPITile key={lab} title={`${lab}: ${cmName(c)}`} status={st} pill={!can ? "no pull" : enough ? "covered" : "short"}
        value={!can ? "CAN'T PULL" : `${isFinite(sc.needed) ? sc.needed : "∞"} needed`}
        subtitle={<>
          {!r.locks && <><i>only if it locks</i><br /></>}
          {can && <><b>{sc.burst}</b> per press{sc.burst !== sc.recBurst ? ` (rec. ${sc.recBurst})` : ""} → {pct(sc.pPress)} · press every <b>{(sc.spacing ?? pl.window).toFixed(1)} s</b> × {isFinite(sc.presses) ? sc.presses : "∞"}<br /></>}
          {sc.maxAlive !== undefined && sc.burst > sc.maxAlive && <><span className="text-critical-ink">{sc.stock < sc.burst ? `only ${sc.stock} on board (${sc.burst} needed at once)` : `launcher can't have ${sc.burst} out at once (max ${sc.maxAlive})`}</span><br /></>}
          {(pl.inCloud ?? 0) > 0 && <>inside the cloud {pl.inCloud!.toFixed(1)} s<br /></>}
          have {sc.stock}
          {isFinite(sc.needed) && sc.needed > 0 && (enough
            ? <span className="text-nominal-ink"> enough ({Math.floor(sc.stock / sc.needed)}× this salvo)</span>
            : <span className="text-critical-ink"> short {sc.needed - sc.stock}</span>)}
        </>}
      />
    );
  };

  return (
    <TooltipProvider>
      {appBar(summary)}
      <PageShell
        banner={(switchErr || miss?.id === sel.ship) && (<div className="flex flex-col gap-2">
          {miss && miss.id === sel.ship && <Alert tone="warning" title="Ship not found">{missText(miss, shown.label)}</Alert>}
          {switchErr && <div role="alert" className="card flex flex-wrap items-center gap-x-3 gap-y-2 border-critical/40 px-4 py-2.5">
            <p className="m-0 min-w-0 flex-1 text-sm text-fg/90">
              <b className="font-semibold text-critical-ink">Couldn't load {switchErr.label} data</b>; still showing {shown.label} {ix.D.build}.{" "}
              <span className="font-mono text-xs text-muted">{switchErr.msg}</span>
            </p>
            <Button onClick={() => { const id = switchErr.id; setSwitchErr(null); setWantChannel(id); }}>Retry {switchErr.label}</Button>
            <Button variant="ghost" onClick={() => setSwitchErr(null)}>Dismiss</Button>
          </div>}
        </div>)}
        rail={
          <Controls
            ix={ix} sel={sel} s={s} t={t} m={m} md={md} p={p} lock={lock} r={r}
            sliders={sliders} dispatch={dispatch}
            onShip={onShip} onAtk={onAtk} onMis={onMis} onDec={onDec} onNoi={onNoi} onMode={onMode}
            mv={view} setMv={setView} buildLine={buildLine} channel={shown.id}
          />
        }
      >
          <Card id="s-verdict" title="Verdict">
            <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(13.5rem,1fr))]">
              <StatKPITile title="Lock" status={r.locks ? "critical" : lock.ok ? "warning" : "nominal"} pill={r.locks ? "threat" : lock.ok ? (inRange ? "cone" : "range") : "clear"}
                value={lock.ok ? (!inRange ? "OUT OF RANGE" : !inCone ? "OUTSIDE CONE" : "LOCKS") : "NO LOCK"}
                subtitle={<>target {SIGNAME[m.signal]} <b>{k(lock.have)}</b> vs need <b>{k(lock.need)}</b> (×{lock.ratio.toFixed(2)})<br />
                  cone ±{(m.lockAngle * (md.lockAngleIsFull ? 0.5 : 1)).toFixed(0)}° (you at {v.obs}°) · {k(m.lockRangeMin)}–{k(m.lockRangeMax)} m</>} />
              <StatKPITile title={`${o.n}× ${m.name}`} status={hitStatus} pill={hitStatus === "critical" ? "hits" : hitStatus === "warning" ? "some" : "safe"}
                value={r.locks ? `${r.hits.toFixed(1)} hit${Math.abs(r.hits - 1) < 0.05 ? "" : "s"}` : "0 hits"}
                subtitle={<>≈{k(r.damage)} dmg vs shield+armor {k(hp)}{hp > 0 && <> (<b>{pct(r.damage / hp)}</b>)</>}<br /><b>{Math.min(sSize, o.n)} {m.kind === "torpedo" ? "torps" : "missiles"} per salvo</b> × {vols}{vols > 1 && lastV !== Math.min(sSize, o.n) ? ` (last ${lastV})` : ""} every {sGap} s · spans {r.span.toFixed(1)} s</>} />
              <StatKPITile title="Kinematics" status={!kin.armed || !kin.reachable ? "warning" : brk.breaks ? "nominal" : undefined}
                pill={!kin.armed ? "too close" : !kin.reachable ? "too far" : brk.breaks ? "out-turns" : undefined}
                value={`${r.flight.toFixed(1)} s flight`}
                subtitle={<>min range <b>{k(kin.minRange)}</b> m · max <b>{k(kin.maxRange)}</b> m<br />
                  {isFinite(brk.timeToExit) ? <>you leave the cone in <b>{brk.timeToExit.toFixed(1)} s</b> vs lock {m.lockTime} s{brk.breaks ? " → lock breaks" : ""}</> : <>no drift out of the cone (crossing {k(v.spd * Math.abs(Math.sin((v.az * Math.PI) / 180)))} m/s)</>}</>} />
              {cmTile("Decoy", dec, r.decoy)}
              {cmTile("Noise", noi, r.noise)}
            </div>
          </Card>
          <Card id="s-need" title="Flares needed vs your signal" action={<span className="font-mono">({SIGNAME[m.signal]}{m.signal === "CrossSection" ? " — set with CS × / aspect" : ""})</span>}>
            <FlaresNeeded m={m} md={md} o={o} sig={sig} baseSig={baseSig} need={lock.need} dec={dec} noi={noi} decStock={v.fl} noiStock={v.ns} />
            <Note>For this attack (total, salvo size and gap, range). Left of the red line = can't lock, nothing needed. Line goes off the top = that countermeasure can't pull it at that signal. Dashed = what you have on board.</Note>
          </Card>
          <Card id="s-ladder" title="Signal ladder" action="log scale, missile's signal type">
            <Ladder m={m} sig={sig} need={lock.need} dec={dec} noi={noi} md={md} amp={pullAmp(m, md, v.lq / 100)} />
            <Note>Your bar must clear <b>lock min</b> to be locked. One decoy wins when its bar beats yours × amplifier × resilience (the shaded band). With decoys stacking, bars below the band add up: see the cards for how many per release.</Note>
          </Card>
          <Card id="s-time" title="One countermeasure over time">
            <Timeline m={m} sig={sig} dec={dec} noi={noi} o={o} md={md} r={r} />
            <Note>Solid = P(missile switches to it), same pull test as the cards (amplifier at the lock quality; in stack mode the burst's chance). Dashed = its distance from you vs the missile's resolution radius (it fades fast past the radius).</Note>
          </Card>
          <Card id="s-beat" title="How to beat it">
            <Levers t={t} s={s} m={m} p={p} md={md} sig={sig} locked={r.locks} dec={dec} noi={noi} r={r} volley={Math.min(sSize, o.n)} volleyGap={sGap} lockQuality={v.lq / 100} />
          </Card>
          <Card id="s-compare" title="Compare: ships × missiles">
            <CompareTable ix={ix} md={tableMd} pose={tablePose} lq={tableLq} view={view} setView={setView} selShip={sel.ship} onPick={onPick} />
          </Card>
          <Card id="s-gloss" title="Glossary">
            <Glossary />
          </Card>
      </PageShell>
    </TooltipProvider>
  );
}
