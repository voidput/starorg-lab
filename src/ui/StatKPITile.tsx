import type { ReactNode } from "react";
import { BADGE, INK, TILE_BORDER, cn, type Status } from "./tokens.ts";

const LABEL: Record<Status, string> = { nominal: "NOMINAL", warning: "WARNING", critical: "CRITICAL", info: "INFO", neutral: "N/A" };

export interface StatKPITileProps {
  title: ReactNode;
  value: ReactNode;
  subtitle?: ReactNode;
  status?: Status;
  /** pill text; default is the status name. false = no pill or dot (a tile with no status to name) */
  pill?: string | false;
  /** let a long title wrap instead of truncating (narrow cards, long part names) */
  wrapTitle?: boolean;
  /** CSS colour for the value (e.g. a build colour "var(--color-chart-1)"); overrides the status ink */
  accent?: string;
  /** sm: compact tile (p-3, 18px value) for the stage tiles inside a build card */
  size?: "md" | "sm";
  className?: string;
}

/** KPI tile: title + status pill, Orbitron hero value, mono subtitle (port of StarOrg StatKPITile). */
export function StatKPITile({ title, value, subtitle, status = "neutral", pill, accent, size = "md", wrapTitle, className }: StatKPITileProps) {
  const label = pill === false ? "" : pill ?? LABEL[status];
  return (
    <div
      role="group"
      aria-label={typeof title === "string" ? title : undefined}
      data-status={status}
      className={cn(
        "@container hud-reticle-brackets relative flex min-w-0 flex-col rounded-xl border bg-card/90 shadow-lg",
        size === "sm" ? "p-3" : "p-4",
        TILE_BORDER[status],
        className,
      )}
    >
      <div className="mb-1 flex items-start justify-between gap-3">
        <span className={cn("min-w-0 font-mono text-xs font-semibold uppercase tracking-wider text-muted", wrapTitle ? "leading-tight" : "truncate")}>{title}</span>
        {label && <>
          <span className={cn("hidden shrink-0 rounded px-2 py-0.5 font-orbitron text-[10px] font-bold tracking-wider uppercase @[14rem]:inline-flex", BADGE[status])}>
            {label}
          </span>
          <span className={cn("mt-1 inline-flex h-2 w-2 shrink-0 rounded-full bg-current @[14rem]:hidden", INK[status])} title={label}>
            <span className="sr-only">{label}</span>
          </span>
        </>}
      </div>
      <div
        className={cn("my-1 font-orbitron font-bold tracking-tight tabular-nums", size === "sm" ? "text-lg" : "text-2xl 2xl:text-[1.75rem]", INK[status] === "text-muted" ? "text-fg" : INK[status])}
        style={accent ? { color: accent } : undefined}
      >
        {value}
      </div>
      {subtitle && (
        <div className="mt-auto border-t border-line-soft pt-2 font-mono text-xs leading-relaxed text-muted [&_b]:font-medium [&_b]:text-fg">
          {subtitle}
        </div>
      )}
    </div>
  );
}
