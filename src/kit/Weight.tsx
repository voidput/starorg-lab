// Weight and movement: carried mass item by item with each item's tier, the kit on the speed-by-weight steps
// (breakpoints), single swaps that cross a step, and the mass of every tier on this game version.
// Steps come from the kit-rules data (raw records); stamina, stance speeds and the time-to-kill matrix are not baked yet.
import { memo, useMemo, useState } from "react";
import { classOf, gunTier, loadMass, referenceSets, SLOT_LABEL, speedAt, swaps, type GunSlot, type KitDb, type KitRules, type KitWeapon, type LoadRule, type MassRow, type TierRow, type Worn } from "../kitmodel.ts";
import { Card, Note } from "../ui/Card.tsx";
import { DataTable, type Column } from "../ui/DataTable.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { StatKPITile } from "../ui/StatKPITile.tsx";
import { ModelMark, n2 } from "./bits.tsx";
import { LOAD_LABEL } from "./state.ts";

const pct = (f: number) => `${+(f * 100).toFixed(2)}%`;

/** The speed steps as a ruler: one tick per step, the kit as a marker, the three reference sets as faint marks. */
function Ladder({ steps, load, refs }: { steps: [number, number][]; load: number; refs: { cls: string; mass: number }[] }) {
  const last = steps[steps.length - 1][0];
  const max = Math.max(last * 1.06, load * 1.04);
  const x = (w: number) => `${Math.min(100, (w / max) * 100)}%`;
  // at most ~10 labelled ticks so 39 PTU steps stay readable
  const every = Math.ceil(steps.length / 10);
  const cur = speedAt(steps, load);
  return (
    <div className="mt-3" role="img" aria-label={`Speed steps from ${steps[0][0]} to ${last}; this kit is at ${n2(load)}, speed factor ${pct(cur.factor)}`}>
      <div className="relative h-14">
        <div className="absolute inset-x-0 top-6 h-2 rounded-full bg-elevated" />
        {steps.map(([w, f], i) => (
          <div key={w} className="absolute top-4 -translate-x-1/2" style={{ left: x(w) }}>
            <div className={`mx-auto h-6 w-px ${cur.at === w ? "bg-accent" : "bg-line"}`} />
            {(i % every === 0 || i === steps.length - 1) && <div className="mt-0.5 whitespace-nowrap text-center font-mono text-[10px] leading-tight text-muted">{w}<br />{Math.round(f * 100)}%</div>}
          </div>
        ))}
        {refs.map((r) => (
          <div key={r.cls} className="absolute top-0 -translate-x-1/2 font-mono text-[10px] text-muted" style={{ left: x(r.mass) }} title={`Full ${r.cls.toLowerCase()} set without backpack: ${n2(r.mass)}`}>{r.cls[0]}</div>
        ))}
        <div className="absolute top-3 -translate-x-1/2" style={{ left: x(load) }}>
          <div className="h-8 w-1 rounded-full bg-accent shadow-glow-sm" />
        </div>
      </div>
    </div>
  );
}

const tierColumns: Column<TierRow>[] = [
  { key: "label", header: "Tier", align: "left", sortValue: (r) => r.label, cell: (r) => r.label },
  { key: "n", header: "Items", sortValue: (r) => r.n, cell: (r) => r.n },
  { key: "typical", header: "Usual mass", help: "The mass most items of the tier have.", sortValue: (r) => r.typical, cell: (r) => n2(r.typical) },
  { key: "min", header: "Lightest", sortValue: (r) => r.min, cell: (r) => n2(r.min) },
  { key: "max", header: "Heaviest", sortValue: (r) => r.max, cell: (r) => n2(r.max) },
];

