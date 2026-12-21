// Blueprints page, Table view: one windowed row per blueprint (GroupedTable, group heads when grouped): name, owned
// tick, type, size / grade, the best way to get it (award badge, contract, system; while searching the contract the
// search found it by), contract count, maker, craft time, materials. The column set fits the frame's measured width
// (tableFit): name, Owned, Best way and Contracts always; Size, Type, Maker, Craft time and Materials join in that
// order while they fit; Best way takes the room left; name + award and Owned below 600 px. So the table never scrolls
// sideways, with or without the detail beside it. Header clicks sort, a row (or Enter) opens the detail, arrow keys move.
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { addedText, systemsOf, type BlueprintIndex } from "../contracts/data.ts";
import type { Column } from "../ui/DataTable.tsx";
import { GroupedTable } from "../ui/GroupedTable.tsx";
import { Highlight } from "../ui/Highlight.tsx";
import { VersionTag } from "../contracts/Versions.tsx";
import type { ListItem } from "../ui/listing.ts";
import { OwnMark, ProgressBar } from "../ui/Progress.tsx";
import type { SortState } from "../ui/DataTable.tsx";
import { Dash } from "../ui/Table.tsx";
import { cn } from "../ui/tokens.ts";
import type { ListHandle } from "../ui/useRowNav.ts";
import { AwardBadge, ContractName, n } from "./bits.tsx";
import { awardLabel, contractTitle, firstDirOf, sizeGradeLabel, SORT_FIELDS, tableFit, type BlueprintView, type OptionalCol } from "./model.ts";

export type Stat = { n: number; of: number };

// fixed widths of the optional columns (OPTIONAL_COLS), as classes Tailwind can see
const W_SIZE = "w-[72px] min-w-[72px] max-w-[72px]", W_TYPE = "w-[112px] min-w-[112px] max-w-[112px]", W_MAKER = "w-[128px] min-w-[128px] max-w-[128px]";
const W_ADDED = "w-[76px] min-w-[76px] max-w-[76px]";
const W_TIME = "w-[104px] min-w-[104px] max-w-[104px]", W_MATS = "w-[272px] min-w-[272px] max-w-[272px]";
const W_CONTR = "w-[92px] min-w-[92px] max-w-[92px]", W_CONTR_S = "w-[72px] min-w-[72px] max-w-[72px]";

export interface TableViewProps {
  ix: BlueprintIndex;
  items: ListItem<BlueprintView, Stat>[];
  owned: ReadonlySet<string>;
  onOwn: (id: string, on: boolean) => void;
  /** per row index: the contract the search found it by (-1: its own text) */
  via: Int32Array | null;
  q: string;
  sort: SortState;
  onSort: (s: SortState) => void;
  onToggleGroup: (id: string) => void;
  selected: string;
  onOpen: (v: BlueprintView) => void;
  handleRef: Ref<ListHandle>;
  resetKey: string;
  /** shown when nothing is listed (outside the scrolling table) */
  empty: ReactNode;
  /** frame height (CSS): fills the window below the toolbar */
  height: string;
}

