// Compare ships: components-only kill order per ship (rack missiles in their own column), sortable,
// a row click selects that ship as the target.
import { Search } from "lucide-react";
import { memo, useMemo } from "react";
import { damageFor, plan, summarize, type DmgType, type FireData, type FireShip, type Part, type Priority, type ShipSummary } from "../firemodel.ts";
import { Button } from "../ui/Button.tsx";
import { DataTable, type Column } from "../ui/DataTable.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { Filter, FilterBar } from "../ui/FilterBar.tsx";
import { Select } from "../ui/Select.tsx";
import type { SortDir } from "../ui/sort.ts";
import { TextInput } from "../ui/TextInput.tsx";
import { k, pct } from "./lib.ts";

interface Row { s: FireShip; sm: ShipSummary; src: number; cheapest: number; dmgGoal: number; exp: number; pAny: number; all: number }

const SIZES = [{ value: "", label: "all" }, ...["2", "3", "4", "5", "6"].map((v) => ({ value: v, label: v }))];

export interface CompareProps {
  D: FireData; t: DmgType; goal: number; reroll: boolean; prio: Priority; penalty: number;
  fShip: string; fSize: string; sortKey: string; sortDir: SortDir; selected: string;
  onFilter: (p: { fShip?: string; fSize?: string }) => void;
  onSort: (key: string, dir: SortDir) => void;
  onPick: (id: string) => void;
}

export const CompareShips = memo(function CompareShips({ D, t, goal, reroll, prio, penalty, fShip, fSize, sortKey, sortDir, selected, onFilter, onSort, onPick }: CompareProps) {
  // Components only (missiles on racks would put every missile boat at the top with the same tiny number);
  // missiles get their own column.
  const all = useMemo(() => {
    const o = { type: t, reroll, include: (p: Part) => p.slot !== "missiles" && p.slot !== "bombs", priority: prio, penalty };
    return D.ships.map((s): Row => {
      const steps = plan(s, o), last = steps[steps.length - 1];
      return { s, sm: summarize(s, t), src: steps.length, cheapest: steps[0] ? steps[0].cost / steps[0].p : Infinity, dmgGoal: damageFor(steps, goal), exp: last?.expected ?? 0, pAny: last?.pAny ?? 0, all: last?.dmg ?? 0 };
    });
  }, [D, t, reroll, prio, penalty, goal]);

  const rows = useMemo(() => {
    const q = fShip.trim().toLowerCase(), minSize = +fSize || 0;
    const list = all.filter((r) => (!q || r.s.name.toLowerCase().includes(q)) && (r.s.size ?? 0) >= minSize);
    // same order as the old page, including an unknown saved key (falls through to "Dmg kill all")
    const key = sortKey, dir = sortDir;
    const val = (r: Row): number | string => key === "name" ? r.s.name : key === "size" ? r.s.size ?? 0 : key === "armor" ? r.s.armor.hp
      : key === "src" ? r.src : key === "cheap" ? r.cheapest : key === "dmg90" ? r.dmgGoal : key === "exp" ? r.exp : key === "pany" ? r.pAny
        : key === "sure" ? r.sm.sure : key === "boom" ? r.sm.explodeOnly : r.all;
    list.sort((a, b) => { const va = val(a), vb = val(b); return (typeof va === "string" ? va.localeCompare(vb as string) : ((va as number) - (vb as number)) || a.s.name.localeCompare(b.s.name)) * dir; });
    return list;
  }, [all, fShip, fSize, sortKey, sortDir]);

  const columns = useMemo((): Column<Row>[] => {
    const sv = () => 0; // header is a sort button; the order itself is computed above
    return [
      { key: "name", header: "Ship", sticky: true, sortValue: sv, cell: (r) => r.s.name },
      { key: "size", header: "Size", sortValue: sv, cell: (r) => r.s.size ?? "" },
      { key: "armor", header: "Armor HP", sortValue: sv, cell: (r) => k(r.s.armor.hp) },
      { key: "src", header: "Components", sortValue: sv, cell: (r) => r.src },
      { key: "cheap", header: "Cheapest / fire", sortValue: sv, cell: (r) => k(r.cheapest) },
      { key: "dmg90", header: `Dmg for ${pct(goal)}`, sortValue: sv, cell: (r) => k(r.dmgGoal), cellClass: (r) => (isFinite(r.dmgGoal) ? undefined : "text-critical-ink") },
      { key: "exp", header: "Fires (kill all)", sortValue: sv, cell: (r) => r.exp.toFixed(1) },
      { key: "pany", header: "P(≥1) all", sortValue: sv, cell: (r) => pct(r.pAny) },
      { key: "all", header: "Dmg kill all", sortValue: sv, cell: (r) => k(r.all) },
      { key: "sure", header: "Rack missiles (if hittable)", sortValue: sv, divider: true, cell: (r) => r.sm.sure || "—", cellClass: (r) => (r.sm.sure ? "text-nominal-ink" : "text-muted") },
      { key: "boom", header: "Blast only (PP)", sortValue: sv, cell: (r) => r.sm.explodeOnly || "—", cellClass: () => "text-muted" },
    ];
  }, [goal]);

  const filtered = !!fShip.trim() || !!fSize;
  return (
    <>
      <FilterBar summary={`${rows.length} of ${all.length} ships`}>
        <Filter label="Ships" htmlFor="fShip">
          <TextInput id="fShip" size="sm" icon={<Search />} placeholder="name filter" value={fShip} onChange={(e) => onFilter({ fShip: e.target.value })} className="w-40" />
        </Filter>
        <Filter label="Min size">
          <Select aria-label="Min size" size="sm" options={SIZES} value={fSize} onValueChange={(v) => onFilter({ fSize: v })} className="w-20" />
        </Filter>
      </FilterBar>
      <DataTable
        caption="Compare ships: damage and fires per ship"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.s.id}
        sort={{ key: sortKey, dir: sortDir }}
        onSortChange={(s) => onSort(s.key, s.dir)}
        presorted
        rowState={(r) => (r.s.id === selected ? "selected" : undefined)}
        onRowClick={(r) => onPick(r.s.id)}
        rowActionLabel={(r) => `Select ${r.s.name} as the target`}
        empty={<EmptyState title="No ship matches these filters." action={filtered ? <Button size="xs" onClick={() => onFilter({ fShip: "", fSize: "" })}>Clear filters</Button> : undefined} />}
      />
    </>
  );
});
