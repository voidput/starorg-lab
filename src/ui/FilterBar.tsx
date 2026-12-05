import { Tooltip } from "./Tooltip.tsx";
import type { ReactNode } from "react";
import { cn } from "./tokens.ts";

/** Toolbar above a table. Children: <Filter label="Size">control</Filter> items; summary sits right. */
export function FilterBar({ children, summary, className }: { children: ReactNode; summary?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-2 flex flex-wrap items-center gap-x-4 gap-y-2", className)}>
      {children}
      {summary !== undefined && <div className="ml-auto min-w-0 text-xs text-muted">{summary}</div>}
    </div>
  );
}

/** label (12px muted) + control at size="sm"; `help` = tooltip on the whole item (hover, focus) */
export function Filter({ label, htmlFor, help, children, className }: { label: ReactNode; htmlFor?: string; help?: ReactNode; children: ReactNode; className?: string }) {
  const item = (
    <div className={cn("flex min-w-0 items-center gap-2", className)}>
      <label htmlFor={htmlFor} className={cn("shrink-0 text-xs text-muted", help != null && "underline decoration-dotted underline-offset-2")}>{label}</label>
      {children}
    </div>
  );
  return help != null ? <Tooltip content={help}>{item}</Tooltip> : item;
}
