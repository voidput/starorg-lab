// Sort picker: a Select of sort keys and a button that flips the direction. A newly picked key starts in its
// `firstDir` (e.g. counts start with the most). Same { key, dir } shape as DataTable's sort.
import { ArrowDownWideNarrow, ArrowUpNarrowWide } from "lucide-react";
import { Button } from "./Button.tsx";
import { Select } from "./Select.tsx";
import type { SortDir } from "./sort.ts";
import { cn } from "./tokens.ts";

export interface SortOption { value: string; label: string; /** direction when picked; default 1 (ascending) */ firstDir?: SortDir }

export function SortControl({ options, value, dir, onChange, label = "Sort", disabled = false, className }: {
  options: SortOption[];
  value: string;
  dir: SortDir;
  onChange: (s: { key: string; dir: SortDir }) => void;
  label?: string;
  /** both parts disabled (the list shown has its own order) */
  disabled?: boolean;
  className?: string;
}) {
  const opts = Array.isArray(options) ? options : [];
  const known = opts.some((o) => o.value === value);
  return (
    <div className={cn("flex min-w-0 items-center gap-1", className)}>
      <span className="shrink-0 text-xs text-muted" aria-hidden>{label}</span>
      <Select size="sm" aria-label={label} className="w-auto min-w-[9rem]" value={known ? value : ""} placeholder="—" disabled={disabled}
        options={opts.map((o) => ({ value: o.value, label: o.label }))}
        onValueChange={(k) => onChange({ key: k, dir: opts.find((o) => o.value === k)?.firstDir ?? 1 })} />
      <Button size="icon" variant="secondary" disabled={disabled} onClick={() => onChange({ key: value, dir: (dir > 0 ? -1 : 1) as SortDir })}
        aria-label={dir > 0 ? "Ascending: switch to descending" : "Descending: switch to ascending"} title={dir > 0 ? "Ascending" : "Descending"}>
        {dir > 0 ? <ArrowUpNarrowWide aria-hidden className="h-3.5 w-3.5" /> : <ArrowDownWideNarrow aria-hidden className="h-3.5 w-3.5" />}
      </Button>
    </div>
  );
}