export const WeightPanel = memo(function WeightPanel({ mass, db, rules, tiers, worn, guns, load }: {
  mass: { rows: MassRow[]; total: number; missing: number }; db: KitDb; rules: KitRules | null; tiers: TierRow[];
  worn: Worn; guns: Partial<Record<GunSlot, KitWeapon>>; load: LoadRule;
}) {
  const [sort, setSort] = useState({ key: "", dir: 1 as 1 | -1 });
  const [tsort, setTsort] = useState({ key: "", dir: 1 as 1 | -1 });
  const tierOfRow = (r: MassRow) => {
    if (r.slot === "extra") return "—";
    const p = worn[r.slot as keyof Worn], w = guns[r.slot as GunSlot];
    return p ? classOf(p) ?? "no class" : w ? gunTier(w) : "—";
  };
  const columns: Column<MassRow>[] = [
    { key: "slot", header: "Slot", align: "left", sortValue: (r) => r.slot, cell: (r) => (r.slot === "extra" ? "Free" : SLOT_LABEL[r.slot]) },
    { key: "name", header: "Item", align: "left", wrap: true, sortValue: (r) => r.name, cell: (r) => r.name },
    { key: "tier", header: "Tier", align: "left", help: "Armour: the weight class of the piece. Weapons: the size (guns have no weight class).", sortValue: tierOfRow, cell: tierOfRow },
    { key: "mass", header: "Mass", help: "The record's mass. Its unit is not stated (kg is the usual reading).", sortValue: (r) => r.mass, cell: (r) => n2(r.mass) },
  ];
  const steps = rules?.speed ?? [];
  const carried = loadMass(mass.rows, load);
  const sp = steps.length ? speedAt(steps, carried) : null;
  const refs = useMemo(() => referenceSets(tiers), [tiers]);
  const sw = useMemo(() => (steps.length ? swaps(db, tiers, worn, guns, steps, carried, load) : []), [db, tiers, worn, guns, steps, carried, load]);
  const otherBuild = rules && rules.build && db.build && rules.build !== db.build;
  return (
    <Card id="s-weight" title="Weight and movement" description="Mass of everything in the kit, its place on the speed steps, and how far it is from the next step."
      action={sp ? <span className="flex gap-1"><ModelMark m="M11" tip="The speed factor is the last step at or under the carried mass; under the first step it is 100%. Whether the game steps or draws a line between the rows is not in the records." /><ModelMark m="M12" tip={`What counts as carried weight: ${LOAD_LABEL[load]}. The records do not say; change it under How it is counted.`} /></span> : undefined}>
      <DataTable caption="Kit mass by item" columns={columns} rows={mass.rows} rowKey={(r) => r.key} sort={sort} onSortChange={setSort}
        presorted={sort.key === ""} maxHeight="none" empty="Nothing in the kit yet." />
      <p className="mt-2 mb-0 font-mono text-sm tabular-nums">
        Total <b className="text-fg">{n2(mass.total)}</b>
        {load === "carried" && <span className="text-muted"> · counted for speed {n2(carried)}</span>}
        {mass.missing > 0 && <span className="text-warning-ink"> ({mass.missing} item{mass.missing > 1 ? "s" : ""} without a mass, counted as 0)</span>}
      </p>
      {sp ? (
        <>
          <div className="mt-3 grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(13rem,1fr))]">
            <StatKPITile pill={false} size="sm" wrapTitle title="Speed factor" value={pct(sp.factor)}
              subtitle={sp.at != null ? `on the step at ${sp.at}` : `under the first step (${steps[0][0]}): no slowdown`} />
            <StatKPITile pill={false} size="sm" wrapTitle title="Next step down" status={sp.down && sp.down.gap <= 2 ? "warning" : "neutral"}
              value={sp.down ? `+${n2(sp.down.gap)}` : "—"}
              subtitle={sp.down ? `more mass reaches ${sp.down.at}: ${pct(sp.down.factor)}` : `past the last step (${steps[steps.length - 1][0]}); the records list nothing above it`} />
            <StatKPITile pill={false} size="sm" wrapTitle title="One step up"
              value={sp.up ? (sp.up.shed > 0 ? `−${n2(sp.up.shed)}` : "any") : "—"}
              subtitle={sp.up ? `drop more than ${n2(sp.up.shed)} to get ${pct(sp.up.factor)}` : "already at full speed"} />
          </div>
          <Ladder steps={steps} load={carried} refs={load === "all" ? refs : []} />
          <ul className="m-0 mt-2 flex list-none flex-wrap gap-1 p-0" aria-label="Speed steps: carried mass and speed factor">
            {steps.map(([w, f]) => (
              <li key={w} className={`rounded border px-1.5 font-mono text-[11px] tabular-nums ${sp.at === w ? "border-accent text-fg" : "border-line text-muted"}`}>{w} → {+(f * 100).toFixed(2)}%</li>
            ))}
          </ul>
          <Note>
            Each tick is a step of the game's speed-by-weight table ({steps.length} steps on this version){load === "all" && refs.length ? "; L, M, H mark a full light, medium and heavy set without backpack" : ""}.
            {rules?.armsLock.max != null && <> The records also hold an arms-lock weight range of {rules.armsLock.min ?? 0} to {rules.armsLock.max}; what it reads is not stated, so it is not counted.</>}
            {otherBuild && <> <b>Steps are from build {rules!.build}</b>, items from {db.build}.</>}
          </Note>
          {sw.length > 0 && (
            <div className="mt-2">
              <p className="m-0 text-xs font-medium text-fg/85">Single swaps that move the kit one step up <ModelMark m="M19" tip="Each line changes one item only. Armour: the nearest lighter weight class of the same slot at its usual mass. Weapons: the lightest weapon of the same type and size." /></p>
              <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0 text-xs text-muted">
                {sw.map((s) => (
                  <li key={s.slot}><span className="text-fg/85">{SLOT_LABEL[s.slot]}:</span> {s.from} → {s.to}, saves {n2(s.saves)}: <span className="font-mono text-fg">{pct(s.factor)}</span></li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        <EmptyState title="Speed steps are not in this data">
          The speed-by-weight steps are only in the raw actor records (extractor gap 3); the kit-rules file for this game version is missing.
        </EmptyState>
      )}
      <details className="mt-3">
        <summary className="cursor-pointer text-xs font-medium text-fg/85">Mass of every tier on this game version</summary>
        <div className="mt-2">
          <DataTable caption="Mass by armour slot and weight class, and by weapon type and size" columns={tierColumns} rows={tiers} rowKey={(r) => r.key}
            sort={tsort} onSortChange={setTsort} presorted={tsort.key === ""} maxHeight="24rem" />
          <Note>Counted from this version's items. Armour mass follows the weight class almost exactly; weapon sizes overlap, so a gun's tier is its size with the mass beside it.</Note>
        </div>
      </details>
      <Note>Stamina costs and walk / run / sprint speeds are not counted yet. Magazines, grenades, pens and attachments are not in the published data with a mass; use Free mass for them. Crafted quality does not change mass: no crafting property is a mass.</Note>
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
