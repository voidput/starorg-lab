import type { ReactNode } from "react";
import { SectionHeading } from "./SectionHeading.tsx";
import { cn } from "./tokens.ts";

/** Page section card (StarOrg Card + SectionHeading). `id` is the nav anchor. */
export function Card({ id, title, action, description, children, className }: {
  id?: string; title?: ReactNode; action?: ReactNode;
  /** sub-line that explains the section (muted, under the heading) */
  description?: ReactNode;
  children: ReactNode; className?: string;
}) {
  return (
    <section id={id} aria-labelledby={id && title ? `${id}-h` : undefined} className={cn("card min-w-0 p-3 sm:p-4", className)}>
      {title && <SectionHeading id={id ? `${id}-h` : undefined} action={action} description={description}>{title}</SectionHeading>}
      {children}
    </section>
  );
}

/** small muted note under a control or chart */
export const Note = ({ children, className, id }: { children: ReactNode; className?: string; id?: string }) => (
  <p id={id} className={cn("mt-1.5 text-xs leading-relaxed text-muted [&_b]:font-medium [&_b]:text-fg", className)}>{children}</p>
);

/** panel inside a card (build card, group block, chart box): 8px radius, border, void/40, no shadow */
export const InsetPanel = ({ children, className, id }: { children: ReactNode; className?: string; id?: string }) => (
  <div id={id} className={cn("inset-panel min-w-0", className)}>{children}</div>
);
