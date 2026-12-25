// Fire targets page: data load per game version, settings state, top bar, rail and the sections.
import { RotateCcw } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { mainType, plan, type DmgType, type FireData, type FireShip, type Gun, type Part, type Priority } from "../firemodel.ts";
import { useChannels, type Channel } from "../shared/channels.ts";
import { Alert } from "../ui/Alert.tsx";
import { linkMiss, missText, type LinkMiss } from "../shared/linkMiss.ts";
import { Badge } from "../ui/Badge.tsx";
import { ActionButton, AppBar } from "../ui/AppBar.tsx";
import { Card, Note } from "../ui/Card.tsx";
import type { ComboOption } from "../ui/Combobox.tsx";
import { PageShell } from "../ui/PageShell.tsx";
import type { SortDir } from "../ui/sort.ts";
import { TooltipProvider } from "../ui/Tooltip.tsx";
import { CompareShips } from "./CompareShips.tsx";
import { Controls } from "./Controls.tsx";
import { Glossary } from "./Glossary.tsx";
import { KillOrder } from "./KillOrder.tsx";
import { DEFAULT_GUN, hitVec, PRIORITIES } from "./lib.ts";
import { PartsTable } from "./PartsTable.tsx";
import { loadSaved, readUrl, resetAll, saveSettings, setUrlShip, switchChannel, type Saved } from "./persist.ts";
import { Rules } from "./Rules.tsx";
import { Verdict } from "./Verdict.tsx";

const NAV = [["s-verdict", "Verdict"], ["s-plan", "Kill order"], ["s-parts", "Components"], ["s-rules", "How fire starts"], ["s-compare", "Compare"], ["s-gloss", "Glossary"]] as const;

/** everything the page remembers (the saved shape keeps the old string values) */
export interface FireSettings {
  ship: string; gun: string; dtype: DmgType; hit: number; goal: number; reroll: boolean; incMis: boolean;
  prio: Priority; penalty: number; fShip: string; fSize: string; sortKey: string; sortDir: SortDir;
}

const clampStep = (v: number, min: number, max: number, step: number) => Math.min(max, Math.max(min, Math.round((v - min) / step) * step + min));
const num = (s: string | undefined) => (s !== undefined && s !== "" && isFinite(+s) ? +s : undefined);

/** first state after a load: URL > saved > defaults (same order as the old page) */
function initial(D: FireData, saved: Saved): FireSettings {
  const q = readUrl();
  const byId = (id?: string | null) => (id ? D.ships.find((s) => s.id === id)?.id : undefined);
  const byName = (n?: string) => (n ? D.ships.find((s) => s.name === n)?.id : undefined);
  const gs = Array.isArray(D.guns) ? D.guns : [];
  const gun = saved.gun !== undefined && (saved.gun === "" || gs.some((g) => g.id === saved.gun)) ? saved.gun : (gs.some((g) => g.id === DEFAULT_GUN) ? DEFAULT_GUN : "");
  const g = gun ? gs.find((x) => x.id === gun) : undefined;
  const dtype: DmgType = g ? mainType(g.dmg) : saved.dtype === "energy" ? "energy" : "physical";
  const hit = num(saved.hit), goal = num(saved.goal), pen = num(saved.penalty);
  return {
    ship: byId(q.ship) ?? byId(saved.ship) ?? byName(saved.shipName) ?? byName("Aegis Idris-M") ?? D.ships[0].id,
    gun, dtype,
    hit: hit !== undefined ? clampStep(hit, 0, 20000, 50) : 0,
    goal: goal !== undefined ? clampStep(goal, 50, 99, 1) : 90,
    reroll: saved.reroll ?? false,
    incMis: saved.incMis ?? false,
    prio: saved.prio && (PRIORITIES as string[]).includes(saved.prio) ? saved.prio as Priority : "first",
    penalty: pen !== undefined ? clampStep(pen, 1, 20, 1) : 4,
    fShip: typeof saved.fShip === "string" ? saved.fShip : "",
    fSize: saved.fSize && ["2", "3", "4", "5", "6"].includes(saved.fSize) ? saved.fSize : "",
    sortKey: saved.sortKey || "dmg90",
    sortDir: saved.sortKey ? (saved.sortDir === -1 ? -1 : 1) : 1,
  };
}

const toSaved = (st: FireSettings, channel: string, shipName: string | undefined): Saved => ({
  gun: st.gun, channel, ship: st.ship, shipName, dtype: st.dtype, hit: String(st.hit), goal: String(st.goal),
  reroll: st.reroll, incMis: st.incMis, prio: st.prio, penalty: String(st.penalty), fShip: st.fShip, fSize: st.fSize,
  sortKey: st.sortKey, sortDir: st.sortDir,
});

