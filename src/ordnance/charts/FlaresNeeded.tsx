import { useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cmSignal, lockCheck, neededVsSignal, type CMAmmo, type Missile, type Model, type SalvoOpts } from "../../cm.ts";
import { cmName, k, niceStep, pct, SIGNAME } from "../lib.ts";
import { SERIES, Swatch, useWidth } from "./common.tsx";

export interface FlaresNeededProps {
  m: Missile; md: Model; o: SalvoOpts;
  /** your signal now, the ship's baseline signal, the lock minimum */
  sig: number; baseSig: number; need: number;
  dec?: CMAmmo; noi?: CMAmmo;
  decStock: number; noiStock: number;
}

const N = 160, H = 260;

/** Decoys needed for this salvo as your signal (of the missile's type) sweeps 0..max. */
export function FlaresNeeded({ m, md, o, sig, baseSig, need, dec, noi, decStock, noiStock }: FlaresNeededProps) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const cms = useMemo(() => [dec, noi].filter((c): c is CMAmmo => !!c), [dec, noi]);

  const g = useMemo(() => {
    if (!cms.length) return null;
    const peak = Math.max(...cms.map((c) => cmSignal(c, m.signal, 0)));
    const xMax = Math.max(peak * 1.15 / Math.max(0.5, m.resilienceMin), sig * 1.25, need * 1.4, baseSig * 1.25) || 1;
    const xs = Array.from({ length: N + 1 }, (_, i) => (xMax * i) / N);
    const rows = cms.map((c) => ({ c, stock: c.type === "decoy" ? decStock : noiStock, pts: neededVsSignal(m, c, md, o, xs) }));
    const finite = rows.flatMap((r) => r.pts.map((q) => q.need)).filter((v) => isFinite(v));
    const maxNeed = Math.max(0, ...finite);
    const atNow = Math.max(0, ...rows.map((r) => r.pts.reduce((a, q) => (q.sig <= sig && isFinite(q.need) ? q.need : a), 0)));
    const cap = Math.max(12, atNow * 4);
    const yMax0 = Math.max(4, Math.min(maxNeed, cap), ...rows.map((r) => r.stock).filter((v) => v <= Math.max(cap, 12) * 1.3).map((v) => v * 1.1));
    const yStep = niceStep(yMax0, 5), yMax = Math.ceil(yMax0 / yStep) * yStep;
    return { xMax, xs, rows, yStep, yMax };
  }, [cms, m, md, o, sig, baseSig, need, decStock, noiStock]);

  if (!g) return <p className="text-xs text-muted">Pick a decoy or noise launcher.</p>;
  const { xMax, xs, rows, yStep, yMax } = g;
  const L = 48, R = W - 12, T = 14, B = H - 26;
  const X = (v: number) => L + (v / xMax) * (R - L), Y = (v: number) => B - (Math.min(v, yMax) / yMax) * (B - T);
  const xStep = niceStep(xMax, Math.max(3, Math.floor((R - L) / 90)));
  const yTicks: number[] = []; for (let v = 0; v <= yMax + 1e-9; v += yStep) yTicks.push(v);
  const xTicks: number[] = []; for (let v = 0; v <= xMax + 1e-9; v += xStep) xTicks.push(v);
  const col = (c: CMAmmo) => (c.type === "decoy" ? SERIES.decoy : SERIES.noise);
  const nm = SIGNAME[m.signal];

  const vline = (v: number, color: string, lab: string, dy: number) => v <= xMax && (
    <g key={lab}>
      <line x1={X(v)} x2={X(v)} y1={T} y2={B} stroke={color} strokeDasharray="3 3" />
      <text x={X(v) + 3} y={T + 10 + dy} style={{ fill: color }}>{lab}</text>
    </g>
  );
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect(), vx = ((e.clientX - b.left) / b.width) * W;
    const v = Math.max(0, Math.min(xMax, ((vx - L) / (R - L)) * xMax));
    setHover(Math.round((v / xMax) * N));
  };

  // keyboard: the chart is a slider over the sampled signals; arrows move the readout (WCAG 2.1.1)
  const nowIdx = Math.max(0, Math.min(N, Math.round((Math.min(sig, xMax) / xMax) * N)));
  const cell = (q: { sig: number; need: number; pRel: number }) =>
    q.need === 0 && !lockCheck(m, q.sig, md).ok ? "no lock" : isFinite(q.need) ? `${q.need} (${pct(q.pRel)}/release)` : "can't pull";
  const readText = (h: number) => `At ${nm} ${k(xs[h])}: ${rows.map((r) => `${cmName(r.c)} ${cell(r.pts[h])}`).join(" · ")}`;
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const h = hover ?? nowIdx, big = Math.max(1, Math.round(N / 10));
    const next = { ArrowRight: h + 1, ArrowUp: h + 1, ArrowLeft: h - 1, ArrowDown: h - 1, PageUp: h + big, PageDown: h - big, Home: 0, End: N }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setHover(Math.max(0, Math.min(N, next)));
  };

  return (
    <div>
      <div className="mb-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {rows.map((r) => {
          const firstInf = r.pts.find((q) => !isFinite(q.need));
          const c = col(r.c);
          return (
            <span key={r.c.id} className="contents">
              <span style={{ color: c }}><Swatch color={c} />{cmName(r.c)} needed</span>
              <span style={{ color: c }}><Swatch color={c} kind="dash" />{r.c.type === "decoy" ? "flares" : "noise"} on board: {r.stock}{r.stock > yMax ? " (above chart)" : ""}</span>
              {firstInf && <span style={{ color: c }}><Swatch color={c} kind="bar" />can't pull at ≥ {k(firstInf.sig)}</span>}
            </span>
          );
        })}
      </div>
      <div
        ref={ref}
        className="chart min-w-0 rounded"
        tabIndex={0}
        role="slider"
        aria-label={`Your ${nm} on the countermeasures-needed chart (arrow keys read values)`}
        aria-valuemin={0}
        aria-valuemax={Math.round(xMax)}
        aria-valuenow={Math.round(xs[hover ?? nowIdx])}
        aria-valuetext={readText(hover ?? nowIdx)}
        onKeyDown={onKey}
        onFocus={() => { if (hover === null) setHover(nowIdx); }}
      >
        <svg
          id="fnSvg"
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Countermeasures needed for this salvo as your ${nm} changes`}
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={(e) => { if (e.pointerType === "mouse") setHover(null); }}
        >
          {yTicks.map((v) => (
            <g key={`y${v}`}>
              <line x1={L} x2={R} y1={Y(v)} y2={Y(v)} stroke="var(--color-line-soft)" />
              <text x={L - 6} y={Y(v) + 4} textAnchor="end">{v}</text>
            </g>
          ))}
          {xTicks.map((v) => <text key={`x${v}`} x={X(v)} y={H - 10} textAnchor="middle">{k(v)}</text>)}
          <rect x={L} y={T} width={Math.max(0, X(Math.min(need, xMax)) - L)} height={B - T} fill="color-mix(in srgb, var(--color-nominal) 7%, transparent)" />
          {vline(need, "var(--color-critical)", `lock min ${k(need)}`, 0)}
          {vline(baseSig, "var(--color-muted)", `baseline ${k(baseSig)}`, Math.abs(X(baseSig) - X(need)) < 90 ? 13 : 0)}
          {Math.abs(sig - baseSig) > xMax * 0.005 && vline(sig, SERIES.you, `now ${k(sig)}`, 26)}
          {rows.map((r, i) => {
            let d = "", pen = false;
            for (const q of r.pts) {
              if (!isFinite(q.need) || q.need > yMax) { pen = false; continue; }
              d += `${pen ? "L" : "M"}${X(q.sig).toFixed(1)},${Y(q.need).toFixed(1)}`; pen = true;
            }
            const firstInf = r.pts.find((q) => !isFinite(q.need));
            const c = col(r.c);
            return (
              <g key={r.c.id}>
                {d && <path d={d} fill="none" stroke={c} strokeWidth={2} />}
                {firstInf && <rect x={X(firstInf.sig)} y={T - 10 + i * 5} width={Math.max(0, R - X(firstInf.sig))} height={4} fill={c} opacity={0.75} />}
                {r.stock <= yMax && <line x1={L} x2={R} y1={Y(r.stock)} y2={Y(r.stock)} stroke={c} strokeDasharray="6 4" opacity={0.6} />}
              </g>
            );
          })}
          {hover !== null && <line x1={X(xs[hover])} x2={X(xs[hover])} y1={T} y2={B} stroke="var(--color-fg)" opacity={0.4} />}
        </svg>
      </div>
      <p id="fnRead" aria-live="polite" className="mt-1 min-h-5 font-mono text-xs text-muted [&_b]:font-medium [&_b]:text-fg">
        {hover === null ? "Hover or tap the chart (or focus it and use arrow keys) for exact values." : (
          <>
            At {nm} <b>{k(xs[hover])}</b>:{" "}
            {rows.map((r, i) => {
              const q = r.pts[hover];
              return (
                <span key={r.c.id}>
                  {i > 0 && " · "}{cmName(r.c)}{" "}
                  {q.need === 0 && !lockCheck(m, q.sig, md).ok ? "— no lock" : isFinite(q.need) ? <><b>{q.need}</b> ({pct(q.pRel)}/release)</> : "can't pull"}
                </span>
              );
            })}
          </>
        )}
      </p>
    </div>
  );
}
