// Kill order: chance-of-fire / expected-fires step chart, readout and the ordered list.
import { memo, useEffect, useRef, useState } from "react";
import { damageFor, hitsToKill, igniteRadius, isPhysical, type DmgType, type FireShip, type Step } from "../firemodel.ts";
import { InsetPanel } from "../ui/Card.tsx";
import { Legend } from "../ui/Legend.tsx";
import { Tag } from "../ui/Tag.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";
import { HIDDEN_NOTE, k, partLabel, pct } from "./lib.ts";

const C = {
  grid: "var(--color-line-soft)",
  p: "var(--color-chart-6)",
  e: "var(--color-accent)",
  goal: "var(--color-warning)",
};

function niceStep(max: number, n = 6): number {
  const raw = max / n, p = 10 ** Math.floor(Math.log10(raw || 1));
  return ([1, 2, 2.5, 5, 10].map((m) => m * p).find((v) => v >= raw)) ?? 10 * p;
}

/** width of an element, followed with a ResizeObserver */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    let raf = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setW(el.clientWidth)); });
    ro.observe(el);
    setW(el.clientWidth);
    return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  }, []);
  return [ref, w] as const;
}

function Curve({ steps, goal, t, width }: { steps: Step[]; goal: number; t: DmgType; width: number }) {
  const W = Math.max(300, Math.floor(width || 760)), H = 200, L = 46, R = 46, T = 10, B = 28;
  const maxD = steps[steps.length - 1].dmg, maxE = Math.max(1, Math.ceil(steps[steps.length - 1].expected));
  const x = (d: number) => L + (d / maxD) * (W - L - R);
  const yP = (p: number) => T + (1 - p) * (H - T - B);
  const yE = (e: number) => T + (1 - e / maxE) * (H - T - B);
  let pP = `M${x(0)},${yP(0)}`, pE = `M${x(0)},${yE(0)}`;
  for (const s of steps) { pP += `H${x(s.dmg)}V${yP(s.pAny)}`; pE += `H${x(s.dmg)}V${yE(s.expected)}`; }
  const step = niceStep(maxD);
  const xt: number[] = [];
  for (let d = 0; d <= maxD + 1e-6; d += step) xt.push(d);
  const et: number[] = [];
  for (let e = 0; e <= maxE; e += Math.max(1, Math.round(maxE / 4))) et.push(e);
  const g = damageFor(steps, goal);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Chance of fire vs damage dealt">
      {xt.map((d) => (
        <g key={`x${d}`}>
          <line x1={x(d)} x2={x(d)} y1={T} y2={H - B} style={{ stroke: C.grid }} />
          <text x={x(d)} y={H - B + 14} textAnchor="middle">{k(d)}</text>
        </g>
      ))}
      {[0, 0.5, 1].map((p) => <text key={`p${p}`} x={L - 6} y={yP(p) + 4} textAnchor="end">{pct(p)}</text>)}
      {et.map((e) => <text key={`e${e}`} x={W - R + 6} y={yE(e) + 4}>{e}</text>)}
      <line x1={L} x2={W - R} y1={yP(goal)} y2={yP(goal)} style={{ stroke: C.goal }} strokeDasharray="4 4" opacity={0.7} />
      {isFinite(g) && <line x1={x(g)} x2={x(g)} y1={T} y2={H - B} style={{ stroke: C.goal }} strokeDasharray="4 4" opacity={0.7} />}
      <path d={pE} fill="none" style={{ stroke: C.e }} strokeWidth={1.5} />
      <path d={pP} fill="none" style={{ stroke: C.p }} strokeWidth={2} />
      <text x={(L + W - R) / 2} y={H - 2} textAnchor="middle">damage dealt ({t})</text>
    </svg>
  );
}

export interface KillOrderProps { s: FireShip; steps: Step[]; goal: number; t: DmgType; vec: Record<string, number> | null }

export const KillOrder = memo(function KillOrder({ s, steps, goal, t, vec }: KillOrderProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const g = damageFor(steps, goal);
  // group consecutive identical steps (e.g. 10 missiles)
  const rows: { st: Step; n: number; end: Step }[] = [];
  for (const x of steps) {
    const r = rows[rows.length - 1];
    if (r && r.st.part === x.part && r.st.kind === x.kind) { r.n++; r.end = x; } else rows.push({ st: x, n: 1, end: x });
  }
  let reached = false;
  return (
    <>
      <InsetPanel>
        <Legend className="mb-2" items={[
          { label: "P(at least one fire)", color: C.p },
          { label: "expected fires", color: C.e },
          { label: "goal", color: C.goal, dash: true },
        ]} />
        <div ref={ref} className="chart min-w-0">
          {steps.length > 0 && <Curve steps={steps} goal={goal} t={t} width={width} />}
        </div>
        <p className="m-0 mt-1.5 min-h-[1.45em] font-mono text-[13px] text-muted [&_b]:font-medium [&_b]:text-fg">
          {!steps.length ? "Nothing on this ship rolls for fire."
            : isFinite(g) ? <><b>{k(g)}</b> damage into components reaches {pct(goal)} chance of at least one fire.</>
              : <>The goal is out of reach: killing every source gives <b>{pct(steps[steps.length - 1].pAny)}</b>.</>}
        </p>
      </InsetPanel>
      <ol className="m-0 mt-3 list-decimal space-y-1 pl-6 text-[13px] leading-relaxed marker:font-mono marker:text-muted [&_b]:font-mono [&_b]:font-medium [&_b]:text-fg">
        {rows.length ? rows.map((r, i) => {
          const p = r.st.part, done = reached;
          if (r.end.pAny >= goal) reached = true;
          const n = vec ? hitsToKill(p, vec) : null;
          return (
            <li key={i} className={done ? "text-muted [&_b]:text-muted" : "text-fg/90"}>
              {r.n > 1 ? `${r.n}× ` : ""}{partLabel(p)}
              {r.st.kind === "rekill" && <span className="text-muted"> (again, after self-repair)</span>}
              {isPhysical(p) === false && <> <Tooltip content={HIDDEN_NOTE}><span tabIndex={0} className="inline-flex align-middle"><Tag dashed>not physical?</Tag></span></Tooltip></>}
              {": "}<b>{k(r.st.cost)}</b> each
              {n == null ? "" : isFinite(n) ? <> (<b>{n}</b> hit{n === 1 ? "" : "s"})</> : <> (<span className="text-critical-ink">no damage</span>)</>}
              , {pct(r.st.p)} roll, {igniteRadius(p)} m fire
              {" "}<span className="font-mono text-xs text-muted">→ total {k(r.end.dmg)} · {r.end.expected.toFixed(1)} fires expected · P(≥1) {pct(r.end.pAny)}</span>
            </li>
          );
        }) : <li className="text-muted">{s.name}: nothing to kill for fire.</li>}
      </ol>
    </>
  );
});
