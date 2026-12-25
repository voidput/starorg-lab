// Table view: one row per contract, or per set of variants (differing only by system, place or payout) with a "×N" toggle that lists
// them under it. Windowed (kit GroupedTable): group heads fold, header click sorts, row click or Enter opens the
// detail, arrow keys move. Columns that matter first, so it fits 1280 px with the detail open.
import { ChevronRight, Package } from "lucide-react";
import { addedText, SYSTEMS, type SystemName } from "../contracts/data.ts";
import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { GroupedTable, Highlight, Tag, type Column, type ListGroup, type ListHandle, type ListItem } from "../ui/index.ts";
import { VersionTag } from "../contracts/Versions.tsx";
import { cn } from "../ui/tokens.ts";
import { AwardDot, awardHint } from "./AwardBadge.tsx";
import { VariantNumbers } from "./Details.tsx";
import { entryBest, entryHas, entryPay, entrySpread, entrySys, fmtInt, fmtShort, rangeText, SORT_FIELDS, type Entry, type GroupStat, type MissionView, type TableRow } from "./model.ts";
import { dirNum, dirStr, type MissionsState, type SortKey } from "./state.ts";
import { GroupStatText, RepSplit } from "./ViewParts.tsx";

/** a folded set whose variants differ in est. time or difficulty: says so in the row's tooltip */
function spreadTitle(e: Entry): string {
  const s = entrySpread(e);
  if (!s) return "";
  return [s.ttc && `Est. time ${rangeText(s.ttc)} min across its ${e.vars.length} variants`, s.diff && "difficulty differs by variant"].filter(Boolean).join("; ");
}

const Dash = () => <span aria-hidden className="text-muted/50">–</span>;

const SYS_SHORT: Record<SystemName, string> = { Stanton: "S", Pyro: "P", Nyx: "N" };
/** systems as fixed letter slots (S P N) for tight tables; the names are in the title and for screen readers */
function SysMarks({ sys }: { sys: SystemName[] }) {
  return (
    <span className="inline-flex gap-0.5 font-mono text-[10px] font-semibold" title={sys.join(", ")}>
      <span className="sr-only">{sys.join(", ")}</span>
      {SYSTEMS.map((s) => (
        <span key={s} aria-hidden className={cn("inline-flex h-4 w-4 items-center justify-center rounded-[4px] border", sys.includes(s) ? "border-info/50 bg-info/10 text-info-ink" : "border-line-soft text-muted/30")}>{SYS_SHORT[s]}</span>
      ))}
    </span>
  );
}

/** the reward summary of a row: payout (or "calc"), reputation, blueprints with the surest award, items */
export function RewardCells({ v, e, compact }: { v: MissionView; e: Entry | null; /** no items column (the detail lists them) */ compact?: boolean }) {
  const pay = e ? entryPay(e) : v.payTop !== null ? [v.payTop, v.payTop] as [number, number] : null;
  const best = e ? entryBest(e) : v.best;
  const bps = e ? Math.max(...e.vars.map((x) => x.bps)) : v.bps;
  const calc = e ? e.vars.some((x) => x.calc) : v.calc;
  return (
    <span className={cn("inline-grid items-center gap-x-1.5 text-right font-mono text-xs tabular-nums",
      compact ? "grid-cols-[3.75rem_2.5rem] sm:grid-cols-[3.5rem_5.5rem_2.5rem]" : "grid-cols-[6rem_6.5rem_3.25rem_2rem]")}>
      <span className="whitespace-nowrap" title={pay ? (pay[0] === pay[1] ? `${fmtInt(pay[0])} ${v.cur || "aUEC"}` : `${fmtInt(pay[0])}–${fmtInt(pay[1])} ${v.cur || "aUEC"}: the stated payouts of its variants`) : calc ? "Calculated reward: the game files carry no amount for it" : "No payout stated"}>
        {pay ? (pay[0] === pay[1] ? fmtShort(pay[0]) : compact ? <><span className="font-sans text-muted">≤</span>{fmtShort(pay[1])}</> : `${fmtShort(pay[0])}–${fmtShort(pay[1])}`)
          : calc ? <span className="font-sans text-muted">calc.</span> : <Dash />}
      </span>
      <span className={cn("whitespace-nowrap", v.rep ? "text-nominal-ink" : "text-muted", compact && "max-sm:hidden")} title={v.repTitle || undefined}>
        {v.rep ? <RepSplit v={v} /> : v.crep ? <span className="font-sans">calc.</span> : null}
      </span>
      <span className="inline-flex items-center justify-end gap-1" title={best ? `${bps} blueprint${bps === 1 ? "" : "s"}. ${awardHint(best)}` : undefined}>
        {bps ? <>{best && <AwardDot cls={best} />}{bps}<span className="font-sans text-[10px] text-muted">bp</span></> : null}
      </span>
      {!compact && (
        <span className="inline-flex items-center justify-end gap-0.5 text-muted" title={v.items ? `${v.items} item reward${v.items === 1 ? "" : "s"}` : undefined}>
          {v.items ? <><Package aria-hidden className="h-3 w-3" />{v.items}</> : null}
        </span>
      )}
    </span>
  );
}

