// RRR calculator (rrr.html): pick a carrier and a fleet, set how beaten up, dry and empty the ships come in, and
// read what the hold has to carry per supply line and how many full services it covers.
// Data: public/rrr(-ptu).json (scripts/build_rrr.py). Supply lines, the plan and the URL: ./model.ts.
import { ClipboardList, Link2, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { k } from "../shared/format.ts";
import { useChannels } from "../shared/channels.ts";
import { loadJson, saveJsonDebounced } from "../shared/persist.ts";
import { shipPage } from "../shared/shipPage.ts";
import { Alert } from "../ui/Alert.tsx";
import { ActionButton, AppBar, type AppBarProps } from "../ui/AppBar.tsx";
import { Button } from "../ui/Button.tsx";
import { Card, Note } from "../ui/Card.tsx";
import { Checkbox } from "../ui/Checkbox.tsx";
import { Combobox } from "../ui/Combobox.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { NumberField } from "../ui/NumberField.tsx";
import { MyShipsButton } from "../ui/MyShips.tsx";
import { mineFirst, useMyIds } from "../shared/myShips.ts";
import { PageShell } from "../ui/PageShell.tsx";
import { SectionHeading } from "../ui/SectionHeading.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { SliderRow } from "../ui/Slider.tsx";
import { StatKPITile } from "../ui/StatKPITile.tsx";
import { Tag } from "../ui/Tag.tsx";
import { TooltipProvider } from "../ui/Tooltip.tsx";
import {
  BOX_CAPS, boxText, CRATE_MISSILES, DEFAULT, FIT_SHARE, fitsIn, fleetOf, isFighter, linesFor, lineBoxes, loadOf, MAX_LOAD, ownPlan, serviceable, LS_KEY, MAX_COUNT, MAX_FLEET, MAX_MIS, MAX_SERVICES, MISSILE_SIZES, parseState, plan, scu, toQuery, yields,
  type Load, type LoadKey, type RmcUnit, type RrrData, type RrrState, type Saved,
} from "./model.ts";

const Model = () => <Tag tone="warning" dashed className="ml-1 px-1" title="model choice, not measured in game">model</Tag>;
const th = "px-2 py-1.5 text-left text-xs font-medium text-muted";
const td = "px-2 py-1.5 font-mono text-[13px] tabular-nums whitespace-nowrap";

export function App() {
  const { list: chans, ready, known } = useChannels("rrr");
  const [st, setSt] = useState<RrrState>(() => parseState(location.search, loadJson<Saved>(LS_KEY)));
  const set = useCallback((p: Partial<RrrState>) => setSt((s) => ({ ...s, ...p })), []);
  const [data, setData] = useState<RrrData | null>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const cache = useRef(new Map<string, RrrData>());

  const chan = ready ? chans.find((c) => c.id === st.channel) : undefined;
  const hasChan = !!chan;
  useEffect(() => { if (ready && !hasChan) set({ channel: chans.find((c) => c.id === "live")?.id ?? chans[0]?.id ?? "live" }); }, [ready, hasChan]);

  const file = chan?.file ?? "";
  useEffect(() => {
    if (!file) return;
    const have = cache.current.get(file);
    if (have) { setData(have); return; }
    const ctl = new AbortController();
    setErr("");
    fetch(`${import.meta.env.BASE_URL}${file}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${file}: HTTP ${r.status}`))))
      .then((j: RrrData) => {
        if (!j || !Array.isArray(j.ships) || !Array.isArray(j.carriers) || !j.carriers.length || !j.rules) throw new Error(`${file}: not RRR data`);
        cache.current.set(file, j);
        setData(j);
      })
      .catch((e: Error) => { if (e.name !== "AbortError") setErr(String(e.message ?? e)); });
    return () => ctl.abort();
  }, [file]);

  const qs = toQuery(st);
  useEffect(() => { history.replaceState(null, "", `${location.pathname}${qs ? `?${qs}` : ""}${location.hash}`); }, [qs]);
  const fleetKey = st.fleet.map((f) => f.join(":")).join(",");
  const loadKey = JSON.stringify(st.load);
  useEffect(() => { saveJsonDebounced(LS_KEY, { carrier: st.carrier, fleet: st.fleet, load: st.load } satisfies Saved, 150); }, [st.carrier, fleetKey, loadKey]);

  const carriers = Array.isArray(data?.carriers) ? data.carriers : [];
  const carrier = carriers.find((c) => c.id === st.carrier) ?? [...carriers].sort((a, b) => b.cargo - a.cargo)[0];
  const capacity = st.cap ?? carrier?.cargo ?? 0;
  const ships = data ? fleetOf(data, st.fleet) : [];
  const p = useMemo(() => (data ? plan(data, st.fleet, st, capacity) : null), [data, fleetKey, st.dmg, st.fuel, st.ord, st.services, st.unit, st.mis, capacity]);
  const o = useMemo(() => (data ? ownPlan(data, st.fleet, st, st.load, capacity) : null), [data, fleetKey, st.dmg, st.fuel, st.ord, st.unit, st.mis, loadKey, capacity]);
  const [listCopied, setListCopied] = useState(false);
  const perShip = useMemo(() => new Map(data ? ships.map(({ s }) => [s.id, linesFor(data, [[s.id, 1]], st).reduce((a, l) => a + l.scu, 0)]) : []), [data, fleetKey, st.dmg, st.fuel, st.ord, st.unit]);
  const carrierShip = useMemo(() => (Array.isArray(data?.ships) ? data.ships : []).find((s) => s.id === carrier?.id), [data, carrier?.id]);
  const offered = useMemo(() => (Array.isArray(data?.ships) ? data.ships : []).filter((s) => st.all || serviceable(s, carrierShip)), [data, carrierShip, st.all]);
  const myIds = useMyIds(data?.ships);
  const shipOpts = useMemo(() => mineFirst(offered.filter((s) => !st.fleet.some(([id]) => id === s.id))
    .map((s) => ({ value: s.id, label: s.name, group: s.role || "Other" })).sort((a, b) => a.group.localeCompare(b.group) || a.label.localeCompare(b.label)), myIds), [offered, fleetKey, myIds]);
  const carrierOpts = useMemo(() => mineFirst([...carriers].sort((a, b) => b.cargo - a.cargo).map((c) => ({ value: c.id, label: `${c.name} · ${scu(c.cargo)} SCU` })), myIds), [data, myIds]);

  const setCount = (id: string, n: number | null) => set({ fleet: st.fleet.map(([x, c]) => [x, x === id ? Math.min(MAX_COUNT, Math.max(1, Math.round(n ?? 1))) : c] as [string, number]) });
  const copyLink = () => {
    navigator.clipboard?.writeText(location.href).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1600); }).catch(() => window.prompt("Copy this link", location.href));
  };

  const loading = !!chan && !!data && data.channel !== chan.id;
  const version: AppBarProps["version"] = {
    value: chan?.id ?? st.channel,
    onChange: (id) => { if (id !== st.channel) set({ channel: id }); },
    hint: "Game data for carriers, ships and conversion rates.",
    options: [...known, ...chans.filter((c) => !known.some((x) => x.id === c.id))].map((c) => {
      const have = chans.find((x) => x.id === c.id);
      return { id: c.id, label: have?.label ?? c.label, disabled: !have, title: have ? `${have.label} game data ${have.build ?? ""}` : `${c.label}: not baked yet` };
    }),
    note: <span title="game data build">{data?.build ?? chan?.build ?? ""}{loading ? ` · loading ${chan?.label}…` : ""}</span>,
  };
  const over = st.own ? !!o && o.free < 0 : !!p && p.free < 0;
  const shown = st.own ? o : p;
  const summary = shown && (st.own ? shown.total > 0 : ships.length) ? <span className={over ? "text-critical-ink" : "text-fg/85"}>{scu(shown.total)} of {scu(shown.capacity)} SCU{copied && <span className="sr-only"> · link copied</span>}</span> : undefined;
  const appBar = (
    <AppBar page="rrr" title="RRR calculator" version={version} summary={summary}
      actions={<>
        <MyShipsButton on="On this page your ships come first in the carrier and fleet pickers." />
        <ActionButton icon={<Link2 aria-hidden className="h-3.5 w-3.5" />} label="Copy link" hint="Copy a link to this carrier, fleet and settings" onClick={copyLink} confirm={copied ? "Link copied" : undefined} />
        <ActionButton icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} label="Reset" hint="Empty fleet, default carrier and settings (keeps LIVE / PTU)" onClick={() => setSt({ ...DEFAULT, channel: st.channel })} />
      </>} />
  );
  const banner = err ? <Alert tone="critical" title="Failed to load">{err}</Alert> : undefined;

  if (!data || !carrier || !p || !o) {
    return (
      <TooltipProvider>
        {appBar}
        <PageShell banner={banner}>{!err && <Card><p className="m-0 text-sm text-muted">Loading game data…</p></Card>}</PageShell>
      </TooltipProvider>
    );
  }

  const pcts = (v: number) => `${v} %`;
  const setLoad = (key: LoadKey, v: number | null) => { const load: Load = { ...st.load }; if (v && v > 0) load[key] = Math.min(MAX_LOAD, Math.round(v * 100) / 100); else delete load[key]; set({ load }); };
  const firstLine = o.lines.find((l) => l.key === o.first);
  const listText = `Put on your ${carrier.name}:\n${o.lines.filter((l) => l.scu > 0).map((l) => `- ${l.label}: ${l.unit === "missiles" ? `${l.qty} (${scu(l.scu)} SCU)` : `${scu(l.scu)} SCU${l.unit === "rounds" && l.qty > 0 ? ` (${k(l.qty)} rounds)` : ""}`}${lineBoxes(l, st.box).length ? `, boxes ${boxText(lineBoxes(l, st.box))}` : l.unit === "missiles" ? ", loose" : ""}`).join("\n")}\nTotal ${scu(o.total)} of ${scu(o.capacity)} SCU${ships.length && isFinite(o.covers) ? `, covers ${o.covers} service${o.covers === 1 ? "" : "s"} of ${ships.map(({ s, n }) => `${n} ${s.name}`).join(", ")}` : ""}`;
  const copyList = () => { navigator.clipboard?.writeText(listText).then(() => { setListCopied(true); window.setTimeout(() => setListCopied(false), 1600); }).catch(() => window.prompt("Copy this list", listText)); };
  const lasts = (v: number | null) => (v == null ? "—" : `${v >= 100 ? Math.round(v) : v.toFixed(1)} ×`);
  const rail = (
    <div className="flex flex-col gap-4">
      <div>
        <SectionHeading>Carrier</SectionHeading>
        <Combobox aria-label="Carrier" options={carrierOpts} value={carrier.id} onValueChange={(id) => id && set({ carrier: id, cap: null })} />
        <p className="m-0 mt-1.5 text-xs text-muted">
          Ships with a repair, rearm and refuel service in the game files. {carrier.landed ? "Customers must be landed on it" : "Customers need not land"}{carrier.hostile ? "" : ", and no hostiles nearby"}.
        </p>
        <div className="mt-2 flex items-center gap-2">
          <label htmlFor="rrr-cap" className="text-sm">Hold</label>
          <NumberField id="rrr-cap" size="sm" min={1} max={1e6} placeholder={String(carrier.cargo)} value={st.cap} onValueChange={(v) => set({ cap: v && v > 0 ? v : null })} className="w-28" />
          <span className="text-xs text-muted">SCU{st.cap == null ? " (cargo grid, game data)" : ` · game data ${scu(carrier.cargo)}`}</span>
        </div>
      </div>
      <div>
        <SectionHeading>Ships come in with</SectionHeading>
        <SliderRow label="Hull damage" help="Share of every ship's hull health that is missing." value={Math.round(st.dmg * 100)} min={0} max={100} step={5} fmt={pcts} onChange={(v) => set({ dmg: v / 100 })} base={50} onReset={() => set({ dmg: DEFAULT.dmg })} />
        <SliderRow label="Fuel burned" help="Share of the hydrogen and quantum tanks that is empty." value={Math.round(st.fuel * 100)} min={0} max={100} step={5} fmt={pcts} onChange={(v) => set({ fuel: v / 100 })} base={100} onReset={() => set({ fuel: DEFAULT.fuel })} />
        <SliderRow label="Ordnance spent" help="Share of decoys, noise and ballistic ammo that is gone." value={Math.round(st.ord * 100)} min={0} max={100} step={5} fmt={pcts} onChange={(v) => set({ ord: v / 100 })} base={100} onReset={() => set({ ord: DEFAULT.ord })} />
        <div className={`mt-2 flex items-center gap-2 ${st.own ? "hidden" : ""}`}>
          <label htmlFor="rrr-n" className="text-sm">Services per ship</label>
          <NumberField id="rrr-n" size="sm" steppers min={1} max={MAX_SERVICES} value={st.services} onValueChange={(v) => set({ services: Math.min(MAX_SERVICES, Math.max(1, Math.round(v ?? 1))) })} className="w-24" />
        </div>
        <div className="mt-2 flex items-center gap-2">
          <label htmlFor="rrr-mis" className="text-sm">Missiles of each size</label>
          <NumberField id="rrr-mis" size="sm" steppers min={0} max={MAX_MIS} value={st.mis} onValueChange={(v) => set({ mis: Math.min(MAX_MIS, Math.max(0, Math.round(v ?? 0))) })} className="w-24" />
        </div>
        <p className="m-0 mt-1 text-xs text-muted">The same count of {MISSILE_SIZES.map((z) => `S${z}`).join(", ")} in the hold, whatever the fleet. Stock racks are not read: pilots swap them.</p>
      </div>
      <div>
        <SectionHeading action={<Model />}>RMC unit</SectionHeading>
        <SegmentedControl<RmcUnit> aria-label="RMC unit" fullWidth size="xs" value={st.unit} onValueChange={(unit) => set({ unit })}
          options={[{ value: "scu", label: "1 unit = 1 SCU" }, { value: "cscu", label: "1 unit = 1 cSCU" }]} />
        <p className="m-0 mt-1.5 text-xs text-muted">The service restores {k(data.rules.hpPerUnit)} hull health per unit of {data.rules.commodity}; the files do not say whether a unit is an SCU or a hundredth of one.</p>
      </div>
    </div>
  );

  return (
    <TooltipProvider>
      {appBar}
      <PageShell banner={banner} rail={rail} railTitle="Carrier & settings">
        <Card id="s-load" title="Supply loadout" description={`${carrier.name}, ${scu(p.capacity)} SCU hold · ${ships.reduce((a, x) => a + x.n, 0)} ships${st.own ? "" : ` × ${st.services} service${st.services === 1 ? "" : "s"}`} · ${chan?.label ?? st.channel.toUpperCase()} ${data.build}`}>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <SegmentedControl<"need" | "own"> aria-label="How the load is set" size="xs" value={st.own ? "own" : "need"} onValueChange={(v) => set({ own: v === "own" })}
              options={[{ value: "need", label: "What the fleet needs" }, { value: "own", label: "What I put aboard" }]} />
            {st.own && <>
              <Button size="xs" variant="ghost" disabled={!ships.length} onClick={() => set({ load: loadOf(p) })} title={`Fill in what ${st.services} service${st.services === 1 ? "" : "s"} of the fleet take, each line rounded up to a whole SCU`}>Start from the fleet's need</Button>
              <Button size="xs" variant="ghost" disabled={!o.total} icon={<ClipboardList aria-hidden className="h-3.5 w-3.5" />} onClick={copyList}>{listCopied ? "List copied" : "Copy list"}</Button>
              <span className="ml-1 flex items-center gap-1.5 text-xs text-muted">Largest box
                <SegmentedControl<string> aria-label="Largest cargo box, SCU" size="xs" value={String(st.box)} onValueChange={(v) => set({ box: Number(v) })} options={BOX_CAPS.map((z) => ({ value: String(z), label: String(z) }))} />
              </span>
              {Object.keys(st.load).length > 0 && <Button size="xs" variant="ghost" icon={<Trash2 aria-hidden className="h-3.5 w-3.5" />} onClick={() => set({ load: {} })}>Clear amounts</Button>}
            </>}
          </div>
          {st.own ? (
            <>
              <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                <StatKPITile size="sm" pill={false} title="Aboard" value={`${scu(o.total)} SCU`} subtitle="the amounts below plus the missile stock" />
                <StatKPITile size="sm" pill={over ? "over" : "fits"} status={over ? "critical" : "nominal"} title={over ? "Short by" : "Hold left"} value={`${scu(Math.abs(o.free))} SCU`} subtitle={`${Math.round((o.total / Math.max(o.capacity, 1e-9)) * 100)} % of the hold used`} />
                <StatKPITile size="sm" pill={false} title="Covers" value={ships.length && isFinite(o.covers) ? `${o.covers} service${o.covers === 1 ? "" : "s"}` : "—"} subtitle={ships.length ? "whole services of this fleet at the settings on the left" : "add ships in the Fleet card to see"} />
                <StatKPITile size="sm" pill={false} title="Runs out first" value={ships.length && firstLine ? firstLine.label : "—"} wrapTitle subtitle={ships.length && firstLine ? `after ${lasts(firstLine.lasts).replace(" ×", "")} services` : "no fleet to draw on it"} />
              </div>
              <div className="relative max-w-full overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <caption className="sr-only">Supplies you put aboard, per line</caption>
                  <thead><tr className="border-b border-line">
                    <th scope="col" className={th}>Supply</th><th scope="col" className={th}>Aboard, SCU</th><th scope="col" className={th}>Boxes<Model /></th><th scope="col" className={`${th} text-right`}>Quantity</th><th scope="col" className={`${th} text-right`}>One service takes</th><th scope="col" className={`${th} text-right`}>Lasts</th><th scope="col" className={`${th} w-[18%]`}>Share of the hold</th>
                  </tr></thead>
                  <tbody>
                    {o.lines.map((l) => (
                      <tr key={l.key} className="border-b border-line-soft">
                        <th scope="row" className="px-2 py-1.5 text-left font-normal">{l.label}{l.kind === "model" && <Model />}</th>
                        <td className="px-2 py-1">{l.unit === "missiles"
                          ? <span className={`${td} px-0 text-muted`}>{scu(l.scu)} <span className="font-sans text-xs">(count set on the left)</span></span>
                          : <NumberField size="sm" min={0} max={MAX_LOAD} placeholder="0" aria-label={`${l.label} aboard, SCU`} value={st.load[l.key as LoadKey] ?? null} onValueChange={(v) => setLoad(l.key as LoadKey, v)} className="w-24" />}</td>
                        <td className={td}>{lineBoxes(l, st.box).length ? boxText(lineBoxes(l, st.box)) : l.unit === "missiles" && l.scu > 0 ? <span className="font-sans text-xs text-muted">loose</span> : "—"}</td>
                        <td className={`${td} text-right`}>{l.unit === "SCU" || !(l.qty > 0) ? "—" : `${k(l.qty)} ${l.unit}`}</td>
                        <td className={`${td} text-right`}>{l.need > 0 ? `${scu(l.need)} SCU` : "—"}</td>
                        <td className={`${td} text-right ${ships.length && l.key === o.first ? "text-warning-ink" : ""}`}>{lasts(l.lasts)}</td>
                        <td className={td}>
                          <span className="flex items-center gap-2">
                            <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-elevated"><span className={`block h-full rounded-full ${over ? "bg-critical" : "bg-accent"}`} style={{ width: `${Math.min(100, l.share * 100)}%` }} /></span>
                            <span className="w-12 text-right text-muted">{(l.share * 100).toFixed(l.share < 0.1 ? 1 : 0)} %</span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr>
                    <th scope="row" className="px-2 py-1.5 text-left">Total</th><td className={`${td} font-semibold ${over ? "text-critical-ink" : ""}`}>{scu(o.total)}</td><td colSpan={4} /><td className={`${td} text-muted`}>of {scu(o.capacity)} SCU</td>
                  </tr></tfoot>
                </table>
              </div>
              <p className="m-0 mt-2 text-xs text-muted">Type what you load, in SCU. "Lasts" is how many services of the whole fleet a line covers at the damage, fuel and ordnance settings on the left; the missile stock is handed out, not counted per service. Boxes: the fewest standard cargo boxes (1 to 32 SCU) for each line, none larger than the size you pick; check what your grid and the shop take. 8 SCU is the default because a part-used box can vanish with what is left in it, so smaller boxes lose less. {CRATE_MISSILES.map((z) => `S${z}`).join(" and ")} missiles are assumed small enough to go in boxes; larger ones ride loose.</p>
            </>
          ) : ships.length === 0 ? (
            <EmptyState title="No ships in the fleet yet">Add the ships this carrier will service in the Fleet card below; the load and how many services the hold covers show up here.</EmptyState>
          ) : (
            <>
              <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                <StatKPITile size="sm" pill={false} title="Load" value={`${scu(p.total)} SCU`} subtitle={`${scu(p.once)} SCU per service of the fleet${p.stock > 0 ? ` + ${scu(p.stock)} SCU of missiles` : ""}`} />
                <StatKPITile size="sm" pill={over ? "over" : "fits"} status={over ? "critical" : "nominal"} title={over ? "Short by" : "Hold left"} value={`${scu(Math.abs(p.free))} SCU`} subtitle={`${Math.round((p.total / Math.max(p.capacity, 1e-9)) * 100)} % of the hold used`} />
                <StatKPITile size="sm" pill={false} title="Hold covers" value={isFinite(p.covers) ? `${p.covers} service${p.covers === 1 ? "" : "s"}` : "—"} subtitle={p.stock > 0 ? "whole services, beside the missile stock" : "whole services of this fleet"} />
                <StatKPITile size="sm" pill={false} title="Biggest line" value={[...p.lines].sort((a, b) => b.scu - a.scu)[0]?.label ?? "—"} wrapTitle subtitle={`${Math.round(([...p.lines].sort((a, b) => b.scu - a.scu)[0]?.scu ?? 0) / Math.max(p.total, 1e-9) * 100)} % of the load`} />
              </div>
              <div className="relative max-w-full overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <caption className="sr-only">Supplies to load, per line</caption>
                  <thead><tr className="border-b border-line">
                    <th scope="col" className={th}>Supply</th><th scope="col" className={`${th} text-right`}>Quantity</th><th scope="col" className={`${th} text-right`}>SCU</th><th scope="col" className={`${th} w-[34%]`}>Share of the hold</th>
                  </tr></thead>
                  <tbody>
                    {p.lines.map((l) => (
                      <tr key={l.key} className="border-b border-line-soft">
                        <th scope="row" className="px-2 py-1.5 text-left font-normal">{l.label}{l.kind === "model" && <Model />}</th>
                        <td className={`${td} text-right`}>{l.unit === "SCU" ? "—" : `${k(l.qty)} ${l.unit}`}</td>
                        <td className={`${td} text-right`}>{scu(l.scu)}</td>
                        <td className={td}>
                          <span className="flex items-center gap-2">
                            <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-elevated"><span className={`block h-full rounded-full ${over ? "bg-critical" : "bg-accent"}`} style={{ width: `${Math.min(100, l.share * 100)}%` }} /></span>
                            <span className="w-12 text-right text-muted">{(l.share * 100).toFixed(l.share < 0.1 ? 1 : 0)} %</span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr>
                    <th scope="row" className="px-2 py-1.5 text-left">Total</th><td /><td className={`${td} text-right font-semibold ${over ? "text-critical-ink" : ""}`}>{scu(p.total)}</td>
                    <td className={`${td} text-muted`}>of {scu(p.capacity)} SCU</td>
                  </tr></tfoot>
                </table>
              </div>
            </>
          )}
        </Card>

        <Card id="s-fleet" title="Fleet" description="The ships the carrier services. SCU is one service of one ship at the settings on the left.">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Combobox aria-label="Add a ship to the fleet" placeholder={st.fleet.length >= MAX_FLEET ? `Fleet is full (${MAX_FLEET} ship types)` : "Add a ship…"} options={st.fleet.length >= MAX_FLEET ? [] : shipOpts} value="" className="w-72 max-w-full"
              onValueChange={(id) => id && set({ fleet: [...st.fleet, [id, 1]] })} />
            {st.fleet.length > 0 && <Button size="xs" variant="ghost" icon={<Trash2 aria-hidden className="h-3.5 w-3.5" />} onClick={() => set({ fleet: [] })}>Clear fleet</Button>}
            <Checkbox label="every ship" help={`Off: only fighters and interceptors, plus ships whose bounding box is within ${Math.round(FIT_SHARE * 100)} % of the ${carrier.name}'s on every axis. That share is a model choice: the game files give no hangar size.`} checked={st.all} onCheckedChange={(all) => set({ all })} />
            <span className="text-xs text-muted">{offered.length} of {data.ships.length} ships offered{st.all ? "" : `: fighters and what fits in the ${carrier.name}`}{!st.all && <Model />}</span>
          </div>
          {ships.length > 0 && (
            <div className="relative max-w-full overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <caption className="sr-only">Fleet ships and what one service of each takes</caption>
                <thead><tr className="border-b border-line">
                  <th scope="col" className={th}>Ship</th><th scope="col" className={th}>Count</th><th scope="col" className={`${th} text-right`}>Hull</th><th scope="col" className={`${th} text-right`}>H₂ / QT fuel</th>
                  <th scope="col" className={`${th} text-right`} title="Ballistic rounds by Ship Ammunition size (energy guns recharge, so they need none)">Ballistic</th><th scope="col" className={`${th} text-right`}>Decoy / noise</th><th scope="col" className={`${th} text-right`}>SCU each</th><th scope="col" className={th}><span className="sr-only">Remove</span></th>
                </tr></thead>
                <tbody>
                  {ships.map(({ s, n }) => (
                    <tr key={s.id} className="border-b border-line-soft">
                      <th scope="row" className="px-2 py-1.5 text-left font-normal"><a href={shipPage(s.id, st.channel)} className="hover:text-accent-300 hover:underline">{s.name}</a><span className="ml-2 text-xs text-muted">{s.role}</span>{!fitsIn(s, carrierShip) && <Tag tone={isFighter(s.role) ? "neutral" : "warning"} className="ml-2 px-1" title={isFighter(s.role) ? `Larger than ${Math.round(FIT_SHARE * 100)} % of the carrier on some axis: it would have to land on the deck or be serviced alongside` : "Neither a fighter nor small enough for this carrier by the page's rule"}>{isFighter(s.role) ? "may not fit inside" : "does not fit"}</Tag>}</th>
                      <td className="px-2 py-1"><NumberField size="sm" steppers min={1} max={MAX_COUNT} aria-label={`How many ${s.name}`} value={n} onValueChange={(v) => setCount(s.id, v)} className="w-24" /></td>
                      <td className={`${td} text-right`}>{k(s.hp)}</td>
                      <td className={`${td} text-right`}>{scu(s.fuel)} / {scu(s.qt)}</td>
                      <td className={`${td} text-right`}>{Array.isArray(s.ammo) && s.ammo.length ? s.ammo.map(([z, c]) => `${k(c)} S${z}`).join(" + ") : !Array.isArray(s.ammo) && s.rounds ? k(s.rounds) : "—"}</td>
                      <td className={`${td} text-right`}>{s.decoys} / {s.noise}</td>
                      <td className={`${td} text-right`}>{scu(perShip.get(s.id) ?? 0)}</td>
                      <td className="px-1 py-1 text-right"><Button size="icon" variant="ghost" aria-label={`Remove ${s.name}`} onClick={() => set({ fleet: st.fleet.filter(([id]) => id !== s.id) })}><Trash2 aria-hidden className="h-3.5 w-3.5" /></Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {ships.length === 0 && <p className="m-0 text-sm text-muted"><Plus aria-hidden className="mr-1 inline h-3.5 w-3.5" />Pick a ship above. A flight of four Gladius is a good first try.</p>}
        </Card>

        <Card id="s-yield" title="What one SCU of hold holds" description="Per supply line, so a load can be planned by hand.">
          <ul className="m-0 grid list-none gap-x-6 gap-y-1 p-0 sm:grid-cols-2 xl:grid-cols-3">
            {yields(data.rules, st.unit).map((y) => (
              <li key={y.label} className="flex items-baseline justify-between gap-3 border-b border-line-soft py-1 text-sm">
                <span>{y.label}{y.kind === "model" && <Model />}</span>
                <span className="font-mono text-[13px] tabular-nums whitespace-nowrap">{y.per >= 100 ? k(y.per) : y.per.toFixed(y.per < 10 ? 2 : 1)} <span className="text-muted">{y.unit}</span></span>
              </li>
            ))}
            <li className="flex items-baseline justify-between gap-3 border-b border-line-soft py-1 text-sm"><span>Hydrogen or quantum fuel<Model /></span><span className="font-mono text-[13px] whitespace-nowrap">1 <span className="text-muted">SCU of tank</span></span></li>
          </ul>
          <Note>
            <b>Game data:</b> which ships offer the service ({data.rules.service}) and their cargo grids, every ship's hull health, tanks, countermeasure counts, {k(data.rules.hpPerUnit)} hull health per unit of {data.rules.commodity},
            and how many decoy, noise and ballistic rounds convert to one SCU. Ballistic rounds are listed per Ship Ammunition size, the commodity that restocks them (S3 ammo for S3 guns; a few capital guns draw on another size), from the ship's stock guns. Energy and distortion guns recharge and take none.{" "}
            <b>Marked <Tag tone="warning" dashed className="px-1">model</Tag>:</b> that supplies come out of the carrier's cargo grid; whether a unit of {data.rules.commodity} is an SCU or a cSCU (switch on the left);
            which ships are offered for the fleet (fighters, and ships within {Math.round(FIT_SHARE * 100)} % of the carrier's bounding box on every axis: the files give no hangar size);
            missiles as an even stock of {MISSILE_SIZES.map((z) => `S${z}`).join(", ")} that you set, not the fleet's stock racks, counted by their item storage volume (the files give missiles no conversion rate); a tank's SCU refilled by the same SCU of fuel. Nobody has measured these in game yet, so read the totals as estimates. No aUEC: the game files hold no price for the service.
          </Note>
        </Card>
      </PageShell>
    </TooltipProvider>
  );
}
