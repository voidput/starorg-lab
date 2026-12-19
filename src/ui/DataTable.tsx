// Sortable table on Table.tsx. Fixed column set, one active sort, row order from src/ui/sort.ts.
import { ChevronDown, ChevronsUpDown, ChevronUp } from "lucide-react";
import { memo, useMemo, type ReactElement, type ReactNode } from "react";
import { compareNullsLast, nextSort, type SortDir, type SortValue } from "./sort.ts";
import { Table, TableCaption, TableFrame, TABLE_CLS } from "./Table.tsx";
import { Tooltip } from "./Tooltip.tsx";
import { cn } from "./tokens.ts";

export interface Column<R> {
  key: string;
  header: ReactNode;
  /** header tooltip (today's th title, same words) */
  help?: string;
  /** default "right" (numbers); text "left"; yes/no and matrix cells "center" */
  align?: "left" | "right" | "center";
  /** first column only: sticky left, truncated with the full text in title */
  sticky?: boolean;
  /** left rule: starts a column group */
  divider?: boolean;
  /** long text cell (the "why" columns) */
  wrap?: boolean;
  hideBelow?: "sm" | "md";
  /** omit = not sortable */
  sortValue?: (r: R) => SortValue;
  /** direction a click on this (inactive) column starts in; default 1 */
  firstDir?: SortDir;
  cell: (r: R) => ReactNode;
  cellClass?: (r: R) => string | undefined;
  /** title on the cell (sticky cells default to their text when cell() returns a string) */
  cellTitle?: (r: R) => string | undefined;
}

export type RowState = "selected" | "stock" | "sure" | "none" | "dim";
export type SortState = { key: string; dir: SortDir };

export interface DataTableProps<R> {
  /** sr-only caption */
  caption: string;
  columns: Column<R>[];
  /** optional header row above the column heads (build A / B …); spans must add up to the column count */
  groups?: { label: ReactNode; span: number; color?: string }[];
  rows: R[];
  rowKey: (r: R) => string;
  sort: SortState;
  onSortChange: (s: SortState) => void;
  /** comparator for the active column; default compareNullsLast (TTK). Fire passes compareWithTie. */
  compare?: (a: R, b: R, col: Column<R>, dir: SortDir) => number;
  /** rows already in display order: skip sorting (header still shows the sort state) */
  presorted?: boolean;
  rowState?: (r: R) => RowState | undefined;
  /** clickable rows: the first cell becomes a button so the row is reachable by keyboard */
  onRowClick?: (r: R) => void;
  /** label for the first-cell button, e.g. (r) => `Select ${r.name} as target` */
  rowActionLabel?: (r: R) => string;
  /** default "70vh" */
  maxHeight?: string;
  /** shown in the body when there are no rows (EmptyState or text) */
  empty?: ReactNode;
  className?: string;
}

const ALIGN = { left: "text-left", right: "text-right", center: "text-center" } as const;
const HIDE = { sm: "max-sm:hidden", md: "max-md:hidden" } as const;
/** row state classes (shared with GroupedTable) */
export const ROW_STATE: Record<RowState, string> = {
  selected: "[&>td]:shadow-[inset_0_1px_0_var(--color-accent),inset_0_-1px_0_var(--color-accent)]",
  // the sticky first cell is opaque (bg-card): give it the same tint mixed over the card so the highlight reaches it
  stock: "bg-info/10 [&>td.sticky]:bg-[color-mix(in_srgb,var(--color-info)_10%,var(--color-card))]",
  sure: "bg-chart-6/15 [&>td.sticky]:bg-[color-mix(in_srgb,var(--color-chart-6)_15%,var(--color-card))]",
  none: "text-muted/60",
  dim: "opacity-55",
};

/** a column's cell classes (align, sticky, divider, wrap, hide); shared with GroupedTable */
export function columnClass<R>(c: Column<R>, head: boolean) {
  return cn(
    ALIGN[c.align ?? (c.sticky ? "left" : "right")],
    c.sticky && (head ? TABLE_CLS.thSticky : TABLE_CLS.tdSticky),
    c.divider && TABLE_CLS.divider,
    !head && c.wrap && TABLE_CLS.wrap,
    c.hideBelow && HIDE[c.hideBelow],
  );
}

const SortIcon = ({ dir }: { dir: SortDir | 0 }) =>
  dir === 0 ? <ChevronsUpDown aria-hidden className="h-3 w-3 shrink-0 opacity-0 group-hover/th:opacity-40 group-focus-visible/th:opacity-40" />
    : dir > 0 ? <ChevronUp aria-hidden className="h-3 w-3 shrink-0 text-accent-400" />
      : <ChevronDown aria-hidden className="h-3 w-3 shrink-0 text-accent-400" />;

