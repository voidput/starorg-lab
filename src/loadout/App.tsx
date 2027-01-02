// Loadout workbench (loadout.html): a ship's parts, which you can swap, its power pips, and the stats they add up to, for
// LIVE and PTU, with a link that reproduces the build. The build lives in src/build/ (shared with TTK and the pages to come); this
// page loads loadout*.json for ships, slots and items and ttk*.json for guns and missiles of the same game build.
import { Link2, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { encode, stockBuild } from "../build/codec.ts";
import { shipOf, type ChannelData } from "../build/resolve.ts";
import { fitPips, PRESETS, presetPips, type Preset } from "../build/pips.ts";
import type { BuildV1, LoadoutData, PowerCat, Slot } from "../build/schema.ts";
import { MODEL, noticed, radarSens, type RadarSize } from "../build/stats.ts";
import { useChannels } from "../shared/channels.ts";
import { shipPage } from "../shared/shipPage.ts";
import type { TtkData } from "../ttkmodel.ts";
import { Alert } from "../ui/Alert.tsx";
import { ActionButton, AppBar } from "../ui/AppBar.tsx";
import { Card } from "../ui/Card.tsx";
import { MyShipsButton } from "../ui/MyShips.tsx";
import { mineFirst, useMyIds } from "../shared/myShips.ts";
import { Combobox } from "../ui/Combobox.tsx";
import { DefList } from "../ui/DefList.tsx";
import { TooltipProvider } from "../ui/Tooltip.tsx";
import { Hardpoints } from "./Hardpoints.tsx";
import { itemName, shipOptions, statsOf, withItem } from "./lib.ts";
import { DEFAULT_SHIP, initialBuild, loadSaved, resetAll, saveSoon, setUrl, shareUrl } from "./persist.ts";
import { PipPlanner } from "./Pips.tsx";
import { StatSections } from "./Stats.tsx";

const SECTIONS = [["s-slots", "Hardpoints"], ["s-pips", "Pips"], ["s-off", "Offence"], ["s-def", "Defence"], ["s-power", "Power"], ["s-sig", "Signature"], ["s-flight", "Flight"], ["s-qt", "Quantum"], ["s-gloss", "How it's counted"]] as const;

interface Loaded { ch: string; L: LoadoutData; T?: TtkData }

export function App() {
  const { list: chans, ready } = useChannels("loadout");
  const { list: ttkChans, ready: ttkReady } = useChannels("ttk");
  const [build, setBuild] = useState<BuildV1>(() => initialBuild(location.search).build);
  const [dist, setDist] = useState(() => loadSaved().dist ?? 40);
  const [radar, setRadar] = useState<RadarSize>(2);
  const [data, setData] = useState<Loaded | null>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);

  // the channel the build asks for when it is baked, else LIVE
  const chan = chans.find((c) => c.id === build.ch) ?? chans.find((c) => c.id === "live") ?? chans[0];
  const chId = chan?.id ?? "", lFile = chan?.file ?? "", tFile = ttkChans.find((c) => c.id === chId)?.file ?? "";
  useEffect(() => {
    if (!ready || !ttkReady || !lFile) return;
    const ctl = new AbortController();
    const get = async <T,>(file: string): Promise<T | null> => {
      if (!file) return null;
      const r = await fetch(`${import.meta.env.BASE_URL}${file}`, { signal: ctl.signal });
      return r.ok ? (await r.json()) as T : null;
    };
    setErr("");
    Promise.all([get<LoadoutData>(lFile), get<TtkData>(tFile).catch((e) => { if ((e as Error).name === "AbortError") throw e; return null; })])
      .then(([L, T]) => {
        if (!L || !Array.isArray(L.ships) || !L.items) { setErr(`No loadout data in ${lFile}`); return; }
        const t = T && Array.isArray(T.guns) && Array.isArray(T.missiles) && Array.isArray(T.ships) && T.build === L.build ? T : undefined;
        setData({ ch: chId, L, T: t });
      })
      .catch((e) => { if ((e as Error).name !== "AbortError") setErr(String(e)); });
    return () => ctl.abort();
  }, [ready, ttkReady, chId, lFile, tFile]);

  // a build on a channel that is not baked moves to LIVE (or the first one baked)
  useEffect(() => { if (ready && chId && build.ch !== chId) setBuild((b) => ({ ...b, ch: chId })); }, [ready, chId, build.ch]);

  const key = encode(build);
  useEffect(() => { setUrl(build); saveSoon({ build, dist }); }, [key, dist]);

  const cd: ChannelData | null = data && data.ch === build.ch ? { L: data.L, T: data.T } : null;
  const ship = cd ? shipOf(cd.L, build.ship) : undefined;
  const stats = useMemo(() => (cd ? statsOf(cd, build) : null), [data, key]);
  // the ship as it comes, on the Balanced preset: what every change is measured against
  const stock = useMemo(() => (cd && ship ? statsOf(cd, stockBuild(build.ch, ship.id)) : null), [data, build.ship]);
  const myIds = useMyIds(data?.L.ships);
  const options = useMemo(() => (data ? mineFirst(shipOptions(data.L.ships), myIds) : []), [data, myIds]);

  const setShip = useCallback((id: string) => setBuild((b) => stockBuild(b.ch, id)), []);
  const put = useCallback((slots: Slot[], item: string | null) => setBuild((b) => withItem(b, slots, item)), []);
  const pickPreset = useCallback((p: Preset) => setBuild(({ power: _p, pips: _q, ...b }) => (p.id === PRESETS[0].id ? b : { ...b, pips: p.id })), []);
  const setPips = (c: PowerCat, n: number) => {
    if (!stats) return;
    const { groups, supply, pips } = stats.al;
    setBuild((b) => ({ ...b, power: fitPips(groups, supply, { ...pips, [c]: n }, c) }));
  };
  // the preset the pips match, also when they were set by hand
  const preset = useMemo(() => {
    if (!stats) return null;
    const { groups, supply, pips } = stats.al;
    const same = (p: Preset) => { const q = presetPips(groups, supply, p); return groups.every((g) => q[g.cat] === pips[g.cat]); };
    const own = PRESETS.find((p) => p.id === (build.pips ?? PRESETS[0].id));
    return own && same(own) ? own.id : PRESETS.find(same)?.id ?? null;
  }, [stats]);
  const sens = useMemo(() => (cd ? radarSens(cd, radar) : null), [data, radar]);
  const setChannel = useCallback((ch: string) => setBuild((b) => ({ ...b, ch })), []);
  const share = useCallback(async () => {
    const url = shareUrl(build);
    try { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 1600); }
    catch { window.prompt("Copy this link", url); }
  }, [key]);

  const baked = Array.isArray(chans) ? chans : [];
  const loading = !cd && !err;
  const summary = stats && cd ? (
    <span className="whitespace-nowrap">
      {stats.r.ship.name} · <span className="text-fg">{Math.round(stats.off.burst)} DPS</span> · <span className="text-fg">{Math.round(stats.def.shield)} shield</span>
      {copied && <span className="sr-only">Link copied</span>}
    </span>
  ) : null;

  return (
    <TooltipProvider>
      <AppBar
        page="loadout" title="Loadout" sections={SECTIONS} summary={summary}
        version={baked.length ? {
          value: data?.ch ?? build.ch, onChange: setChannel,
          hint: "Game data the ship and its items are read from. The build keeps its ship and items by id; an item this version lacks falls back to stock and is listed.",
          options: baked.map((c) => ({ id: c.id, label: c.label, title: `${c.label} game data ${c.build ?? ""}` })),
          note: data ? <span>{data.L.build}</span> : <span>loading…</span>,
        } : undefined}
        actions={<>
          <MyShipsButton on="On this page your ships come first in the ship picker." />
          <ActionButton icon={<Link2 aria-hidden className="h-3.5 w-3.5" />} label="Copy link" hint="Copy a link that opens this page on the same ship, build and game version" onClick={share} disabled={!stats} confirm={copied ? "Link copied" : undefined} />
          <ActionButton icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} label="Reset all" hint="Forget the saved build and open a stock Gladius" onClick={resetAll} />
        </>}
      />
      <main className="mx-auto grid max-w-[1680px] gap-4 px-4 py-4">
        {err && <Alert tone="critical" title="Failed to load">{err}</Alert>}
        {loading && <Card><p className="m-0 text-sm text-muted">Loading game data…</p></Card>}
        {cd && (
          <Card className="flex flex-wrap items-end gap-x-4 gap-y-2">
            <div className="min-w-[16rem] flex-1">
              <label htmlFor="ship" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted">Ship</label>
              <Combobox id="ship" aria-label="Ship" options={options} value={ship ? build.ship : ""} onValueChange={setShip} placeholder="Pick a ship" />
            </div>
            {ship && <p className="m-0 text-sm text-muted">{[ship.role, ship.career, ship.crew ? `crew ${ship.crew}` : null, ship.size ? `size ${ship.size}` : null].filter(Boolean).join(" · ")} · <a href={shipPage(ship.id, build.ch)} className="text-accent-300 hover:underline">Ship page</a></p>}
          </Card>
        )}
        {cd && !ship && (
          <Alert tone="warning" title="Ship not in this game data">
            {build.ship} is not a ship in {cd.L.build}. Pick one above{shipOf(cd.L, DEFAULT_SHIP) ? <> or <button type="button" className="text-accent-300 underline" onClick={() => setShip(DEFAULT_SHIP)}>open the Gladius</button></> : null}.
          </Alert>
        )}
        {cd && !cd.T && <Alert tone="warning" title="Gun and missile data missing">The Time to kill data for this game version did not load or is from another build, so gun and missile numbers are left out.</Alert>}
        {cd && stats && (stats.r.dropped.length > 0 || stats.r.rejected.length > 0) && (
          <Alert tone="warning" title="Parts of this build were not applied">
            <ul className="m-0 pl-4">
              {stats.r.dropped.map((d) => <li key={`d${d.key}`}>{d.item} is not in this game data: {d.key} keeps its stock item.</li>)}
              {stats.r.rejected.map((d) => <li key={`r${d.key}`}>{d.key}: {d.item === null ? "emptying" : itemName(cd, stats.r.rows.find((x) => x.key === d.key)?.cat ?? "pp", d.item)} ignored ({d.why}).</li>)}
            </ul>
          </Alert>
        )}
        {cd && stats && (
          <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
            <div className="flex min-w-0 flex-col gap-4">
              <Hardpoints cd={cd} r={stats.r} put={put} />
            </div>
            <div className="flex min-w-0 flex-col gap-4">
              <PipPlanner s={stats} preset={preset} set={setPips} pick={pickPreset} />
              {sens && <StatSections s={stats} stock={stock} dist={dist} setDist={setDist} radar={radar} setRadar={setRadar}
                seen={noticed(stats.sig, sens)} seenStock={stock ? noticed(stock.sig, sens) : null} />}
            </div>
          </div>
        )}
        {cd && stats && (
          <Card id="s-gloss" title="How it's counted">
            <DefList items={[
              { term: "Ships, slots, items", tag: "data", children: <>Stock loadouts, item stats, flight speeds and cross sections are copied from the game data ({cd.L.build}); guns and missiles from the Time to kill data of the same build.</> },
              { term: "Slots", tag: "hypothesis", tagLabel: "model", children: <>One slot per item port. Guns are numbered per vehicle hardpoint and missiles per rack in loadout order, until the game data publishes one path per port. Slots without port flags, or whose flags carry no editable / uneditable mark, are treated as locked (unknown).</> },
              { term: "Fit rule", tag: "hypothesis", tagLabel: "model", children: <>{MODEL.fit}{cd.L.portsBuild && <> Slot limits were last read from {cd.L.portsBuild}.</>}</> },
              { term: "Power pips", tag: "hypothesis", tagLabel: "model", children: MODEL.pips },
              { term: "EM and IR by pips", tag: "hypothesis", tagLabel: "estimate", children: MODEL.emission },
              { term: "Noticed at", tag: "hypothesis", tagLabel: "estimate", children: MODEL.noticed },
              { term: "Power bands", tag: "hypothesis", children: MODEL.bands },
              { term: "DPS", tag: "hypothesis", tagLabel: "model", children: MODEL.dps },
              { term: "Shields", tag: "hypothesis", tagLabel: "model", children: MODEL.sumShields },
              { term: "Signature", tag: "hypothesis", children: MODEL.signature },
              { term: "Quantum", tag: "hypothesis", tagLabel: "model", children: MODEL.quantum },
              { term: "Flight", tag: "data", children: "SCM, NAV and boost speeds, rotation rates and the boost tank are copied. Boost multipliers and times to full speed come from the dataset's new flight-model blocks, which the game does not switch on: listed under a 'not confirmed live' tag." },
            ]} />
          </Card>
        )}
      </main>
    </TooltipProvider>
  );
}
