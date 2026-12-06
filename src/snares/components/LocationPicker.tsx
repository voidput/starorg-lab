import { Search } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";

import { cn, field } from "../../ui/tokens.ts";
import { KindDot } from "../bits";
import { KIND_LABEL } from "../kinds";
import type { Body } from "../lib/types";

interface Props {
  bodies: Body[];
  /** Ids to leave out of the list: already picked, or the other end. */
  exclude?: string[];
  placeholder: string;
  onPick(body: Body): void;
}

/** A type-to-filter list of locations. Picking one clears the box. */
export function LocationPicker({ bodies, exclude, placeholder, onPick }: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const excluded = (exclude ?? []).join("|");

  const matches = useMemo(() => {
    const skip = new Set(excluded.split("|"));
    const q = query.trim().toLowerCase();
    const words = q.split(/\s+/).filter(Boolean);
    const list = Array.isArray(bodies) ? bodies : [];
    const names = new Map(list.map((b) => [b.id, b.name]));
    return list
      // A star's markers are stops on a plotted route, never a destination.
      .filter((b) => !skip.has(b.id) && !(b.kind === "marker" && b.hidden))
      .filter((b) => {
        const hay = `${b.name} ${KIND_LABEL[b.kind]}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      // With nothing typed, asteroid bases would bury everything else.
      .filter((b) => q.length > 0 || (b.kind !== "asteroid" && b.kind !== "surface" && b.kind !== "marker"))
      // Markers the in-game star map hides sort after the ones a pilot can pick.
      .sort((a, b) => Number(!!a.hidden) - Number(!!b.hidden))
      .slice(0, 60)
      .map((b) => ({ body: b, on: b.on ? names.get(b.on) : undefined }));
  }, [bodies, excluded, query]);

  const pick = (body: Body) => {
    onPick(body);
    setQuery("");
    setCursor(0);
    input.current?.focus();
  };

  return (
    <div className="relative mt-1.5">
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label={placeholder}
        placeholder={placeholder}
        value={query}
        className={cn(field, "h-8 pr-2.5 pl-8 placeholder:text-muted/70 pointer-coarse:h-11")}
        onChange={(e) => {
          setQuery(e.target.value);
          setCursor(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setCursor((c) => Math.min(matches.length - 1, c + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setCursor((c) => Math.max(0, c - 1));
          } else if (e.key === "Enter" && open && matches[cursor]) {
            e.preventDefault();
            pick(matches[cursor].body);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {open && (
        <ul id={listId} role="listbox"
          className="absolute inset-x-0 top-full z-20 m-0 mt-1 max-h-64 list-none overflow-y-auto overscroll-contain rounded-lg border border-accent/50 bg-elevated/95 p-1 shadow-2xl backdrop-blur-md">
          {matches.length === 0 && <li className="px-2.5 py-3 text-center text-xs text-muted">No location matches</li>}
          {Array.isArray(matches) &&
            matches.map(({ body, on }, index) => (
              <li
                key={body.id}
                role="option"
                aria-selected={index === cursor}
                className={cn("flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-[13px] pointer-coarse:min-h-11", index === cursor ? "bg-primary/35 text-fg" : "text-fg/90")}
                // mousedown, not click: the input's blur would close the list first.
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(body);
                }}
                onMouseEnter={() => setCursor(index)}
              >
                <KindDot kind={body.kind} />
                <span className="min-w-0 flex-1 truncate">{body.name}</span>
                <span className="shrink-0 text-right text-[11px] text-muted">
                  {KIND_LABEL[body.kind]}
                  {body.refinery ? " · refinery" : ""}
                  {body.deadEnd ? " · dead end" : ""}
                  {on ? ` · on ${on}` : ""}
                  {body.hidden ? " · off-map" : ""}
                </span>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
