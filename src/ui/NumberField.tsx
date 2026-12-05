// Number input. From 21st.dev coss.com "Number Field" (id 28180) on @base-ui/react: Root / Group /
// Decrement / Input / Increment kept, ScrubArea, Label and the cursor icon dropped, re-tokened.
import { NumberField as NF } from "@base-ui/react/number-field";
import { Minus, Plus } from "lucide-react";
import { cn, field } from "./tokens.ts";

export interface NumberFieldProps {
  /** null = empty (e.g. Hull HP: empty means "use the game data value") */
  value: number | null;
  onValueChange: (v: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  id?: string;
  /** sm: 28px for dense rows; md: 32px */
  size?: "sm" | "md";
  /** show − / + buttons (hidden by default; wheel and arrow keys still step) */
  steppers?: boolean;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/** plain digits, "." decimal, no grouping: same text a native number input showed */
const FORMAT: Intl.NumberFormatOptions = { useGrouping: false, maximumFractionDigits: 6 };

const stepBtn = "relative flex shrink-0 cursor-pointer items-center justify-center px-2 text-muted transition-colors hover:bg-elevated hover:text-fg disabled:cursor-default disabled:opacity-35 pointer-coarse:after:absolute pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11";

export function NumberField({ value, onValueChange, min, max, step = 1, id, size = "md", steppers = false, placeholder, disabled, className, ...aria }: NumberFieldProps) {
  return (
    <NF.Root
      value={value}
      onValueChange={(v) => onValueChange(v)}
      min={min}
      max={max}
      step={step}
      locale="en-US"
      format={FORMAT}
      allowWheelScrub
      disabled={disabled}
      className={cn("min-w-0", className)}
    >
      <NF.Group
        className={cn(
          field,
          "flex items-stretch overflow-hidden focus-within:border-accent focus-within:shadow-glow-sm data-[disabled]:opacity-35 pointer-coarse:h-11",
          size === "sm" ? "h-7" : "h-8",
        )}
      >
        {steppers && (
          <NF.Decrement aria-label="Decrease" className={cn(stepBtn, "rounded-s-lg border-r border-line")}>
            <Minus aria-hidden className="h-3.5 w-3.5" />
          </NF.Decrement>
        )}
        <NF.Input
          id={id}
          placeholder={placeholder}
          {...aria}
          className={cn(
            "w-full min-w-0 grow bg-transparent px-2 text-right font-mono tabular-nums text-fg outline-none placeholder:text-muted/70",
            size === "sm" ? "text-xs" : "text-[13px]",
          )}
        />
        {steppers && (
          <NF.Increment aria-label="Increase" className={cn(stepBtn, "rounded-e-lg border-l border-line")}>
            <Plus aria-hidden className="h-3.5 w-3.5" />
          </NF.Increment>
        )}
      </NF.Group>
    </NF.Root>
  );
}
