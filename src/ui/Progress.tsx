// Progress for "x of y" (owned of total, done of all) and the owned mark. ProgressBar: a thin bar, with its words
// ("Owned 3 of 9") beside it or only for screen readers; a bar without a label is decorative (the caller writes the
// numbers). OwnMark: whether a thing is owned, shown one way everywhere (StarOrg Codex OwnMark): a green tick or an
// empty ring (`mark`, rows and tiles), or a small badge with the word (`badge`, headers); "maybe" is a dashed ring.
// As a button (onToggle) it flips the state. Guide: docs/ui-kit.md.
import { Circle, CircleCheck, CircleDashed } from "lucide-react";
import { pctOf } from "./progress.ts";
import { cn } from "./tokens.ts";

export interface ProgressBarProps {
  value: number;
  total: number;
  /** words for the bar ("Owned"): read as "Owned 3 of 9 (33%)"; without it the bar is decorative */
  label?: string;
  /** show "3 / 9" (and the % when `pct`) after the bar */
  showText?: boolean;
  pct?: boolean;
  tone?: "accent" | "nominal";
  /** bar width class (default w-full with a 1.5rem floor) */
  barClassName?: string;
  className?: string;
}

export function ProgressBar({ value, total, label, showText, pct, tone = "accent", barClassName, className }: ProgressBarProps) {
  const v = Number.isFinite(value) ? Math.max(0, value) : 0, t = Number.isFinite(total) ? Math.max(0, total) : 0;
  const p = pctOf(v, t);
  const width = t > 0 ? Math.min(100, (v / t) * 100) : 0;
  const words = label ? `${label} ${v.toLocaleString("en-US")} of ${t.toLocaleString("en-US")} (${p}%)` : undefined;
  const bar = (
    <span aria-hidden={label ? undefined : true} role={label ? "progressbar" : undefined} aria-label={words}
      aria-valuemin={label ? 0 : undefined} aria-valuemax={label ? t : undefined} aria-valuenow={label ? Math.min(v, t) : undefined}
      className={cn("block h-1.5 w-full min-w-6 overflow-hidden rounded-full bg-elevated", barClassName)}>
      <span className={cn("block h-full rounded-full", tone === "nominal" ? "bg-nominal" : "bg-accent")} style={{ width: `${width}%` }} />
    </span>
  );
  if (!showText) return <span className={cn("flex min-w-0 items-center", className)}>{bar}</span>;
  return (
    <span className={cn("flex min-w-0 items-center gap-2", className)}>
      {bar}
      <span aria-hidden={label ? true : undefined} className="shrink-0 font-mono text-xs tabular-nums text-muted">
        {v.toLocaleString("en-US")}<span className="text-muted/70"> / </span>{t.toLocaleString("en-US")}{pct && <span className="ml-1.5">{p}%</span>}
      </span>
    </span>
  );
}

export type OwnState = "owned" | "missing" | "maybe";

const OWN_WORD: Record<OwnState, string> = { owned: "Owned", missing: "Not owned", maybe: "Maybe owned" };

export interface OwnMarkProps {
  state: OwnState;
  /** mark: icon only (words for screen readers); badge: icon + word */
  variant?: "mark" | "badge";
  /** a button that flips owned / not owned; its name says what it does ("Mark Arclight as owned") */
  onToggle?: () => void;
  /** button name, or the hover title of a plain mark */
  hint?: string;
  /** tab order of the button (-1 keeps it out of a list's single tab stop); default the browser's */
  tabIndex?: number;
  className?: string;
}

/** the owned mark: tick (owned), ring (not owned), dashed ring (maybe) */
export function OwnMark({ state, variant = "mark", onToggle, hint, tabIndex, className }: OwnMarkProps) {
  const Icon = state === "owned" ? CircleCheck : state === "maybe" ? CircleDashed : Circle;
  const tone = state === "owned" ? "text-nominal" : state === "maybe" ? "text-fg/80" : "text-muted/80";
  const body = variant === "badge" ? (
    <span className={cn("inline-flex h-5 shrink-0 items-center gap-1 rounded-[5px] border px-1.5 text-[11px] font-semibold whitespace-nowrap",
      state === "owned" ? "border-nominal/45 text-nominal-ink" : state === "maybe" ? "border-dashed border-fg/45 text-fg/85" : "border-line text-muted")}>
      <Icon aria-hidden className="h-3 w-3" />{OWN_WORD[state]}
    </span>
  ) : (
    <span className={cn("inline-flex shrink-0", tone)}>
      <Icon aria-hidden className="h-4 w-4" />
      {!onToggle && <span className="sr-only">{OWN_WORD[state]}</span>}
    </span>
  );
  if (!onToggle) return <span className={cn("inline-flex shrink-0", className)} title={hint ?? OWN_WORD[state]}>{body}</span>;
  return (
    <button type="button" aria-pressed={state === "owned"} aria-label={hint ?? `Owned`} title={hint ?? OWN_WORD[state]} tabIndex={tabIndex}
      onClick={(e) => { e.stopPropagation(); onToggle(); }}
      className={cn("touch-target inline-flex shrink-0 items-center justify-center rounded-md hover:bg-elevated/70", className)}>
      {body}
    </button>
  );
}
