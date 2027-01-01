// FPS kit page (kit.html), phase 1: the armour sheet. One channel's data at a time (public/kit*.json, fetched on
// demand and kept); the kit is resolved on that channel whenever it changes (ids it lacks are dropped and listed).
// Maths: ../kitmodel.ts; kit object and link codec: ./schema.ts.
import { Link2, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { decodeKitData, decodeKitRules, environment, massBreakdown, massTiers, protectionCrafted, SLOT_LABEL, wornCrafted, type ArmorSlot, type KitData, type KitDb, type KitRules, type KitRulesData } from "../kitmodel.ts";
import { loadOwned, saveOwned, toggleOwned } from "../blueprints/owned.ts";
import { indexBlueprints, isBlueprintsData } from "../contracts/data.ts";
import { blueprintsByItem, readAdd } from "../contracts/kitlink.ts";
import { useChannels } from "../shared/channels.ts";
import { Alert } from "../ui/Alert.tsx";
import { ActionButton, AppBar } from "../ui/AppBar.tsx";
import { PageLoading, PageShell } from "../ui/PageShell.tsx";
import { Button } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { TooltipProvider } from "../ui/Tooltip.tsx";
import { UndoBar, useUndo } from "../ui/Undo.tsx";
import { BlueprintsPanel, type KitBlueprints } from "./Blueprints.tsx";
import { CraftedPanel } from "./Crafted.tsx";
import { EnvironmentPanel } from "./Environment.tsx";
import { HowCounted } from "./HowCounted.tsx";
import { KitCard } from "./KitCard.tsx";
import { freshState, loadSaved, resetAll, saveSoon, setUrl, shareUrl } from "./persist.ts";
import { ProtectionPanel } from "./Protection.tsx";
import { isEmptyKit, resolveKit, withArmor, withCraft, type Dropped, type KitV1 } from "./schema.ts";
import { addToKit, craftOf, exampleKit, gunsOf, initialState, lookupOf, MIT_LABEL, wornOf, type Settings, type St } from "./state.ts";
import { TiersPanel } from "./Tiers.tsx";
import { TtkPanel, WeightPanel } from "./Weight.tsx";

const SECTIONS = [["s-prot", "Protection"], ["s-env", "Environment"], ["s-weight", "Weight and movement"], ["s-craft", "Crafted quality"], ["s-bp", "Blueprints"], ["s-ttk", "Time to kill"], ["s-tiers", "Armour tier list"], ["s-how", "How it is counted"]] as const;

export function App() {
  const { list: chanList, ready, known } = useChannels("kit");
  const [st, setSt] = useState<St | null>(null);
  const [dbs, setDbs] = useState<Record<string, KitDb>>({});
  // a load error belongs to the channel that failed: switching to a channel already in clears it from view,
  // and switching back to the failed one fetches it again (it is not in dbs)
  const [loadErr, setLoadErr] = useState<{ ch: string; msg: string } | null>(null);
  const [dropped, setDropped] = useState<{ ch: string; list: Dropped[] } | null>(null);
  const [linked, setLinked] = useState(0);
  // items a link from Blueprints asks to put in the kit (?add=): read once, applied when the channel's data is in
  const addIds = useRef<string[]>([]);
  const [added, setAdded] = useState<{ names: string[]; unknown: string[] } | null>(null);
  const [copied, setCopied] = useState(false);
  const resolvedOn = useRef("");
  const inited = useRef(false);

  // first state once the channel index is in (a missing index = LIVE only)
  const chanIds = chanList.map((c) => c.id).join(",");
  useEffect(() => {
    if (!ready || inited.current) return;
    inited.current = true;
    const init = initialState(location.search, loadSaved(), chanIds.split(","));
    addIds.current = readAdd(location.search);
    setLinked(init.linked);
    setSt(init.st);
  }, [ready, chanIds]);

  // the page channel's data, fetched once per channel
  const channel = st?.channel ?? "";
  const file = chanList.find((c) => c.id === channel)?.file ?? "";
  const have = !!dbs[channel];
  const err = loadErr && loadErr.ch === channel ? loadErr.msg : "";
  useEffect(() => {
    if (!channel || !file || have) return;
    const ctl = new AbortController();
    setLoadErr(null);
    fetch(`${import.meta.env.BASE_URL}${file}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${file}: HTTP ${r.status}`))))
      .then((d: KitData) => {
        if (!d || !Array.isArray(d.armor) || !Array.isArray(d.weapons) || !Array.isArray(d.profiles)) throw new Error(`${file} is not kit data`);
        setDbs((m) => ({ ...m, [channel]: decodeKitData(d) }));
      })
      .catch((e: Error) => { if (e.name !== "AbortError") setLoadErr({ ch: channel, msg: e.message || String(e) }); });
    return () => ctl.abort();
  }, [channel, file, have]);

  // the channel's rules from raw records (speed steps, crafted quality): optional, a missing file hides those parts.
  // null = looked for and not there; the name follows the kit file (kit-ptu.json -> kit-rules-ptu.json)
  const [rulesBy, setRulesBy] = useState<Record<string, KitRules | null>>({});
  const haveRules = channel in rulesBy;
  useEffect(() => {
    if (!channel || !file || haveRules) return;
    const ctl = new AbortController();
    const name = file.replace(/^kit/, "kit-rules");
    fetch(`${import.meta.env.BASE_URL}${name}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: KitRulesData | null) => setRulesBy((m) => ({ ...m, [channel]: d && Array.isArray(d.speed) ? decodeKitRules(d) : null })))
      .catch((e: Error) => { if (e.name !== "AbortError") setRulesBy((m) => ({ ...m, [channel]: null })); });
    return () => ctl.abort();
  }, [channel, file, haveRules]);

  // resolve the kit on the channel once its data is in: first load, a kit link, a channel switch
  useEffect(() => {
    if (!st || !have || resolvedOn.current === st.channel) return;
    resolvedOn.current = st.channel;
    const r = resolveKit(st.kit, st.channel, lookupOf(dbs[st.channel]));
    setDropped(r.dropped.length ? { ch: st.channel, list: r.dropped } : null);
    let kit = r.kit;
    if (addIds.current.length) {
      const a = addToKit(dbs[st.channel], kit, addIds.current);
      addIds.current = [];
      kit = a.kit;
      setAdded({ names: a.added, unknown: a.unknown });
    }
    setPicking(isEmptyKit(kit));
    setSt((s) => (s ? { ...s, kit } : s));
  }, [st?.channel, have]);

  // the Blueprints page's data for this channel (which blueprint makes a piece, its recipe, the contracts that
  // award it): fetched once the kit shows, optional. null = looked for and not there
  const { list: bpChans, ready: bpReady } = useChannels("blueprints");
  const bpFile = bpChans.find((c) => c.id === channel)?.file ?? "";
  const [bpBy, setBpBy] = useState<Record<string, KitBlueprints | null>>({});
  const haveBp = channel in bpBy;
  useEffect(() => {
    if (!channel || !have || !bpReady || haveBp) return;
    if (!bpFile) { setBpBy((m) => ({ ...m, [channel]: null })); return; }
    const ctl = new AbortController();
    fetch(`${import.meta.env.BASE_URL}${bpFile}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: unknown) => setBpBy((m) => ({ ...m, [channel]: isBlueprintsData(d) ? { ix: indexBlueprints(d), byItem: blueprintsByItem(d) } : null })))
      .catch((e: Error) => { if (e.name !== "AbortError") setBpBy((m) => ({ ...m, [channel]: null })); });
    return () => ctl.abort();
  }, [channel, have, bpReady, bpFile, haveBp]);

  // owned blueprints: the Blueprints page's list in this browser, kept in step with its other tabs
  const [owned, setOwned] = useState<Set<string>>(loadOwned);
  const setOwn = useCallback((id: string, on: boolean) => setOwned((s) => { const next = toggleOwned(s, id, on); saveOwned(next); return next; }), []);
  useEffect(() => {
    const on = (e: StorageEvent) => { if (e.key === null || e.key.startsWith("lab:blueprints:owned")) setOwned(loadOwned()); };
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  }, []);

  const resolved = !!st && have && resolvedOn.current === st.channel;
  // address bar and storage follow the page once the kit is resolved
  useEffect(() => { if (st && resolved) { setUrl(st); saveSoon(st); } }, [st, resolved]);

  const setKit = useCallback((k: KitV1) => setSt((s) => (s ? { ...s, kit: { ...k, ch: s.channel } } : s)), []);
  const dbsRef = useRef(dbs); dbsRef.current = dbs;
  const chRef = useRef(channel); chRef.current = channel;
  // a visit that starts with nothing worn: on a phone the pickers stand in the page until a whole kit is loaded, and the
  // results come in under them as pieces are picked
  const [picking, setPicking] = useState(false);
  const [loads, setLoads] = useState(0);
  const undo = useUndo();
  const loadKit = useCallback((k: KitV1) => {
    setPicking(false);
    setLoads((n) => n + 1);
    const ch = chRef.current, d = dbsRef.current[ch];
    if (!d) return;
    const r = resolveKit(k, ch, lookupOf(d));
    setDropped(r.dropped.length ? { ch, list: r.dropped } : null);
    setSt((s) => (s && s.channel === ch ? { ...s, kit: r.kit } : s));
  }, []);
  const wear = useCallback((id: string, slot: ArmorSlot, q: number | null) => {
    setPicking(false);
    setSt((s) => (s ? { ...s, kit: withCraft(withArmor(s.kit, slot, id), slot, q) } : s));
  }, []);
  const setSettings = useCallback((p: Partial<Settings>) => setSt((s) => (s ? { ...s, settings: { ...s.settings, ...p } } : s)), []);
  const setSaved = useCallback((saved: St["saved"]) => setSt((s) => (s ? { ...s, saved } : s)), []);
  const setChannel = useCallback((ch: string) => setSt((s) => (s && s.channel !== ch ? { ...s, channel: ch } : s)), []);

  const db = st ? dbs[st.channel] : undefined;
  const worn = useMemo(() => (db && st ? wornOf(db, st.kit) : {}), [db, st?.kit]);
  const guns = useMemo(() => (db && st ? gunsOf(db, st.kit) : {}), [db, st?.kit]);
  const rules = st ? rulesBy[st.channel] ?? null : null;
  const craft = useMemo(() => (db && st ? craftOf(db, rules, st.kit, st.settings.mix) : {}), [db, rules, st?.kit, st?.settings.mix]);
  const wornC = useMemo(() => wornCrafted(worn, craft), [worn, craft]);
  const prot = useMemo(() => protectionCrafted(worn, st?.settings.layer ?? "multiply", craft, st?.settings.mit), [worn, craft, st?.settings.layer, st?.settings.mit]);
  const env = useMemo(() => environment(wornC, st?.settings.temp), [wornC, st?.settings.temp]);
  const tiers = useMemo(() => (db ? massTiers(db) : []), [db]);
  const craftedMit = Object.values(craft).some((c) => (c.factors.armor_damagemitigation ?? 1) !== 1);
  const craftedEnv = Object.values(craft).some((c) => ["armor_temperaturemin", "armor_temperaturemax", "armor_radiationdissipation"].some((p) => (c.factors[p] ?? 1) !== 1));
  const mass = useMemo(() => massBreakdown(worn, guns, st?.kit.extra ?? 0), [worn, guns, st?.kit.extra]);

  const share = useCallback(async () => {
    if (!st) return;
    const url = shareUrl(st);
    try { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 1600); }
    catch { window.prompt("Copy this link", url); }
  }, [st]);

  const reset = () => {
    if (!st) { resetAll(); return; }
    const was = st;
    setSt(freshState(was.saved, chanIds.split(",")));
    setDropped(null); setAdded(null); setLinked(0); setPicking(true);
    // kits saved or deleted since the reset stay as they are now
    undo.offer("Kit and settings are cleared. Saved kits stay", () => { setPicking(false); setSt((s) => ({ ...was, saved: s?.saved ?? was.saved })); });
  };

  const ok = st && db && resolved;
  const empty = !st || isEmptyKit(st.kit);
  const chans = chanList;
  const version = st ? {
    value: st.channel, onChange: setChannel,
    hint: "Game data for the whole page. The kit stays: pieces the other version lacks are dropped and listed.",
    options: [...known, ...chans.filter((c) => !known.some((x) => x.id === c.id))].map((c) => {
      const h = chans.find((x) => x.id === c.id);
      return { id: c.id, label: h?.label ?? c.label, disabled: !h, title: h ? `${h.label} game data ${h.build ?? ""}` : `${c.label}: not baked yet` };
    }),
    note: <span title="game data build">{db?.build ?? chans.find((c) => c.id === st.channel)?.build ?? ""}{!db && !err ? " · loading…" : ""}</span>,
  } : undefined;
  const summary = ok ? (
    <span className="whitespace-nowrap">
      <span className="text-muted">mass</span> <span className="text-fg">{+mass.total.toFixed(2)}</span>
      {copied && <span className="sr-only">Link copied</span>}
    </span>
  ) : null;

  const nameOf = (d: Dropped) => {
    // the piece may exist on another channel already loaded: name it from there
    for (const x of Object.values(dbs)) { const n = x.armorById.get(d.id)?.name ?? x.weaponById.get(d.id)?.name; if (n) return n; }
    return d.id;
  };
  const banner = err ? <Alert tone="critical" title="Failed to load">{err}</Alert> : ok && (dropped || linked > 1 || added) ? (
    <div className="flex flex-col gap-2">
      {added && (
        <Alert tone={added.names.length ? "info" : "warning"} title={added.names.length ? `Put in the kit: ${added.names.join(", ")}` : "Nothing to put in the kit"}
          action={<button type="button" className="text-xs text-muted underline hover:text-fg" onClick={() => setAdded(null)}>Dismiss</button>}>
          {added.names.length > 0 && <>From a link on another page, on top of the kit this browser had open. </>}
          {added.unknown.length > 0 && <>Not a kit piece in this game version: <span className="font-mono text-xs">{added.unknown.join(", ")}</span>.</>}
        </Alert>
      )}
      {dropped && dropped.ch === st.channel && (
        <Alert tone="warning" title={`Not on ${chans.find((c) => c.id === st.channel)?.label ?? st.channel}: ${dropped.list.length} dropped from the kit`}
          action={<button type="button" className="text-xs text-muted underline hover:text-fg" onClick={() => setDropped(null)}>Dismiss</button>}>
          <ul className="m-0 list-none p-0">
            {dropped.list.map((d) => (
              <li key={`${d.slot}:${d.id}`}>{SLOT_LABEL[d.slot]}: {nameOf(d)} <span className="font-mono text-xs text-muted">{d.id}</span> ({d.why === "slot" ? "not a piece for this slot" : "not in this game version"})</li>
            ))}
          </ul>
        </Alert>
      )}
      {linked > 1 && (
        <Alert tone="info" title="This link carries 2 kits">Comparing two kits comes in a later version of this page; the first kit is shown.</Alert>
      )}
    </div>
  ) : undefined;

  return (
    <TooltipProvider>
      <AppBar
        page="kit" title="FPS kit" sections={empty ? undefined : SECTIONS} summary={summary} version={version}
        actions={<>
          <ActionButton icon={<Link2 aria-hidden className="h-3.5 w-3.5" />} label="Share link" hint="Copy a link that opens this page with the same kit, game version and model settings" onClick={share} disabled={!ok} confirm={copied ? "Link copied" : undefined} />
          <ActionButton icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} label="Reset all" hint="Clear the current kit and the settings (saved kits stay)" onClick={reset} />
        </>}
      />
      <UndoBar last={undo.last} onDone={undo.done} />
      {ok ? (
        <PageShell banner={banner} railTitle="Kit" railInPage={picking} shutKey={loads} rail={<KitCard db={db} rules={rules} st={st} setKit={setKit} loadKit={loadKit} setSaved={setSaved} />}>
          {empty ? (
            <Card title="Nothing worn yet">
              <p className="m-0 max-w-[65ch] text-sm text-muted">Pick armour and weapons to see what gets through, the temperatures the suit stands, the weight and how fast you run with it.</p>
              {/* in the page the pickers bring their own button */}
              <span className={picking ? "max-rail:hidden" : undefined}>
                <Button variant="primary" className="mt-3" onClick={() => loadKit(exampleKit(st.channel))}>Load example kit</Button>
              </span>
            </Card>
          ) : <>
          <ProtectionPanel prot={prot} worn={worn} layer={st.settings.layer} crafted={craftedMit ? MIT_LABEL[st.settings.mit] : undefined} />
          <EnvironmentPanel env={env} worn={wornC} temp={st.settings.temp} crafted={craftedEnv} />
          <WeightPanel mass={mass} db={db} rules={rules} tiers={tiers} worn={worn} guns={guns} load={st.settings.load} />
          <CraftedPanel db={db} rules={rules} kit={st.kit} worn={worn} guns={guns} craft={craft} mit={st.settings.mit} />
          <BlueprintsPanel bps={bpBy[st.channel] ?? null} loading={!(st.channel in bpBy)} worn={worn} guns={guns} channel={st.channel} kitBuild={db.build} owned={owned} setOwn={setOwn} />
          <TtkPanel />
          </>}
          <TiersPanel db={db} rules={rules} settings={st.settings} wornIds={Object.values(worn).map((p) => p.id).join(",")} onWear={wear} />
          <HowCounted settings={st.settings} setSettings={setSettings} />
        </PageShell>
      ) : (
        err ? <PageShell banner={banner}>{null}</PageShell> : <PageLoading rail>Loading game data…</PageLoading>
      )}
    </TooltipProvider>
  );
}
