// Mining and resources page, the Calculator tab: a rock calculator after the SC-ORG-BOT one. Pick a ship (or several),
// each seat's head, modules, crafted quality and whether someone is on it, and a gadget; enter the rock as the
// scanner shows it (a mineral picked shows its ore's own values from the game files beside the fields, never in them)
// and, if known, what it holds. It says whether the setup can break the rock, with how much power to spare, how the
// charge window moves, and what the rock holds in kg and m³ (with the best UEX-reported refinery bonus beside it). Heads,
// modules, gadgets and ships are game data ("gear" in resources(-ptu).json); the power rule and bands are the bot's
// and marked estimates.
// A scan screenshot can fill the rock (ScanReader.tsx: read on this device, checked by the player first).
// Pure parts in rockcalc.ts; the whole setup lives in the URL (state.ts).
import { Plus, Trash2 } from "lucide-react";
import { lazy, Suspense, useMemo, type ReactNode } from "react";
import { PaneHeading } from "../blueprints/bits.tsx";
import { Alert } from "../ui/Alert.tsx";
import { Button } from "../ui/Button.tsx";
import { Card, InsetPanel, Note } from "../ui/Card.tsx";
import { Checkbox } from "../ui/Checkbox.tsx";
import { Combobox } from "../ui/Combobox.tsx";
import { NumberField } from "../ui/NumberField.tsx";
import { Select, type SelectOption } from "../ui/Select.tsx";
import { StatKPITile } from "../ui/StatKPITile.tsx";
import { Dash, Table, TableCaption, TD, TH, TR } from "../ui/Table.tsx";
import { Tag } from "../ui/Tag.tsx";
import { cn, type Status } from "../ui/tokens.ts";
import { TAP } from "./BestRefineries.tsx";
import { findMineral, numText, pctText, type Mineral, type ResourcesData } from "./data.ts";
import { bestFor, bonusText, oreEntries, type RefineryData } from "./refining.ts";
import {
  BOT, compRows, crackability, fleetOutput, gearOf, INST_LABEL, MAX_MODULES, MAX_SHIPS, notesFor, oreValues, OVERKILL, pickMineralPatch, POWER_DIVISOR, POWER_LABEL,
  powerMargin, QUALITY_MAX, QUALITY_MIN, resolveFleet, rockYield, seatStats, seatsToState, shipElement, signedPct, STABLE_BELOW, TIGHT, UNSTABLE_BELOW,
  type FleetSeat, type Gear, type SeatSpec,
} from "./rockcalc.ts";
import type { ScanFill } from "./ScanReader.tsx";
import type { ResourcesState } from "./state.ts";

// the screenshot reader's card and parser load with the tab's first view of it, its OCR engine only on first use
const ScanReader = lazy(() => import("./ScanReader.tsx").then((m) => ({ default: m.ScanReader })));

const LINK = "text-accent-300 underline-offset-2 hover:underline";
const n0 = (v: number) => Math.round(v).toLocaleString("en-US");
const POWER_TONE: Record<string, Status> = { none: "neutral", impossible: "critical", "too-much": "warning", difficult: "warning", crackable: "nominal" };
const INST_TONE: Record<string, Status> = { none: "neutral", stable: "nominal", unstable: "warning", extreme: "critical" };
/** a change coloured by whether it helps: lower resistance / instability / overcharge / shatter is good */
const goodWhenLow = new Set(["res", "inst", "over", "shat", "inert"]);
const modInk = (key: string, v: number) => (v === 0 ? "text-muted" : (v < 0) === goodWhenLow.has(key) ? "text-nominal-ink" : "text-critical-ink");
const MOD_LABEL: [key: "res" | "inst" | "inert" | "win" | "rate" | "over" | "shat" | "clus" | "power" | "ext", label: string][] = [
  ["power", "laser power"], ["ext", "extraction"], ["res", "resistance"], ["inst", "instability"], ["inert", "inert"], ["win", "window size"],
  ["rate", "charge rate"], ["over", "overcharge rate"], ["shat", "shatter damage"], ["clus", "cluster"],
];
/** "resistance −30 %, inert −30 %" of a head, module or gadget */
function modsText(x: Partial<Record<(typeof MOD_LABEL)[number][0], number>>): ReactNode {
  const parts = MOD_LABEL.filter(([k]) => x[k]).map(([k, l]) => <span key={k} className={modInk(k, x[k]!)}>{l} {signedPct(x[k]!)}</span>);
  return parts.length ? parts.map((p, i) => <span key={i}>{i > 0 && ", "}{p}</span>) : <span className="text-muted">no changes</span>;
}

