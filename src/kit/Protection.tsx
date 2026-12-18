// Protection: share of each damage type that gets through, per body zone, for the worn pieces.
import { memo, useState } from "react";
import { DMG_TYPES, NON_HEALTH, SLOT_LABEL, ZONE_LABEL, ZONES, type Layering, type ProtectionTable, type Worn, type Zone } from "../kitmodel.ts";
import type { DmgType } from "../ttkmodel.ts";
import { Card, Note } from "../ui/Card.tsx";
import { DataTable, type Column } from "../ui/DataTable.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";
import { ModelMark, thru } from "./bits.tsx";
import { LAYER_LABEL } from "./state.ts";

const HEALTH = DMG_TYPES.filter((t) => !NON_HEALTH.has(t));
const OTHER = DMG_TYPES.filter((t) => NON_HEALTH.has(t));
const TYPE_LABEL: Record<DmgType, string> = { physical: "Physical", energy: "Energy", thermal: "Thermal", biochemical: "Biochem", distortion: "Distortion", stun: "Stun" };

export const ProtectionPanel = memo(function ProtectionPanel({ prot, worn, layer, crafted }: { prot: ProtectionTable; worn: Worn; layer: Layering;
  /** how the crafted damage-mitigation factor is applied (M22); undefined = no crafted piece changes a multiplier */
  crafted?: string }) {
  const [sort, setSort] = useState({ key: "zone", dir: 1 as 1 | -1 });
  const cell = (z: Zone, t: DmgType) => {
    const c = prot[z][t];
    const tip = c.layers.length ? (
      <span className="block">
        {c.layers.map((l) => (
          <span key={l.slot} className={l.used ? "block" : "block text-muted line-through"}>
            {SLOT_LABEL[l.slot]}: {l.name} ({l.profile}) × {+l.mult.toFixed(4)}{(l as { stock?: number }).stock != null ? ` (crafted, stock ${(l as { stock?: number }).stock})` : ""}{l.cap != null ? `, cap ${l.cap}` : ""}
          </span>
        ))}
        <span className="mt-1 block text-muted">{c.layers.length > 1 ? `${LAYER_LABEL[layer]}: ${thru(c.through)} gets through` : `${thru(c.through)} gets through`}{c.cap != null ? `, at most ${c.cap} per hit` : ""}</span>
      </span>
    ) : "Nothing worn on this zone with a resistance: the whole hit gets through.";
    return (
      <Tooltip content={tip}>
        <span tabIndex={0} className={c.layers.length ? "cursor-help" : "cursor-help text-muted"}>
          {thru(c.through)}{c.cap != null && <span className="text-warning-ink"> ≤{c.cap}</span>}
        </span>
      </Tooltip>
    );
  };
  const columns: Column<Zone>[] = [
    { key: "zone", header: "Zone", align: "left", sortValue: (z) => ZONES.indexOf(z), cell: (z) => ZONE_LABEL[z] },
    ...[...HEALTH, ...OTHER].map((t, i): Column<Zone> => ({
      key: t, header: TYPE_LABEL[t], divider: i === 0 || i === HEALTH.length, sortValue: (z) => prot[z][t].through, cell: (z) => cell(z, t),
    })),
    {
      key: "pieces", header: "Counted pieces", align: "left", divider: true, wrap: true,
      cell: (z) => { const ls = prot[z].physical.layers.filter((l) => l.used); return ls.length ? ls.map((l) => SLOT_LABEL[l.slot]).join(" + ") : <span className="text-muted">none</span>; },
    },
  ];
  const any = Object.keys(worn).some((s) => s !== "backpack");
  return (
    <Card id="s-prot" title="Protection" action={<span className="flex gap-1"><ModelMark m="M1" tip="Piece → zone by slot (helmet head, core torso, arms, legs; undersuit torso, arms and legs). The records' own coverage list is not published yet." /><ModelMark m="M2" tip={`Undersuit and armour on one zone: ${LAYER_LABEL[layer]}. The records do not say how layers combine.`} /><ModelMark m="M4" tip="damageCap (SuperHeavy only) caps one hit's damage of that type after the multiplier." />{crafted && <ModelMark m="M22" tip={`Crafted pieces are counted at their quality. Damage mitigation factor: ${crafted}. Hover a cell for the stock value.`} />}</span>}
      description="Share of each damage type that gets through, per body zone (resistance multiplier = share let through). Lower is better.">
      <DataTable caption="Damage let through by zone and type" columns={columns} rows={[...ZONES]} rowKey={(z) => z} sort={sort} onSortChange={setSort}
        groups={[{ label: "", span: 1 }, { label: "Health damage", span: HEALTH.length }, { label: "Not health (shown apart)", span: OTHER.length }, { label: "", span: 1 }]} maxHeight="none" />
      <Note>
        {any ? "Hover or focus a cell for the pieces behind it. " : "Nothing worn: every zone lets the whole hit through. Pick armour in the kit card. "}
        Damage multipliers per zone (headshots) are not in the published data yet; they come with the time-to-kill matrix.
        ≤ n = at most n damage of that type per hit (damageCap). Distortion and stun are shown apart: whether they reach health is not established.
      </Note>
    </Card>
  );
});
