// Crafted quality: what each crafted item's quality does, property by property, stock value beside the crafted one.
// Factors are record values at the chosen quality (M20); what each factor is applied to is the page's reading.
import { memo, useState } from "react";
import { ARMOR_SLOTS, craftedMult, GUN_SLOTS, SLOT_LABEL, type ArmorSlot, type CraftFactors, type GunSlot, type KitDb, type KitRules, type KitWeapon, type MitRule, type Worn } from "../kitmodel.ts";
import { Card, Note } from "../ui/Card.tsx";
import { DataTable, type Column } from "../ui/DataTable.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { ModelMark, n2, thru } from "./bits.tsx";
import { craftQ, type KitV1 } from "./schema.ts";
import { MIT_LABEL } from "./state.ts";

const PROP_LABEL: Record<string, string> = {
  armor_damagemitigation: "Damage mitigation", armor_temperaturemin: "Temperature minimum", armor_temperaturemax: "Temperature maximum",
  armor_radiationdissipation: "Radiation dissipation", armor_radiationcapacity: "Radiation capacity",
  weapon_damage: "Damage", weapon_firerate: "Fire rate", weapon_recoil_handling: "Recoil handling", weapon_recoil_kick: "Recoil kick",
  weapon_recoil_smoothness: "Recoil smoothness", weapon_reloadspeed: "Reload speed", weapon_spread: "Spread",
  weapon_tractor_force: "Tractor force", weapon_tractor_fullstrengthdist: "Tractor full-strength distance", weapon_tractor_maxdist: "Tractor maximum distance", weapon_tractor_maxvolume: "Tractor maximum volume",
};
interface Row { key: string; slot: ArmorSlot | GunSlot; item: string; q: number; prop: string; m: number; from: string; stock: string; crafted: string; model: boolean }

const sumDmg = (w: KitWeapon) => Object.values(w.ammo?.damage ?? {}).reduce((a: number, b) => a + (b ?? 0), 0);

function rowsOf(kit: KitV1, worn: Worn, guns: Partial<Record<GunSlot, KitWeapon>>, craft: CraftFactors, mit: MitRule): Row[] {
  const out: Row[] = [];
  for (const s of [...ARMOR_SLOTS, ...GUN_SLOTS]) {
    const c = craft[s], q = craftQ(kit, s);
    if (!c || q == null) continue;
    const p = worn[s as ArmorSlot], w = guns[s as GunSlot];
    const name = p?.name ?? w?.name ?? "";
    for (const [prop, m] of Object.entries(c.factors)) {
      const from = c.slots.filter((x) => x.mods.some((y) => y.prop === prop)).map((x) => x.name).join(" + ");
      let stock = "—", crafted = "—", model = false;
      const phys = p?.profile?.res.physical?.[0];
      if (prop === "armor_damagemitigation" && phys != null) { stock = `${thru(phys)} physical through`; crafted = thru(craftedMult(phys, m, mit)); model = true; }
      else if (prop === "armor_temperaturemin" && p?.tMin != null) { stock = n2(p.tMin); crafted = n2(p.tMin * m); model = true; }
      else if (prop === "armor_temperaturemax" && p?.tMax != null) { stock = n2(p.tMax); crafted = n2(p.tMax * m); model = true; }
      else if (prop === "armor_radiationdissipation" && p?.radDiss != null) { stock = n2(p.radDiss); crafted = n2(p.radDiss * m); model = true; }
      else if (prop === "weapon_damage" && w && sumDmg(w) > 0) { stock = `${n2(sumDmg(w))} per shot`; crafted = n2(sumDmg(w) * m); model = true; }
      else if (prop === "weapon_firerate" && w?.fireRate) { stock = `${n2(w.fireRate)} rpm`; crafted = n2(w.fireRate * m); model = true; }
      out.push({ key: `${s}:${prop}`, slot: s, item: name, q, prop, m, from, stock, crafted, model });
    }
  }
  return out;
}

