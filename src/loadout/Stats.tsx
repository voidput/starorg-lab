// Stat tiles in sections (Offence, Defence, Power and cooling, Signature, Flight, Quantum). Every tile says whether its
// number is game data or a model choice, and shows its change against the ship's stock build.
import { useId, type ReactNode } from "react";
import type { Flight, Vec3 } from "../build/schema.ts";
import { MODEL, tripTime, type Noticed, type RadarSize } from "../build/stats.ts";
import { k } from "../shared/format.ts";
import { Badge } from "../ui/Badge.tsx";
import { Card, Note } from "../ui/Card.tsx";
import { NumberField } from "../ui/NumberField.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { StatKPITile } from "../ui/StatKPITile.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";
import type { PipStats } from "./lib.ts";

type Src = "data" | "model" | "estimate" | "unconfirmed";
const SRC: Record<Src, { label: string; variant: "nominal" | "warning" | "critical" }> = {
  data: { label: "game data", variant: "nominal" }, model: { label: "model", variant: "warning" }, estimate: { label: "estimate", variant: "warning" }, unconfirmed: { label: "not confirmed live", variant: "critical" },
};

function SrcTag({ src, help }: { src: Src; help?: string }) {
  const b = <Badge variant={SRC[src].variant} tabIndex={help ? 0 : undefined}>{SRC[src].label}</Badge>;
  return help ? <Tooltip content={help} tapToggle>{b}</Tooltip> : b;
}

const fmt = (v: number | null | undefined, unit = "") => (v == null || !Number.isFinite(v) ? "—" : `${k(v)}${unit}`);
function delta(v: number | null | undefined, stock: number | null | undefined, less?: boolean): ReactNode {
  if (v == null || stock == null || Math.abs(v - stock) < 1e-6 * Math.max(1, Math.abs(stock))) return null;
  const d = v - stock;
  return <span className={d > 0 !== !!less ? "text-nominal-ink" : "text-critical-ink"}>{d > 0 ? "+" : "−"}{k(Math.abs(d))} vs stock</span>;
}

/** `less`: a lower number is the better one */
function Tile({ title, value, src, help, note, v, stock, less }: { less?: boolean; title: string; value: ReactNode; src: Src; help?: string; note?: ReactNode; v?: number | null; stock?: number | null }) {
  const d = delta(v, stock, less);
  return (
    <StatKPITile
      title={title} value={value} pill={false} wrapTitle size="sm" className="p-3"
      subtitle={<span className="flex flex-wrap items-center gap-x-2 gap-y-1"><SrcTag src={src} help={help} />{note}{d}</span>}
    />
  );
}

const Grid = ({ children }: { children: ReactNode }) => (
  <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(10.5rem,1fr))]">{children}</div>
);
function Section({ id, title, children, note }: { id: string; title: string; children: ReactNode; note?: ReactNode }) {
  return <Card id={id} title={title}><Grid>{children}</Grid>{note && <Note>{note}</Note>}</Card>;
}

const axes = (v: Vec3 | undefined) => (v ? `${v.x} / ${v.y} / ${v.z}` : "—");

const WHY = { em: "EM", ir: "heat (IR)", cs: "cross section" } as const;
const RADARS = [{ value: "1", label: "Small" }, { value: "2", label: "Medium" }, { value: "3", label: "Large" }];
const dkm = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);

