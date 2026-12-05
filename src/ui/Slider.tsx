import * as S from "@radix-ui/react-slider";
import { Info, RotateCcw } from "lucide-react";
import { memo, useId, type ReactNode } from "react";
import { Button } from "./Button.tsx";
import { Tooltip } from "./Tooltip.tsx";
import { cn } from "./tokens.ts";

export interface SliderRowProps {
  label: string;
  help?: ReactNode;
  value: number;
  min: number;
  max: number;
  step: number;
  fmt: (v: number) => string;
  onChange: (v: number) => void;
  /** baseline: value turns amber when changed, ↺ restores it */
  base?: number;
  onReset?: () => void;
  resetHint?: string;
}

/** Label | Radix slider | value | ↺ reset. Row is 44px tall on touch screens. */
export const SliderRow = memo(function SliderRow({ label, help, value, min, max, step, fmt, onChange, base, onReset, resetHint }: SliderRowProps) {
  const id = useId();
  const hasBase = base !== undefined;
  const mod = hasBase && Math.abs(value - base) > 1e-9;
  const resetLabel = hasBase ? `Reset ${label} to ${resetHint ?? "baseline"} ${fmt(base)}` : "";
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)_4.25rem_1.75rem] items-center gap-x-2 min-h-8 pointer-coarse:min-h-11 pointer-coarse:grid-cols-[7.5rem_minmax(0,1fr)_3.75rem_2.75rem]">
      <span id={id} className="flex min-w-0 items-center gap-1 text-xs text-fg/85">
        <span className="truncate">{label}</span>
        {help && (
          <Tooltip content={help} tapToggle>
            <button type="button" aria-label={`About ${label}`} className="touch-target inline-flex shrink-0 items-center justify-center rounded text-muted hover:text-accent-300 pointer-coarse:min-h-11 pointer-coarse:min-w-11">
              <Info aria-hidden className="h-3 w-3" />
            </button>
          </Tooltip>
        )}
      </span>
      <S.Root
        value={[value]}
        min={min}
        max={Math.max(max, value)}
        step={step}
        onValueChange={(v) => onChange(v[0])}
        aria-labelledby={id}
        className="relative flex h-5 w-full min-w-0 touch-none select-none items-center pointer-coarse:h-11"
      >
        <S.Track className="relative h-1 grow rounded-full bg-elevated">
          <S.Range className="absolute h-full rounded-full bg-accent" />
        </S.Track>
        <S.Thumb
          aria-label={label}
          aria-valuetext={fmt(value)}
          className="touch-target block h-4 w-4 rounded-full border-2 border-accent bg-fg shadow-glow-sm transition-transform hover:scale-110"
        />
      </S.Root>
      <output
        aria-live="off"
        title={hasBase ? `baseline ${fmt(base)}` : undefined}
        className={cn("truncate text-right font-mono text-xs tabular-nums", mod ? "text-warning-ink" : "text-accent-300")}
      >
        {fmt(value)}
      </output>
      {hasBase ? (
        <Tooltip content={resetLabel}>
          {/* aria-disabled, not disabled: the button stays focusable, so a keyboard reset keeps focus here */}
          <Button size="icon" variant="ghost" aria-label={resetLabel} aria-disabled={!mod} onClick={mod ? onReset : undefined}>
            <RotateCcw aria-hidden className="h-3.5 w-3.5" />
          </Button>
        </Tooltip>
      ) : <span />}
    </div>
  );
});
