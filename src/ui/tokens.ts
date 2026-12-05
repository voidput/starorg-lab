// Shared class recipes (trimmed port of SC-ORG-BOT primitives/tokens.ts). Whole literals only:
// Tailwind finds classes by scanning source, so never assemble a class name at runtime.
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...v: ClassValue[]) => twMerge(clsx(v));

export type Tone = "nominal" | "warning" | "critical" | "info";
export type Status = Tone | "neutral";

/** text colour that clears AA on the card surface */
export const INK: Record<Status, string> = {
  nominal: "text-nominal-ink",
  warning: "text-warning-ink",
  critical: "text-critical-ink",
  info: "text-info-ink",
  neutral: "text-muted",
};

/** badge pill: 20% fill, 30% border, ink text */
export const BADGE: Record<Status, string> = {
  nominal: "bg-nominal/20 text-nominal-ink border border-nominal/30",
  warning: "bg-warning/20 text-warning-ink border border-warning/30",
  critical: "bg-critical/20 text-critical-ink border border-critical/30",
  info: "bg-info/20 text-info-ink border border-info/30",
  neutral: "bg-elevated text-fg/85 border border-line",
};

/** KPI tile border per tone */
export const TILE_BORDER: Record<Status, string> = {
  nominal: "border-nominal/40",
  warning: "border-warning/40",
  critical: "border-critical/40",
  info: "border-info/40",
  neutral: "border-line",
};

/** field chrome: card-tinted, rounded, accent focus ring (FormInput / Combobox trigger) */
export const field =
  "w-full min-w-0 bg-card/60 border border-line rounded-lg text-fg text-sm transition-colors hover:border-accent/50 focus-visible:outline-none focus-visible:border-accent focus-visible:shadow-glow-sm";
