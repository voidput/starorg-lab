// Weight and movement: carried mass item by item (phase 1). Speed and stamina, and the time-to-kill matrix,
// need the kit-rules bake from raw records (fps-kit-lab.md phases 2 and 3): until then those parts name the gap.
import { memo, useState } from "react";
import { SLOT_LABEL, type MassRow } from "../kitmodel.ts";
import { Card, Note } from "../ui/Card.tsx";
import { DataTable, type Column } from "../ui/DataTable.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { n2 } from "./bits.tsx";

const columns: Column<MassRow>[] = [
  { key: "slot", header: "Slot", align: "left", sortValue: (r) => r.slot, cell: (r) => (r.slot === "extra" ? "Free" : SLOT_LABEL[r.slot]) },
  { key: "name", header: "Item", align: "left", wrap: true, sortValue: (r) => r.name, cell: (r) => r.name },
  { key: "mass", header: "Mass", help: "The record's mass. Its unit is not stated (kg is the usual reading).", sortValue: (r) => r.mass, cell: (r) => n2(r.mass) },
];

export const WeightPanel = memo(function WeightPanel({ mass }: { mass: { rows: MassRow[]; total: number; missing: number } }) {
  const [sort, setSort] = useState({ key: "", dir: 1 as 1 | -1 });
  return (
    <Card id="s-weight" title="Weight and movement" description="Mass of everything in the kit, as the records give it.">
      <DataTable caption="Kit mass by item" columns={columns} rows={mass.rows} rowKey={(r) => r.key} sort={sort} onSortChange={setSort}
        presorted={sort.key === ""} maxHeight="none" empty="Nothing in the kit yet." />
      <p className="mt-2 mb-0 font-mono text-sm tabular-nums">
        Total <b className="text-fg">{n2(mass.total)}</b>
        {mass.missing > 0 && <span className="text-warning-ink"> ({mass.missing} item{mass.missing > 1 ? "s" : ""} without a mass, counted as 0)</span>}
      </p>
      <EmptyState title="Speed and stamina are not counted yet">
        The speed-by-weight steps, stamina costs and stance speeds are only in the raw actor records; no published dataset
        carries them (extractor gap 3). They arrive with the kit-rules data in a later version of this page.
      </EmptyState>
      <Note>Magazines, grenades, pens and attachments are not in the published data with a mass yet; use Free mass for them.</Note>
    </Card>
  );
});

export const TtkPanel = memo(function TtkPanel() {
  return (
    <Card id="s-ttk" title="Time to kill">
      <EmptyState title="Needs the kit-rules data">
        Health pools, zone damage multipliers and which body parts each piece covers are only in the raw actor and
        armour records (extractor gaps 1 and 2). The matrix (your weapon against unarmoured, light, medium, heavy and
        this kit, head and body) arrives with the kit-rules data in the next version of this page.
      </EmptyState>
    </Card>
  );
});
