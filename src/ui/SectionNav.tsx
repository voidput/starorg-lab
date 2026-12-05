import { useEffect, useState } from "react";
import { cn } from "./tokens.ts";

export type Sections = readonly (readonly [id: string, label: string])[];

/** In-page anchors (second top-bar row from sm). The section in view is marked with text-fg. */
export function SectionNav({ sections, className }: { sections: Sections; className?: string }) {
  const list = Array.isArray(sections) ? sections : [];
  const ids = list.map(([id]) => id).join(" ");
  const [cur, setCur] = useState("");
  useEffect(() => {
    if (!ids || typeof IntersectionObserver === "undefined") return;
    const seen = new Map<string, boolean>();
    const io = new IntersectionObserver((es) => {
      for (const e of es) seen.set(e.target.id, e.isIntersecting);
      const first = ids.split(" ").find((id) => seen.get(id));
      if (first) setCur(first);
    }, { rootMargin: "-30% 0px -60% 0px" });
    for (const id of ids.split(" ")) { const el = document.getElementById(id); if (el) io.observe(el); }
    return () => io.disconnect();
  }, [ids]);
  if (!list.length) return null;
  return (
    <nav aria-label="Sections" className={cn("no-scrollbar flex h-8 items-center gap-x-4 overflow-x-auto border-t border-line-soft text-xs", className)}>
      {list.map(([id, label]) => (
        <a key={id} href={`#${id}`} aria-current={cur === id ? "location" : undefined}
          className={cn("shrink-0 whitespace-nowrap hover:text-accent-300", cur === id ? "text-fg" : "text-muted")}>
          {label}
        </a>
      ))}
    </nav>
  );
}
