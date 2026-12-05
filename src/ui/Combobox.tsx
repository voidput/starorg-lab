import * as Popover from "@radix-ui/react-popover";
import { Command } from "cmdk";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn, field } from "./tokens.ts";

export interface ComboOption {
  value: string;
  label: string;
  /** group heading; options keep the order given, grouped by first appearance */
  group?: string;
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N} ]/gu, " ");
/** every typed word must appear in the label or group (same rule as the old combo.ts) */
const filter = (_value: string, search: string, keywords?: string[]) => {
  const terms = norm(search).split(/\s+/).filter(Boolean);
  if (!terms.length) return 1;
  const t = norm((keywords ?? []).join(" "));
  return terms.every((w) => t.includes(w)) ? 1 : 0;
};

/** cmdk treats "" as "no value" (unsearchable, breaks arrow keys), so "" options get a sentinel inside cmdk */
const NONE = "__none__";
const cv = (v: string) => (v === "" ? NONE : v);

export interface ComboboxProps {
  options: ComboOption[];
  value: string;
  onValueChange: (v: string) => void;
  "aria-label": string;
  id?: string;
  placeholder?: string;
  /** sm: 32px trigger for dense rows (gun rows) */
  size?: "sm" | "md";
  className?: string;
}

/** Searchable select: Radix Popover + cmdk (shadcn pattern). Type on the closed trigger to start searching. */
export function Combobox({ options, value, onValueChange, id, placeholder = "Search…", size = "md", className, ...aria }: ComboboxProps) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hl, setHl] = useState(() => cv(value));
  const listRef = useRef<HTMLDivElement>(null);
  const opts = Array.isArray(options) ? options : [];
  const current = opts.find((o) => o.value === value);
  const groups = useMemo(() => {
    const m = new Map<string, ComboOption[]>();
    for (const o of opts) { const g = o.group ?? ""; if (!m.has(g)) m.set(g, []); m.get(g)!.push(o); }
    return [...m.entries()];
  }, [opts]);

  const show = (seed = "") => { setQ(seed); setHl(cv(value)); setOpen(true); };
  // open on the current item, centred
  useEffect(() => {
    if (!open || q) return;
    const id = requestAnimationFrame(() => listRef.current?.querySelector("[cmdk-item][data-selected=true]")?.scrollIntoView({ block: "center" }));
    return () => cancelAnimationFrame(id);
  }, [open, q]);

  return (
    <Popover.Root open={open} onOpenChange={(o) => (o ? show() : setOpen(false))}>
      <Popover.Trigger asChild>
        <button
          type="button"
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          {...aria}
          onKeyDown={(e) => {
            if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== " ") { e.preventDefault(); show(e.key); }
            else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); show(); }
          }}
          className={cn(
            field,
            "flex items-center justify-between gap-2 text-left pointer-coarse:min-h-11",
            size === "sm" ? "h-8 px-2 text-xs" : "h-8 px-3 text-sm",
            className,
          )}
        >
          <span className="min-w-0 truncate">{current?.label ?? <span className="text-muted">{placeholder}</span>}</span>
          <ChevronsUpDown aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          collisionPadding={8}
          className="z-(--layer-popover) w-[max(var(--radix-popover-trigger-width),18rem)] max-w-[calc(100vw-16px)] overflow-hidden rounded-lg border border-accent/50 bg-elevated/95 shadow-2xl backdrop-blur-md"
        >
          <Command filter={filter} value={hl} onValueChange={setHl} loop label={aria["aria-label"]}>
            <div className="flex items-center gap-2 border-b border-line px-3">
              <Search aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted" />
              <Command.Input
                autoFocus
                value={q}
                onValueChange={setQ}
                placeholder={placeholder}
                aria-label={`${aria["aria-label"]}: type to search`}
                className="h-10 w-full min-w-0 bg-transparent text-sm text-fg outline-none placeholder:text-muted"
              />
            </div>
            <Command.List ref={listRef} className="p-1">
              <Command.Empty className="px-3 py-4 text-center text-sm text-muted">No match</Command.Empty>
              {groups.map(([g, items]) => (
                <Command.Group
                  key={g || "_"}
                  heading={g || undefined}
                  className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:font-orbitron [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-bold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.12em] [&_[cmdk-group-heading]]:text-muted"
                >
                  {items.map((o) => (
                    <Command.Item
                      key={o.value}
                      value={cv(o.value)}
                      keywords={[o.label, g]}
                      onSelect={() => { setOpen(false); if (o.value !== value) onValueChange(o.value); }}
                      className="flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-sm text-fg/90 data-[selected=true]:bg-primary/35 data-[selected=true]:text-fg pointer-coarse:min-h-11"
                    >
                      <Check aria-hidden className={cn("h-3.5 w-3.5 shrink-0 text-accent-300", o.value === value ? "opacity-100" : "opacity-0")} />
                      <span className="min-w-0 truncate">{o.label}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              ))}
            </Command.List>
          </Command>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
