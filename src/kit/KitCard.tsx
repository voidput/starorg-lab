// Kit card (settings rail): six armour pickers, three weapon pickers, free mass, kit name and saved kits.
// Stateless: the kit lives in App. Options come from the page channel's data, grouped by weight class / weapon type.
import { Save, Trash2, Upload } from "lucide-react";
import { memo, useMemo, useState } from "react";
import { ARMOR_SLOTS, classOf, GUN_SLOTS, gunFits, gunTier, Q_MAX, Q_MIN, SLOT_LABEL, type ArmorPiece, type ArmorSlot, type GunSlot, type KitDb, type KitRules, type KitWeapon } from "../kitmodel.ts";
import { Button } from "../ui/Button.tsx";
import { Checkbox } from "../ui/Checkbox.tsx";
import { Combobox, type ComboOption } from "../ui/Combobox.tsx";
import { FieldRow } from "../ui/FieldRow.tsx";
import { NumberField } from "../ui/NumberField.tsx";
import { SectionHeading } from "../ui/SectionHeading.tsx";
import { SliderRow } from "../ui/Slider.tsx";
import { Tag, type TagTone } from "../ui/Tag.tsx";
import { TextInput } from "../ui/TextInput.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";
import { exampleKit, saveKit, type SavedKit, type St } from "./state.ts";
import { craftQ, isEmptyKit, NAME_MAX, withArmor, withCraft, withGun, type KitV1 } from "./schema.ts";

const WEIGHT_ORDER = ["Light", "Medium", "Heavy", "LightArmor", "Personal", "Helmet"];
const NONE: ComboOption = { value: "", label: "None" };
const kg = (m: number | null | undefined) => (m == null ? "—" : String(+m.toFixed(2)));

/** display names repeat (55 armour pairs on LIVE): a repeated name carries its record id */
function labelled<T extends { id: string; name: string }>(xs: T[]): Map<string, string> {
  const n = new Map<string, number>();
  for (const x of xs) n.set(x.name, (n.get(x.name) ?? 0) + 1);
  return new Map(xs.map((x) => [x.id, n.get(x.name)! > 1 ? `${x.name} · ${x.id}` : x.name]));
}

