// The kit card (settings rail): armour pieces, weapons with their attachment ports, belt, free mass, saved kits.
import { Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "../ui/Button.tsx";
import { Note } from "../ui/Card.tsx";
import { Combobox, type ComboOption } from "../ui/Combobox.tsx";
import { NumberField } from "../ui/NumberField.tsx";
import { SectionHeading } from "../ui/SectionHeading.tsx";
import { Tag } from "../ui/Tag.tsx";
import { TextInput } from "../ui/TextInput.tsx";
import {
  ARMOR_SLOTS, ATT_SLOTS, attIdOn, fitting, GUN_SLOTS, gunFitsSlot,
  type ArmorSlot, type Att, type AttSlot, type Db, type GunSlot, type KitV1, type Piece,
} from "../kitmodel.ts";
import type { SavedKit } from "./state.ts";

const SLOT_LABEL: Record<ArmorSlot | GunSlot | AttSlot, string> = {
  undersuit: "Undersuit", helmet: "Helmet", core: "Core", arms: "Arms", legs: "Legs", backpack: "Backpack",
  primary: "Primary", secondary: "Secondary", sidearm: "Sidearm", optics: "Optics", barrel: "Barrel", underbarrel: "Underbarrel",
};
const CLS_TONE: Record<string, "nominal" | "warning" | "critical"> = { Light: "nominal", Medium: "warning", Heavy: "critical" };
const DEFAULT = "@default";
const group = "mt-4 mb-1.5";
const mass = (m: number) => `${+m.toFixed(2)}`;
const pc = (f: number) => `${f >= 1 ? "+" : "−"}${Math.abs(Math.round((f - 1) * 100))}%`;

/** what an attachment changes, as short tags: "damage −8%", "sound −60%", "4×" */
export function attTags(a: Att): string[] {
  const t: string[] = [];
  if (a.zoom) t.push(`${a.zoom}×${a.zoom2 ? ` / ${a.zoom2}×` : ""}`);
  else if (a.zoom2) t.push(`1× / ${a.zoom2}×`);
  if (a.scope === "Nightvision") t.push("night vision");
  if (a.dmg) t.push(`damage ${pc(a.dmg)}`);
  if (a.rate) t.push(`rate ${pc(a.rate)}`);
  if (a.speed) t.push(`velocity ${pc(a.speed)}`);
  if (a.pellets) t.push(`${a.pellets > 0 ? "+" : "−"}${Math.abs(a.pellets)} pellets`);
  if (a.burst) t.push(`+${a.burst} burst shot`);
  if (a.ammoCost) t.push(`ammo ×${a.ammoCost}`);
  if (a.charge) t.push(`charge ${pc(a.charge)}`);
  if (a.heat) t.push(`heat ${pc(a.heat)}`);
  if (a.sound) t.push(`sound ${pc(a.sound)}`);
  if (a.spread?.min) t.push(`spread ${pc(a.spread.min)}`);
  else if (a.spread) t.push("spread growth");
  if (a.recoil) t.push(`recoil ${pc(a.recoil[0])}`);
  if (a.zoomTime) t.push(`aim time ${pc(a.zoomTime)}`);
  return t;
}

const pieceOptions = (ps: Piece[]): ComboOption[] => [
  { value: "", label: "none" },
  ...[...ps].sort((a, b) => (a.cls ?? "").localeCompare(b.cls ?? "") || a.mass - b.mass || a.name.localeCompare(b.name))
    .map((p) => ({ value: p.id, label: `${p.name} · ${mass(p.mass)}`, group: p.cls ?? "No class" })),
];

export function KitCard({ db, kit, setKit, kits, setKits, onExample }: {
  db: Db; kit: KitV1; setKit: (k: KitV1) => void; kits: SavedKit[]; setKits: (k: SavedKit[]) => void; onExample: () => void;
}) {
  const rules = db.rules;
  const armorOpts = useMemo(() => Object.fromEntries(ARMOR_SLOTS.map((s) => [s, pieceOptions(db.bySlot[s])])) as Record<ArmorSlot, ComboOption[]>, [db]);
  const gunOpts = useMemo(() => Object.fromEntries(GUN_SLOTS.map((s) => [s, [
    { value: "", label: "none" },
    ...db.data.guns.filter((g) => gunFitsSlot(g, s)).sort((a, b) => a.size - b.size || a.name.localeCompare(b.name))
      .map((g) => ({ value: g.id, label: `${g.name} · ${mass(g.mass)}`, group: `Size ${g.size}` })),
  ]])) as Record<GunSlot, ComboOption[]>, [db]);
  const itemOpts = useMemo(() => Object.entries(rules?.items ?? {}).map(([id, it]) => ({ value: id, label: it.name, group: it.kind === "grenade" ? "Grenades" : "Pens" })), [rules]);
  const [saveName, setSaveName] = useState("");

  const setArmor = (s: ArmorSlot, id: string) => { const armor = { ...kit.armor }; if (id) armor[s] = id; else delete armor[s]; setKit({ ...kit, armor }); };
  const setGun = (s: GunSlot, id: string) => {
    const guns = { ...kit.guns }, mags = { ...kit.belt?.mags };
    if (id) guns[s] = { id }; else { delete guns[s]; delete mags[s]; }
    setKit({ ...kit, guns, belt: { ...kit.belt, mags } });
  };
  const setAtt = (s: GunSlot, a: AttSlot, v: string) => {
    const g = kit.guns?.[s];
    if (!g) return;
    const att = { ...g.att };
    if (v === DEFAULT) delete att[a]; else att[a] = v;
    setKit({ ...kit, guns: { ...kit.guns, [s]: { ...g, att } } });
  };
  const setMags = (s: GunSlot, n: number | null) => setKit({ ...kit, belt: { ...kit.belt, mags: { ...kit.belt?.mags, [s]: Math.max(0, Math.round(n ?? 0)) } } });
  const setItem = (id: string, n: number | null) => {
    const items = { ...kit.belt?.items };
    if (n && n > 0) items[id] = Math.round(n); else delete items[id];
    setKit({ ...kit, belt: { ...kit.belt, items } });
  };
  const name = (kit.name ?? "").trim();

  return (
    <div className="grid gap-1.5 text-sm">
      <SectionHeading as="h2">Kit</SectionHeading>
      <TextInput aria-label="Kit name" size="sm" placeholder="kit name (optional)" maxLength={40} value={kit.name ?? ""} onChange={(e) => setKit({ ...kit, name: e.target.value })} className="w-full [&_input]:w-full" />

      <SectionHeading as="h3" className={group}>Armour</SectionHeading>
      {ARMOR_SLOTS.map((s) => {
        const p = db.pieces.get(kit.armor?.[s] ?? "");
        return (
          <div key={s} className="grid grid-cols-[4.75rem_minmax(0,1fr)] items-center gap-x-2">
            <span className="text-xs text-fg/85">{SLOT_LABEL[s]}</span>
            <Combobox aria-label={SLOT_LABEL[s]} size="sm" value={p ? p.id : ""} onValueChange={(v) => setArmor(s, v)} options={armorOpts[s]} placeholder={`Search ${SLOT_LABEL[s].toLowerCase()}…`} />
            {p && (
              <span className="col-start-2 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                {p.cls && <Tag tone={CLS_TONE[p.cls] ?? "neutral"} className="px-1">{p.cls}</Tag>}
                <span className="font-mono">{mass(p.mass)} mass</span>
              </span>
            )}
          </div>
        );
      })}

      <SectionHeading as="h3" className={group}>Weapons</SectionHeading>
      {GUN_SLOTS.map((s) => {
        const kg = kit.guns?.[s], gun = kg && db.guns.get(kg.id);
        const mag = rules && gun?.mag ? rules.mags[gun.mag.toLowerCase()] : undefined;
        return (
          <div key={s} className="grid grid-cols-[4.75rem_minmax(0,1fr)] items-center gap-x-2 gap-y-1">
            <span className="text-xs text-fg/85">{SLOT_LABEL[s]}</span>
            <Combobox aria-label={SLOT_LABEL[s]} size="sm" value={gun ? gun.id : ""} onValueChange={(v) => setGun(s, v)} options={gunOpts[s]} placeholder="Search weapons…" />
            {kg && gun && (
              <>
                <span className="col-start-2 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                  <Tag className="px-1">S{gun.size}</Tag><span className="font-mono">{mass(gun.mass)} mass</span>
                </span>
                {rules && ATT_SLOTS.map((a) => {
                  const gr = rules.guns[gun.id];
                  if (!gr?.ports?.[a]) return null;
                  const def = gr.def?.[a];
                  const now = attIdOn(rules, kg, a);
                  const opts: ComboOption[] = [
                    ...(def ? [{ value: DEFAULT, label: `default: ${rules.att[def]?.name ?? def}` }] : []),
                    { value: "", label: "none" },
                    ...fitting(rules, gun.id, a)
                      .sort((x, y) => (x.att.family ?? "").localeCompare(y.att.family ?? "") || (x.att.zoom ?? 1) - (y.att.zoom ?? 1) || x.att.name.localeCompare(y.att.name))
                      .map(({ id, att }) => ({ value: id, label: [att.name, ...attTags(att)].join(" · "), group: att.family ?? (a === "optics" ? `Size ${att.size}` : undefined) })),
                  ];
                  const tags = now && rules.att[now] ? attTags(rules.att[now]) : [];
                  return (
                    <div key={a} className="contents">
                      <span className="pl-2 text-[11px] text-muted">{SLOT_LABEL[a]}</span>
                      <Combobox aria-label={`${SLOT_LABEL[s]} ${SLOT_LABEL[a].toLowerCase()}`} size="sm" value={kg.att?.[a] === undefined && def ? DEFAULT : now} onValueChange={(v) => setAtt(s, a, v)} options={opts} placeholder={`Search ${SLOT_LABEL[a].toLowerCase()}…`} />
                      {tags.length > 0 && <span className="col-start-2 flex flex-wrap gap-1">{tags.map((t) => <Tag key={t} tone="info" className="px-1">{t}</Tag>)}</span>}
                    </div>
                  );
                })}
                {mag && (
                  <>
                    <span className="pl-2 text-[11px] text-muted">Spare mags</span>
                    <span className="flex items-center gap-2">
                      <NumberField aria-label={`${SLOT_LABEL[s]} spare magazines`} size="sm" steppers min={0} max={30} value={kit.belt?.mags?.[s] ?? 0} onValueChange={(n) => setMags(s, n)} className="w-24" />
                      <span className="text-xs text-muted">× {mag.n} rounds, {mass(mag.mass)} each</span>
                    </span>
                  </>
                )}
              </>
            )}
          </div>
        );
      })}
      {!rules && <Note>Attachments and magazines need the rules file of this game version, which is not baked.</Note>}

      {rules && (
        <>
          <SectionHeading as="h3" className={group}>Belt</SectionHeading>
          {Object.entries(kit.belt?.items ?? {}).map(([id, n]) => rules.items[id] && (
            <div key={id} className="grid grid-cols-[minmax(0,1fr)_6rem_1.75rem] items-center gap-x-2">
              <span className="truncate text-xs text-fg/85" title={rules.items[id].name}>{rules.items[id].name}</span>
              <NumberField aria-label={`${rules.items[id].name} count`} size="sm" steppers min={0} max={30} value={n} onValueChange={(v) => setItem(id, v)} />
              <Button size="icon" variant="ghost" aria-label={`Remove ${rules.items[id].name}`} onClick={() => setItem(id, 0)}><Trash2 aria-hidden className="h-3.5 w-3.5" /></Button>
            </div>
          ))}
          <Combobox aria-label="Add a belt item" size="sm" value="" onValueChange={(id) => { if (id) setItem(id, (kit.belt?.items?.[id] ?? 0) + 1); }} options={[{ value: "", label: "add grenade or pen…" }, ...itemOpts]} placeholder="Search grenades and pens…" />
        </>
      )}

      <SectionHeading as="h3" className={group}>Other mass</SectionHeading>
      <span className="flex items-center gap-2">
        <NumberField aria-label="Free mass" size="sm" min={0} max={500} step={0.5} value={kit.extra ?? 0} onValueChange={(n) => setKit({ ...kit, extra: Math.max(0, n ?? 0) })} className="w-24" />
        <span className="text-xs text-muted">backpack contents, in game mass units</span>
      </span>

      <SectionHeading as="h3" className={group}>Saved kits</SectionHeading>
      <span className="flex gap-2">
        <TextInput aria-label="Name to save this kit under" size="sm" placeholder={name || "name"} maxLength={40} value={saveName} onChange={(e) => setSaveName(e.target.value)} className="min-w-0 flex-1 [&_input]:w-full" />
        <Button size="xs" disabled={!(saveName.trim() || name)} onClick={() => { const n = (saveName.trim() || name).slice(0, 40); setKits([{ name: n, kit: { ...kit, name: n } }, ...kits.filter((x) => x.name !== n)].slice(0, 20)); setSaveName(""); }}>Save</Button>
      </span>
      {Array.isArray(kits) && kits.map((sk) => (
        <div key={sk.name} className="grid grid-cols-[minmax(0,1fr)_auto_1.75rem] items-center gap-x-2">
          <span className="truncate text-xs text-fg/85" title={sk.name}>{sk.name} <span className="text-muted">({sk.kit.ch.toUpperCase()})</span></span>
          <Button size="xs" variant="ghost" onClick={() => setKit(sk.kit)}>Load</Button>
          <Button size="icon" variant="ghost" aria-label={`Delete saved kit ${sk.name}`} onClick={() => setKits(kits.filter((x) => x.name !== sk.name))}><Trash2 aria-hidden className="h-3.5 w-3.5" /></Button>
        </div>
      ))}
      <span className="mt-2 flex gap-2">
        <Button size="xs" onClick={onExample}>Example kit</Button>
        <Button size="xs" variant="ghost" onClick={() => setKit({ v: 1, ch: kit.ch })}>Clear kit</Button>
      </span>
      <Note>Saved kits stay in this browser. The page link carries the kit: copy it to share one.</Note>
    </div>
  );
}
