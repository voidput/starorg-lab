// Stat tiles in sections (Offence, Defence, Power and cooling, Signature, Flight, Quantum). Every tile says whether its
// number is game data or a model choice, and shows its change against the ship's stock build.
import { useId, type ReactNode } from "react";
import type { Flight, Vec3 } from "../build/schema.ts";
import { MODEL, tripTime } from "../build/stats.ts";
import { k } from "../shared/format.ts";
import { Badge } from "../ui/Badge.tsx";
import { Card, Note } from "../ui/Card.tsx";
import { NumberField } from "../ui/NumberField.tsx";
import { StatKPITile } from "../ui/StatKPITile.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";
import type { Stats } from "./lib.ts";

type Src = "data" | "model" | "unconfirmed";
const SRC: Record<Src, { label: string; variant: "nominal" | "warning" | "critical" }> = {
  data: { label: "game data", variant: "nominal" }, model: { label: "model", variant: "warning" }, unconfirmed: { label: "not confirmed live", variant: "critical" },
};

function SrcTag({ src, help }: { src: Src; help?: string }) {
  const b = <Badge variant={SRC[src].variant} tabIndex={help ? 0 : undefined}>{SRC[src].label}</Badge>;
  return help ? <Tooltip content={help} tapToggle>{b}</Tooltip> : b;
}

const fmt = (v: number | null | undefined, unit = "") => (v == null || !Number.isFinite(v) ? "—" : `${k(v)}${unit}`);
function delta(v: number | null | undefined, stock: number | null | undefined): ReactNode {
  if (v == null || stock == null || Math.abs(v - stock) < 1e-6 * Math.max(1, Math.abs(stock))) return null;
  const d = v - stock;
  return <span className={d > 0 ? "text-nominal-ink" : "text-critical-ink"}>{d > 0 ? "+" : "−"}{k(Math.abs(d))} vs stock</span>;
}