export function TableView({ items, st, set, q, onToggleGroup, expanded, onToggleSet, onOpen, listRef, resetKey, reveal, empty, height, compact, phone, via }: {
  items: ListItem<TableRow, GroupStat>[];
  st: MissionsState;
  set: (p: Partial<MissionsState>) => void;
  q: string;
  onToggleGroup: (id: string) => void;
  expanded: ReadonlySet<string>;
  onToggleSet: (key: string) => void;
  onOpen: (id: string) => void;
  listRef: RefObject<ListHandle | null>;
  resetKey: string;
  /** entry key to scroll to on mount / when it changes */
  reveal: string | null;
  empty: ReactNode;
  /** frame height (CSS) */
  height: string;
  /** tight columns (the detail is open beside it, or the window is narrow) */
  compact: boolean;
  /** a phone (below 640 px): Contract and Rewards only; the title takes the width left and wraps to two lines */
  phone?: boolean;
  /** what the search matched besides title and giver (model.ts matchVia) */
  via?: (v: MissionView) => string | null;
}) {
  const sv = (k: SortKey) => (r: TableRow) => SORT_FIELDS[k](r.child ?? r.e.v);
  const cols: Column<TableRow>[] = [
    {
      key: "title", header: "Contract", align: "left", sticky: true, sortValue: sv("title"),
      cell: (r) => {
        if (r.child) {
          const c = r.child;
          return (
            <span className="flex min-w-0 items-center gap-1.5 pl-4 font-sans text-fg/80">
              <span aria-hidden className="text-muted">└</span>
              <span className="min-w-0 truncate">{c.sys.length ? c.sys.join(", ") : "no place stated"}{c.places.length > 0 && <span className="text-muted"> · {c.places.join(", ")}</span>}</span>
              {entrySpread(r.e) && <VariantNumbers v={c} className="ml-auto max-sm:hidden" />}
            </span>
          );
        }
        const v = r.e.v;
        return (
          <span className="flex min-w-0 items-center gap-1.5">
            <span className={cn("min-w-0", phone ? "line-clamp-2 text-[13px] leading-4 whitespace-normal [overflow-wrap:anywhere]" : "truncate", v.untitled ? "font-sans italic text-fg/80" : "font-sans text-fg")}><Highlight text={v.title} q={q} /></span>
            {via && (() => { const x = via(v); return x ? <span className="min-w-0 shrink truncate font-sans text-[11px] text-muted max-sm:hidden">via <Highlight text={x} q={q} /></span> : null; })()}
            {v.ace && <Tag tone="critical" title="An ace pilot flies in a hostile group this contract spawns">ace</Tag>}
            {v.unreleased && <Tag tone="warning">dev</Tag>}
            {v.s === "b" && <Tag tone="warning" dashed>broker</Tag>}
            <VersionTag ver={v.ver} />
          </span>
        );
      },
      cellTitle: (r) => (r.child ? `${r.child.title} · ${r.child.sys.join(", ")}` : spreadTitle(r.e) ? `${r.e.v.title}\n${spreadTitle(r.e)}` : r.e.v.untitled ? `${r.e.v.title}\nName derived from the record ${r.e.v.record}: the game builds the title at run time` : r.e.v.title),
      // a phone: the width left beside the ×N toggle (3rem) and Rewards (~7.75rem), page padding and frame
      cellClass: () => (phone ? "w-[calc(100vw-12.75rem)] min-w-[8rem] max-w-[calc(100vw-12.75rem)]" : compact ? "max-w-[10.5rem] min-w-[8rem] sm:max-w-[11rem] sm:min-w-[9rem]" : "max-w-[24rem] sm:max-w-[24rem] min-w-[14rem]"),
    },
    {
      key: "vars", header: <span className="sr-only">Variants</span>, align: "center", help: "Contracts that differ only by system, place, payout, est. time, timers or difficulty (same title, giver, type, standing, rewards and prerequisites), folded into one row",
      cell: (r) => {
        if (r.child || r.e.vars.length < 2) return null;
        const open = expanded.has(r.e.key);
        return (
          <button type="button" tabIndex={-1} aria-expanded={open} aria-label={`${open ? "Hide" : "Show"} ${r.e.vars.length} variants`}
            onClick={(ev) => { ev.stopPropagation(); onToggleSet(r.e.key); }}
            className="group/vt inline-flex h-6 min-w-11 items-center justify-center align-middle pointer-coarse:h-11">
            {/* the pill is the look; the button around it is the (larger, on touch 44 px) target */}
            <span className={cn("inline-flex h-5 items-center gap-0.5 rounded-full border px-1.5 font-mono text-[11px] tabular-nums transition-colors",
              open ? "border-accent bg-primary/25 text-fg" : "border-line text-muted group-hover/vt:border-accent/60 group-hover/vt:text-fg")}>
              <ChevronRight aria-hidden className={cn("h-3 w-3 transition-transform motion-reduce:transition-none", open && "rotate-90")} />×{r.e.vars.length}
            </span>
          </button>
        );
      },
      cellClass: () => "w-12 px-1",
    },
    { key: "giver", header: "Giver", align: "left", hideBelow: "sm", sortValue: sv("giver"), cell: (r) => (r.child ? null : r.e.v.giver ? <Highlight text={r.e.v.giver} q={q} /> : <Dash />), cellClass: () => cn("font-sans text-fg/85 truncate", compact ? "max-w-[7rem]" : "max-w-[11rem]"), cellTitle: (r) => r.e.v.giver ?? undefined },
    { key: "type", header: "Type", align: "left", hideBelow: "sm", sortValue: sv("type"), cell: (r) => (r.child ? null : r.e.v.type ?? <Dash />), cellClass: () => cn("font-sans text-muted truncate", compact ? "max-w-[5.5rem]" : "max-w-[8rem]"), cellTitle: (r) => r.e.v.type ?? undefined },
    {
      key: "sys", header: "System", align: "left", hideBelow: "sm", sortValue: sv("sys"),
      cell: (r) => { const s = r.child ? r.child.sys : entrySys(r.e); return !s.length ? <Dash /> : compact ? <SysMarks sys={s} /> : <span className="font-sans text-fg/80">{s.join(", ")}</span>; },
      cellClass: () => "max-w-[9rem] truncate",
    },
    {
      key: "standing", header: "Standing", align: "left", hideBelow: "md", sortValue: sv("standing"), help: "Lowest standing a standing rule asks for (the contract's own window first)",
      cell: (r) => { const v = r.child ?? r.e.v; return v.standing ? <span className="font-sans">{v.standing}</span> : <span className="font-sans text-muted">none</span>; },
      cellTitle: (r) => { const v = r.child ?? r.e.v; return v.minRep != null ? `${v.standing}: ${fmtInt(v.minRep)} reputation` : undefined; },
      cellClass: () => (compact ? "max-w-[6.5rem] truncate" : "max-w-[10rem] truncate"),
    },
    // the wide table only: with the detail open or below 1440 px it is in the detail and the "Added in" filter
    ...(compact ? [] : [{
      key: "added", header: "Added", align: "left", sortValue: sv("added"), firstDir: -1,
      help: "Game version the contract first appeared in the files. ≤ = already in the oldest published build, so no version can be named. Broker entries have none.",
      cell: (r) => { const a = (r.child ?? r.e.v).added; return a ? <span className={cn("font-mono text-xs tabular-nums", a.version ? "text-fg/90" : "text-muted")}>{a.label}{a.ptuOnly && <span className="font-sans text-[10px] text-warning-ink"> PTU</span>}</span> : <Dash />; },
      cellTitle: (r) => { const a = (r.child ?? r.e.v).added; return a ? addedText(a) : undefined; },
    } satisfies Column<TableRow>]),
    {
      key: "pay", header: "Rewards", divider: true, sortValue: sv("pay"), firstDir: -1,
      help: "Payout (stated amounts only; calc. = calculated at run time, no number in the files) · reputation on success per faction (G = the guild's part, then the company's; ≠ = the two differ) · blueprints (dot = surest award: orange Guaranteed, blue From a pool, yellow By chance) · item rewards. Sorts by payout.",
      cell: (r) => <RewardCells v={r.child ?? r.e.v} e={r.child ? null : r.e} compact={compact} />,
    },
  ];

  // the column the grouping already names in its heads is left out (giver, type, system)
  const shownCols = cols.filter((c) => c.key !== st.group);
  const handle = listRef as RefObject<ListHandle>;
  const did = useRef<string | null>(null);
  useEffect(() => {
    if (!reveal || did.current === reveal) return;
    did.current = reveal;
    requestAnimationFrame(() => listRef.current?.scrollToKey(reveal, "nearest"));
  }, [reveal, listRef]);

  // nothing to list: the empty state outside the scrolling table (a table cell would clip it on a phone)
  if (!items.length) return <div className="rounded-lg border border-line bg-card p-3">{empty}</div>;

  return (
    <GroupedTable<TableRow, GroupStat>
      caption="Contracts from the game files" columns={shownCols} items={items} id="mi-list"
      sort={{ key: st.sort, dir: dirNum(st.dir) }}
      onSortChange={(s) => set({ sort: s.key as SortKey, dir: dirStr(s.dir) })}
      onToggleGroup={onToggleGroup}
      groupStat={(g) => <GroupStatText g={g as unknown as ListGroup<Entry, GroupStat>} />}
      rowState={(r) => (r.child ? (r.child.id === st.m ? "selected" : undefined) : (r.e.v.id === st.m || (!expanded.has(r.e.key) && entryHas(r.e, st.m))) ? "selected" : undefined)}
      onRowClick={(r) => onOpen(r.child?.id ?? (entryHas(r.e, st.m) && !expanded.has(r.e.key) ? st.m : r.e.v.id))}
      rowActionLabel={(r) => (r.child ? `Open ${r.child.title} in ${r.child.sys.join(", ") || "no stated system"}` : `Open ${r.e.v.title}${r.e.vars.length > 1 ? ` (${r.e.vars.length} variants)` : ""}`)}
      handleRef={handle} resetKey={resetKey} rowHeight={phone ? 44 : undefined}
      maxHeight={height} empty={empty}
      className="rounded-lg" />
  );
}

