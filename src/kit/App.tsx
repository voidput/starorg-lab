// FPS kit page (kit.html): pick an on-foot loadout slot by slot, see protection, weight and speed, the weapon as
// fitted and its time to kill. Spec: docs/plans/specs/fps-kit-lab.md (phases 1 to 3; crafted quality is phase 4).
// Data: public/kit(-ptu).json (datasets) and kit-rules(-ptu).json (raw records). Model: ../kitmodel.ts.
import { Link2, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useChannels } from "../shared/channels.ts";
import { cancelSave, loadJson, removeJson, saveJsonDebounced } from "../shared/persist.ts";
import { Alert } from "../ui/Alert.tsx";
import { ActionButton, AppBar, type AppBarProps } from "../ui/AppBar.tsx";
import { Card } from "../ui/Card.tsx";
import { PageShell } from "../ui/PageShell.tsx";
import { TooltipProvider } from "../ui/Tooltip.tsx";
import { indexData, massRows, totalMass, type Db, type KitData, type KitRules, type KitV1 } from "../kitmodel.ts";
import { KitCard } from "./KitCard.tsx";
import { Environment, HowCounted, Protection, TimeToKill, Weapons, Weight } from "./panels.tsx";
import { isEmptyKit, resolveKit } from "./schema.ts";
import { LS_KEY, parseState, savedKits, toQuery, toSaved, VIEW, type KitState, type Saved, type SavedKit } from "./state.ts";

const SECTIONS = [["s-prot", "Protection"], ["s-env", "Environment"], ["s-weight", "Weight"], ["s-guns", "Weapons"], ["s-ttk", "Time to kill"], ["s-gloss", "How it is counted"]] as const;

/** a stock example for an empty page: a heavy set, a rifle with spare magazines, a pistol, grenades and pens */
export function exampleKit(db: Db): KitV1 {
  const piece = (slot: "undersuit" | "helmet" | "core" | "arms" | "legs", profile: string) =>
    db.bySlot[slot].filter((p) => p.profile === profile).sort((a, b) => a.name.localeCompare(b.name))[0]?.id;
  const armor: KitV1["armor"] = {};
  for (const s of ["helmet", "core", "arms", "legs"] as const) { const id = piece(s, "HeavyArmor"); if (id) armor[s] = id; }
  const us = piece("undersuit", "UndersuitArmor"); if (us) armor.undersuit = us;
  const rifle = db.guns.get("behr_rifle_ballistic_01") ?? db.data.guns.find((g) => g.size === 2 && g.dmg);
  const pistol = db.guns.get("behr_pistol_ballistic_01") ?? db.data.guns.find((g) => g.size === 1 && g.sub === "Small" && g.dmg);
  const guns: KitV1["guns"] = {};
  if (rifle) guns.primary = { id: rifle.id };
  if (pistol) guns.sidearm = { id: pistol.id };
  const items: Record<string, number> = {};
  for (const [id, n] of [["behr_gren_frag_01", 2], ["crlf_consumable_healing_01", 2], ["crlf_consumable_oxygen_01", 1]] as const) if (db.rules?.items[id]) items[id] = n;
  return { v: 1, ch: db.data.channel, name: "Heavy rifleman", armor, guns, belt: { mags: { ...(rifle ? { primary: 4 } : {}), ...(pistol ? { sidearm: 2 } : {}) }, items } };
}

async function getJson<T>(file: string, signal: AbortSignal, optional = false): Promise<T | null> {
  const r = await fetch(`${import.meta.env.BASE_URL}${file}`, { signal });
  if (!r.ok) { if (optional) return null; throw new Error(`${file}: HTTP ${r.status}`); }
  return r.json() as Promise<T>;
}

