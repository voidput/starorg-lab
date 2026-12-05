import type { ReactNode } from "react";
import { cn, type Status } from "./tokens.ts";

export type TagTone = Status | "violet" | "orange";
const TONE: Record<TagTone, string> = {
  nominal: "border-nominal/60 text-nominal-ink",
  warning: "border-warning/60 text-warning-ink",
  critical: "border-critical/60 text-critical-ink",
  info: "border-info/60 text-info-ink",
  neutral: "border-line text-muted",
  violet: "border-chart-8/60 text-chart-8",
  orange: "border-chart-6/60 text-chart-6",
};

/** Square micro tag (6px radius, Orbitron 10px, border only) for crew roles and fire pills in dense rows. */
export function Tag({ tone = "neutral", dashed, strike, title, children, className }: {
  tone?: TagTone; dashed?: boolean; strike?: boolean; title?: string; children: ReactNode; className?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex shrink-0 items-center rounded-md border px-1.5 align-middle font-orbitron text-[10px] font-bold uppercase leading-4 tracking-[0.08em] select-none",
        TONE[tone],
        dashed && "border-dashed",
        strike && "text-critical-ink line-through",
        className,
      )}
    >
      {children}
    </span>
  );
}