const Quiet = ({ children }: { children: ReactNode }) => <p className="m-0 text-xs leading-relaxed text-muted">{children}</p>;
const Jump = ({ onClick, title, children }: { onClick: () => void; title?: string; children: ReactNode }) => (
  <button type="button" onClick={onClick} title={title} className={cn(LINK, TAP, "rounded-sm text-left")}>{children}</button>
);
/** a labelled control in a grid cell */
function Field({ label, htmlFor, hint, children, className }: { label: ReactNode; htmlFor?: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <label htmlFor={htmlFor} className="text-xs font-medium text-muted">{label}</label>
      {children}
      {hint && <span className="text-[11px] leading-snug text-muted">{hint}</span>}
    </div>
  );
}

export interface RockCalcProps {
  d: ResourcesData;
  uex: RefineryData | null;
  st: ResourcesState;
  set: (p: Partial<ResourcesState>) => void;
  onMineral: (id: string) => void;
  onRefining: (ore: string) => void;
}

export function RockCalcTab({ d, uex, st, set, onMineral, onRefining }: RockCalcProps) {
  const gear = useMemo(() => gearOf(d), [d]);
  if (!gear) {
    return (
      <Alert tone="warning" title="No mining gear in this build's data">
        The calculator needs the mining heads, modules, gadgets and ships from the game files, and this game version's data was baked without them.
        Try the other game version.
      </Alert>
    );
  }
  return <Calc g={gear} d={d} uex={uex} st={st} set={set} onMineral={onMineral} onRefining={onRefining} />;
}