export function App() {
  const { list: chans, ready, known } = useChannels("kit");
  const boot = useRef<Saved>(loadJson<Saved>(LS_KEY) as Saved);
  const [st, setSt] = useState<KitState>(() => parseState(location.search, boot.current));
  const [kits, setKits] = useState<SavedKit[]>(() => savedKits(boot.current));
  const set = useCallback((p: Partial<KitState>) => setSt((s) => ({ ...s, ...p })), []);
  const [db, setDb] = useState<Db | null>(null);
  const [err, setErr] = useState("");
  const [dropped, setDropped] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const cache = useRef(new Map<string, Db>());

  // a channel the index does not have (not baked, or a PTU that LIVE has passed): LIVE
  const chan = ready ? chans.find((c) => c.id === st.channel) : undefined;
  useEffect(() => { if (ready && !chan) set({ channel: chans.find((c) => c.id === "live")?.id ?? chans[0]?.id ?? "live" }); }, [ready, !!chan]);

  // load the channel's kit file and, when it is of the same build, its rules file (cached per file)
  const file = chan?.file ?? "";
  useEffect(() => {
    if (!file) return;
    const have = cache.current.get(file);
    if (have) { setDb(have); return; }
    const ctl = new AbortController();
    setErr("");
    getJson<KitData>(file, ctl.signal)
      .then(async (d) => {
        if (!d || !Array.isArray(d.armor) || !Array.isArray(d.guns) || !d.profiles) throw new Error(`${file}: not kit data`);
        const rules = d.rulesFile ? await getJson<KitRules>(d.rulesFile, ctl.signal, true).catch((e: Error) => { if (e.name === "AbortError") throw e; return null; }) : null;
        const x = indexData(d, rules && rules.health && rules.move ? rules : null);
        cache.current.set(file, x);
        setDb(x);
      })
      .catch((e: Error) => { if (e.name !== "AbortError") setErr(String(e.message ?? e)); });
    return () => ctl.abort();
  }, [file]);

  // the kit as this channel's data can hold it: ids it lacks are dropped once and listed
  const loaded = db && chan && db.data.channel === chan.id ? db : null;
  const kitKey = JSON.stringify(st.kit);
  useEffect(() => {
    if (!loaded) return;
    const r = resolveKit(loaded, st.kit);
    if (r.dropped.length) { setDropped(r.dropped); set({ kit: r.kit }); }
  }, [loaded, kitKey]);

  // URL and this browser follow the state
  const qs = toQuery(st);
  useEffect(() => { history.replaceState(null, "", `${location.pathname}${qs ? `?${qs}` : ""}${location.hash}`); }, [qs]);
  const kitsKey = JSON.stringify(kits);
  useEffect(() => { saveJsonDebounced(LS_KEY, toSaved(st, kits), 200); }, [qs, kitsKey]);

  const setKit = useCallback((kit: KitV1) => { setDropped([]); set({ kit }); }, [set]);
  const copyLink = () => {
    navigator.clipboard?.writeText(location.href).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1600); }).catch(() => window.prompt("Copy this link", location.href));
  };
  const reset = () => { cancelSave(LS_KEY); removeJson(LS_KEY); setKits([]); setDropped([]); setSt({ ...VIEW, channel: st.channel, kit: { v: 1, ch: st.channel } }); };

  const shown = db;
  const loading = !!chan && !!db && db.data.channel !== chan.id;
  const mass = useMemo(() => (shown ? totalMass(massRows(shown, st.kit, st.settings), st.settings) : 0), [shown, kitKey, st.settings]);
  const version: AppBarProps["version"] = {
    value: chan?.id ?? st.channel,
    onChange: (id) => { if (id !== st.channel) set({ channel: id }); },
    hint: "Game data for every picker and number. A kit keeps its ids across versions; what a version lacks is dropped and listed.",
    options: [...known, ...chans.filter((c) => !known.some((x) => x.id === c.id))].map((c) => {
      const have = chans.find((x) => x.id === c.id);
      return { id: c.id, label: have?.label ?? c.label, disabled: !have, title: have ? `${have.label} game data ${have.build ?? ""}` : `${c.label}: not baked yet` };
    }),
    note: <span title="game data build">{shown?.data.build ?? chan?.build ?? ""}{loading ? ` · loading ${chan?.label}…` : ""}</span>,
  };
  const summary = shown ? <span className="text-fg/85">{st.kit.name ? `${st.kit.name} · ` : ""}{isEmptyKit(st.kit) ? "empty kit" : `mass ${+mass.toFixed(1)}`}{copied && <span className="sr-only"> · link copied</span>}</span> : undefined;
  const appBar = (
    <AppBar page="kit" title="FPS kit" version={version} sections={shown ? SECTIONS : undefined} summary={summary}
      actions={<>
        <ActionButton icon={<Link2 aria-hidden className="h-3.5 w-3.5" />} label="Copy link" hint="Copy a link to this kit: armour, weapons, attachments, belt, plus the range, target and model settings" onClick={copyLink} confirm={copied ? "Link copied" : undefined} />
        <ActionButton icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} label="Reset all" hint="Empty the kit, forget saved kits and settings in this browser (keeps LIVE / PTU)" onClick={reset} />
      </>} />
  );

  if (!shown) {
    return (
      <TooltipProvider>
        {appBar}
        <PageShell banner={err ? <Alert tone="critical" title="Failed to load">{err}</Alert> : undefined}>
          {!err && <Card><p className="m-0 text-sm text-muted">Loading game data…</p></Card>}
        </PageShell>
      </TooltipProvider>
    );
  }

  const banner = (
    <div className="grid gap-2">
      {err && <Alert tone="critical" title="Failed to load">{err}</Alert>}
      {!shown.rules && <Alert tone="warning" title="Rules file not baked for this game version">Protection, environment and mass work. Time to kill, the speed ladder, attachments and magazines need kit-rules for build {shown.data.build}.</Alert>}
      {dropped.length > 0 && <Alert tone="warning" title={`${dropped.length} item${dropped.length > 1 ? "s" : ""} of this kit not available here`}>Dropped on {chan?.label ?? st.channel.toUpperCase()} {shown.data.build}: {dropped.join(" · ")}</Alert>}
      {isEmptyKit(st.kit) && <Alert tone="info" title="Empty kit">Pick pieces in the kit card, or start from the <button type="button" className="cursor-pointer text-accent-300 underline" onClick={() => setKit(exampleKit(shown))}>example kit</button> (heavy armour, P4-AR, pistol, grenades).</Alert>}
    </div>
  );
  return (
    <TooltipProvider>
      {appBar}
      <PageShell railTitle="Kit" banner={banner}
        rail={<KitCard db={shown} kit={st.kit} setKit={setKit} kits={kits} setKits={setKits} onExample={() => setKit(exampleKit(shown))} />}>
        <Protection db={shown} kit={st.kit} s={st.settings} />
        <Environment db={shown} kit={st.kit} />
        <Weight db={shown} kit={st.kit} s={st.settings} />
        <Weapons db={shown} st={st} set={set} />
        <TimeToKill db={shown} st={st} set={set} />
        <HowCounted s={st.settings} set={(settings) => set({ settings })} />
      </PageShell>
    </TooltipProvider>
  );
}
