import type { ReactNode } from "react";
import { Badge } from "./Badge.tsx";

export interface DefItem {
  term: ReactNode;
  /** data = read from the game files (nominal badge), hypothesis = inferred (warning badge) */
  tag?: "data" | "hypothesis";
  /** badge text; defaults to "game data" / "inferred" */
  tagLabel?: string;
  children: ReactNode;
}

/** Glossary / "how it's counted" list: term (accent) + badge, definition. One column under sm. */
export function DefList({ items }: { items: DefItem[] }) {
  return (
    <dl className="m-0 grid gap-x-6 gap-y-2.5 text-sm sm:grid-cols-[minmax(9rem,14rem)_1fr]">
      {Array.isArray(items) && items.map((it, i) => (
        <div key={i} className="contents">
          <dt className="min-w-0 text-[13px] leading-5 text-accent-300 [overflow-wrap:anywhere]">
            {it.term}
            {it.tag && <Badge variant={it.tag === "data" ? "nominal" : "warning"} className="ml-1.5">{it.tagLabel ?? (it.tag === "data" ? "game data" : "inferred")}</Badge>}
          </dt>
          <dd className="m-0 mb-1.5 leading-relaxed text-fg/85 sm:mb-0 [&_b]:font-semibold [&_b]:text-fg">{it.children}</dd>
        </div>
      ))}
    </dl>
  );
}
