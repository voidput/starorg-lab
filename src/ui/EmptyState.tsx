import type { ReactNode } from "react";

/** Centred muted text when a filter leaves nothing; ends in the next step (action). */
export function EmptyState({ title, children, action }: { title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-6 text-center font-sans text-sm text-muted">
      <p className="m-0 font-medium text-fg/85">{title}</p>
      {children && <div className="text-xs">{children}</div>}
      {action}
    </div>
  );
}