function armorOptions(db: KitDb, slot: ArmorSlot): ComboOption[] {
  const ps = db.armor.filter((a) => a.slot === slot);
  const lab = labelled(ps);
  const rank = (p: ArmorPiece) => { const i = WEIGHT_ORDER.indexOf(p.weight ?? ""); return i < 0 ? 99 : i; };
  // inside a weight class the lightest pieces come first, so the mass tiers of a class read top to bottom
  const sorted = [...ps].sort((a, b) => rank(a) - rank(b) || (a.mass ?? Infinity) - (b.mass ?? Infinity) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return [NONE, ...sorted.map((p) => ({ value: p.id, label: lab.get(p.id)!, group: p.weight ?? "No weight class" }))];
}

function gunOptions(db: KitDb, slot: GunSlot): ComboOption[] {
  const ws = db.weapons.filter((w) => gunFits(w, slot));
  const lab = labelled(ws);
  const order = ["Small", "Medium", "Large", "Gun", "Gadget"];
  const rank = (w: KitWeapon) => { const i = order.indexOf(w.subType ?? ""); return i < 0 ? 99 : i; };
  const sorted = [...ws].sort((a, b) => rank(a) - rank(b) || (a.size ?? 0) - (b.size ?? 0) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return [NONE, ...sorted.map((w) => ({ value: w.id, label: lab.get(w.id)!, group: `${w.subType ?? "Other"} · size ${w.size ?? "?"}` }))];
}

const ARMOR_HELP: Record<ArmorSlot, string> = {
  undersuit: "Worn under the armour. Counted on torso, arms and legs (slot map, M1).",
  helmet: "Counted on the head (slot map, M1).",
  core: "Counted on the torso (slot map, M1).",
  arms: "Counted on the arms (slot map, M1).",
  legs: "Counted on the legs (slot map, M1).",
  backpack: "No resistance in the data; counts for mass and storage.",
};
const GUN_HELP: Record<GunSlot, string> = {
  primary: "Rifles, SMGs, shotguns, snipers, LMGs, launchers (weapon type Medium / Large), and gadgets. The page's rule until the carry ports are published.",
  secondary: "Same choice as primary.",
  sidearm: "Pistols (weapon type Small) and gadgets. The page's rule until the carry ports are published.",
};

const CLASS_TONE: Record<string, TagTone> = { Light: "nominal", Medium: "info", Heavy: "warning" };
const QUALITY_DEFAULT = 500;

/** Under a picked item: its weight tier, and its crafted quality when the item has a blueprint. */
function ItemExtras({ slot, tier, tone, tierTitle, kit, setKit, rules, id }: {
  slot: ArmorSlot | GunSlot; tier: string; tone: TagTone; tierTitle: string; kit: KitV1; setKit: (k: KitV1) => void; rules: KitRules | null; id: string;
}) {
  const entry = rules?.craft.get(id);
  const q = entry ? craftQ(kit, slot) : null;
  return (
    <div className="mb-1 ml-[6.5rem] flex flex-col">
      <div className="flex min-h-7 flex-wrap items-center gap-x-3 gap-y-0.5">
        <Tag tone={tone} title={tierTitle}>{tier}</Tag>
        {entry ? (
          <Checkbox label="Crafted" checked={q != null} onCheckedChange={(v) => setKit(withCraft(kit, slot, v ? QUALITY_DEFAULT : null))}
            help={`This ${SLOT_LABEL[slot].toLowerCase()} item has a blueprint (${entry.slots.map((s) => s.name).join(", ")}). Tick it to set the quality of the materials it was crafted from; unticked = a stock item, no modifier.`} />
        ) : rules ? <span className="text-xs text-muted" title="No crafting blueprint makes this item in the game files, so it has no quality.">no blueprint</span> : null}
      </div>
      {entry && q != null && (
        <SliderRow label="Quality" value={q} min={Q_MIN} max={Q_MAX} step={10} fmt={(v) => String(Math.round(v))} base={QUALITY_DEFAULT} resetHint="quality"
          help="Quality of the crafting materials, 0 to 1000, used on every crafting slot of the item. 500 gives ×1 on most modifiers. What it changes is listed under Crafted quality."
          onChange={(v) => setKit(withCraft(kit, slot, v))} onReset={() => setKit(withCraft(kit, slot, QUALITY_DEFAULT))} />
      )}
    </div>
  );
}

export const KitCard = memo(function KitCard({ db, rules, st, setKit, loadKit, setSaved }: {
  db: KitDb; rules: KitRules | null; st: St; setKit: (k: KitV1) => void;
  /** a kit from elsewhere (saved, example): resolved on this channel, drops listed */
  loadKit: (k: KitV1) => void;
  setSaved: (s: SavedKit[]) => void;
}) {
  const kit = st.kit;
  const aOpts = useMemo(() => Object.fromEntries(ARMOR_SLOTS.map((s) => [s, armorOptions(db, s)])) as Record<ArmorSlot, ComboOption[]>, [db]);
  const gOpts = useMemo(() => Object.fromEntries(GUN_SLOTS.map((s) => [s, gunOptions(db, s)])) as Record<GunSlot, ComboOption[]>, [db]);
  // null = the box follows the kit's own name
  const [name, setName] = useState<string | null>(null);
  const shownName = name ?? kit.name ?? "";
  const empty = isEmptyKit(kit);

  const doSave = () => {
    const n = shownName.trim() || `Kit ${st.saved.length + 1}`;
    setSaved(saveKit(st.saved, n, kit));
    setKit({ ...kit, name: n.slice(0, NAME_MAX) });
    setName(null);
  };

  return (
    <div className="flex flex-col gap-3">
      {empty && (
        <Button variant="primary" className="rail:hidden" onClick={() => loadKit(exampleKit(st.channel))}>Load example kit (ADP-mk4 heavy, P4-AR, Arclight)</Button>
      )}
      <div>
        <SectionHeading>Armour</SectionHeading>
        <div className="flex flex-col gap-1.5">
          {ARMOR_SLOTS.map((s) => {
            const p = kit.armor?.[s] ? db.armorById.get(kit.armor[s]!) : undefined;
            const cls = p ? classOf(p) : null;
            return (
              <div key={s}>
                <FieldRow label={SLOT_LABEL[s]} help={ARMOR_HELP[s]} htmlFor={`kit-${s}`} value={p ? kg(p.mass) : undefined}>
                  <Combobox id={`kit-${s}`} size="sm" aria-label={`${SLOT_LABEL[s]} piece`} placeholder="None" options={aOpts[s]}
                    value={kit.armor?.[s] ?? ""} onValueChange={(v) => setKit(withArmor(kit, s, v || null))} />
                </FieldRow>
                {p && <ItemExtras slot={s} id={p.id} kit={kit} setKit={setKit} rules={rules} tier={cls ?? p.weight ?? "no class"} tone={CLASS_TONE[cls ?? ""] ?? "neutral"}
                  tierTitle={cls ? `Weight class ${cls}, mass ${kg(p.mass)}. Masses of every class are under Weight and movement.` : `The data gives this piece no Light / Medium / Heavy class${p.weight ? ` (its weight field reads ${p.weight})` : ""}. Mass ${kg(p.mass)}.`} />}
              </div>
            );
          })}
        </div>
      </div>
      <div>
        <SectionHeading>Weapons</SectionHeading>
        <div className="flex flex-col gap-1.5">
          {GUN_SLOTS.map((s) => {
            const w = kit.guns?.[s] ? db.weaponById.get(kit.guns[s]!.id) : undefined;
            return (
              <div key={s}>
                <FieldRow label={SLOT_LABEL[s]} help={GUN_HELP[s]} htmlFor={`kit-${s}`} value={w ? kg(w.mass) : undefined}>
                  <Combobox id={`kit-${s}`} size="sm" aria-label={`${SLOT_LABEL[s]} weapon`} placeholder="None" options={gOpts[s]}
                    value={kit.guns?.[s]?.id ?? ""} onValueChange={(v) => setKit(withGun(kit, s, v || null))} />
                </FieldRow>
                {w && <ItemExtras slot={s} id={w.id} kit={kit} setKit={setKit} rules={rules} tier={gunTier(w)} tone="neutral"
                  tierTitle={`Weapon size ${w.size ?? "?"} (${w.subType ?? "no type"}), mass ${kg(w.mass)}. Guns have no weight class; sizes overlap in mass, see Weight and movement.`} />}
              </div>
            );
          })}
          <FieldRow label="Free mass" htmlFor="kit-extra" help="Anything else carried (backpack contents), in the game's mass unit. Added to the total; no item behind it.">
            <NumberField id="kit-extra" size="sm" min={0} max={1000} step={1} value={kit.extra ?? null} placeholder="0"
              onValueChange={(v) => { const k = { ...kit }; if (v && v > 0) k.extra = v; else delete k.extra; setKit(k); }} />
          </FieldRow>
        </div>
        <p className="mt-1.5 text-xs text-muted">Attachments, magazines, grenades and pens come with the belt in a later version.</p>
      </div>
      <div>
        <SectionHeading>Saved kits</SectionHeading>
        <div className="flex gap-1.5">
          <TextInput size="sm" className="flex-1" aria-label="Kit name" placeholder="Kit name" maxLength={NAME_MAX} value={shownName}
            onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !empty) doSave(); }} />
          <Tooltip content="Save this kit in this browser under its name (same name replaces)">
            <Button icon={<Save aria-hidden className="h-3.5 w-3.5" />} onClick={doSave} disabled={empty}>Save</Button>
          </Tooltip>
        </div>
        {st.saved.length ? (
          <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0">
            {st.saved.map((x) => (
              <li key={x.name} className="flex items-center gap-1.5">
                <span className="min-w-0 flex-1 truncate text-sm" title={x.name}>{x.name}</span>
                <Tooltip content={`Load ${x.name} (pieces this game version lacks are dropped and listed)`}>
                  <Button size="icon" variant="ghost" aria-label={`Load ${x.name}`} icon={<Upload aria-hidden className="h-3.5 w-3.5" />}
                    onClick={() => { loadKit(x.kit); setName(null); }} />
                </Tooltip>
                <Tooltip content={`Delete ${x.name}`}>
                  <Button size="icon" variant="danger" aria-label={`Delete ${x.name}`} icon={<Trash2 aria-hidden className="h-3.5 w-3.5" />}
                    onClick={() => setSaved(st.saved.filter((y) => y.name !== x.name))} />
                </Tooltip>
              </li>
            ))}
          </ul>
        ) : <p className="mt-1.5 text-xs text-muted">None yet. Saved kits stay in this browser; Share link sends one.</p>}
      </div>
    </div>
  );
});