function Calc({ g, d, uex, st, set, onMineral, onRefining }: RockCalcProps & { g: Gear }) {
  const fleet = useMemo(() => resolveFleet(g, st.ships, st.seats), [g, st.ships, st.seats]);
  const gadget = g.gadgets.find((x) => x.k === st.gad) ?? null;
  const out = useMemo(() => fleetOutput(fleet, gadget ? [gadget] : []), [fleet, gadget]);
  const shipKeys = useMemo(() => [...new Set(fleet.map((s) => s.shipIndex))].map((i) => fleet.find((s) => s.shipIndex === i)!.ship.k), [fleet]);
  const specs = fleet.map((s) => s.spec);
  const dropped = fleet.flatMap((s) => s.dropped);

  const mineral = st.rm ? findMineral(d, st.rm) : undefined;
  const own = mineral ? oreValues(mineral) : null;
  const shipMinerals = useMemo(() => d.minerals.filter((m) => m.kinds.includes("ship")).sort((a, b) => a.name.localeCompare(b.name)), [d]);
  const mass = st.mass, res = st.rres, inst = st.rinst;
  const crack = mass !== null && res !== null ? crackability(mass, res, inst, st.sg, out) : null;
  const margin = crack ? powerMargin(out, crack) : null;

  // the extracting seat: the first seat on with a head
  const extractor = fleet.find((s) => s.on && s.laser);
  const exStats = extractor ? seatStats(extractor) : null;
  const ores = useMemo(() => (uex ? oreEntries(uex, d) : []), [uex, d]);
  // ores the link names that this build lacks are named, not counted
  const { known: comp, unknown: unknownComp } = compRows(d, st.comp);
  const yields = mass !== null && comp.length ? rockYield(mass, comp.map((c) => ({ name: c.name, pct: c.pct, density: c.density })), exStats?.inert ?? 0) : null;
  const activeOn = fleet.some((s) => s.on && s.laser && s.modules.some((m) => m.active));

  // ---- edits (the URL holds them: state.ts)
  // a link that names no ship keeps naming none (the default ship)
  const setSpecs = (next: SeatSpec[]) => set({ ships: st.ships.length ? shipKeys : [], seats: seatsToState(next) });
  const editSeat = (i: number, p: Partial<SeatSpec>) => setSpecs(specs.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const setShip = (si: number, k: string) => {
    const keys = shipKeys.map((x, i) => (i === si ? k : x));
    // that ship's seats go back to its stock heads; the other ships keep theirs
    const next: SeatSpec[] = [];
    keys.forEach((key, i) => {
      const ship = g.ships.find((s) => s.k === key)!;
      const old = fleet.filter((s) => s.shipIndex === i);
      ship.seats.forEach((_, j) => next.push(i === si ? { laser: "", mods: [], on: true, q: 0 } : old[j]?.spec ?? { laser: "", mods: [], on: true, q: 0 }));
    });
    set({ ships: keys, seats: seatsToState(next) });
  };
  const addShip = () => set({ ships: [...shipKeys, shipKeys[shipKeys.length - 1] ?? "misc-prospector"], seats: seatsToState(specs) });
  const removeShip = (si: number) => {
    const keys = shipKeys.filter((_, i) => i !== si);
    set({ ships: keys, seats: seatsToState(fleet.filter((s) => s.shipIndex !== si).map((s) => s.spec)) });
  };
  // the mineral only: what the player typed from the scanner stays
  const pickMineral = (id: string) => {
    const m = id ? findMineral(d, id) : undefined;
    set(pickMineralPatch(m ? m.id : ""));
  };
  /** the checked values of a scan screenshot (ScanReader): what was read replaces the rock; what was not is kept */
  const fillFromScan = (p: ScanFill) => set({
    ...(p.mass !== null ? { mass: p.mass } : {}), ...(p.rres !== null ? { rres: p.rres } : {}), ...(p.rinst !== null ? { rinst: p.rinst } : {}),
    ...(p.comp.length ? { comp: p.comp } : {}), ...(p.rm ? { rm: p.rm } : {}),
  });
  const setComp = (i: number, p: [string, number] | null) => {
    const next = st.comp.map((c, j) => (j === i ? p : c)).filter((c): c is [string, number] => !!c && !!c[0]);
    set({ comp: next.filter((c, j) => next.findIndex((x) => x[0] === c[0]) === j) });
  };

  const shipOptions: SelectOption[] = g.ships.map((s) => ({ value: s.k, label: `${s.name} · ${s.seats.length} × S${s.seats[0]}` }));
  const mineralOptions = shipMinerals.map((m) => ({ value: m.id, label: m.name }));

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {unknownComp.length > 0 && (
        <Alert tone="warning" title="Ore not in this build" action={<Button size="xs" variant="ghost" onClick={() => set({ comp: st.comp.filter(([id]) => !unknownComp.includes(id)) })}>Drop them</Button>}>
          The link's composition names <span className="font-mono text-xs">{unknownComp.join(", ")}</span>, which no mineral of this game version matches. Left out of the yield.
        </Alert>
      )}
      {dropped.length > 0 && (
        <Alert tone="warning" title="Part of the link is not in this build" action={<Button size="xs" variant="ghost" onClick={() => setSpecs(fleet.map((s) => ({ ...s.spec, laser: s.dropped.includes(s.spec.laser) ? "" : s.spec.laser, mods: s.modules.map((m) => m.k) })))}>Drop them</Button>}>
          Not found, or does not fit its seat: <span className="font-mono text-xs">{dropped.join(", ")}</span>. The stock head is shown instead.
        </Alert>
      )}
      <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        {/* ---------------------------------------------------------------- setup */}
        <Card id="rc-setup" title="Your setup" description="Heads, modules and gadgets as the game files give them. A seat with no one on it adds nothing.">
          <div className="flex flex-col gap-3">
            {shipKeys.map((k, si) => {
              const seats = fleet.filter((s) => s.shipIndex === si);
              return (
                <InsetPanel key={si} className="flex flex-col gap-3 p-2.5 sm:p-3">
                  <div className="flex min-w-0 flex-wrap items-end gap-2">
                    <Field label={shipKeys.length > 1 ? `Ship ${si + 1}` : "Ship"} htmlFor={`rc-ship-${si}`} className="min-w-[14rem] flex-1">
                      <Select id={`rc-ship-${si}`} size="sm" value={k} onValueChange={(v) => setShip(si, v)} options={shipOptions} />
                    </Field>
                    {shipKeys.length > 1 && <Button size="xs" variant="ghost" icon={<Trash2 aria-hidden className="h-3.5 w-3.5" />} onClick={() => removeShip(si)} aria-label={`Remove ship ${si + 1}`}>Remove</Button>}
                  </div>
                  {seats.map((s) => <SeatEditor key={`${si}-${s.seat}`} g={g} s={s} index={fleet.indexOf(s)} many={seats.length > 1} shipLabel={shipKeys.length > 1 ? `Ship ${si + 1} ` : ""} onChange={editSeat} />)}
                </InsetPanel>
              );
            })}
            <div className="flex flex-wrap items-end gap-3">
              {shipKeys.length < MAX_SHIPS && <Button size="xs" icon={<Plus aria-hidden className="h-3.5 w-3.5" />} onClick={addShip}>Add a ship</Button>}
              <Field label="Gadget on the rock" htmlFor="rc-gadget" className="min-w-[12rem] flex-1"
                hint={gadget ? modsText(gadget) : "One per rock: the game warns that two can make it explode."}>
                <Select id="rc-gadget" size="sm" value={st.gad} onValueChange={(gad) => set({ gad })}
                  options={[{ value: "", label: "None" }, ...g.gadgets.map((x) => ({ value: x.k, label: x.name }))]} />
              </Field>
            </div>
            {g.notes.length > 0 && (
              <Note>
                Where a module's record and its stat sheet (the text the game shows) disagree, the record is used and the module is
                marked: {g.notes.join("; ")}.
              </Note>
            )}
            {g.sheets && g.sheets !== d.build && (
              <Note>
                Heads, modules and gadgets are as read from build {g.sheets}: the data for {d.build} came without their stat sheets.
              </Note>
            )}
          </div>
        </Card>

        {/* ---------------------------------------------------------------- rock + result */}
        <div className="flex min-w-0 flex-col gap-3">
          <Suspense fallback={<Card id="rc-scan" title="Read a scan screenshot"><Quiet>Loading…</Quiet></Card>}>
            <ScanReader d={d} onFill={fillFromScan} onMineral={onMineral} />
          </Suspense>
          <Card id="rc-rock" title="The rock" description="As your scanner shows it. A ship rock holds two or more ores, and how the game combines their values into the scanner's reading is not in the files, so the calculator never fills these in for you.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Mineral" className="sm:col-span-2"
                hint={mineral ? <>This ore's own values in the game files: resistance {numText(own?.res, 1)} %, instability {numText(own?.inst, 0)}. Not the rock's reading: enter what your scanner shows. <Jump onClick={() => onMineral(mineral.id)} title={`${mineral.name} on the Mining tab: where it spawns, its quality`}>{mineral.name} details</Jump></> : "Optional: ship-mined minerals, for the charge window."}>
                <div className="flex gap-2">
                  <Combobox aria-label="Mineral" size="sm" className="min-w-0 flex-1" value={mineral?.id ?? ""} onValueChange={pickMineral} placeholder="Pick a mineral…"
                    options={[{ value: "", label: "None" }, ...mineralOptions]} />
                </div>
              </Field>
              <Field label="Mass (kg)" htmlFor="rc-mass">
                <NumberField id="rc-mass" size="sm" value={st.mass} min={0} step={100} onValueChange={(v) => set({ mass: v !== null && v > 0 ? v : null })} placeholder="e.g. 12000" />
              </Field>
              <Field label="Resistance (%)" htmlFor="rc-res">
                <NumberField id="rc-res" size="sm" value={st.rres} min={-100} max={100} step={1} onValueChange={(v) => set({ rres: v })} placeholder="e.g. 45" />
              </Field>
              <Field label="Instability" htmlFor="rc-inst">
                <NumberField id="rc-inst" size="sm" value={st.rinst} min={0} step={10} onValueChange={(v) => set({ rinst: v !== null && v >= 0 ? v : null })} placeholder="e.g. 150" />
              </Field>
              <div className="flex items-end">
                <Checkbox label="Scanned with the gadget on" checked={st.sg} onCheckedChange={(sg) => set({ sg })} disabled={!gadget}
                  help="The gadget's changes are already in the scanned numbers, so only your heads' and modules' changes are applied." />
              </div>
            </div>
            <Composition d={d} comp={st.comp} options={mineralOptions} onChange={setComp} onAdd={() => set({ comp: [...st.comp, ["", 0]] as [string, number][] })} />
          </Card>

          <Result out={out} crack={crack} margin={margin} gadget={!!gadget} sg={st.sg} activeOn={activeOn} />
        </div>
      </div>

      <div className="grid min-w-0 gap-3 xl:grid-cols-2">
        <Window mineral={mineral} out={out} />
        <Yield yields={yields} comp={comp} uex={uex} ores={ores} extractor={extractor} exInert={exStats?.inert ?? null} onRefining={onRefining} mass={mass} />
      </div>
      <Modifiers out={out} fleet={fleet} gadgetName={gadget?.name ?? null} />
    </div>
  );
}

