// The ship's shape: a radar of how it places on seven counts, with a rival's over it. Numbers from shapeOf (./model.ts).
import { useMemo, useState } from "react";
import { Combobox } from "../ui/Combobox.tsx";
import { AXES, family, rivals, shapeOf, type ShipRow } from "./model.ts";

const W = 340, H = 268, CX = W / 2, CY = H / 2 + 2, R = 92;
const at = (i: number, v: number): [number, number] => { const a = (i / AXES.length) * 2 * Math.PI - Math.PI / 2; return [CX + Math.cos(a) * R * v, CY + Math.sin(a) * R * v]; };
const poly = (vs: number[]) => vs.map((v, i) => at(i, v).map((x) => x.toFixed(1)).join(",")).join(" ");

export function Shape({ r, rows, peers, among }: { r: ShipRow; rows: ShipRow[]; peers: ShipRow[]; among: string }) {
  const [vs, setVs] = useState("");
  const others = useMemo(() => [...family(rows, r).filter((x) => !x.special), ...rivals(rows, r)], [rows, r]);
  const other = others.find((x) => x.id === vs);
  const mine = useMemo(() => shapeOf(r, peers), [r, peers]);
  const theirs = useMemo(() => (other ? shapeOf(other, peers.includes(other) ? peers : [...peers, other]) : null), [other, peers]);
  const pct = (v: number | null) => (v === null ? "no data" : `${Math.round(v * 100)}%`);
  return (
    <div className="min-w-0">
      <div className="chart mx-auto max-w-[26rem]">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Share of ${among} the ${r.name} equals or beats: ${AXES.map((a, i) => `${a.label} ${pct(mine[i])}`).join(", ")}`}>
          {[0.25, 0.5, 0.75, 1].map((v) => <polygon key={v} points={poly(AXES.map(() => v))} fill="none" stroke="var(--color-line)" strokeDasharray={v === 0.5 ? "4 4" : undefined} strokeWidth={v === 0.5 ? 1.5 : 1} />)}
          {AXES.map((a, i) => { const [x, y] = at(i, 1); return <line key={a.key} x1={CX} y1={CY} x2={x} y2={y} stroke="var(--color-line-soft)" />; })}
          {theirs && <polygon points={poly(theirs.map((v) => v ?? 0))} fill="none" stroke="var(--color-chart-2)" strokeWidth={2} strokeDasharray="6 4" />}
          <g className="ship-shape"><polygon points={poly(mine.map((v) => v ?? 0))} fill="color-mix(in srgb, var(--color-chart-1) 22%, transparent)" stroke="var(--color-chart-1)" strokeWidth={2} strokeLinejoin="round" />
            {mine.map((v, i) => { const [x, y] = at(i, v ?? 0); return <circle key={AXES[i].key} cx={x} cy={y} r={3} fill="var(--color-chart-1)" />; })}</g>
          {AXES.map((a, i) => { const [x, y] = at(i, 1.16), dx = x - CX; return (
            <text key={a.key} x={x} y={y} textAnchor={Math.abs(dx) < 8 ? "middle" : dx > 0 ? "start" : "end"} dominantBaseline="middle"><tspan>{a.label}</tspan><tspan x={x} dy={14} style={{ fill: "var(--color-fg)" }}>{mine[i] === null ? "–" : Math.round(mine[i]! * 100)}</tspan></text>); })}
        </svg>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5"><i aria-hidden className="h-0.5 w-4 bg-chart-1" />{r.name}</span>
        <span className="inline-flex items-center gap-1.5"><i aria-hidden className="w-4 border-t-2 border-dashed border-chart-2" /><Combobox aria-label="Lay another ship over it" size="sm" className="w-48" value={vs} placeholder="Lay a rival over it" onValueChange={setVs} options={[{ value: "", label: "no rival" }, ...others.map((x) => ({ value: x.id, label: x.name }))]} /></span>
      </div>
      <p className="m-0 mt-2 text-center text-xs text-muted">Percent of {among} it equals or beats. Dashed ring: half of them.</p>
    </div>
  );
}
