import { useState } from "react";
import type { Dispatch, ReactNode } from "react";
import { CALIBRATED_SCALE, CALIBRATIONS, DEFAULT_MODEL, LEGACY_MODEL, lockNeed, shipSignal, type LockResult, type Missile, type Model, type Pose, type SalvoResult, type Ship } from "../cm.ts";
import { baseEM, baseIR, cmNameId, k, launchFor, launcherFor, misLabel, MODES, ownMissiles, SIGNAME, type Index, type Mode, fitMissiles, salvoGap, salvoSize } from "./lib.ts";
import { SLIDERS, sliderMax, sliderMin, type Sel, type SliderKey, type SliderState } from "./state.ts";
import { Badge } from "../ui/Badge.tsx";
import { Note } from "../ui/Card.tsx";
import { Combobox, type ComboOption } from "../ui/Combobox.tsx";
import { SectionHeading } from "../ui/SectionHeading.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { SliderRow } from "../ui/Slider.tsx";
import { Switch } from "../ui/Switch.tsx";
import { Button } from "../ui/Button.tsx";
import { shipPage } from "../shared/shipPage.ts";

/** model switches + master mode as the page holds them (persisted in the saved view) */
export interface ModelView {
  /** trackingSignalMin multiplier per seeker type (Model.minScaleBy) */
  irScale: number; emScale: number; csScale: number;
  roll: Model["roll"];
  /** amplifier on the lock check (Model.ampOnLock) */
  amp: boolean;
  /** amplifier on the decoy pull test (Model.ampOnPull) */
  ampPull: boolean;
  falloff: NonNullable<Model["falloffMode"]>; decSig: NonNullable<Model["decoySigSource"]>;
  nFrame: NonNullable<Model["noiseFrame"]>; nMode: NonNullable<Model["noiseMode"]>;
  /** lockingAngle read as the full cone (Model.lockAngleIsFull) */
  coneFull: boolean;
  /** target master mode (Pose.mode) */
  mode: Mode;
  /** countermeasure launcher fire rate / cooldown limit bursts (SalvoOpts.launcher) */
  cml: boolean;
  /** unarmed / out-of-reach missiles count as misses (SalvoOpts.kinematics) */
  kin: boolean;
  /** maxTimesCanMiss −1 re-acquires (SalvoOpts.reacquire) */
  reacq: boolean;
}
export const MODEL_DEFAULT: ModelView = {
  irScale: CALIBRATED_SCALE.ir ?? 1000, emScale: CALIBRATED_SCALE.em ?? 1000, csScale: CALIBRATED_SCALE.cs ?? 1000, roll: DEFAULT_MODEL.roll, amp: DEFAULT_MODEL.ampOnLock, ampPull: DEFAULT_MODEL.ampOnPull !== false,
  falloff: "logistic", decSig: "type", nFrame: "world", nMode: "lure", coneFull: false, mode: "scm", cml: true, kin: false, reacq: true,
};
/** presets: model switches + master mode. Legacy = main's pre-audit numbers: per-decoy roll, no amplifier on the pull,
 * every component counted ("All on"), noise cloud riding along with you (ship frame) */
const DEFAULT: Partial<ModelView> = { irScale: MODEL_DEFAULT.irScale, emScale: MODEL_DEFAULT.emScale, csScale: MODEL_DEFAULT.csScale, roll: MODEL_DEFAULT.roll, ampPull: MODEL_DEFAULT.ampPull, mode: MODEL_DEFAULT.mode, nFrame: MODEL_DEFAULT.nFrame, cml: MODEL_DEFAULT.cml };
const LEGACY: Partial<ModelView> = { irScale: 1000, emScale: 1000, csScale: 1000, roll: LEGACY_MODEL.roll, ampPull: LEGACY_MODEL.ampOnPull !== false, mode: "all", nFrame: "ship", cml: false };
const isPreset = (mv: ModelView, p: Partial<ModelView>) => (Object.keys(p) as (keyof ModelView)[]).every((key) => mv[key] === p[key]);

