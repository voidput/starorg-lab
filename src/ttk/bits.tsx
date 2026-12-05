// Small page-local pieces the shared layer does not have:
// - IntField: a NumberField for counts that keeps an empty box empty while the model already uses the
//   fallback (the old inputs did `Math.round(+value || fallback)` on every keystroke).
// - Tile: the shared KPI tile without the status pill (stage, total and verdict tiles have no status to
//   name), title wrapping in a narrow build card, value in a build colour / red / muted.
import { useEffect, useState, type ReactNode } from "react";
import { NumberField } from "../ui/NumberField.tsx";
import { StatKPITile } from "../ui/StatKPITile.tsx";
import { cn } from "../ui/tokens.ts";

export function IntField({ value, onChange, min, max, fallback, className, disabled, ...aria }: {
  value: number; onChange: (v: number) => void; min: number; max: number; fallback: number;
  className?: string; disabled?: boolean; "aria-label": string;
}) {
  const clamp = (v: number | null) => Math.max(min, Math.min(max, Math.round(v || fallback)));
  const [local, setLocal] = useState<number | null>(value);
  // an outside change (reset, another control) shows through; the empty box stays while it still means `value`
  useEffect(() => { setLocal((l) => (clamp(l) === value ? l : value)); }, [value]);
  return (
    <NumberField
      value={local}
      onValueChange={(v) => { setLocal(v); const c = clamp(v); if (c !== value) onChange(c); }}
      min={min} max={max} step={1} size="sm" disabled={disabled} className={className} {...aria}
    />
  );
}

export function Tile({ title, value, sub, accent, tone, big, className }: {
  title: ReactNode; value: ReactNode; sub?: ReactNode; accent?: string; tone?: "critical" | "muted"; big?: boolean; className?: string;
}) {
  return (
    <StatKPITile
      title={title} value={value} subtitle={sub} pill={false} wrapTitle size={big ? "md" : "sm"}
      accent={tone === "critical" ? "var(--color-critical-ink)" : tone === "muted" ? "var(--color-muted)" : accent}
      className={cn("p-3", className)}
    />
  );
}

/** status word in an ink colour (old .g / .y / .r / .a / .d spans) */
export const Ink = ({ t, children, title }: { t: "g" | "y" | "r" | "a" | "d"; children: ReactNode; title?: string }) => (
  <span title={title} className={t === "g" ? "text-nominal-ink" : t === "y" ? "text-warning-ink" : t === "r" ? "text-critical-ink" : t === "a" ? "text-accent-300" : "text-muted"}>{children}</span>
);

/** "x, y and z" without repeats, as the old readout notes listed guns */
export const uniq = (a: string[]) => a.filter((n, i) => a.indexOf(n) === i);