/** a column head: a sort button (aria-sort on the th) when the column has a sortValue; shared with GroupedTable */
export function SortHeaderCell<R>({ c, sort, onSortChange }: { c: Column<R>; sort: SortState; onSortChange: (s: SortState) => void }) {
  const active = sort.key === c.key;
  const label = c.sortValue ? (
    <button
      type="button"
      onClick={() => onSortChange(nextSort(sort, c.key, c.firstDir))}
      className={cn("group/th inline-flex h-full w-full items-center gap-1 outline-offset-[-2px] hover:text-fg pointer-coarse:min-h-11", active && "text-fg",
        (c.align ?? (c.sticky ? "left" : "right")) === "right" ? "justify-end" : c.align === "center" ? "justify-center" : "justify-start")}
    >
      <span>{c.header}</span>
      <SortIcon dir={active ? sort.dir : 0} />
    </button>
  ) : c.header;
  return (
    <th
      scope="col"
      aria-sort={active && c.sortValue ? (sort.dir > 0 ? "ascending" : "descending") : undefined}
      className={cn(TABLE_CLS.th, columnClass(c, true))}
    >
      {c.help ? <Tooltip content={c.help}>{c.sortValue ? label as ReactElement : <span className="cursor-help underline decoration-dotted underline-offset-2">{c.header}</span>}</Tooltip> : label}
    </th>
  );
}

function RowView<R>({ r, columns, state, onRowClick, rowActionLabel }: {
  r: R; columns: Column<R>[]; state?: RowState; onRowClick?: (r: R) => void; rowActionLabel?: (r: R) => string;
}) {
  return (
    <tr className={cn(TABLE_CLS.tr, state && ROW_STATE[state], onRowClick && "cursor-pointer")} onClick={onRowClick ? () => onRowClick(r) : undefined}>
      {columns.map((c, i) => {
        const content = c.cell(r);
        const title = c.cellTitle?.(r) ?? (c.sticky && typeof content === "string" ? content : undefined);
        return (
          <td key={c.key} title={title} className={cn(TABLE_CLS.td, columnClass(c, false), c.cellClass?.(r))}>
            {i === 0 && onRowClick ? (
              <button
                type="button"
                aria-label={rowActionLabel?.(r)}
                onClick={(e) => { e.stopPropagation(); onRowClick(r); }}
                className="block w-full truncate text-left outline-offset-[-2px] hover:text-accent-300"
              >
                {content}
              </button>
            ) : content}
          </td>
        );
      })}
    </tr>
  );
}
const Row = memo(RowView) as typeof RowView;

/** Sortable data table: sticky head (and first column), sort buttons with aria-sort, row states. */
export function DataTable<R>({
  caption, columns, groups, rows, rowKey, sort, onSortChange, compare, presorted, rowState, onRowClick, rowActionLabel, maxHeight, empty, className,
}: DataTableProps<R>) {
  const cols = Array.isArray(columns) ? columns : [];
  const sorted = useMemo(() => {
    const list = Array.isArray(rows) ? rows : [];
    if (presorted) return list;
    const col = cols.find((c) => c.key === sort.key && c.sortValue) ?? cols.find((c) => c.sortValue);
    if (!col?.sortValue) return list;
    const val = col.sortValue;
    return [...list].sort(compare ? (a, b) => compare(a, b, col, sort.dir) : (a, b) => compareNullsLast(val(a), val(b), sort.dir));
  }, [rows, cols, sort.key, sort.dir, compare, presorted]);

  return (
    <TableFrame maxHeight={maxHeight} className={className}>
      <Table>
        <TableCaption>{caption}</TableCaption>
        <thead>
          {Array.isArray(groups) && groups.length > 0 && (
            <tr>
              {groups.map((g, i) => (
                <th key={i} colSpan={g.span} scope="colgroup" className={cn(TABLE_CLS.thGroup, i > 0 && TABLE_CLS.divider)} style={g.color ? { color: g.color } : undefined}>
                  {g.label}
                </th>
              ))}
            </tr>
          )}
          {/* with a group row the column heads sit under it (h-7 = 1.75rem) */}
          <tr className={Array.isArray(groups) && groups.length > 0 ? "[&>th]:top-7" : undefined}>
            {cols.map((c) => <SortHeaderCell key={c.key} c={c} sort={sort} onSortChange={onSortChange} />)}
          </tr>
        </thead>
        <tbody>
          {sorted.length ? sorted.map((r) => (
            <Row key={rowKey(r)} r={r} columns={cols} state={rowState?.(r)} onRowClick={onRowClick} rowActionLabel={rowActionLabel} />
          )) : (
            <tr><td colSpan={cols.length || 1} className={cn(TABLE_CLS.td, "text-left font-sans text-muted")}>{empty ?? "nothing matches"}</td></tr>
          )}
        </tbody>
      </Table>
    </TableFrame>
  );
}