// ---------------------------------------------------------------- one seat

function SeatEditor({ g, s, index, many, shipLabel, onChange }: { g: Gear; s: FleetSeat; index: number; many: boolean; shipLabel: string; onChange: (i: number, p: Partial<SeatSpec>) => void }) {
  const heads = g.lasers.filter((l) => l.size === s.size);
  const stock = s.ship.stock[s.seat];
  const st = seatStats(s);
  const laserValue = s.laser ? s.laser.k : "none";
  const setLaser = (k: string) => {
    const l = g.lasers.find((x) => x.k === k);
    onChange(index, { laser: k === "none" ? "none" : k === stock ? "" : k, mods: l ? s.spec.mods.slice(0, l.slots) : [] });
  };
  const slots = Math.min(MAX_MODULES, s.laser?.slots ?? 0);
  const modOpts: SelectOption[] = [{ value: "", label: "None" }, ...g.modules.map((m) => ({ value: m.k, label: m.name, group: m.active ? "Active (limited uses)" : "Passive" }))];
  const setMod = (j: number, k: string) => {
    const mods = [...s.modules.map((m) => m.k)];
    if (k) mods[j] = k; else mods.splice(j, 1);
    onChange(index, { mods: mods.filter(Boolean).slice(0, slots) });
  };
  const id = `rc-seat-${index}`;
  return (
    <div className={cn("flex flex-col gap-2", many && "border-t border-line-soft pt-2.5 first-of-type:border-0 first-of-type:pt-0")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-fg/90">{many ? `Seat ${s.seat + 1}` : "Laser"} <span className="font-normal text-muted">· size {s.size}</span></span>
        <Checkbox label="Someone on it" checked={s.on} onCheckedChange={(on) => onChange(index, { on })} id={`${id}-on`} />
      </div>
      <div className={cn("grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_6.5rem]", !s.on && "opacity-60")}>
        <Field label="Head" htmlFor={`${id}-head`}>
          <Select id={`${id}-head`} size="sm" value={laserValue} onValueChange={setLaser}
            options={[...heads.map((l) => ({ value: l.k, label: `${l.name}${l.k === stock ? " (stock)" : ""}` })), { value: "none", label: "No head" }]} />
        </Field>
        <Field label="Quality %" htmlFor={`${id}-q`}>
          <NumberField id={`${id}-q`} size="sm" value={s.q} min={QUALITY_MIN} max={QUALITY_MAX} step={5} onValueChange={(v) => onChange(index, { q: v ?? 0 })} aria-label="Crafted quality bonus, percent of power" />
        </Field>
      </div>
      {s.laser && (
        <>
          {slots > 0 ? (
            <div className={cn("grid grid-cols-1 gap-2", slots > 1 && "sm:grid-cols-2", slots > 2 && "lg:grid-cols-3", !s.on && "opacity-60")}>
              {Array.from({ length: slots }, (_, j) => (
                <Select key={j} size="sm" aria-label={`${shipLabel}Seat ${s.seat + 1} module ${j + 1}`} value={s.modules[j]?.k ?? ""} onValueChange={(v) => setMod(j, v)}
                  options={modOpts} disabled={j > s.modules.length} />
              ))}
            </div>
          ) : <Quiet>No module slots.</Quiet>}
          <p className="m-0 text-xs leading-relaxed text-fg/85">
            Power {s.laser.min !== null ? n0(s.laser.min) : "?"}–{n0(s.laser.max)} · extraction {st?.ext != null ? n0(st.ext) : "–"} · inert {st ? signedPct(st.inert) : "–"} · range {numText(s.laser.optR, 0)} m optimal, {numText(s.laser.maxR, 0)} m max
          </p>
          <Quiet>
            {s.laser.name}: {modsText({ ...s.laser, ext: undefined })}.{s.modules.length > 0 && <> Modules: {s.modules.map((m, i) => <span key={m.k}>{i > 0 && "; "}{m.name} ({modsText(m)}{m.active && m.uses ? `; ${m.uses} uses of ${m.dur ?? "?"} s` : ""}){notesFor(g, m.name).length > 0 && <> <Tag tone="warning" title={`Record and stat sheet disagree: ${notesFor(g, m.name).join("; ")}. The record is used.`}>sheet differs</Tag></>}</span>)}.</>}
            {s.laser.rec !== undefined && <> Its record's beam power is {n0(s.laser.rec)}; the stat sheet's {n0(s.laser.max)} is used.</>}
            {s.laser.min === null && <> The stat sheet gives no minimum power.</>}
          </Quiet>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- composition

function Composition({ d, comp, options, onChange, onAdd }: {
  d: ResourcesData; comp: [string, number][]; options: { value: string; label: string }[];
  onChange: (i: number, p: [string, number] | null) => void; onAdd: () => void;
}) {
  const sum = comp.reduce((a, c) => a + c[1], 0);
  return (
    <section aria-labelledby="rc-comp" className="mt-3 flex flex-col gap-2">
      <PaneHeading id="rc-comp">What it holds</PaneHeading>
      {comp.length === 0 && <Quiet>Optional: add the ores the scanner lists, with their share, to see the yield.</Quiet>}
      {comp.map(([id, pct], i) => (
        <div key={`${i}-${id}`} className="grid grid-cols-[minmax(0,1fr)_5.5rem_auto] items-center gap-2">
          <Combobox aria-label={`Ore ${i + 1}`} size="sm" value={id} onValueChange={(v) => onChange(i, v ? [v, pct] : null)} options={options} placeholder="Pick an ore…" />
          <NumberField size="sm" aria-label={`Share of ${findMineral(d, id)?.name ?? `ore ${i + 1}`}, percent`} value={pct} min={0} max={100} step={1} onValueChange={(v) => onChange(i, [id, Math.max(0, Math.min(100, v ?? 0))])} />
          <Button size="icon" variant="ghost" aria-label={`Remove ${findMineral(d, id)?.name ?? `ore ${i + 1}`}`} onClick={() => onChange(i, null)}><Trash2 aria-hidden className="h-3.5 w-3.5" /></Button>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        {comp.length < 6 && <Button size="xs" icon={<Plus aria-hidden className="h-3.5 w-3.5" />} onClick={onAdd}>Add an ore</Button>}
        {comp.length > 0 && <span className={cn("text-xs tabular-nums", sum > 100 ? "text-critical-ink" : "text-muted")}>{sum > 100 ? `The shares add up to ${numText(sum, 1)} %: over 100 %.` : `Inert: the other ${numText(100 - sum, 1)} %.`}</span>}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- result

function Result({ out, crack, margin, gadget, sg, activeOn }: { out: ReturnType<typeof fleetOutput>; crack: ReturnType<typeof crackability> | null; margin: number | null; gadget: boolean; sg: boolean; activeOn: boolean }) {
  const power = crack?.power ?? "none";
  return (
    <Card id="rc-result" title="Can it break it?" description={<>An estimate: the power rule and the bands come from the {BOT}, not from the game files.</>}>
      <div aria-live="polite" className="grid grid-cols-2 gap-2">
        <StatKPITile size="sm" title="Verdict" value={POWER_LABEL[power]} status={POWER_TONE[power]} pill={false} className="col-span-2"
          subtitle={crack ? (power === "none" ? "Enter mass and resistance." : power === "too-much" ? "Your lowest power is above what it needs: it may crack too fast to control." : power === "difficult" ? (out.maxPower < crack.req * TIGHT ? "Barely enough power." : "Far more power than it needs: hard to hold in the window.") : power === "impossible" ? "Not enough power." : "Enough power, with room to throttle.") : "Enter mass and resistance."} />
        <StatKPITile size="sm" title="Power needed" pill={false} value={crack && power !== "none" ? (Number.isFinite(crack.req) ? n0(crack.req) : "∞") : <Dash />}
          subtitle={crack && power !== "none" ? `resistance ${numText(crack.effRes, 1)} % after ${signedPct(crack.resMod)}` : "mass ÷ (1 − resistance) ÷ 5"} />
        <StatKPITile size="sm" title="Your power" pill={false} value={`${out.minUnknown ? "?" : n0(out.minPower)}–${n0(out.maxPower)}`}
          subtitle={out.minUnknown ? "a head gives no minimum" : "min–max, seats on"} />
        <StatKPITile size="sm" title="Power margin" pill={false} status={margin === null ? "neutral" : margin < 0 ? "critical" : margin < (TIGHT - 1) * 100 ? "warning" : margin > (OVERKILL - 1) * 100 ? "warning" : "nominal"}
          value={margin === null ? <Dash /> : signedPct(margin)} subtitle="top power over power needed" />
        <StatKPITile size="sm" title="Instability" pill={false} status={INST_TONE[crack?.inst ?? "none"]}
          value={crack && crack.inst !== "none" ? `${n0(crack.finalInst)} · ${INST_LABEL[crack.inst]}` : <Dash />}
          subtitle={crack && crack.inst !== "none" ? `after ${signedPct(crack.instMod)}` : crack ? "enter the instability" : `stable under ${STABLE_BELOW}, unstable under ${UNSTABLE_BELOW}`} />
      </div>
      <Note>
        Power needed = mass ÷ (1 − resistance) ÷ {POWER_DIVISOR}. Difficult under {TIGHT}× or over {OVERKILL}× that; instability stable under {STABLE_BELOW}, unstable under {UNSTABLE_BELOW}.
        {gadget && (sg ? " The gadget's changes are taken as already in the scan." : " The gadget's changes are applied to the scan.")}
        {activeOn && " Active modules are counted as on the whole time: the verdict holds only while they run."}
      </Note>
    </Card>
  );
}

function Window({ mineral, out }: { mineral: Mineral | undefined; out: ReturnType<typeof fleetOutput> }) {
  const e = mineral ? shipElement(mineral) : null;
  return (
    <Card id="rc-window" title="Charge window" description="Where the optimal window sits on the charge bar (game files) and how your setup changes it.">
      {e ? (
        <p className="m-0 text-[13px] leading-relaxed">
          {mineral!.name}: the window sits at <b>{pctText(e.mid)}</b> of the bar{e.rand ? <> (± {pctText(e.rand)} per rock)</> : null}, thinness {numText(e.thin, 2)}{e.boom !== null && <>, explosion ×{numText(e.boom, 0)}</>}.
        </p>
      ) : <Quiet>Pick a mineral to see where its window sits. The files give its centre, spread and thinness, not its width in the scanner.</Quiet>}
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
        <dt className="text-muted">Window size</dt><dd className={cn("m-0 font-mono tabular-nums", modInk("win", out.optimalWindowMod))}>{signedPct(out.optimalWindowMod)}</dd>
        <dt className="text-muted">Optimal charge rate</dt><dd className={cn("m-0 font-mono tabular-nums", modInk("rate", out.optChargeRateMod))}>{signedPct(out.optChargeRateMod)}</dd>
        <dt className="text-muted">Overcharge rate</dt><dd className={cn("m-0 font-mono tabular-nums", modInk("over", out.overchargeRateMod))}>{signedPct(out.overchargeRateMod)}</dd>
        <dt className="text-muted">Shatter damage</dt><dd className={cn("m-0 font-mono tabular-nums", modInk("shat", out.shatterMod))}>{signedPct(out.shatterMod)}</dd>
        <dt className="text-muted">Cluster</dt><dd className={cn("m-0 font-mono tabular-nums", modInk("clus", out.clusterMod))}>{signedPct(out.clusterMod)}</dd>
      </dl>
      <Note>Changes from every seat on and the gadget, multiplied. Active modules are counted as on for their whole use.</Note>
    </Card>
  );
}

function Yield({ yields, comp, uex, ores, extractor, exInert, onRefining, mass }: {
  yields: ReturnType<typeof rockYield> | null; comp: { id: string; m: Mineral; pct: number; name: string }[]; uex: RefineryData | null;
  ores: ReturnType<typeof oreEntries>; extractor: FleetSeat | undefined; exInert: number | null; onRefining: (ore: string) => void; mass: number | null;
}) {
  return (
    <Card id="rc-yield" title="Ore in the rock" description={<>An estimate. Kilograms are your mass times each share; the volume uses the game's density. No SCU: how the game turns a rock's kilograms into cargo SCU is not in the files.</>}>
      {!yields ? (
        <Quiet>{mass === null ? "Enter the mass and add the ores it holds to see how much of each." : "Add the ores it holds (What it holds) to see the amounts."}</Quiet>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-line-soft">
            <Table className="w-full">
              <TableCaption>Per ore: share, kilograms, volume, the best refinery bonus reported to UEX</TableCaption>
              <thead><TR>
                <TH className="text-left">Ore</TH><TH>Share</TH><TH>kg</TH>
                <TH title="kg ÷ the game's density">m³</TH>
                <TH className="text-left whitespace-normal" title="The best refinery bonus players report to UEX for this ore (extra or lost refined yield, in percent). The method's own yield is not in the files, so no refined amount is shown.">Best bonus (UEX)</TH>
              </TR></thead>
              <tbody>
                {yields.rows.map((r) => {
                  const c = comp.find((x) => x.name === r.name);
                  const raw = c?.m.refined && c.m.res ? c.m.res : null;
                  const best = raw ? bestFor(uex, ores, raw, 1)[0] : undefined;
                  return (
                    <TR key={r.name}>
                      <TD className="px-2 text-left font-sans whitespace-normal">{r.name}</TD>
                      <TD className="px-2">{numText(r.pct, 1)} %</TD>
                      <TD className="px-2">{n0(r.kg)}</TD>
                      <TD className="px-2">{r.m3 !== null ? numText(r.m3, 3) : <Dash />}</TD>
                      <TD className="px-2 text-left font-sans whitespace-normal">
                        {!c?.m.refined ? <span className="text-muted">sold as it is</span>
                          : best ? <>{bonusText(best.value)} <span className="text-muted">at {best.station.n}{best.date ? `, updated on UEX ${best.date}` : ""}</span>{" "}
                            <Jump onClick={() => onRefining(raw!)} title={`Every refinery for ${r.name}`}>all refineries</Jump></>
                          : uex ? <span className="text-muted">no bonus reported</span> : <span className="text-muted">refinery data not loaded</span>}
                      </TD>
                    </TR>
                  );
                })}
              </tbody>
            </Table>
          </div>
          {yields.over && <Note className="text-critical-ink">The shares add up to over 100 %: check the scan.</Note>}
          <Note>
            Inert: {numText(yields.inertPct, 1)} % ({n0(yields.inertKg)} kg).{extractor && exInert !== null ? <> Extracting with {extractor.laser!.name} ({signedPct(exInert)} inert) takes in about {n0(yields.inertCollectedKg)} kg of it (estimate).</> : null}
            {" "}The bonus is the refinery's (UEX, player-reported): the method you pick sets the rest of the refined yield, and that is worked out on the game servers.
          </Note>
        </>
      )}
    </Card>
  );
}

function Modifiers({ out, fleet, gadgetName }: { out: ReturnType<typeof fleetOutput>; fleet: FleetSeat[]; gadgetName: string | null }) {
  const on = fleet.filter((s) => s.on && s.laser);
  return (
    <Card id="rc-mods" title="Setup totals" description="The bot's stacking: each seat's power changes and quality are added, then applied to its head's power; resistance and instability changes are multiplied across every seat and the gadget.">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatKPITile size="sm" pill={false} title="Resistance" value={signedPct(out.resistanceMod)} status={out.resistanceMod < 0 ? "nominal" : out.resistanceMod > 0 ? "warning" : "neutral"} />
        <StatKPITile size="sm" pill={false} title="Instability" value={signedPct(out.instabilityMod)} status={out.instabilityMod < 0 ? "nominal" : out.instabilityMod > 0 ? "warning" : "neutral"} />
        <StatKPITile size="sm" pill={false} title="Seats on" value={`${on.length} of ${fleet.length}`} />
        <StatKPITile size="sm" pill={false} title="Gadget" value={gadgetName ?? "None"} />
      </div>
    </Card>
  );
}
