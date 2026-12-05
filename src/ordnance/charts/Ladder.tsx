import { cmSignal, type CMAmmo, type Missile, type Model } from "../../cm.ts";
import { cmName, k } from "../lib.ts";
import { SERIES, Swatch, useWidth } from "./common.tsx";

/** Log-scale ladder: lock min, your signal, each CM's signal, and the resilience band. */
export function Ladder({ m, sig: raw, need, dec, noi, md, amp = 1 }: { m: Missile; sig: number; need: number; dec?: CMAmmo; noi?: CMAmmo; md?: Model; amp?: number }) {
  // the band is drawn against your amplified signal (pull test); your bar stays the raw signal
  const sig = raw * amp;
  const [ref, W] = useWidth<HTMLDivElement>();
  const rowH = 24;
  const items: { lab: string; v: number; col: string }[] = [
    { lab: "lock min", v: need, col: "var(--color-critical)" },
    { lab: "you", v: raw, col: SERIES.you },
  ];
  if (dec) items.push({ lab: cmName(dec), v: cmSignal(dec, m.signal, 0, md), col: SERIES.decoy });
  if (noi) items.push({ lab: cmName(noi), v: cmSignal(noi, m.signal, 0, md), col: SERIES.noise });
  const vals = items.map((i) => i.v).concat(sig * m.resilienceMax).filter((v) => v > 0);
  const lo = vals.length ? Math.pow(10, Math.floor(Math.log10(Math.min(...vals) * 0.8))) : 1;
  const hi = vals.length ? Math.pow(10, Math.ceil(Math.log10(Math.max(...vals) * 1.2))) : 10;
  // gutters: left fits the longest row label (11px mono ≈ 6.7px/char), right fits a value label; tighter on phones
  const narrow = W < 480;
  const L = Math.min(110, Math.ceil(Math.max(...items.map((i) => i.lab.length)) * 6.7) + 14), R = W - (narrow ? 44 : 60);
  const x = (v: number) => L + ((Math.log10(Math.max(v, lo)) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo) || 1)) * (R - L);
  const H = items.length * rowH + 34;
  // tick labels: 1 and 5 per decade when a decade is wide enough, else decades only (labels are ≤ 5 chars ≈ 34px; 5 sits 0.3 decade below the next 1)
  const decades = Math.round(Math.log10(hi) - Math.log10(lo)) || 1, decPx = (R - L) / decades;
  const grid: { v: number; lab: boolean }[] = [];
  for (let e = Math.log10(lo); e <= Math.log10(hi) + 1e-9; e++) {
    for (const mlt of [1, 2, 5]) { const v = mlt * 10 ** e; if (v > hi) break; grid.push({ v, lab: mlt === 1 ? decPx >= 40 || Math.round(e) % 2 === 0 : mlt === 5 && decPx >= 120 }); }
  }
  const band = "var(--color-warning)";
  return (
    <div>
      {sig > 0 && (
        <div className="mb-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          <span className="text-warning-ink"><Swatch color={band} kind="bar" />decoy beats you ≥ here (you{amp > 1 ? ` × amplifier ${amp.toFixed(2)}` : ""} × resilience {m.resilienceMin}–{m.resilienceMax}: {k(sig * m.resilienceMin)}–{k(sig * m.resilienceMax)})</span>
        </div>
      )}
    <div ref={ref} className="chart min-w-0">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Signal ladder: lock minimum, your signal and countermeasure signals">
        {grid.map((t) => (
          <g key={t.v}>
            <line x1={x(t.v)} x2={x(t.v)} y1={4} y2={H - 20} stroke="var(--color-line-soft)" />
            {t.lab && <text x={x(t.v)} y={H - 6} textAnchor="middle">{k(t.v)}</text>}
          </g>
        ))}
        {sig > 0 && (
          <>
            <rect x={x(sig * m.resilienceMin)} y={4} width={Math.max(1, x(sig * m.resilienceMax) - x(sig * m.resilienceMin))} height={H - 24}
              fill="color-mix(in srgb, var(--color-warning) 12%, transparent)" stroke="color-mix(in srgb, var(--color-warning) 45%, transparent)" />
          </>
        )}
        {items.map((it, i) => {
          const y = 10 + i * rowH;
          return (
            <g key={it.lab}>
              <text x={L - 8} y={y + 13} textAnchor="end">{it.lab}</text>
              <rect x={L} y={y + 2} width={Math.max(1, x(it.v) - L)} height={14} rx={2} fill={it.col} opacity={0.85} />
              <text x={x(it.v) + 5} y={y + 13} style={{ fill: "var(--color-fg)" }}>{k(it.v)}</text>
            </g>
          );
        })}
      </svg>
    </div>
    </div>
  );
}