function Tile({ title, value, src, help, note, v, stock }: { title: string; value: ReactNode; src: Src; help?: string; note?: ReactNode; v?: number | null; stock?: number | null }) {
  const d = delta(v, stock);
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

export function StatSections({ s, stock, dist, setDist }: { s: Stats; stock: Stats | null; dist: number; setDist: (v: number) => void }) {
  const { def, off, pow, cool, sig, qd } = s;
  const f: Flight | null = s.r.ship.flight;
  const distId = useId();
  const st = stock;
  const short = pow.supply < pow.total;
  return (
    <>
      <Section id="s-off" title="Offence" note="Missile damage is listed apart and never folded into DPS. Gun numbers come from the Time to kill data (same game build).">
        <Tile title="Burst DPS" value={fmt(off.burst)} src="model" help={`Each gun's DPS is game data; the total is a model choice, every gun firing at once. ${MODEL.dps}`} v={off.burst} stock={st?.off.burst} note={<span>{off.guns} guns</span>} />
        <Tile title="Sustained DPS" value={fmt(off.sustained)} src="model" help={MODEL.dps} v={off.sustained} stock={st?.off.sustained}
          note={off.pips != null ? <span>{off.pips} weapon pips, {Math.round(off.share * 100)}% of draw</span> : undefined} />
        <Tile title="Missiles" value={fmt(off.missileDmg)} src="data" help="Sum of the missiles' damage (game data)." v={off.missileDmg} stock={st?.off.missileDmg} note={<span>{off.missiles} missiles</span>} />
      </Section>
      <Section id="s-def" title="Defence" note={<>{MODEL.sumShields} Faces: {def.faces ?? "—"}. The two-generators regen rule stays a Time to kill option and is not applied here.</>}>
        <Tile title="Shield pool" value={fmt(def.shield)} src="model" help={`Each generator's MaxShieldHealth is game data; adding them up is a model choice. ${MODEL.sumShields}`} v={def.shield} stock={st?.def.shield} note={<span>{def.gens} generator{def.gens === 1 ? "" : "s"}</span>} />
        <Tile title="Shield regen /s" value={fmt(def.regen)} src="model" help={`${MODEL.sumShields} ${MODEL.bands} ${MODEL.fullPower}`} v={def.regen} stock={st?.def.regen} />
        <Tile title="Armour" value={fmt(def.armor)} src="data" help="Armour health (game data, per-ship record)." v={def.armor} stock={st?.def.armor} />
        <Tile title="Hull" value={fmt(def.hull)} src="model" help="Health of the hull part whose death destroys the ship, read from the vehicle XML (an inference in the dataset)." v={def.hull} stock={st?.def.hull} />
      </Section>
      <Section id="s-power" title="Power and cooling" note={<>Requests at full power: weapons {pow.req.wpn ?? 0} pips, shields {fmtSeg(pow.req.shd)}, coolers {fmtSeg(pow.req.cool)}, radar {fmtSeg(pow.req.rad)}, quantum {fmtSeg(pow.req.qd)}, life support {fmtSeg(pow.req.ls)}; thrusters unknown (flight-controller power is not in the data). Weapons ask for the ship's weapon pool; guns and quantum drives ask in standard units, whose scale to segments is unknown. Pip allocation comes in a later version of this page.</>}>
        <Tile title="Power supply" value={fmt(pow.supply, " seg")} src="data" help="Sum of the power plants' powerOutput (segments)." v={pow.supply} stock={st?.pow.supply} />
        <Tile title="Asked at full power" value={fmt(pow.total, " seg")} src="model" help={`${MODEL.fullPower} ${MODEL.bands}`} v={pow.total} stock={st?.pow.total}
          note={short ? <span className="text-warning-ink">{k(pow.total - pow.supply)} over supply</span> : <span>within supply</span>} />
        <Tile title="Coolant supply" value={fmt(cool.supply)} src="model" help={`Sum of the coolers' coolantOutput × band modifier. ${MODEL.fullPower} Coolant demand is not in the records, so the page makes no overheat claim.`} v={cool.supply} stock={st?.cool.supply} note={<span>{cool.coolers} cooler{cool.coolers === 1 ? "" : "s"}</span>} />
      </Section>
      <Section id="s-sig" title="Signature" note={<>{MODEL.signature} No detection range here: the stealth page owns that.{sig.unattributed?.em ? <> The dataset's own estimate for the ship online is {k(sig.unattributed.em)} EM more than its listed items (thruster records, listed by count only); that remainder is not in the EM figure.</> : null}</>}>
        <Tile title="EM" value={fmt(sig.em)} src="model" help={MODEL.signature} v={sig.em} stock={st?.sig.em} note={<span>items {k(sig.raw.em)} × {sig.mult.em}</span>} />
        <Tile title="IR" value={fmt(sig.ir)} src="model" help={`${MODEL.signature} IR comes from coolers only in the data.`} v={sig.ir} stock={st?.sig.ir} note={<span>items {k(sig.raw.ir)} × {sig.mult.ir}</span>} />
        <Tile title="Cross section" value={sig.cs ? fmt(Math.max(sig.cs.x, sig.cs.y, sig.cs.z)) : "—"} src="model" help={`${MODEL.signature} The tile shows the largest axis.`}
          note={sig.cs ? <span>x {k(sig.cs.x)} · y {k(sig.cs.y)} · z {k(sig.cs.z)}</span> : undefined} />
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
            <Note>Thrust and mass are not turned into an acceleration: thrust over mass is not the in-game figure. Thruster pips change no number here.</Note>
          </>
        ) : <p className="m-0 text-sm text-muted">This ship has no flight data in the game data.</p>}
      </Card>
      <Card id="s-qt" title="Quantum">
        {qd ? (
          <>
            <Grid>
              <Tile title="Speed" value={fmt(qd.speed, " m/s")} src="data" help="driveSpeed as the data has it." v={qd.speed} stock={st?.qd?.speed} />
              <Tile title="Spool" value={`${qd.spool} s`} src="data" v={qd.spool} stock={st?.qd?.spool} />
              <Tile title="Cooldown" value={`${qd.cooldown} s`} src="data" v={qd.cooldown} stock={st?.qd?.cooldown} />
              <Tile title="Fuel use" value={String(qd.fuelReq)} src="data" help="quantumFuelRequirement; its distance unit is not settled." v={qd.fuelReq} stock={st?.qd?.fuelReq} />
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
