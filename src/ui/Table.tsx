// Table parts, from 21st.dev originui "Table" (demo "Table with sticky header", id 94), re-tokened:
// border-separate + border-spacing-0 with per-cell borders is the recipe that keeps the rules under a
// sticky header. The frame scrolls in both directions; the page never scrolls sideways.
import { forwardRef, type HTMLAttributes, type ReactNode, type TdHTMLAttributes, type ThHTMLAttributes } from "react";
import { cn } from "./tokens.ts";

/** class recipes, for tables that keep their own markup (Ordnance compare matrix) */
export const TABLE_CLS = {
  frame: "overflow-auto rounded-lg border border-line",
  table: "w-max min-w-full border-separate border-spacing-0 font-mono text-xs tabular-nums",
  /** sticky head cell (layer 2 inside the frame) */
  th: "sticky top-0 z-[2] h-9 whitespace-nowrap border-b border-line bg-elevated px-2 text-right align-middle font-sans text-xs font-semibold text-muted",
  /** group header cell above the column heads */
  thGroup: "sticky top-0 z-[2] h-7 whitespace-nowrap border-b border-line bg-elevated px-2 text-center align-middle font-orbitron text-[10px] font-bold uppercase tracking-[0.08em]",
  td: "whitespace-nowrap border-b border-line-soft px-2 py-1 text-right align-middle pointer-coarse:py-2.5",
  /** first column: sticky left, truncates (full text in title) */
  tdSticky: "sticky left-0 z-[1] max-w-[9rem] truncate bg-card text-left sm:max-w-[16rem]",
  /** head of the sticky first column: sticky both ways (layer 3) */
  thSticky: "left-0 z-[3] text-left",
  tr: "group/row transition-colors hover:bg-elevated/60 [&:hover>td.sticky]:bg-elevated",
  divider: "border-l border-l-line",
  wrap: "min-w-60 max-w-[26rem] whitespace-normal text-left font-sans text-muted",
} as const;

/** scrolling frame around a table; `maxHeight` defaults to 70vh */
export const TableFrame = ({ maxHeight = "70vh", className, children }: { maxHeight?: string; className?: string; children: ReactNode }) => (
  <div className={cn(TABLE_CLS.frame, className)} style={{ maxHeight }}>{children}</div>
);

export const Table = forwardRef<HTMLTableElement, HTMLAttributes<HTMLTableElement>>(({ className, ...props }, ref) => (
  <table ref={ref} className={cn(TABLE_CLS.table, className)} {...props} />
));
Table.displayName = "Table";

export const THead = forwardRef<HTMLTableSectionElement, HTMLAttributes<HTMLTableSectionElement>>(({ className, ...props }, ref) => (
  <thead ref={ref} className={className} {...props} />
));
THead.displayName = "THead";

export const TBody = forwardRef<HTMLTableSectionElement, HTMLAttributes<HTMLTableSectionElement>>(({ className, ...props }, ref) => (
  <tbody ref={ref} className={className} {...props} />
));
TBody.displayName = "TBody";

export const TR = forwardRef<HTMLTableRowElement, HTMLAttributes<HTMLTableRowElement>>(({ className, ...props }, ref) => (
  <tr ref={ref} className={cn(TABLE_CLS.tr, className)} {...props} />
));
TR.displayName = "TR";

export const TH = forwardRef<HTMLTableCellElement, ThHTMLAttributes<HTMLTableCellElement>>(({ className, scope = "col", ...props }, ref) => (
  <th ref={ref} scope={scope} className={cn(TABLE_CLS.th, className)} {...props} />
));
TH.displayName = "TH";

export const TD = forwardRef<HTMLTableCellElement, TdHTMLAttributes<HTMLTableCellElement>>(({ className, ...props }, ref) => (
  <td ref={ref} className={cn(TABLE_CLS.td, className)} {...props} />
));
TD.displayName = "TD";

/** sr-only caption every table carries */
export const TableCaption = ({ children }: { children: ReactNode }) => <caption className="sr-only">{children}</caption>;

/** missing value: muted em dash, never an empty cell */
export const Dash = () => <span className="text-muted">—</span>;