export const CraftedPanel = memo(function CraftedPanel({ db, rules, kit, worn, guns, craft, mit }: {
  db: KitDb; rules: KitRules | null; kit: KitV1; worn: Worn; guns: Partial<Record<GunSlot, KitWeapon>>; craft: CraftFactors; mit: MitRule;
}) {
  const [sort, setSort] = useState({ key: "", dir: 1 as 1 | -1 });
  if (!rules) return (
    <Card id="s-craft" title="Crafted quality">
      <EmptyState title="Crafting modifiers are not in this data">The quality modifiers are only in the raw blueprint records; the kit-rules file for this game version is missing, so the quality sliders are hidden.</EmptyState>
    </Card>
  );
  const rows = rowsOf(kit, worn, guns, craft, mit);
  const craftable = [...ARMOR_SLOTS.map((s) => worn[s]?.id), ...GUN_SLOTS.map((s) => guns[s]?.id)].filter((id) => id && rules.craft.has(id)).length;
  const columns: Column<Row>[] = [
    { key: "slot", header: "Slot", align: "left", sortValue: (r) => r.slot, cell: (r) => SLOT_LABEL[r.slot] },
    { key: "item", header: "Item", align: "left", wrap: true, hideBelow: "md", sortValue: (r) => r.item, cell: (r) => r.item },
    { key: "q", header: "Quality", sortValue: (r) => r.q, cell: (r) => r.q },
    { key: "prop", header: "Property", align: "left", sortValue: (r) => r.prop, cell: (r) => PROP_LABEL[r.prop] ?? r.prop, cellTitle: (r) => `gpp_${r.prop}, from the crafting slot${r.from.includes(" + ") ? "s" : ""} ${r.from}` },
    { key: "m", header: "Factor", help: "The blueprint's modifier at this quality. Several crafting slots with the same property are combined (M20).", sortValue: (r) => r.m, cell: (r) => `×${+r.m.toFixed(4)}`, cellClass: (r) => (r.m === 1 ? "text-muted" : undefined) },
    { key: "stock", header: "Stock", align: "left", divider: true, cell: (r) => r.stock },
    { key: "crafted", header: "Crafted", align: "left", cell: (r) => (r.model ? <b className="font-medium text-fg">{r.crafted}</b> : <span className="text-muted">factor only</span>) },
  ];
  const otherBuild = rules.build && db.build && rules.build !== db.build;
  return (
    <Card id="s-craft" title="Crafted quality" description="What the quality of the crafting materials does to each crafted item. Stock items are left as the records give them."
      action={rows.length ? <span className="flex gap-1"><ModelMark m="M20" tip="Factor at a quality: a straight line between the ends of the blueprint's range; outside every range the nearest end; one property on several crafting slots is combined as set under How it is counted. The item's quality is used on every crafting slot." /><ModelMark m="M22" tip={`Damage mitigation factor: ${MIT_LABEL[mit]}. No record links a crafting property to a stat, so each Crafted value is the page's reading.`} /></span> : undefined}>
      {rows.length ? (
        <DataTable caption="Crafted modifiers by item and property" columns={columns} rows={rows} rowKey={(r) => r.key} sort={sort} onSortChange={setSort} presorted={sort.key === ""} maxHeight="none" />
      ) : (
        <EmptyState title={craftable ? "No item is marked as crafted" : "Nothing in the kit has a blueprint"}>
          {craftable ? `${craftable} item${craftable > 1 ? "s" : ""} in the kit can be crafted. Tick Crafted under an item in the kit card and set its quality (0 to 1000).` : "Pick armour or a weapon that a crafting blueprint makes; the kit card then offers a Crafted switch under it."}
        </EmptyState>
      )}
      <Note>
        Damage mitigation and the temperature bounds are counted in Protection and Environment. Damage and fire rate will feed the time-to-kill matrix when it arrives; recoil factors are shown only (below ×1 = less recoil).
        Quality never changes mass. {rules.craft.size.toLocaleString("en-US")} items of this version have a blueprint with modifiers.
        {otherBuild && <> <b>Modifiers are from build {rules.build}</b>, items from {db.build}.</>}
      </Note>
    </Card>
  );
});
