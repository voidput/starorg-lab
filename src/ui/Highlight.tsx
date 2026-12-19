import { memo } from "react";
import { highlightParts } from "./highlight.ts";
import { cn } from "./tokens.ts";

/** `text` with the words of the search `q` marked (case and accents ignored). Plain text when `q` is empty. */
export const Highlight = memo(function Highlight({ text, q, className }: { text: string; q: string; className?: string }) {
  if (!q.trim()) return <>{text}</>;
  const parts = highlightParts(text, q);
  if (parts.length === 1 && !parts[0].hit) return <>{text}</>;
  return (
    <>
      {parts.map((p, i) => (p.hit
        ? <mark key={i} className={cn("rounded-[3px] bg-warning/30 px-px text-fg", className)}>{p.t}</mark>
        : <span key={i}>{p.t}</span>))}
    </>
  );
});
