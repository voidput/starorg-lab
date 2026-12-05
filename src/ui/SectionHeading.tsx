import type { ReactNode } from "react";
import { cn } from "./tokens.ts";

/** Orbitron uppercase eyebrow for a section or panel, optional trailing node + muted description. */
export function SectionHeading({ children, as: H = "h2", action, description, className, id }: {
  children: ReactNode; as?: "h2" | "h3"; action?: ReactNode; description?: ReactNode; className?: string; id?: string;
}) {
  return (
    <div className={cn("mb-2 min-w-0", className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <H id={id} className="flex min-w-0 items-center gap-2 font-orbitron text-xs font-bold uppercase tracking-[0.16em] text-muted">
          {children}
        </H>
        {action && <div className="min-w-0 text-xs text-muted">{action}</div>}
      </div>
      {description && <p className="mt-1 text-xs text-muted">{description}</p>}
    </div>
  );
}
