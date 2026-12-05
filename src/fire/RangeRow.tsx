// Settings slider row for the fire rail: label (tooltip help) | Radix slider | readout.
// Local because the shared SliderRow has no `disabled` (Per hit is off while a gun is picked,
// Penalty only applies in "Cost penalty" mode) and no free-form readout.
import * as S from "@radix-ui/react-slider";
import { memo, useId, type ReactNode } from "react";
import { Tooltip } from "../ui/Tooltip.tsx";
import { cn } from "../ui/tokens.ts";

export interface RangeRowProps {
  label: string;
  help?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  /** readout at the right */
  readout: ReactNode;
  /** screen-reader value text */
  valueText: string;
  onChange: (v: number) => void;
  disabled?: boolean;
}

export const RangeRow = memo(function RangeRow({ label, help, value, min, max, step, readout, valueText, onChange, disabled }: RangeRowProps) {
  const id = useId();
  return (
    <div className={cn("grid min-h-8 grid-cols-[6rem_minmax(0,1fr)_4rem] items-center gap-2 pointer-coarse:min-h-11", disabled && "opacity-35")}>
      {help ? (
        <Tooltip content={help} tapToggle>
          <button type="button" id={id} className="touch-target min-w-0 truncate text-left text-xs font-medium text-muted underline decoration-dotted underline-offset-2 hover:text-fg">
            {label}
          </button>
        </Tooltip>
      ) : <span id={id} className="min-w-0 truncate text-xs font-medium text-muted">{label}</span>}
      <S.Root
        value={[value]}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onValueChange={(v) => onChange(v[0])}
        aria-labelledby={id}
        className="relative flex h-5 w-full min-w-0 touch-none select-none items-center data-[disabled]:cursor-default pointer-coarse:h-11"
      >
        <S.Track className="relative h-1 grow rounded-full bg-elevated">
          <S.Range className="absolute h-full rounded-full bg-accent" />
        </S.Track>
        <S.Thumb
          aria-label={label}
          aria-valuetext={valueText}
          className="touch-target block h-4 w-4 rounded-full border-2 border-accent bg-fg shadow-glow-sm transition-transform hover:scale-110"
        />
      </S.Root>
      <output className="truncate text-right font-mono text-xs tabular-nums text-accent-300">{readout}</output>
    </div>
  );
});