export interface ControlsProps {
  ix: Index; sel: Sel; s: Ship; t: Ship; m: Missile; md: Model; p: Pose; lock: LockResult; r: SalvoResult;
  sliders: SliderState; dispatch: Dispatch<{ t: "set"; k: SliderKey; v: number } | { t: "reset"; k: SliderKey } | { t: "setMany"; vals: Partial<Record<SliderKey, number>> }>;
  onShip: (id: string) => void; onAtk: (id: string) => void; onMis: (id: string) => void;
  onDec: (id: string) => void; onNoi: (id: string) => void; onMode: (m: Mode) => void;
  mv: ModelView; setMv: (p: Partial<ModelView>) => void;
  buildLine: string;
  /** game version on screen, for the link to the ship page */
  channel: string;
}

const ASPECTS = [["Nose", 0, 0], ["Side", 90, 0], ["Tail", 180, 0], ["Top", 0, 90], ["Oblique", 45, 30]] as const;

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-x-2 py-0.5">
    <span className="text-xs text-fg/85">{label}</span>
    {children}
  </div>
);
const SCALE_KEY = { Infrared: "irScale", Electromagnetic: "emScale", CrossSection: "csScale" } as const;
const numCls = "h-8 w-24 rounded-md border border-line bg-void/70 px-2 font-mono text-xs tabular-nums text-fg focus-visible:outline-2 focus-visible:outline-accent-400";
/** one seeker type's trackingSignalMin multiplier, with reset to the calibrated default */
function ScaleRow({ label, value, def, onChange }: { label: string; value: number; def: number; onChange: (x: number) => void }) {
  return (
    <Row label={label}>
      <span className="flex items-center gap-2">
        <input type="number" min={1} step={1} value={Math.round(value)} aria-label={`${label} (trackingSignalMin multiplier)`} className={numCls}
          onChange={(e) => { const x = +e.target.value; if (Number.isFinite(x) && x > 0) onChange(x); }} />
        <Button size="sm" disabled={Math.round(value) === Math.round(def)} onClick={() => onChange(def)} title={`Reset to ×${Math.round(def)}`}>×{Math.round(def)}</Button>
      </span>
    </Row>
  );
}
/** enter the HUD signal at which this missile locked in game → sets that seeker type's scale */
function Calibrate({ m, onSet }: { m: Missile; onSet: (key: (typeof SCALE_KEY)[keyof typeof SCALE_KEY], x: number) => void }) {
  const [obs, setObs] = useState("");
  const x = +obs * 1000;
  const ok = Number.isFinite(x) && x > 0 && m.signalMin > 0;
  return (
    <Row label="Calibrate">
      <span className="flex flex-wrap items-center gap-2 text-xs text-fg/85">
        {m.name.replace(/ (Missile|Torpedo)$/, "")} locked at
        <input type="number" min={0} step={0.1} value={obs} placeholder="7.2" aria-label={`Target ${m.signal} (k) at which ${m.name} locked in game`} className={numCls + " w-16"} onChange={(e) => setObs(e.target.value)} />
        k {SIGNAME[m.signal]}
        <Button size="sm" disabled={!ok} onClick={() => onSet(SCALE_KEY[m.signal], x / m.signalMin)}>Set {SIGNAME[m.signal]} ×{ok ? Math.round(x / m.signalMin) : "…"}</Button>
      </span>
    </Row>
  );
}
const Group = ({ title, extra, children, first }: { title: ReactNode; extra?: ReactNode; children: ReactNode; first?: boolean }) => (
  <div className={first ? "" : "mt-4 border-t border-line pt-3"}>
    <SectionHeading as="h3" action={extra}>{title}</SectionHeading>
    {children}
  </div>
);