export function App() {
  const { list: chans, ready } = useChannels("fire");
  const chan: Channel | undefined = useMemo(() => {
    if (!ready) return undefined;
    const want = readUrl().channel ?? loadSaved().channel ?? "live";
    return chans.find((c) => c.id === want) ?? chans.find((c) => c.id === "live") ?? chans[0];
  }, [chans, ready]);

  const [D, setD] = useState<FireData | null>(null);
  const [err, setErr] = useState("");
  const [st, setSt] = useState<FireSettings | null>(null);
  /** the link names a ship this data lacks (`id`: the ship shown instead) */
  const [miss, setMiss] = useState<LinkMiss & { id: string }>();
  const set = useCallback((p: Partial<FireSettings>) => setSt((s) => (s ? { ...s, ...p } : s)), []);

  // ---- load this game version's data ----
  const file = chan?.file ?? "";
  useEffect(() => {
    if (!file) return;
    const ctl = new AbortController();
    fetch(`${import.meta.env.BASE_URL}${file}`, { signal: ctl.signal })
      .then((r) => { if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`); return r.json(); })
      .then((d: FireData) => {
        if (!d || !Array.isArray(d.ships) || !d.ships.length || !d.rules) throw new Error("bad fire.json");
        for (const s of d.ships) if (!Array.isArray(s.parts)) s.parts = [];
        const first = initial(d, loadSaved()), asked = readUrl().ship;
        const lost = linkMiss(asked, d.ships.some((s) => s.id === asked), d.ships.find((s) => s.id === first.ship)?.name ?? first.ship);
        setMiss(lost && { ...lost, id: first.ship });
        setSt(first);
        setD(d);
      })
      .catch((e: Error) => { if (e.name !== "AbortError") setErr(String(e)); });
    return () => ctl.abort();
  }, [file]);

  const channel = chan?.id ?? "live";
  const ship: FireShip | undefined = D && st ? D.ships.find((s) => s.id === st.ship) ?? D.ships[0] : undefined;

  // ---- save (debounced, same key and shape as before) ----
  useEffect(() => {
    if (!st || !D) return;
    saveSettings(toSaved(st, channel, ship?.name));
  }, [st, D, channel, ship?.name]);

  const gun: Gun | undefined = D && st?.gun ? D.guns?.find((g) => g.id === st.gun) : undefined;
  const dtype: DmgType = st ? (gun ? mainType(gun.dmg) : st.dtype) : "physical";
  const vec = useMemo(() => (st ? hitVec(gun, st.hit, dtype) : null), [gun, st?.hit, dtype]); // eslint-disable-line react-hooks/exhaustive-deps

  const steps = useMemo(() => {
    if (!ship || !st) return [];
    return plan(ship, { type: dtype, reroll: st.reroll, include: st.incMis ? undefined : (p: Part) => p.slot !== "missiles" && p.slot !== "bombs", priority: st.prio, penalty: st.penalty || 4 });
  }, [ship, dtype, st?.reroll, st?.incMis, st?.prio, st?.penalty]); // eslint-disable-line react-hooks/exhaustive-deps

  const shipOptions = useMemo((): ComboOption[] => {
    if (!D) return [];
    const bySize = new Map<number, FireShip[]>();
    for (const s of D.ships) { const z = s.size ?? 0; if (!bySize.has(z)) bySize.set(z, []); bySize.get(z)!.push(s); }
    return [...bySize.keys()].sort((a, b) => b - a).flatMap((z) => bySize.get(z)!.map((s) => ({ value: s.id, label: s.name, group: `Size ${z || "?"}` })));
  }, [D]);
  const gunOptions = useMemo((): ComboOption[] => {
    const gs = D && Array.isArray(D.guns) ? D.guns : [];
    const by = new Map<number, Gun[]>();
    for (const g of gs) { if (!by.has(g.size)) by.set(g.size, []); by.get(g.size)!.push(g); }
    return [{ value: "", label: "Manual (type + per hit)" },
      ...[...by.keys()].sort((a, b) => a - b).flatMap((z) => by.get(z)!.map((g) => ({ value: g.id, label: `${g.name} (S${g.size}${g.mfr ? ` ${g.mfr}` : ""})`, group: `Size ${z}` })))];
  }, [D]);

  const onShip = useCallback((id: string) => { set({ ship: id }); setUrlShip(id); }, [set]);
  const onPick = useCallback((id: string) => { onShip(id); window.scrollTo({ top: 0, behavior: "smooth" }); }, [onShip]);
  const onGun = useCallback((id: string) => {
    const g = id ? D?.guns?.find((x) => x.id === id) : undefined;
    set(g ? { gun: id, dtype: mainType(g.dmg) } : { gun: id });
  }, [D, set]);
  const onFilter = useCallback((p: { fShip?: string; fSize?: string }) => set(p), [set]);
  const onSort = useCallback((sortKey: string, sortDir: SortDir) => set({ sortKey, sortDir }), [set]);

  // the compare matrix plans every ship: let it trail the sliders
  const cmp = useDeferredValue(useMemo(() => (st ? { t: dtype, goal: st.goal / 100, reroll: st.reroll, prio: st.prio, penalty: st.penalty || 4 } : null), [dtype, st?.goal, st?.reroll, st?.prio, st?.penalty])); // eslint-disable-line react-hooks/exhaustive-deps

  const goal = st ? st.goal / 100 : 0.9;
  const last = steps[steps.length - 1];
  const version = {
    options: chans.map((c) => ({ id: c.id, label: c.label, title: `${c.label} game data ${c.build ?? ""}` })),
    value: channel,
    onChange: (id: string) => { if (id !== channel) switchChannel(id, st && D ? toSaved(st, id, ship?.name) : {}); },
    note: D?.build,
  };

  return (
    <TooltipProvider>
      <AppBar
        page="fire"
        title="Fire targets"
        version={version}
        sections={NAV}
        summary={ship && (
          <span className="flex flex-wrap gap-x-3">
            <span>{ship.name}</span>
            <span>sources <b className="font-medium text-accent-300">{steps.length}</b></span>
            <span>kill all → <b className="font-medium text-warning-ink">{(last?.expected ?? 0).toFixed(1)}</b> fires</span>
          </span>
        )}
        actions={<ActionButton icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} label="Reset all" hint="Clear saved settings" onClick={() => resetAll(channel)} />}
      />
      <PageShell
        banner={err ? <Alert tone="critical" title="Couldn't load game data">Failed to load: {err}</Alert>
          : miss && miss.id === st?.ship ? <Alert tone="warning" title="Ship not found">{missText(miss, chan?.label ?? "LIVE")}</Alert> : undefined}
        rail={D && st && ship ? (
          <Controls
            D={D} s={ship} st={st} set={set} onShip={onShip} onGun={onGun} gun={gun} dtype={dtype} vec={vec}
            shipOptions={shipOptions} gunOptions={gunOptions}
            buildLine={`${chan?.label ?? "LIVE"} game data ${D.build} · ${D.ships.length} ships`}
          />
        ) : <Note>{err ? "No game data." : "Loading game data…"}</Note>}
      >
        {D && st && ship && cmp ? (
          <>
            <Card id="s-verdict" title="Verdict">
              <Verdict D={D} s={ship} steps={steps} goal={goal} t={dtype} incMis={st.incMis} gun={gun} vec={vec} />
            </Card>
            <Card id="s-plan" title="Kill order" description="most fire per damage first">
              <KillOrder s={ship} steps={steps} goal={goal} t={dtype} vec={vec} />
            </Card>
            <Card id="s-parts" title="Components on this ship">
              <PartsTable D={D} s={ship} t={dtype} prio={st.prio} penalty={st.penalty || 4} gun={gun} vec={vec} />
              <Note>Kill cost = damage of your type to take one from full health to Destroyed (below 1 %), after the component's own damage multiplier. It does not include getting through shields and armor first.</Note>
              <Note>
                <Badge variant="warning" className="mr-1">hypothesis</Badge>
                In a fire = seconds until the part reaches its misfire / overheat temperature if the room around it burns (standardConvectionTemperature, starting from the part's minCoolingTemperature, else 293 K, same cooling-equalization law the records give each part). Yellow = that misfire can be a fire: a fire next to a radar, shield or QD can start more fires.
              </Note>
            </Card>
            <Card id="s-rules" title="How fire starts" description="global fire rules">
              <Rules D={D} />
            </Card>
            <Card id="s-compare" title="Compare ships">
              <CompareShips
                D={D} t={cmp.t} goal={cmp.goal} reroll={cmp.reroll} prio={cmp.prio} penalty={cmp.penalty}
                fShip={st.fShip} fSize={st.fSize} sortKey={st.sortKey} sortDir={st.sortDir} selected={ship.id}
                onFilter={onFilter} onSort={onSort} onPick={onPick}
              />
              <Note>Components only (no missiles); rack missiles (100 % each, when hittable) in their own column. Click a ship to select it · click a header to sort · uses your damage type and goal.</Note>
            </Card>
            <Card id="s-gloss" title="Glossary">
              <Glossary D={D} />
            </Card>
          </>
        ) : !err && <Card><Note className="mt-0">Loading game data…</Note></Card>}
      </PageShell>
    </TooltipProvider>
  );
}