export function TableView({ ix, items, owned, onOwn, via, q, sort, onSort, onToggleGroup, selected, onOpen, handleRef, resetKey, empty, height }: TableViewProps) {
  const d = ix.d;
  // the frame's inner width (border and a vertical scrollbar left out), measured again on resize
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const f = el.firstElementChild as HTMLElement | null;
      const sb = f ? f.offsetWidth - f.clientWidth - 2 : 0;
      setW(Math.max(0, el.clientWidth - 2 - Math.max(0, sb) - 2));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [items.length > 0]);
  const fit = useMemo(() => tableFit(w || (typeof window !== "undefined" ? window.innerWidth - 34 : 1200)), [w]);
  const fitKey = fit.phone ? "phone" : `${fit.cols.join(",")}|${fit.shortContracts}`;
  /** the contract's star system beside it, when Best way has the room */
  const showSys = !fit.phone && fit.best >= 380;
  const vars = (fit.phone ? {} : { "--bp-name": `${fit.name}px`, "--bp-best": `${fit.best}px` }) as CSSProperties;
  const columns = useMemo((): Column<BlueprintView>[] => {
    const c = (key: string) => ({ key, sortValue: SORT_FIELDS[key], firstDir: firstDirOf(key) });
    /** the contract a row's best-way cell names: the one the search found it by, else its surest */
    const srcOf = (v: BlueprintView) => {
      const hit = via ? via[v.i] : -1;
      const mi = hit >= 0 ? hit : v.bestMission;
      const src = mi >= 0 ? (ix.live[v.i] ?? []).find((s) => s.mission === mi) : undefined;
      return { hit, src, m: mi >= 0 ? d.missions[mi] : undefined };
    };
    const ownCol: Column<BlueprintView> = { key: "own", header: "Owned", align: "center", help: "Tick what you own (kept in this browser only)",
      cell: (v) => {
        const o = owned.has(v.id);
        return <OwnMark state={o ? "owned" : "missing"} onToggle={() => onOwn(v.id, !o)} hint={`Mark ${v.name} as ${o ? "not owned" : "owned"}`} tabIndex={-1} className="h-7 w-7 pointer-coarse:h-10 pointer-coarse:w-10" />;
      }, cellClass: () => "px-0" };
    if (fit.phone) {
      return [
        { ...c("name"), header: "Blueprint", sticky: true, cellTitle: (v) => v.name,
          cell: (v) => {
            const { hit, src, m } = srcOf(v);
            return (
              <span className="flex min-w-0 flex-col gap-0.5 font-sans">
                <span className="flex min-w-0 items-center gap-1.5"><span className="min-w-0 truncate text-[13px] font-medium"><Highlight text={v.name} q={q} /></span><VersionTag ver={v.ver} /></span>
                <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted">
                  <AwardBadge award={src?.award ?? null} className="h-4 text-[10px]" />
                  {src && m && <span className="min-w-0 truncate">{hit >= 0 && "via "}<ContractName m={m} d={d} q={q} /></span>}
                </span>
              </span>
            );
          },
          cellClass: () => "w-full max-w-[calc(100vw-6.5rem)] min-w-0" },
        ownCol,
      ];
    }
    const has = (k: OptionalCol) => fit.cols.includes(k);
    const cols: Column<BlueprintView>[] = [
      { ...c("name"), header: "Blueprint", sticky: true, cellTitle: (v) => v.name,
        cell: (v) => <span className="flex min-w-0 items-center gap-1.5 font-sans text-[13px] font-medium"><span className="min-w-0 truncate"><Highlight text={v.name} q={q} /></span><VersionTag ver={v.ver} /></span>,
        cellClass: () => "w-(--bp-name) min-w-(--bp-name) max-w-(--bp-name) sm:max-w-(--bp-name)" },
      { ...ownCol, cellClass: () => "w-[60px] min-w-[60px] max-w-[60px] px-0" },
    ];
    if (has("type")) cols.push({ ...c("type"), header: "Type", align: "left",
      cell: (v) => (v.type ? <Highlight text={v.type} q={q} /> : <span className="text-muted">{v.kindLabel}</span>),
      cellClass: () => cn("truncate font-sans", W_TYPE), cellTitle: (v) => v.type || v.kindLabel });
    if (has("size")) cols.push({ ...c("size"), header: "Size", align: "left", help: "Item size and grade; armour shows its class", cell: (v) => sizeGradeLabel(v) || <Dash />, cellClass: () => W_SIZE });
    cols.push(
      { ...c("src"), header: "Best way to get it", align: "left",
        help: "The surest award a released contract gives (Guaranteed, From a pool, By chance with the odds per run), its contract and star system. While you search, the contract the search found it by.",
        cell: (v) => {
          const { hit, src, m } = srcOf(v);
          if (!src || !m) return <span className="inline-flex items-center gap-2"><AwardBadge award={null} />{v.dev > 0 && <span className="text-[11px] text-muted">{n(v.dev)} unreleased</span>}</span>;
          const sys = systemsOf(m.sy).join(", ");
          return (
            <span className="flex min-w-0 items-center gap-2">
              <AwardBadge award={src.award} />
              <span className="min-w-0 truncate text-fg/90">{hit >= 0 && <span className="text-muted">via </span>}<ContractName m={m} d={d} q={q} /></span>
              {sys && showSys && <span className="shrink-0 text-[11px] text-muted"><Highlight text={sys} q={q} /></span>}
            </span>
          );
        },
        cellClass: () => "w-(--bp-best) min-w-(--bp-best) max-w-(--bp-best) font-sans",
        cellTitle: (v) => {
          const { src, m } = srcOf(v);
          return src && m ? `${awardLabel(src.award)} · ${contractTitle(m, d)}${systemsOf(m.sy).length ? ` · ${systemsOf(m.sy).join(", ")}` : ""}` : undefined;
        } },
      { ...c("contracts"), header: fit.shortContracts ? "Contr." : "Contracts", help: "Released contracts whose reward pools can award it; unreleased ones are counted apart",
        cell: (v) => (v.contracts ? n(v.contracts) : <Dash />), cellTitle: (v) => (v.dev ? `+${v.dev} unreleased` : undefined),
        cellClass: () => (fit.shortContracts ? W_CONTR_S : W_CONTR) },
    );
    if (has("added")) cols.push({ ...c("added"), header: "Added", align: "left", help: "Game version the blueprint first appeared in the files. ≤ = already in the oldest published build, so no version can be named.",
      cell: (v) => (v.added ? <span className={cn("font-mono tabular-nums", v.added.version ? "text-fg/90" : "text-muted")}>{v.added.label}{v.added.ptuOnly && <span className="font-sans text-[10px] text-warning-ink"> PTU</span>}</span> : <Dash />),
      cellClass: () => W_ADDED, cellTitle: (v) => (v.added ? addedText(v.added) : undefined) });
    if (has("maker")) cols.push({ ...c("maker"), header: "Maker", align: "left", cell: (v) => (v.maker ? <Highlight text={v.maker} q={q} /> : <Dash />),
      cellClass: () => cn("truncate font-sans", W_MAKER), cellTitle: (v) => (v.maker ? `${v.maker} (${v.makerCode})` : undefined) });
    if (has("time")) cols.push({ ...c("time"), header: "Craft time", cell: (v) => v.craft || <Dash />, cellClass: () => W_TIME });
    if (has("mats")) cols.push({ ...c("mats"), header: "Materials", align: "left", help: "SCU for refined resources, x for item units",
      cell: (v) => (v.mats ? <Highlight text={v.mats} q={q} /> : <Dash />), cellClass: () => cn("truncate font-sans text-muted", W_MATS), cellTitle: (v) => v.mats || undefined });
    return cols;
  }, [ix, d, owned, onOwn, via, q, fitKey, showSys]); // eslint-disable-line react-hooks/exhaustive-deps

  // nothing to list: the empty state outside the scrolling table (a table cell would clip it on a phone)
  if (!items.length) return <div id="bp-results" className="rounded-lg border border-line bg-card p-3">{empty}</div>;

  return (
    <div ref={box} className="min-w-0" style={vars}>
    <GroupedTable<BlueprintView, Stat>
      id="bp-results" caption="Crafting blueprints: name, owned, type, size, best way to get it, contracts, maker, craft time, materials"
      columns={columns} items={items} sort={sort} onSortChange={onSort} onToggleGroup={onToggleGroup}
      groupStat={(g) => (
        <>
          <span className="font-mono tabular-nums max-sm:hidden">{n(g.stat.n)} of {n(g.stat.of)} owned</span>
          <ProgressBar value={g.stat.n} total={g.stat.of} barClassName="w-16 sm:w-24" />
        </>
      )}
      rowState={(v) => (v.id === selected ? "selected" : undefined)}
      onRowClick={onOpen} rowActionLabel={(v) => `Open ${v.name}: how to get it and its recipe`}
      handleRef={handleRef} resetKey={resetKey} rowHeight={fit.phone ? 46 : undefined}
      maxHeight={height}
    />
    </div>
  );
}
