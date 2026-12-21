// The wheel: an SVG disc of slices (one per entry, slice 0 at the top, clockwise) under a fixed pointer, with the
// Spin button in the hub. The page picks the winner first (wheel.ts planSpin) and hands the stop rotation in `spin`;
// this only animates to it (requestAnimationFrame, ease-out) and reports back. Reduced motion: no animation, the
// wheel is set at the stop and reports at once. The disc is one img for assistive tech; the names are in the list.
import { useEffect, useLayoutEffect, useRef, type Ref } from "react";
import { cn } from "../ui/tokens.ts";
import { easeOut, labelFor, sliceColor, sliceDeg, slicePath, WHEEL_C as C, WHEEL_R as R } from "./wheel.ts";

export interface SpinRun { id: number; from: number; to: number; index: number }

const HUB = 46;
/** spin length (ms); a little longer for more turns is not worth it */
export const SPIN_MS = 4600;

const rot = (deg: number) => `rotate(${deg.toFixed(3)} ${C} ${C})`;

export function Wheel({ names, rotation, spin, reduced, highlight, onDone, canSpin, onSpin, spinRef }: {
  names: readonly string[];
  /** resting rotation (degrees clockwise) */
  rotation: number;
  spin: SpinRun | null;
  reduced: boolean;
  /** slice to outline (the last winner), -1 for none */
  highlight: number;
  onDone: (id: number) => void;
  /** Spin does something now (off while spinning, during the winner's hold, under 2 entries) */
  canSpin: boolean;
  onSpin: () => void;
  spinRef?: Ref<HTMLButtonElement>;
}) {
  const disc = useRef<SVGGElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const n = names.length;

  // at rest: the disc sits at `rotation`
  useLayoutEffect(() => { disc.current?.setAttribute("transform", rot(rotation)); }, [rotation]);

  // a spin: animate from -> to, then report; frames and the reduced-motion timer are cleared on unmount / a new spin
  const id = spin?.id ?? 0, from = spin?.from ?? 0, to = spin?.to ?? 0;
  useEffect(() => {
    if (!id) return;
    const g = disc.current;
    if (reduced || !g) {
      g?.setAttribute("transform", rot(to));
      const t = window.setTimeout(() => done.current(id), 0);
      return () => window.clearTimeout(t);
    }
    let raf = 0, t0 = 0;
    const step = (now: number) => {
      if (!t0) t0 = now;
      const k = (now - t0) / SPIN_MS;
      g.setAttribute("transform", rot(from + (to - from) * easeOut(k)));
      if (k < 1) raf = requestAnimationFrame(step);
      else done.current(id);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [id, from, to, reduced]);

  const thin = n > 30;
  return (
    <div className="relative mx-auto aspect-square w-full" style={{ maxWidth: "min(100%, max(280px, min(560px, calc(100dvh - 15rem))))" }}>
      <svg viewBox="0 0 400 400" className="block h-full w-full select-none" role="img" aria-label={n ? `Wheel with ${n} ${n === 1 ? "entry" : "entries"}` : "Empty wheel"}>
        <circle cx={C} cy={C} r={R + 6} style={{ fill: "var(--color-card)", stroke: "var(--color-line)" }} strokeWidth={2} />
        <g ref={disc} aria-hidden>
          {n === 0 ? (
            <circle cx={C} cy={C} r={R} style={{ fill: "var(--color-elevated)" }} />
          ) : names.map((name, i) => {
            const c = sliceColor(i, n), lab = labelFor(name, n, R, HUB);
            // labels run along the slice from the rim inwards; on the left half they are turned so they read left to right
            const mid = (i + 0.5) * sliceDeg(n), left = n > 1 && mid > 180;
            return (
              <g key={i}>
                <path d={slicePath(i, n)} style={{ fill: `var(--color-chart-${c})`, stroke: "var(--color-void)" }} strokeWidth={thin ? 0.8 : 1.6} />
                <text x={left ? C - R + 12 : C + R - 12} y={C} textAnchor={left ? "start" : "end"} dominantBaseline="central" transform={rot(left ? mid + 90 : mid - 90)}
                  style={{ fill: c === 5 ? "#ffffff" : "var(--color-void)", font: `700 ${lab.size}px var(--font-mono, monospace)` }}>
                  {lab.text}
                </text>
              </g>
            );
          })}
          {highlight >= 0 && highlight < n && n > 1 && (
            <path d={slicePath(highlight, n)} style={{ fill: "none", stroke: "#ffffff" }} strokeWidth={4} strokeLinejoin="round" />
          )}
        </g>
        <circle cx={C} cy={C} r={HUB} style={{ fill: "var(--color-card)", stroke: "var(--color-accent)" }} strokeWidth={3} />
        {/* the pointer: fixed at the top, tip into the rim */}
        <path d={`M ${C - 15} 0 L ${C + 15} 0 L ${C} 34 Z`} style={{ fill: "var(--color-fg)", stroke: "var(--color-void)" }} strokeWidth={2} strokeLinejoin="round" />
      </svg>
      {/* aria-disabled, not disabled: a disabled button drops keyboard focus to <body>, so the next Enter / Space after
          a keyboard spin would do nothing (or scroll the page); clicks while off are ignored here and in onSpin */}
      <button ref={spinRef} type="button" onClick={() => { if (canSpin) onSpin(); }} aria-disabled={!canSpin || undefined}
        className={cn("absolute top-1/2 left-1/2 grid aspect-square w-[21%] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-accent bg-primary",
          "font-orbitron text-xs font-bold uppercase tracking-[0.12em] text-on-accent shadow-glow-sm transition-colors hover:bg-accent sm:text-sm",
          "aria-disabled:cursor-default aria-disabled:opacity-45 aria-disabled:hover:bg-primary")}>
        {spin ? <><span aria-hidden>…</span><span className="sr-only">Spinning</span></> : "Spin"}
      </button>
    </div>
  );
}
