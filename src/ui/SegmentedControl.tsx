import * as ToggleGroup from "@radix-ui/react-toggle-group";
import type { ReactNode } from "react";
import { Tooltip } from "./Tooltip.tsx";
import { cn } from "./tokens.ts";

export interface SegmentOption<V extends string> {
  value: V;
  label: ReactNode;
  disabled?: boolean;
  /** native hover title (kept for short hints) */
  title?: string;
  /** Tooltip content (hover, focus); use for help text a player should be able to read on touch too */
  tip?: ReactNode;
  "aria-label"?: string;
}

export interface SegmentedControlProps<V extends string> {
  options: SegmentOption<V>[];
  value: V;
  onValueChange: (v: V) => void;
  /** a click (or Space / Enter) on the segment that is already pressed; the value stays as it is */
  onReselect?: () => void;
  "aria-label": string;
  fullWidth?: boolean;
  /** xs: 28px segments for build cards and the top bar */
  size?: "sm" | "xs";
  className?: string;
  id?: string;
}

/** Single-choice segmented control on Radix ToggleGroup (roving arrow keys; can't be cleared). */
export function SegmentedControl<V extends string>({ options, value, onValueChange, onReselect, fullWidth, size = "sm", className, ...aria }: SegmentedControlProps<V>) {
  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      onValueChange={(v) => { if (v) onValueChange(v as V); else onReselect?.(); }}
      className={cn("inline-flex min-w-0 items-center gap-0.5 rounded-lg border border-line bg-void/70 p-0.5", fullWidth && "flex w-full", className)}
      {...aria}
    >
      {Array.isArray(options) && options.map((o) => {
        const item = (
          <ToggleGroup.Item
            key={o.value}
            value={o.value}
            disabled={o.disabled}
            title={o.title}
            aria-label={o["aria-label"]}
            className={cn(
              "inline-flex min-w-0 items-center justify-center gap-1 truncate rounded-md text-xs font-semibold transition-colors pointer-coarse:min-h-11",
              size === "xs" ? "min-h-6 px-2" : "min-h-8 px-2.5",
              "text-muted hover:bg-elevated/70 hover:text-fg disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent",
              "aria-checked:bg-primary aria-checked:text-on-accent aria-checked:shadow-glow-sm aria-checked:hover:bg-primary aria-checked:hover:text-on-accent",
              fullWidth && "flex-1",
            )}
          >
            {o.label}
          </ToggleGroup.Item>
        );
        return o.tip ? <Tooltip key={o.value} content={o.tip}>{item}</Tooltip> : item;
      })}
    </ToggleGroup.Root>
  );
}
