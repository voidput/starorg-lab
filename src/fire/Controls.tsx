// Settings rail: target ship, your damage (gun or manual per hit, deflection check), plan options.
import { memo, type ReactNode } from "react";
import { beatsDeflection, type DmgType, type FireData, type FireShip, type Gun, type Priority } from "../firemodel.ts";
import { Alert } from "../ui/Alert.tsx";
import { Badge } from "../ui/Badge.tsx";
import { Note } from "../ui/Card.tsx";
import { Combobox, type ComboOption } from "../ui/Combobox.tsx";
import { FieldRow } from "../ui/FieldRow.tsx";
import { SectionHeading } from "../ui/SectionHeading.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { Select } from "../ui/Select.tsx";
import { Switch } from "../ui/Switch.tsx";
import { Tag } from "../ui/Tag.tsx";
import { hitTotal, k } from "./lib.ts";
import { RangeRow } from "./RangeRow.tsx";
import type { FireSettings } from "./App.tsx";
import { shipPage } from "../shared/shipPage.ts";

const PRIO_OPTS: { value: Priority; label: string }[] = [
  { value: "first", label: "Kill last" }, { value: "only", label: "Leave out" }, { value: "weight", label: "Cost penalty" }, { value: "off", label: "Ignore" },
];
// native title, not `tip`: the shared SegmentedControl's Tooltip wrapper overwrites data-state, so the active segment loses its fill
const TYPE_OPTS: { value: DmgType; label: string; title: string }[] = [
  { value: "physical", label: "Physical", title: "Physical (ballistic, missiles)" },
  { value: "energy", label: "Energy", title: "Energy (lasers)" },
];

export interface ControlsProps {
  D: FireData;
  s: FireShip;
  st: FireSettings;
  set: (p: Partial<FireSettings>) => void;
  onShip: (id: string) => void;
  onGun: (id: string) => void;
  gun: Gun | undefined;
  dtype: DmgType;
  vec: Record<string, number> | null;
  shipOptions: ComboOption[];
  gunOptions: ComboOption[];
  buildLine: string;
}

function Group({ title, first, children }: { title: string; first?: boolean; children: ReactNode }) {
  return (
    <div className={first ? "" : "mt-3 border-t border-line-soft pt-3"}>
      <SectionHeading>{title}</SectionHeading>
      <div className="flex flex-col gap-1">{children}</div>
    </div>
  );
}

function Deflection({ s, t, hit, pellets }: { s: FireShip; t: DmgType; hit: number; pellets?: number }) {
  const per = pellets && pellets > 1 ? `per pellet (${pellets} a shot)` : "per hit";
  const d = s.armor.deflection[t] ?? 0;
  if (!hit) return <Note>Armor deflects {t} hits of {k(d)} or less (per hit). Set your gun's per-hit damage to check.</Note>;
  return beatsDeflection(s, t, hit)
    ? <Alert tone="nominal" className="mt-1.5 text-xs"><b>{k(hit)} {per} beats the {k(d)} deflection</b>: hull and components take damage.</Alert>
    : <Alert tone="critical" className="mt-1.5 text-xs"><b>{k(hit)} {per} is at or under the {k(d)} deflection</b>: likely no damage through armor. Use bigger guns, missiles or torpedoes.</Alert>;
}

