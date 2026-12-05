import type { ReactNode } from "react";
import { cn } from "./tokens.ts";

export interface LegendItem { label: ReactNode; color: string; dash?: boolean }

/** Chart key: 14×3px swatch (dashed when dash) + 12px muted label, wraps. `color` is a CSS colour. */
export function Legend({ items, className }: { items: LegendItem[]; className?: string }) {
  return (
    <ul className={cn("m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-muted", className)}>
      {Array.isArray(items) && items.map((it, i) => (
        <li key={i} className="inline-flex items-center gap-1.5">
          <i aria-hidden className="inline-block w-3.5 rounded-sm" style={it.dash ? { height: 0, borderTop: `2px dashed ${it.color}` } : { height: 3, background: it.color }} />
          {it.label}
        </li>
      ))}
    </ul>
  );
}