export function StatSections({ s, stock, dist, setDist, seen, seenStock, radar, setRadar }: { seen: Noticed; seenStock: Noticed | null; radar: RadarSize; setRadar: (v: RadarSize) => void; s: PipStats; stock: PipStats | null; dist: number; setDist: (v: number) => void }) {
  const { def, off, pow, cool, sig, qd } = s;
  const f: Flight | null = s.r.ship.flight;
  const distId = useId();
  const st = stock;
  return (
    <>
      <Section id="s-off" title="Offence" note="Missile damage is listed apart and never folded into DPS. Gun numbers come from the Time to kill data (same game build).">
        <Tile title="Burst DPS" value={fmt(off.burst)} src="model" help={`Each gun's DPS is game data; the total is a model choice, every gun firing at once. ${MODEL.dps}`} v={off.burst} stock={st?.off.burst} note={<span>{off.guns} guns</span>} />
        <Tile title="Sustained DPS" value={fmt(off.sustained)} src="model" help={MODEL.dps} v={off.sustained} stock={st?.off.sustained}
          note={off.pips != null ? <span>{off.pips ? `${off.pips} weapon pips, ${Math.round(off.share * 100)}% of draw` : "weapons off"}</span> : undefined} />
        <Tile title="Missiles" value={fmt(off.missileDmg)} src="data" help="Sum of the missiles' damage (game data)." v={off.missileDmg} stock={st?.off.missileDmg} note={<span>{off.missiles} missiles</span>} />
      </Section>
      <Section id="s-def" title="Defence" note={<>{MODEL.sumShields} Faces: {def.faces ?? "—"}. The two-generators regen rule stays a Time to kill option and is not applied here.</>}>
        <Tile title="Shield pool" value={fmt(def.shield)} src="model" help={`Each generator's MaxShieldHealth is game data; adding them up is a model choice. ${MODEL.sumShields}`} v={def.shield} stock={st?.def.shield} note={<span>{def.gens ? `${def.gens} generator${def.gens === 1 ? "" : "s"}` : "shields off"}</span>} />
        <Tile title="Shield regen /s" value={fmt(def.regen)} src="model" help={`${MODEL.sumShields} ${MODEL.bands}`} v={def.regen} stock={st?.def.regen} />
        <Tile title="Armour" value={fmt(def.armor)} src="data" help="Armour health (game data, per-ship record)." v={def.armor} stock={st?.def.armor} />
        <Tile title="Hull" value={fmt(def.hull)} src="model" help="Health of the hull part whose death destroys the ship, read from the vehicle XML (an inference in the dataset)." v={def.hull} stock={st?.def.hull} />
      </Section>
      <Section id="s-power" title="Power and cooling" note={<>At full power the parts ask for: weapons {pow.req.wpn ?? 0}, engines {fmtSeg(s.al.groups.find((g) => g.cat === "thr")?.max ?? null)}, shields {fmtSeg(pow.req.shd)}, coolers {fmtSeg(pow.req.cool)}, radar {fmtSeg(pow.req.rad)}, life support {fmtSeg(pow.req.ls)}, quantum drive {fmtSeg(pow.req.qd)}.</>}>
        <Tile title="Power supply" value={fmt(pow.supply, " seg")} src="data" help="Sum of the power plants' powerOutput (segments)." v={pow.supply} stock={st?.pow.supply} note={<span>{s.al.used} used</span>} />
        <Tile title="Coolant supply" value={fmt(cool.supply)} src="model" help={`Sum of the coolers' coolantOutput × band modifier at the pips they get. ${MODEL.bands} Coolant demand is not in the records, so the page makes no overheat claim.`} v={cool.supply} stock={st?.cool.supply} note={<span>{cool.coolers} cooler{cool.coolers === 1 ? "" : "s"}</span>} />
      </Section>
      <Section id="s-sig" title="Signature" note="Estimates: the files hold no EM or IR curve for pips, and firing or boosting shows you more. How each is worked out is at the bottom of the page.">
        <div className="col-span-full flex flex-wrap items-center gap-2 text-sm text-muted">
          <span id="radar-l">Seen by a radar of size</span>
          <SegmentedControl aria-label="Radar size of the other ship" options={RADARS} value={String(radar)} onValueChange={(v) => setRadar(Number(v) as RadarSize)} />
        </div>
        <Tile title="Noticed head on" value={dkm(seen.front)} src="estimate" help={MODEL.noticed} v={seen.front} stock={seenStock?.front} less note={<span>by {WHY[seen.why]}</span>} />
        <Tile title="From the side" value={dkm(seen.side)} src="estimate" help={MODEL.noticed} v={seen.side} stock={seenStock?.side} less />
        <Tile title="From above" value={dkm(seen.above)} src="estimate" help={MODEL.noticed} v={seen.above} stock={seenStock?.above} less />
        <Tile title="EM" value={fmt(sig.em)} src="estimate" help={`${MODEL.signature} ${MODEL.emission}`} v={sig.em} stock={st?.sig.em} less note={<span>items {k(sig.raw.em)} × {sig.mult.em}</span>} />
        <Tile title="IR" value={fmt(sig.ir)} src="estimate" help={`${MODEL.signature} ${MODEL.emission} IR comes from coolers only in the data.`} v={sig.ir} stock={st?.sig.ir} less note={<span>items {k(sig.raw.ir)} × {sig.mult.ir}</span>} />
        <Tile title="Cross section" value={sig.cs ? fmt(sig.cs.y) : "—"} src="model" help={MODEL.signature}
          note={sig.cs ? <span>front; side {k(sig.cs.x)}, above {k(sig.cs.z)}</span> : undefined} />
      </Section>
      <Card id="s-flight" title="Flight">
        {f ? (
          <>
            <Grid>
              <Tile title="SCM speed" value={fmt(f.scmSpeed, " m/s")} src="data" />
              <Tile title="NAV speed" value={fmt(f.maxSpeed, " m/s")} src="data" />
              <Tile title="Boost forward" value={fmt(f.boostSpeedForward, " m/s")} src="data" />
              <Tile title="Boost backward" value={fmt(f.boostSpeedBackward, " m/s")} src="data" />
              <Tile title="Pitch / yaw / roll" value={`${f.pitch ?? "—"} / ${f.yaw ?? "—"} / ${f.roll ?? "—"}`} src="data" note={<span>°/s</span>} />
              <Tile title="Boost tank" value={fmt(f.boostTank?.max)} src="data" help="Boost capacitor size; the same in both flight-model blocks of the data." note={<span>regen {f.boostTank?.regen ?? "—"}/s after {f.boostTank?.regenDelay ?? "—"} s</span>} />
            </Grid>
            {f.unconfirmed && (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-muted hover:text-fg">Boost multipliers and time to full speed <SrcTag src="unconfirmed" /></summary>
                <Note>From the dataset's new flight-model blocks (afterburnerNew, speedProfile), while the game's enableNewModel flag is off; the older block, likely the live one, is not published. Shown as the data has them, not as in-game numbers. Time to full speed is a dataset field, not an in-game acceleration; the page shows no acceleration figure.</Note>
                <dl className="m-0 mt-2 grid gap-x-4 gap-y-1 font-mono text-xs sm:grid-cols-[14rem_1fr]">
                  {f.unconfirmed.positiveLinearTimeToFullSpeed && <><dt className="text-muted">time to full speed + (x / y / z)</dt><dd className="m-0">{axes(f.unconfirmed.positiveLinearTimeToFullSpeed)} s</dd></>}
                  {f.unconfirmed.negativeLinearTimeToFullSpeed && <><dt className="text-muted">time to full speed − (x / y / z)</dt><dd className="m-0">{axes(f.unconfirmed.negativeLinearTimeToFullSpeed)} s</dd></>}
                  {Object.entries(f.unconfirmed.boost ?? {}).map(([key, x]) => (
                    <div key={key} className="contents"><dt className="text-muted">boost.{key}</dt><dd className="m-0">{typeof x === "number" ? x : axes(x)}</dd></div>
                  ))}
                </dl>
              </details>
            )}
            <Note>Thrust and mass are not turned into an acceleration: thrust over mass is not the in-game figure. Engine pips change no flight number here: what they do to speed and turning is not in the files as a figure.</Note>
          </>
        ) : <p className="m-0 text-sm text-muted">This ship has no flight data in the game data.</p>}
      </Card>
      <Card id="s-qt" title="Quantum">
        {qd ? (
          <>
            <Grid>
              <Tile title="Speed" value={fmt(qd.speed, " m/s")} src="data" help="driveSpeed as the data has it." v={qd.speed} stock={st?.qd?.speed} />
              <Tile title="Spool" value={`${qd.spool} s`} src="data" v={qd.spool} stock={st?.qd?.spool} less />
              <Tile title="Cooldown" value={`${qd.cooldown} s`} src="data" v={qd.cooldown} stock={st?.qd?.cooldown} less />
              <Tile title="Fuel use" value={String(qd.fuelReq)} src="data" help="quantumFuelRequirement; its distance unit is not settled." v={qd.fuelReq} stock={st?.qd?.fuelReq} less />
              <Tile title="Range (relative)" value={qd.range != null ? fmt(qd.range) : "—"} src="model" help={MODEL.quantum} note={<span>tank {qd.tank ?? "—"}</span>} v={qd.range} stock={st?.qd?.range} />
              <Tile title="Trip time" value={fmtTime(tripTime(dist * 1e9, qd.speed, qd.accel))} src="model" help={MODEL.quantum}
                note={<span className="flex items-center gap-1"><label htmlFor={distId}>for</label>
                  <NumberField id={distId} value={dist} onValueChange={(v) => setDist(v && v > 0 ? v : 1)} min={0.001} max={1000} step={1} size="sm" className="w-20" aria-label="Trip distance in gigametres" /> Gm</span>} />
            </Grid>
            <Note>Range is tank ÷ fuel requirement, a figure to compare drives with, not a distance.</Note>
          </>
        ) : <p className="m-0 text-sm text-muted">No quantum drive on this ship in the game data.</p>}
      </Card>
    </>
  );
}

const fmtSeg = (v: number | null) => (v == null ? "unknown" : `${k(v)}`);
function fmtTime(t: number) {
  if (!(t > 0)) return "—";
  if (t < 120) return `${t.toFixed(1)} s`;
  const m = Math.floor(t / 60), s = Math.round(t % 60);
  return `${m} min ${s} s`;
}
