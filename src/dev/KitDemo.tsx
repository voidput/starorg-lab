// Dev-only: every list-kit part on 5 000 made-up rows, for eyeballing and the headless checks in .tmp/.
import { Columns2, LayoutGrid, Table2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import {
  Checkbox, DetailPanel, FacetChips, FoldAllButton, FoldedNotice, flattenGroups, groupBy, GroupedTable, Highlight, matchesQuery,
  MoreFilters, ofStat, OwnMark, ProgressBar, rowsInFolded, SearchBox, sortByKeys, sortKeysFor, SortControl, useDetailWide,
  useFolded, ViewPicker, WindowedList, countBy, type Column, type ListHandle, type SortState,
} from "../ui/index.ts";

type Row = { id: string; name: string; kind: string; size: number; maker: string; owned: boolean };
const KINDS = ["Weapon", "Armor", "Ship component", "Ammo", "Utility"];
const MAKERS = ["Behring", "Klaus & Werner", "Gemini", "Kastak Arms", "Sève Industries"];
const ROWS: Row[] = Array.from({ length: 5000 }, (_, i) => ({
  id: `r${i}`, name: `${MAKERS[i % 5].split(" ")[0]} ${["Arclight", "Coda", "P4-AR", "Karna", "Morozov", "Pembroke"][i % 6]} Mk ${i}`,
  kind: KINDS[(i * 7) % 5], size: (i % 4) + 1, maker: MAKERS[(i * 3) % 5], owned: i % 3 === 0,
}));
const FIELDS = { name: (r: Row) => r.name, size: (r: Row) => r.size, maker: (r: Row) => r.maker };

export function KitDemo() {
  const [q, setQ] = useState("");
  const [kinds, setKinds] = useState<string[]>([]);
  const [size, setSize] = useState<string[]>([]);
  const [makerOnly, setMakerOnly] = useState(false);
  const [sort, setSort] = useState<SortState>({ key: "name", dir: 1 });
  const [view, setView] = useState<"table" | "collection" | "plan">("table");
  const [grouped, setGrouped] = useState(true);
  const [owned, setOwned] = useState<Set<string>>(() => new Set(ROWS.filter((r) => r.owned).map((r) => r.id)));
  const [sel, setSel] = useState<string | null>(null);
  const fold = useFolded("lab:dev:kit:folded:kind");
  const list = useRef<ListHandle>(null);
  const wide = useDetailWide();

  const base = useMemo(() => ROWS.filter((r) => matchesQuery(`${r.name} ${r.maker}`, q) && (!makerOnly || r.maker === "Gemini")), [q, makerOnly]);
  const kindCounts = useMemo(() => countBy(base.filter((r) => !size.length || size.includes(String(r.size))), (r) => r.kind), [base, size]);
  const sizeCounts = useMemo(() => countBy(base.filter((r) => !kinds.length || kinds.includes(r.kind)), (r) => String(r.size)), [base, kinds]);
  const rows = useMemo(() => sortByKeys(base.filter((r) => (!kinds.length || kinds.includes(r.kind)) && (!size.length || size.includes(String(r.size)))),
    sortKeysFor(FIELDS, sort, ["name"])), [base, kinds, size, sort]);
  const isOwned = (r: Row) => owned.has(r.id);
  const groups = useMemo(() => (grouped ? groupBy(rows, { key: (r) => r.kind, order: KINDS, stat: ofStat(isOwned) }) : null), [rows, grouped, owned]); // eslint-disable-line react-hooks/exhaustive-deps
  const items = useMemo(() => flattenGroups(groups, rows, fold.folded, (r) => r.id), [groups, rows, fold.folded]);
  const hidden = q.trim() ? rowsInFolded(groups, fold.folded) : 0;
  const pick = rows.find((r) => r.id === sel) ?? null;
  const flip = (id: string) => setOwned((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const cols: Column<Row>[] = [
    { key: "name", header: "Name", align: "left", sticky: true, sortValue: (r) => r.name, cell: (r) => <Highlight text={r.name} q={q} />, cellTitle: (r) => r.name },
    { key: "own", header: "Owned", align: "center", cell: (r) => <OwnMark state={isOwned(r) ? "owned" : "missing"} /> },
    { key: "size", header: "Size", sortValue: (r) => r.size, firstDir: -1, cell: (r) => `S${r.size}` },
    { key: "maker", header: "Maker", align: "left", hideBelow: "sm", sortValue: (r) => r.maker, cell: (r) => <Highlight text={r.maker} q={q} />, cellClass: () => "font-sans" },
  ];

  return (
    <main className="mx-auto max-w-[100rem] p-3 sm:p-4">
      <h1 className="mb-3 font-orbitron text-lg">UI kit demo</h1>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} label="Search blueprints" placeholder="Search name or maker" className="w-full sm:w-72" onDown={() => list.current?.focusIndex(0)} />
        <ViewPicker value={view} onChange={setView} views={[
          { id: "table", label: "Table", icon: <Table2 /> }, { id: "collection", label: "Collection", icon: <LayoutGrid /> }, { id: "plan", label: "Plan", icon: <Columns2 /> },
        ]} />
        <SortControl value={sort.key} dir={sort.dir} onChange={setSort} options={[{ value: "name", label: "Name" }, { value: "size", label: "Size", firstDir: -1 }, { value: "maker", label: "Maker" }]} />
        <MoreFilters active={makerOnly ? 1 : 0} onClear={() => setMakerOnly(false)}>
          <Checkbox label="Gemini only" checked={makerOnly} onCheckedChange={setMakerOnly} />
        </MoreFilters>
        <Checkbox label="Group by kind" checked={grouped} onCheckedChange={setGrouped} />
        {groups && <FoldAllButton ids={groups.map((g) => g.id)} fold={fold} />}
      </div>
      <div className="mb-2 flex flex-col gap-1.5">
        <FacetChips label="Kind" options={KINDS.map((k) => ({ value: k, label: k, n: kindCounts.get(k) ?? 0 }))} selected={kinds} onChange={setKinds} />
        <FacetChips label="Size" multiple={false} zero="disable" options={["1", "2", "3", "4", "9"].map((s) => ({ value: s, label: `S${s}`, n: sizeCounts.get(s) ?? 0 }))} selected={size} onChange={setSize} />
        <ProgressBar value={rows.filter(isOwned).length} total={rows.length} label="Owned" showText pct className="max-w-xs" />
        <FoldedNotice hidden={hidden} onExpand={() => fold.expandAll()} />
      </div>
      <div className={wide && pick ? "grid grid-cols-[minmax(0,1fr)_24rem] gap-3" : ""}>
        {view === "table" ? (
          <GroupedTable caption="Demo blueprints" columns={cols} items={items} sort={sort} onSortChange={setSort} onToggleGroup={fold.toggle}
            groupStat={(g) => <><span className="font-mono">owned {g.stat?.n} of {g.stat?.of}</span><ProgressBar value={g.stat?.n ?? 0} total={g.stat?.of ?? 0} barClassName="w-16" /></>}
            rowState={(r) => (r.id === sel ? "selected" : undefined)} onRowClick={(r) => setSel(r.id)} rowActionLabel={(r) => `Open ${r.name}`}
            handleRef={list} resetKey={`${q}|${kinds}|${size}|${sort.key}${sort.dir}`} maxHeight="calc(100dvh - 16rem)" />
        ) : (
          <WindowedList label="Demo blueprints" items={items} itemKey={(x) => x.key} itemHeight={(x) => (x.kind === "group" ? 36 : 40)} handleRef={list}
            className="h-[calc(100dvh-16rem)] rounded-lg border border-line"
            renderItem={(x, s) => x.kind === "group"
              ? <div className="border-b border-line bg-elevated/40 px-1 py-0.5"><button type="button" tabIndex={s.tabIndex} className="w-full text-left text-xs font-semibold" onClick={() => fold.toggle(x.group.id)}>{x.group.label} {x.group.count}</button></div>
              : <button type="button" tabIndex={s.tabIndex} onClick={() => setSel(x.row.id)} className="flex h-full w-full items-center gap-2 border-b border-line-soft px-3 text-left text-sm hover:bg-elevated/60">
                <OwnMark state={isOwned(x.row) ? "owned" : "missing"} /><Highlight text={x.row.name} q={q} /></button>} />
        )}
        <DetailPanel open={!!pick} onClose={() => setSel(null)} title={pick?.name ?? ""} subtitle={pick ? `${pick.kind} · S${pick.size} · ${pick.maker}` : undefined}
          actions={pick && <OwnMark state={isOwned(pick) ? "owned" : "missing"} onToggle={() => flip(pick.id)} hint={`Mark ${pick.name} as ${isOwned(pick) ? "not owned" : "owned"}`} />}>
          {pick && <p className="text-sm text-muted">Made-up row {pick.id}. <OwnMark variant="badge" state={isOwned(pick) ? "owned" : "missing"} /></p>}
        </DetailPanel>
      </div>
    </main>
  );
}