/** Left control rail: attacker, target, signals, countermeasures, model switches. */
export function Controls({ ix, sel, s, t, m, md, p, lock, r, sliders, dispatch, onShip, onAtk, onMis, onDec, onNoi, onMode, mv, setMv, buildLine, channel }: ControlsProps) {
  const S = (key: SliderKey) => {
    const d = SLIDERS[key];
    return (
      <SliderRow
        label={d.label} help={d.help} min={sliderMin(sliders, key)} max={sliderMax(sliders, key)} step={d.step} fmt={d.fmt}
        value={sliders.v[key]} base={sliders.base[key]} resetHint={d.resetHint}
        onChange={(v) => dispatch({ t: "set", k: key, v })} onReset={() => dispatch({ t: "reset", k: key })}
      />
    );
  };
  // mode goes through onMode so the EM / IR sliders rebase to the new mode's baseline
  const applyPreset = ({ mode, ...rest }: Partial<ModelView>) => { setMv(rest); if (mode) onMode(mode); };
  const atk = ix.ship.get(sel.atk);
  const own = ownMissiles(ix, sel.atk);
  const ownIds = new Set(own.map((x) => x.m.id));
  const lim = launchFor(ix, sel.atk, m);
  const torp = m.kind === "torpedo" || m.size >= 6;
  const v = sliders.v;
  const size = salvoSize(v.vol, lim.ctl.maxArmed), gap = salvoGap(lim.ctl.cooldown, m.armTime);
  const vols = Math.ceil(v.n / size), last = v.n - (vols - 1) * size;

  const atkOpts: ComboOption[] = [{ value: "", label: "— any (pick a missile) —" }].concat(
    ix.D.ships.filter((x) => x.missiles.length).map((x) => ({ value: x.id, label: `${x.name} · ${x.missiles.reduce((a, y) => a + y.count, 0)} ord.${x.optional ? " (optional module)" : ""}` })),
  );
  // with an attacker: only what its racks accept (default loadout first); without one: everything
  const fits = atk ? fitMissiles(ix, atk.id) : [];
  const misOpts: ComboOption[] = atk ? [
    ...own.map((x) => ({ value: x.m.id, label: `${x.count}× ${misLabel(x.m)}`, group: `On ${atk.name}` })),
    ...fits.map((x) => ({ value: x.m.id, label: `≤${x.slots}× ${misLabel(x.m)}`, group: `Also fits ${atk.name}` })),
  ] : [
    ...ix.D.missiles.filter((x) => x.kind === "missile" && !ownIds.has(x.id)).map((x) => ({ value: x.id, label: misLabel(x), group: "Missiles" })),
    ...ix.D.missiles.filter((x) => x.kind === "torpedo" && !ownIds.has(x.id)).map((x) => ({ value: x.id, label: misLabel(x), group: "Torpedoes" })),
  ];
  const shipOpts: ComboOption[] = ix.D.ships.map((x) => ({ value: x.id, label: `${x.name} (S${x.size})` }));
  const cmOpts = (type: "decoy" | "noise") => [{ value: "none", label: "none" }].concat(
    ix.D.countermeasures.filter((c) => c.type === type).map((c) => ({ value: c.id, label: cmNameId(c.id).replace(/ (flare|noise)$/, "") })),
  );
  const cms = s.cm.map((e) => `${e.count}× ${cmNameId(e.ammo)}`).join(", ") || "none";
  const lDec = mv.cml ? launcherFor(s, sel.dec) : undefined, lNoi = mv.cml ? launcherFor(s, sel.noi) : undefined;
  const lText = (l: NonNullable<typeof lDec>) => `${l.launchers}× launcher, ${l.fireRate}/min${l.mode === "burst" ? `, ${l.cooldown} s cooldown` : ", single shots"}`;

  return (
    <div className="text-sm">
      <Group first title="Attacker (who fires)">
        <Row label="Ship"><Combobox id="atk" aria-label="Attacker ship" options={atkOpts} value={sel.atk} onValueChange={onAtk} /></Row>
        <Note className="mb-1.5">{atk ? <>{atk.optional ? <>With the optional <b>{atk.optional.name}</b> (not stock)</> : "Loadout"}: {own.map((x) => `${x.count}× ${x.m.name}`).join(", ")}</> : "No attacker ship: any missile, default controller limits."}</Note>
        <Row label="Missile"><Combobox id="mis" aria-label="Missile" options={misOpts} value={sel.mis} onValueChange={onMis} /></Row>
        <Note className="mb-1.5 font-mono">
          {m.kind} · {SIGNAME[m.signal]} · min {k(lockNeed(m, md))} · lock {m.lockTime}s in {m.lockAngle}° · {k(m.lockRangeMin)}–{k(m.lockRangeMax)} m<br />
          {m.speed} m/s · turn {m.turnRate}°/s · resil {m.resilienceMin}–{m.resilienceMax} · amp ×{m.amplifier} · res. radius {m.resolutionRadius} m · {k(m.damageTotal)} dmg
        </Note>
        <p id="launch-limits" className="mb-1.5 rounded-md border border-line bg-void/50 px-2 py-1.5 text-xs leading-snug text-fg/85">
          <b className="font-semibold text-fg">{atk ? `${atk.name.replace(/^\S+ /, "")} ${torp ? "torpedo" : "missile"} controller` : "Any attacker (default controller)"}</b>
          : max <b className="font-semibold text-accent-300">{lim.ctl.maxArmed}</b> armed, <b className="font-semibold text-accent-300">{lim.ctl.cooldown} s</b> cooldown
          {atk && !lim.known && <span className="text-muted"> (no controller record: defaults)</span>}
        </p>
        {S("n")}
        {S("vol")}
        <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-x-2 min-h-8 text-xs">
          <span className="text-fg/85">Between salvos</span>
          <span className="font-mono text-muted tabular-nums" title="Not a player choice: launchCooldownTime of the missile controller, and no sooner than the missile's armTime">{gap} s <span className="text-muted/80">(cooldown {lim.ctl.cooldown} s, arm {m.armTime} s)</span></span>
        </div>
        <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-x-2 min-h-8 text-xs">
          <span className="text-fg/85">In a salvo</span>
          <span className="font-mono text-muted tabular-nums" title="SCItemMissileRackParams.launchDelay (shortest of the attacker's racks)">{lim.rackDelay} s apart (rack delay)</span>
        </div>
        <Note className="mt-0 mb-1 font-mono" id="volley-note">
          {v.n} = {vols} salvo{vols > 1 ? "s" : ""} of {Math.min(size, v.n)}{vols > 1 && last !== size ? ` (last ${last})` : ""} · last launch {((vols - 1) * gap + (last - 1) * lim.rackDelay).toFixed(2)} s
        </Note>
        {S("range")}{S("clos")}{S("obs")}
      </Group>

      <Group title="Target (who gets shot)">
        <Row label="Ship"><Combobox id="ship" aria-label="Target ship" options={shipOpts} value={sel.ship} onValueChange={onShip} /></Row>
        <Note className="font-mono">
          {s.role ?? ""} · {s.bbox.y}×{s.bbox.x}×{s.bbox.z} m (L×W×H) · SCM {s.scm} m/s · <a href={shipPage(s.id, channel)} className="text-accent-300 hover:underline">Ship page</a><br />
          base ({mv.mode.toUpperCase()}) IR {k(baseIR(s, mv.mode))} · EM {k(baseEM(s, mv.mode))} · CS side/nose/top {k((s.cs?.x ?? 0) * s.mult.cs)} / {k((s.cs?.y ?? 0) * s.mult.cs)} / {k((s.cs?.z ?? 0) * s.mult.cs)}<br />
          shield {k(s.shield)} + armor {k(s.armor)} · CMs: {cms}
        </Note>
      </Group>

      <Group title="Target signals" extra="default loadout · ↺ restores">
        <Row label="Master mode">
          <SegmentedControl fullWidth aria-label="Master mode" value={mv.mode} onValueChange={onMode} options={MODES} />
        </Row>
        {S("irA")}{S("emA")}{S("csM")}
        <div className="my-1.5 flex flex-wrap gap-1" role="group" aria-label="Aspect presets">
          {ASPECTS.map(([lab, az, el]) => (
            <Button key={lab} active={v.az === az && v.el === el} onClick={() => dispatch({ t: "setMany", vals: { az, el } })}>{lab}</Button>
          ))}
        </div>
        {S("az")}{S("el")}{S("spd")}
        <Note className="font-mono">
          Missile sees: IR <b>{k(shipSignal(t, "Infrared", p))}</b> · EM <b>{k(shipSignal(t, "Electromagnetic", p))}</b> · CS <b>{k(shipSignal(t, "CrossSection", p))}</b>
        </Note>
      </Group>

      <Group title="Target countermeasures">
        <Note className="mt-0 mb-1.5">Flares / Noise # = how many are on board (stock). Burst = how many go out per press.</Note>
        <Row label="Decoy"><SegmentedControl fullWidth aria-label="Decoy" value={sel.dec || "none"} onValueChange={(x) => onDec(x === "none" ? "" : x)} options={cmOpts("decoy")} /></Row>
        {S("fl")}{S("flB")}
        <Row label="Noise"><SegmentedControl fullWidth aria-label="Noise" value={sel.noi || "none"} onValueChange={(x) => onNoi(x === "none" ? "" : x)} options={cmOpts("noise")} /></Row>
        {S("ns")}{S("nsB")}
        {(lDec || lNoi) && (
          <Note className="font-mono">
            {lDec && <span className="block">flares: {lText(lDec)}</span>}
            {lNoi && <span className="block">noise: {lText(lNoi)}</span>}
          </Note>
        )}
        <Note className="[&_b]:text-accent-300">
          {lock.ok ? [r.decoy, r.noise].map((sc, i) => !sc ? null : (
            <span key={i} className="block">
              {!isFinite(sc.recBurst) || (md.roll === "flare" && sc.plan.pOne <= 0) ? `${i ? "Noise" : "Flares"}: can't pull it at this signal.` :
                <>{i ? "Noise" : "Flares"}: set burst <b>{sc.recBurst}</b>, press every {(sc.spacing ?? sc.plan.window).toFixed(1)} s, {isFinite(sc.presses) ? sc.presses : "∞"} press{sc.presses > 1 ? "es" : ""} = {isFinite(sc.presses) ? sc.recBurst * sc.presses : "∞"}.</>}
            </span>
          )) : "Can't lock you: no countermeasures needed."}
        </Note>
        {S("acc")}{S("goal")}
      </Group>

      <Group title={<>Model assumptions <Badge variant="warning">hypothesis</Badge></>}>
        <div className="mb-1.5 flex flex-wrap items-center gap-1" role="group" aria-label="Model preset">
          <span className="mr-1 text-xs text-fg/85">Preset</span>
          <Button active={isPreset(mv, DEFAULT)} onClick={() => applyPreset(DEFAULT)}
            title="RSI 3.12 / 3.14 notes: decoys stack (one resilience roll per missile), target amplified as the lock builds; SCM, noise cloud stays put">Default</Button>
          <Button active={isPreset(mv, LEGACY)} onClick={() => applyPreset(LEGACY)} title="Legacy model (the pre-audit numbers): per-decoy roll, no amplifier on the pull, master mode All on, noise cloud rides along, no launcher fire-rate limit">Legacy model</Button>
        </div>
        <ScaleRow label="IR lock ×" value={mv.irScale} def={MODEL_DEFAULT.irScale} onChange={(x) => setMv({ irScale: x })} />
        <ScaleRow label="EM lock ×" value={mv.emScale} def={MODEL_DEFAULT.emScale} onChange={(x) => setMv({ emScale: x })} />
        <ScaleRow label="CS lock ×" value={mv.csScale} def={MODEL_DEFAULT.csScale} onChange={(x) => setMv({ csScale: x })} />
        <Note className="mt-0 mb-1">Lock need = trackingSignalMin × this. Calibrated: {CALIBRATIONS.map((c) => `${c.source} (${c.channel.toUpperCase()} ${c.build}) → IR ×${(c.observed / c.signalMin).toFixed(0)}`).join("; ")}. EM / CS: no reading yet. The scale may be shared by every seeker type (unconfirmed).</Note>
        <div className="mb-1 flex flex-wrap gap-2">
          <Button size="sm" disabled={Math.round(mv.emScale) === Math.round(mv.irScale) && Math.round(mv.csScale) === Math.round(mv.irScale)}
            onClick={() => setMv({ emScale: mv.irScale, csScale: mv.irScale })}
            title="Unconfirmed: assume EM and CS seekers use the same multiplier as the calibrated IR one">Use IR ×{Math.round(mv.irScale)} for EM + CS</Button>
          <Button size="sm" disabled={Math.round(mv.emScale) === 1000 && Math.round(mv.csScale) === 1000}
            onClick={() => setMv({ emScale: 1000, csScale: 1000 })} title="EM and CS back to the ×1000 guess">EM + CS ×1000</Button>
        </div>
        <Calibrate m={m} onSet={(key, x) => setMv({ [key]: x } as Partial<ModelView>)} />
        <Row label="Resilience">
          <SegmentedControl fullWidth aria-label="Resilience roll" value={mv.roll} onValueChange={(x) => setMv({ roll: x })}
            options={[{ value: "stack", label: "decoys stack", title: "decoys inside the radius add up, one roll per missile (default)" }, { value: "flare", label: "per decoy", title: "each decoy rolls resilience on its own (legacy)" }]} />
        </Row>
        <Switch label="Amplifier on the decoy pull (as lock builds)" checked={mv.ampPull} onCheckedChange={(x) => setMv({ ampPull: x })} />
        <Switch label="Amplifier also on the lock check" checked={mv.amp} onCheckedChange={(x) => setMv({ amp: x })} />
        {S("lq")}
        <Row label="Decoy falloff">
          <SegmentedControl fullWidth aria-label="Decoy falloff" value={mv.falloff} onValueChange={(x) => setMv({ falloff: x })}
            options={[{ value: "logistic", label: "smooth", title: "weight 1 / (1 + (d/R)^power) (default; shape invented)" }, { value: "hard", label: "hard edge", title: "1 inside the resolution radius, 0 outside" }]} />
        </Row>
        <Row label="Decoy signal">
          <SegmentedControl fullWidth aria-label="Decoy signature source" value={mv.decSig} onValueChange={(x) => setMv({ decSig: x })}
            options={[{ value: "type", label: "typeParams", title: "Start / End signature of the ammo (default)" }, { value: "base", label: "base sig.", title: "the ammo's baseSignatureParams (lower)" }]} />
        </Row>
        <Row label="Noise cloud">
          <SegmentedControl fullWidth aria-label="Noise cloud frame" value={mv.nFrame} onValueChange={(x) => setMv({ nFrame: x })}
            options={[{ value: "world", label: "stays put", title: "the cloud stops where it bursts and you fly on at Your speed (default)" }, { value: "ship", label: "rides along", title: "old reading: the cloud moves with you" }]} />
        </Row>
        <Row label="Noise role">
          <SegmentedControl fullWidth aria-label="Noise role" value={mv.nMode} onValueChange={(x) => setMv({ nMode: x })}
            options={[{ value: "lure", label: "lure", title: "the cloud's signal competes like a decoy (default)" }, { value: "damp", label: "masks you", title: "inside the cloud your signal is hidden (0/1: masks you or not)" }]} />
        </Row>
        <Switch label="lockingAngle is the full cone" checked={mv.coneFull} onCheckedChange={(x) => setMv({ coneFull: x })} />
        <Switch label="CM launcher fire rate limits bursts" checked={mv.cml} onCheckedChange={(x) => setMv({ cml: x })} />
        <Switch label="Missile re-acquires after a decoy (−1)" checked={mv.reacq} onCheckedChange={(x) => setMv({ reacq: x })} />
        <Switch label="Too close / too far = miss" checked={mv.kin} onCheckedChange={(x) => setMv({ kin: x })} />
        <Note>
          <b>Decoys stack</b>: decoys add up, one roll per missile (RSI 3.12: the number deployed drives spoof chance). <b>Per decoy</b>: each rolls on its own.
          {" "}<b>Amplifier on the pull</b>: you count as signal × 1 → lockSignalAmplifier as the lock builds (RSI 3.14). <b>Legacy model</b> = per decoy, no amplifier, All on, noise rides along, no launcher limit (old numbers).
        </Note>
        <Note>{buildLine}<br />Baselines are game data. How the game <i>combines</i> them is not published; these switches pick between readings. See the glossary.</Note>
      </Group>
    </div>
  );
}