export const Controls = memo(function Controls({ D, s, st, set, onShip, onGun, gun, dtype, vec, shipOptions, gunOptions, buildLine }: ControlsProps) {
  const hitShown = gun ? k(hitTotal(vec)) : (st.hit ? k(st.hit) : "off");
  return (
    <div>
      <Group title="Target ship" first>
        <FieldRow label="Ship">
          <Combobox aria-label="Ship" options={shipOptions} value={st.ship} onValueChange={onShip} placeholder="Search ships…" />
        </FieldRow>
        <Note>
          {s.role ?? ""}{s.size ? ` · size ${s.size}` : ""} · shields {k(s.shield)} · armor {k(s.armor.hp)} HP · armor takes {s.armor.mult.physical}× phys / {s.armor.mult.energy}× energy · <a href={shipPage(s.id, D.channel)} className="text-accent-300 hover:underline">Ship page</a>
        </Note>
      </Group>

      <Group title="Your damage">
        <FieldRow label="Gun" help="Pick your gun: its per-hit damage (this channel's numbers) drives the Hits column and the deflection check. Manual = set type and per hit yourself.">
          <Combobox aria-label="Gun" options={gunOptions} value={st.gun} onValueChange={onGun} placeholder="Search guns…" />
        </FieldRow>
        <Note>
          {gun
            ? <>S{gun.size} · <b>{Object.entries(gun.dmg).map(([t, v]) => `${k(v)} ${t}`).join(" + ")}</b> per hit{gun.rate ? ` · ${gun.rate} rpm` : ""}{gun.pen != null ? ` · penetration ${gun.pen} m` : ""} <span className="text-muted">({D.channel.toUpperCase()} {D.build})</span></>
            : "Manual: set damage type and per-hit damage below."}
        </Note>
        <FieldRow label="Type" className="mt-1">
          <SegmentedControl
            aria-label="Damage type"
            fullWidth
            value={dtype}
            onValueChange={(v) => set({ dtype: v })}
            options={TYPE_OPTS.map((o) => ({ ...o, disabled: !!gun }))}
          />
        </FieldRow>
        <RangeRow
          label="Per hit"
          help="Damage per hit of your main gun. Hits at or under the armor's deflection do nothing to the hull."
          value={st.hit} min={0} max={20000} step={50}
          readout={hitShown} valueText={st.hit ? `${k(st.hit)} per hit` : "off"}
          onChange={(v) => set({ hit: v })}
          disabled={!!gun}
        />
        <Deflection s={s} t={dtype} hit={vec ? (vec[dtype] ?? hitTotal(vec)) / Math.max(1, gun?.pellets ?? 1) : 0} pellets={gun?.pellets} />
      </Group>

      <Group title="Plan">
        <RangeRow
          label="Goal"
          help="Stop the kill order once the chance of at least one fire reaches this"
          value={st.goal} min={50} max={99} step={1}
          readout={`${st.goal}%`} valueText={`${st.goal}%`}
          onChange={(v) => set({ goal: v })}
        />
        <Switch
          label={<>Re-kill after self-repair <Badge variant="warning" className="ml-1">hypothesis</Badge></>}
          checked={st.reroll}
          onCheckedChange={(v) => set({ reroll: v })}
        />
        <Note className="mt-0">Components self-repair once (to 20 % health after a delay). If each new "Destroyed" entry rolls again, a re-kill is a cheap second roll.</Note>
        <FieldRow label="Not physical?" help="Hypothesis: parts on item ports flagged invisible in the ship records (e.g. the Idris radar) are probably not physical items in the ship." className="mt-1">
          <Select aria-label="Not physical?" options={PRIO_OPTS} value={st.prio} onValueChange={(v) => set({ prio: v as Priority })} />
        </FieldRow>
        <RangeRow
          label="Penalty"
          help="Cost penalty mode: damage per fire of a not-physical part is multiplied by this"
          value={st.penalty} min={1} max={20} step={1}
          readout={`×${st.penalty}`} valueText={`×${st.penalty}`}
          onChange={(v) => set({ penalty: v })}
          disabled={st.prio !== "weight"}
        />
        <Note>Parts whose every port is flagged <i>invisible</i> in the records are marked <Tag dashed>not physical?</Tag>: probably no walk-up item in the ship. A guess from port flags, not confirmed in game, and not about targeting: small ships flag nearly every component this way.</Note>
        <Switch label="Count missiles on racks" checked={st.incMis} onCheckedChange={(v) => set({ incMis: v })} />
        <Note className="mt-0">Off by default: rack missiles are often not sub-targetable or hittable (internal bays, doors, rack hitboxes). Tick only when you can actually hit them; each one then ignites at 100 %.</Note>
      </Group>

      <Note className="mt-3 border-t border-line-soft pt-3"><span className="font-mono">{buildLine}</span><br />Chances, health and resistances are game data. Where parts sit in the hull, and how explosions turn thermal damage into fire, are not in the records.</Note>
    </div>
  );
});
