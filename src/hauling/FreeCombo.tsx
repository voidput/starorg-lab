// A Combobox (src/ui/Combobox.tsx look and keys) that also takes a name the list does not have: a contract can name a
// place or commodity the baked data lacks, or one the reader got slightly wrong that the player wants to keep.
// The value is the name itself; "Use …" (last in the list; the only one, so Enter picks it, when nothing matches) keeps the typed text.
import * as Popover from "@radix-ui/react-popover";
import { Command } from "cmdk";
import { Check, ChevronsUpDown, PencilLine, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { cn, field } from "../ui/tokens.ts";

export interface FreeOption { value: string; /** muted words after the name ("Hurston"), searchable */ hint?: string; group?: string }

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N} ]/gu, " ");
const filter = (_v: string, search: string, keywords?: string[]) => {
  const terms = norm(search).split(/\s+/).filter(Boolean);
  if (!terms.length) return 1;
  const t = norm((keywords ?? []).join(" "));
  return terms.every((w) => t.includes(w)) ? 1 : 0;
};
const FREE = "__free__";
/** the most options drawn at once: a few hundred places would make every keystroke slow on a phone */
const SHOW = 80;

export function FreeCombo({ options, value, onValueChange, placeholder = "Pick or type…", className, invalid, ...aria }: {
  options: FreeOption[]; value: string; onValueChange: (v: string) => void; "aria-label": string;
  placeholder?: string; className?: string; /** ring the field (a required name is empty) */ invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const opts = Array.isArray(options) ? options : [];
  const typed = q.replace(/\s+/g, " ").trim();
  const exact = typed && opts.some((o) => o.value.toLowerCase() === typed.toLowerCase());
  // cmdk filters what it is given; cap the list by the same rule so it stays short
  const shown = useMemo(() => {
    const hit = opts.filter((o) => filter("", q, [o.value, o.hint ?? "", o.group ?? ""]));
    return hit.slice(0, SHOW);
  }, [opts, q]);
  const groups = useMemo(() => {
    const m = new Map<string, FreeOption[]>();
    for (const o of shown) { const g = o.group ?? ""; if (!m.has(g)) m.set(g, []); m.get(g)!.push(o); }
    return [...m.entries()];
  }, [shown]);
  const pick = (v: string) => { setOpen(false); if (v !== value) onValueChange(v); };

  return (
    <Popover.Root open={open} onOpenChange={(o) => { if (o) setQ(""); setOpen(o); }}>
      <Popover.Trigger asChild>
        <button type="button" role="combobox" aria-expanded={open} aria-haspopup="listbox" {...aria}
          onKeyDown={(e) => {
            if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== " ") { e.preventDefault(); setQ(e.key); setOpen(true); }
            else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setQ(""); setOpen(true); }
          }}
          className={cn(field, "flex h-8 items-center justify-between gap-2 px-2 text-left text-xs pointer-coarse:min-h-11", invalid && "ring-1 ring-warning/60", className)}>
          <span className="min-w-0 truncate">{value || <span className="text-muted">{placeholder}</span>}</span>
          <ChevronsUpDown aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={4} collisionPadding={8}
          className="z-(--layer-popover) w-[max(var(--radix-popover-trigger-width),18rem)] max-w-[calc(100vw-16px)] overflow-hidden rounded-lg border border-accent/50 bg-elevated/95 shadow-2xl backdrop-blur-md">
          <Command shouldFilter={false} loop label={aria["aria-label"]}>
            <div className="flex items-center gap-2 border-b border-line px-3">
              <Search aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted" />
              <Command.Input autoFocus value={q} onValueChange={setQ} placeholder={placeholder} aria-label={`${aria["aria-label"]}: type to search or enter a name`}
                className="h-10 w-full min-w-0 bg-transparent text-sm text-fg outline-none placeholder:text-muted" />
            </div>
            <Command.List className="max-h-72 overflow-y-auto p-1">
              {!typed && value && (
                <Command.Item value="__clear__" onSelect={() => pick("")}
                  className="flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-sm text-muted data-[selected=true]:bg-primary/35 data-[selected=true]:text-fg pointer-coarse:min-h-11">
                  <span className="w-3.5" /><span>Clear</span>
                </Command.Item>
              )}
              {groups.map(([g, items]) => (
                <Command.Group key={g || "_"} heading={g || undefined}
                  className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:font-orbitron [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-bold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.12em] [&_[cmdk-group-heading]]:text-muted">
                  {items.map((o) => (
                    <Command.Item key={o.value} value={o.value} onSelect={() => pick(o.value)}
                      className="flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-sm text-fg/90 data-[selected=true]:bg-primary/35 data-[selected=true]:text-fg pointer-coarse:min-h-11">
                      <Check aria-hidden className={cn("h-3.5 w-3.5 shrink-0 text-accent-300", o.value === value ? "opacity-100" : "opacity-0")} />
                      <span className="min-w-0 truncate">{o.value}{o.hint && <span className="ml-1.5 text-xs text-muted">{o.hint}</span>}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              ))}
              {typed && !exact && (
                <Command.Item value={FREE} onSelect={() => pick(typed)}
                  className="flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-sm text-fg/90 data-[selected=true]:bg-primary/35 data-[selected=true]:text-fg pointer-coarse:min-h-11">
                  <PencilLine aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted" />
                  <span className="min-w-0 truncate">Use “{typed}”</span>
                </Command.Item>
              )}
              {!shown.length && !typed && <div className="px-3 py-4 text-center text-sm text-muted">No names</div>}
              {shown.length >= SHOW && <div className="px-3 py-1.5 text-xs text-muted">Type to narrow the list.</div>}
            </Command.List>
          </Command>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
