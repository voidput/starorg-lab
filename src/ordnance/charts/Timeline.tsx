import { useMemo } from "react";
import { cmCurve, pSeduce, type CMAmmo, type Missile, type Model, type SalvoCM, type SalvoOpts, type SalvoResult } from "../../cm.ts";
import { cmName, k, niceStep, pct } from "../lib.ts";
import { SERIES, Swatch, useWidth } from "./common.tsx";

/** P(the release pulls the missile) over one CM's life + its distance from you vs the resolution radius. Same pull
 * test as the cards / salvo: amplified target (plan.amp), model switches, ship speed. Stack mode plots the chance the
 * salvo's burst pulls (one decoy alone may never win once the amplifier applies); flare / damp = one CM. */
export function Timeline({ m, sig, dec, noi, o, md, r }: { m: Missile; sig: number; dec?: CMAmmo; noi?: CMAmmo; o: SalvoOpts; md: Model; r: SalvoResult }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const { accel } = o, shipSpeed = o.shipSpeed ?? 0;
  const curves = useMemo(() => {
    const curve = (c: CMAmmo, sc: SalvoCM | undefined) => {
      const amp = sc?.plan.amp ?? 1;
      const pts = cmCurve(m, c, sig, accel, 0.25, amp, { shipSpeed, md });
      const b = sc && md.roll === "stack" && !sc.plan.damp && isFinite(sc.burst) && sc.burst > 1 ? sc.burst : 1;
      // burst the launcher / stock can't have out at once: the card scores it 0, so does the chart
      const short = sc?.maxAlive !== undefined && isFinite(sc.burst) && sc.burst > sc.maxAlive ? sc.maxAlive : undefined;
      if (short !== undefined) for (const q of pts) q.p = 0;
      else if (b > 1) for (const q of pts) q.p = pSeduce(b * q.weight, sig * amp, m.resilienceMin, m.resilienceMax);
      return { pts, b, short };
    };
    return ([[dec, SERIES.decoy, r.decoy], [noi, SERIES.noise, r.noise]] as [CMAmmo | undefined, string, SalvoCM | undefined][])
      .flatMap(([c, col, sc]) => (c ? [{ c, col, ...curve(c, sc) }] : []))
      .filter((c) => c.pts.length > 0);
  }, [m, dec, noi, sig, accel, shipSpeed, md, r.decoy, r.noise]);
  if (!curves.length) return <p className="text-xs text-muted">Pick a decoy or noise launcher.</p>;
  const H = 220, L = 44, Rr = W - 56, T = 10, B = H - 26;
  const tMax = Math.max(...curves.map((c) => c.pts[c.pts.length - 1].t)) || 1;
  const sepMax = Math.max(m.resolutionRadius * 2, ...curves.map((c) => c.pts[c.pts.length - 1].sep)) || 1;
  const X = (t: number) => L + (t / tMax) * (Rr - L), Y = (p: number) => B - p * (B - T), YS = (d: number) => B - Math.min(1, d / sepMax) * (B - T);
  const ts = niceStep(tMax, Math.max(3, Math.floor((Rr - L) / 70)));
  const tTicks: number[] = []; for (let t = 0; t <= tMax + 1e-9; t += ts) tTicks.push(+t.toFixed(3));
  const red = "var(--color-critical)";
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {curves.map((c) => (
          <span key={c.c.id} className="contents">
            <span style={{ color: c.col }}><Swatch color={c.col} />{cmName(c.c)}: chance {c.b > 1 ? `a burst of ${c.b} pulls` : "it pulls"}{c.short !== undefined ? ` (0: only ${c.short} out at once)` : ""}</span>
            <span style={{ color: c.col }}><Swatch color={c.col} kind="dash" />distance from you</span>
          </span>
        ))}
        <span className="text-critical-ink"><Swatch color={red} kind="dash" />resolution radius {m.resolutionRadius} m</span>
      </div>
      <div ref={ref} className="chart min-w-0">
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Chance a countermeasure release pulls the missile over its lifetime">
          {[0, 0.25, 0.5, 0.75, 1].map((p) => (
            <g key={p}>
              <line x1={L} x2={Rr} y1={Y(p)} y2={Y(p)} stroke="var(--color-line-soft)" />
              <text x={L - 6} y={Y(p) + 4} textAnchor="end">{pct(p)}</text>
            </g>
          ))}
          {tTicks.map((t) => <text key={t} x={X(t)} y={H - 8} textAnchor="middle">{t}s</text>)}
          <line x1={L} x2={Rr} y1={YS(m.resolutionRadius)} y2={YS(m.resolutionRadius)} stroke={red} strokeDasharray="2 4" opacity={0.7} />
          <text x={Rr + 4} y={YS(m.resolutionRadius) + 4} style={{ fill: red }}>{m.resolutionRadius}m</text>
          <text x={Rr + 4} y={T + 8}>{k(sepMax)}m</text>
          {curves.map((c) => (
            <g key={c.c.id}>
              <polyline fill="none" stroke={c.col} strokeWidth={2} points={c.pts.map((q) => `${X(q.t).toFixed(1)},${Y(q.p).toFixed(1)}`).join(" ")} />
              <polyline fill="none" stroke={c.col} strokeWidth={1} strokeDasharray="5 4" opacity={0.7} points={c.pts.map((q) => `${X(q.t).toFixed(1)},${YS(q.sep).toFixed(1)}`).join(" ")} />
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}
