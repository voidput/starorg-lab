// Filter chips with counts ("Ship weapon 214"): a labelled group of toggle buttons (aria-pressed). Multi-pick (any
// of) or single-pick (a second click clears). None picked = no filter. Options with no rows under the other filters
// are dimmed, disabled or hidden (`zero`), a picked one always stays so it can be cleared. On a phone the row
// scrolls sideways inside itself instead of wrapping into many lines. Guide: docs/ui-kit.md.
import type { ReactNode } from "react";
import { pickOne, togglePick } from "./listing.ts";
import { cn } from "./tokens.ts";

export type ChipTone = "nominal" | "info" | "warning" | "critical" | "neutral" | "violet";
const DOT: Record<ChipTone, string> = {
  nominal: "bg-nominal", info: "bg-info", warning: "bg-warning", critical: "bg-critical", neutral: "bg-muted", violet: "bg-chart-8",
};

export interface FacetOption<V extends string> {
  value: V;
  label: ReactNode;
  /** rows with this value under the other filters; omit to show no count */
  n?: number;
  /** a coloured dot before the label */
  tone?: ChipTone;
  /** native hover title */
  title?: string;
}

export interface FacetChipsProps<V extends string> {
  /** group name: the visible label and the group's aria-label */
  label: string;
  /** hide the visible label (the group keeps its aria-label) */
  hideLabel?: boolean;
  options: FacetOption<V>[];
  selected: readonly V[];
  onChange: (next: V[]) => void;
  /** default true: any of several; false: one at most */
  multiple?: boolean;
  /** options with n = 0 that are not picked: "dim" (default, still clickable), "disable", "hide" */
  zero?: "dim" | "disable" | "hide";
  /** wrap on phones too instead of scrolling sideways */
  wrap?: boolean;
  /** the label above the chips instead of beside them (a narrow panel such as a Sheet); implies `wrap` */
  stack?: boolean;
  className?: string;
}

export function FacetChips<V extends string>({ label, hideLabel, options, selected, onChange, multiple = true, zero = "dim", wrap: wrapProp, stack, className }: FacetChipsProps<V>) {
  const wrap = wrapProp || stack;
  const sel = Array.isArray(selected) ? selected : [];
  const all = Array.isArray(options) ? options : [];
  const opts = all.filter((o) => zero !== "hide" || o.n !== 0 || sel.includes(o.value));
  const order = all.map((o) => o.value);
  return (
    <div className={cn("flex min-w-0 gap-2", stack ? "flex-col items-start gap-1" : "items-center", className)}>
      {!hideLabel && <span className="shrink-0 text-xs text-muted" aria-hidden>{label}</span>}
      <div role="group" aria-label={label}
        className={cn("no-scrollbar flex min-w-0 gap-1", wrap ? "flex-wrap" : "max-sm:overflow-x-auto sm:flex-wrap")}>
        {opts.map((o) => {
          const on = sel.includes(o.value);
          const empty = o.n === 0 && !on;
          return (
            <button key={o.value} type="button" aria-pressed={on} title={o.title} disabled={empty && zero === "disable"}
              onClick={() => onChange(multiple ? togglePick(sel, o.value, order) : pickOne(sel, o.value))}
              className={cn(
                "inline-flex min-h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium whitespace-nowrap transition-colors pointer-coarse:min-h-11",
                "disabled:cursor-default disabled:opacity-40",
                on ? "border-accent bg-primary/30 text-fg" : "border-line bg-card/60 text-fg/85 hover:border-accent/60 hover:bg-elevated",
                empty && "text-muted",
              )}>
              {o.tone && <span aria-hidden className={cn("h-1.5 w-1.5 shrink-0 rounded-full", DOT[o.tone])} />}
              <span>{o.label}</span>
              {o.n !== undefined && <span className={cn("font-mono tabular-nums", on ? "text-fg/80" : "text-muted")}>{o.n.toLocaleString("en-US")}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
