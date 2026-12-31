// Settings rail: target ship, shield model, armour model. Stateless: everything lives in App (the rail
// unmounts while the phone sheet is closed).
import { RotateCcw } from "lucide-react";
import { memo } from "react";
import { gensOn, shieldMax, shieldRegen, type TtkData } from "../ttkmodel.ts";
import { k, pct } from "../shared/format.ts";
import type { Channel } from "../shared/channels.ts";
import { Button } from "../ui/Button.tsx";
import { Note } from "../ui/Card.tsx";
import { Switch } from "../ui/Switch.tsx";
import { Combobox } from "../ui/Combobox.tsx";
import { FieldRow } from "../ui/FieldRow.tsx";
import { NumberField } from "../ui/NumberField.tsx";
import { SectionHeading } from "../ui/SectionHeading.tsx";
import { Select } from "../ui/Select.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";
import { Ink } from "./bits.tsx";
import {
  ABSORB_LABEL, BLEED_LABEL, chLabel, DEFLECT_LABEL, gensText, HULLBARE_LABEL, HULLORDER_LABEL, opts, optionsFor, POOL_LABEL, rulesChanged, shipIn, standardRules, target,
  type Absorb, type Bleed, type DataSets, type Deflect, type HullBare, type HullOrder, type PoolBy, type St,
} from "./state.ts";
import { shipPage } from "../shared/shipPage.ts";

export interface TargetPanelProps {
  DS: DataSets; chans: Channel[]; st: St;
  set: (p: Partial<St>) => void;
  setShip: (name: string) => void;
  setHull: (v: number | null) => void;
}

const group = "mt-4 border-t border-line pt-3";

export const TargetPanel = memo(function TargetPanel({ DS, chans, st, set, setShip, setHull }: TargetPanelProps) {
  const s = target(DS, st), o = opts(DS, st);
  const loaded = chans.filter((c) => DS[c.id]);
  const faces = s.shield.faces > 1;
  const own = st.hull[s.name];
  const changed = rulesChanged(st);
  const d = `${s.armor.deflection.physical ?? 0} physical / ${s.armor.deflection.energy ?? 0} energy`;
  const D = DS[st.channel];
  const row = (x: TtkData, c: Channel) => {
    const t = shipIn(x, s.name);
    if (!t) return <><b>{c.label}</b>: not in this channel</>;
    const defl = Object.entries(t.armor.deflection).map(([ty, v]) => `${v} ${ty}`).join(", ") || "none";
    return <><b>{c.label}</b> · shield <b>{k(shieldMax(t, o))}</b>{o.oneFace && faces ? " (one face)" : ""}{gensText(t, o)}, regen {k(shieldRegen(t, o))}/s after {t.shield.damagedDelay} s (downed {t.shield.downedDelay} s) · armour <b>{k(t.armor.hp)}</b>, deflects ≤ {defl}</>;
  };
  const hullData = loaded.map((c) => {
    const x = shipIn(DS[c.id], s.name);
    return <span key={c.id}>{x?.hull ? <>{c.label} <b>{k(x.hull)}</b>{x.hullPart ? ` (${x.hullPart})` : ""}{x.hullMin ? `, weakest part that also kills it: ${x.hullMinPart ?? "?"} ${k(x.hullMin)}` : ""}</> : `${c.label} not in the data`}</span>;
  });
  return (
    <div className="text-sm">
      <SectionHeading>Target ship</SectionHeading>
      <FieldRow label="Ship" htmlFor="ttk-ship">
        <Combobox id="ttk-ship" aria-label="Target ship" size="sm" options={optionsFor(D).ships} value={s.name} onValueChange={setShip} />
      </FieldRow>
      <Note>
        {s.role ?? ""} · S{s.size ?? "?"} · <a href={shipPage(s.id, st.channel)} className="text-accent-300 hover:underline">Ship page</a>
        {loaded.map((c) => <span key={c.id}><br />{row(DS[c.id], c)}</span>)}
      </Note>
      <Note>Each build shoots this ship as it is in that build's game version (shown on the build). The header switch sets one version for everything.</Note>
      <FieldRow
        label="Hull HP" htmlFor="ttk-hull"
        help="Health of the hull part whose death destroys the ship, from the ship's vehicle XML. Type a number to override it for this ship; 0 = stop once shields and the armour pool are gone; empty = the game data value."
        action={own != null ? (
          <Tooltip content="Clear: use the game data value">
            <Button size="icon" variant="ghost" aria-label="Clear Hull HP: use the game data value" onClick={() => setHull(null)} className="text-warning-ink">
              <RotateCcw aria-hidden className="h-3.5 w-3.5" />
            </Button>
          </Tooltip>
        ) : undefined}
      >
        <NumberField id="ttk-hull" value={own ?? null} onValueChange={setHull} min={0} step={100} placeholder={s.hull ? String(s.hull) : "0"} className={own != null ? "[&_input]:text-warning-ink" : undefined} />
      </FieldRow>
      <Note>
        Game data: {hullData.map((x, i) => <span key={i}>{i > 0 && " · "}{x}</span>)}. That is the hull part whose death destroys the ship (vehicle XML).
        {own != null
          ? <> <Ink t="y">Using your {own > 0 ? k(own) : "0 = stop at armour gone"}</Ink>; clear the field for the game value.</>
          : s.hull ? null : <> Enter it to get the kill; without it the goal is <b>armour gone</b>.</>}
      </Note>

      <Tooltip content="5.0 test builds (Tech Preview 3, as reported by community trackers): guns do 40 % more damage to AI-flown ships. Applies to builds on PTU data only.">
        <div>
          <Switch label={<>Target flown by AI <span className="text-muted">(+40 %, PTU builds only)</span></>} checked={st.aiTarget} onCheckedChange={(v) => set({ aiTarget: v })} />
        </div>
      </Tooltip>

      <details className={group}>
        <summary className="cursor-pointer rounded text-sm text-fg pointer-coarse:py-2.5">
          {changed ? <><Ink t="y">{changed} rule{changed === 1 ? "" : "s"} changed</Ink></> : "Standard rules"} <span className="text-muted">· how shields and armour count</span>
        </summary>
        {changed > 0 && <Button size="xs" className="mt-2" icon={<RotateCcw aria-hidden className="h-3 w-3" />} onClick={() => set(standardRules(st))}>Back to standard rules</Button>}
      <SectionHeading className="mt-3">Shield model</SectionHeading>
      <FieldRow label="Gens disabled" htmlFor="ttk-gensoff" help="Shield generators of the target that are shot out, switched off or not fitted. Each one takes its share of the shield pool and regen with it. How much of a hit the shield absorbs stays the same (not known if the game changes that too).">
        <Select id="ttk-gensoff" size="sm" value={String(s.shield.gens - gensOn(s, o))} disabled={!s.shield.gens}
          onValueChange={(v) => set({ gensOff: { ...st.gensOff, [s.name]: +v } })}
          options={Array.from({ length: s.shield.gens + 1 }, (_, n) => ({ value: String(n), label: !s.shield.gens ? "No generators" : n === 0 ? `None (all ${s.shield.gens} working)` : n === s.shield.gens ? `${n} of ${n} (no shield)` : `${n} of ${s.shield.gens}` }))} />
      </FieldRow>
      <Switch
        label={<>One face only <span className="text-muted">{faces ? `(quadrant: ${k(s.shield.hp / s.shield.faces)} per face)` : "(bubble shield)"}</span></>}
        checked={st.oneFace} disabled={!faces} onCheckedChange={(v) => set({ oneFace: v })}
      />
      <Note>Quadrant shields: hit a single face (pool and regen ÷ 4). Off = the whole pool, as if it all moved to the face you hit. Default: on.</Note>
      <FieldRow label="Absorb" htmlFor="ttk-absorb" help="The records give each absorption / resistance as a min-max range; which end applies is not in them." className="mt-2">
        <Select id="ttk-absorb" size="sm" value={st.absorb} onValueChange={(v) => set({ absorb: v as Absorb })}
          options={(Object.keys(ABSORB_LABEL) as Absorb[]).map((v) => ({ value: v, label: ABSORB_LABEL[v] }))} />
      </FieldRow>
      <Switch label="Shield regen between hits" checked={st.regen} onCheckedChange={(v) => set({ regen: v })} />
      <Tooltip content="Alpha 4.5 patch notes: the regen speed of up to 2 shield generators is used. A ship with 3 or more generators regens at 2 generators' rate, not all of them added up.">
        <div>
          <Switch label={<>At most 2 generators regen <span className="text-muted">(4.5 notes)</span></>} checked={st.regen2} onCheckedChange={(v) => set({ regen2: v })} />
        </div>
      </Tooltip>
      <Note>
        {loaded.map((c, i) => {
          const r = DS[c.id].shieldRules;
          return (
            <span key={c.id}>{i > 0 && <br />}
              <b>{c.label}</b> generators: absorb <b>{pct(r.absorption.physical?.[1] ?? 0)}</b> of physical (rest goes to armour / hull), all energy; resist {pct(r.resistance.physical?.[0] ?? 0)}–{pct(r.resistance.physical?.[1] ?? 0)} physical, {pct(r.resistance.energy?.[0] ?? 0)}–{pct(r.resistance.energy?.[1] ?? 0)} energy, {pct(r.resistance.distortion?.[0] ?? 0)}–{pct(r.resistance.distortion?.[1] ?? 0)} distortion.
            </span>
          );
        })}
      </Note>

      <SectionHeading className={group}>Armour model</SectionHeading>
      <FieldRow label="Deflection" htmlFor="ttk-deflect" help="How the armour's deflection threshold behaves as its health pool wears down. The armour records have a slot for a curve that would tie it to armour health, empty on all 225 armours on LIVE and PTU. Whether the game code weakens it anyway is not known.">
        <Select id="ttk-deflect" size="sm" value={st.deflect} onValueChange={(v) => set({ deflect: v as Deflect })}
          options={(Object.keys(DEFLECT_LABEL) as Deflect[]).map((v) => ({ value: v, label: DEFLECT_LABEL[v] }))} />
      </FieldRow>
      <Note>
        {st.deflect === "fixed"
          ? <>{s.name} shrugs off any hit of ≤ <b>{d}</b> ({chLabel(chans, st.channel)}) from the first shot to the last, even once its armour pool is gone: a gun under that never touches armour or hull.</>
          : st.deflect === "scale"
            ? <>The ≤ <b>{d}</b> ({chLabel(chans, st.channel)}) threshold shrinks in step with the armour pool: at half armour, half of it. Small guns start to count once bigger ones have worn the armour down.</>
            : <>{s.name} shrugs off any hit of ≤ <b>{d}</b> ({chLabel(chans, st.channel)}) while its armour pool has health. Once the armour is gone nothing deflects: small guns then hurt the hull, but they cannot strip the armour themselves.</>}
        {" "}Not settled by the game data: the armour records have a slot for a curve tying deflection to armour health, empty on all 225 armours (4.10 and 5.0), and what the game does with an empty curve is in its code.
      </Note>
      <FieldRow label="Bleed-through" htmlFor="ttk-bleed" help="Does the shield's resistance also cut the part of a physical hit that slips past a standing shield? Not known: the game data gives the numbers, not the order." className="mt-2">
        <Select id="ttk-bleed" size="sm" value={st.bleed} onValueChange={(v) => set({ bleed: v as Bleed })}
          options={(Object.keys(BLEED_LABEL) as Bleed[]).map((v) => ({ value: v, label: BLEED_LABEL[v] }))} />
      </FieldRow>
      <FieldRow label="Armour takes" htmlFor="ttk-pool" help="Which multiplier the armour's own health takes. 4.10 patch notes: damage to the armour now runs through the armour's own resistances.">
        <Select id="ttk-pool" size="sm" value={st.pool} onValueChange={(v) => set({ pool: v as PoolBy })}
          options={(Object.keys(POOL_LABEL) as PoolBy[]).map((v) => ({ value: v, label: POOL_LABEL[v] }))} />
      </FieldRow>
      <FieldRow label="Hull, armour up" htmlFor="ttk-hullorder" help="What the hull takes while the armour pool still has health. 4.10 patch notes: the armour's reduction only applies while armour health is above zero, i.e. the hull takes reduced damage meanwhile; 4.9 added a Hull Hit marker for rounds that reach the hull through armour.">
        <Select id="ttk-hullorder" size="sm" value={st.hullOrder} onValueChange={(v) => set({ hullOrder: v as HullOrder })}
          options={(Object.keys(HULLORDER_LABEL) as HullOrder[]).map((v) => ({ value: v, label: HULLORDER_LABEL[v] }))} />
      </FieldRow>
      <FieldRow label="Hull, armour gone" htmlFor="ttk-hullbare" help="Once the armour pool is empty. 4.10 patch notes: destroyed armour no longer mitigates damage.">
        <Select id="ttk-hullbare" size="sm" value={st.hullBare} onValueChange={(v) => set({ hullBare: v as HullBare })}
          options={(Object.keys(HULLBARE_LABEL) as HullBare[]).map((v) => ({ value: v, label: HULLBARE_LABEL[v] }))} />
      </FieldRow>
      <Note>
        On {s.name} ({chLabel(chans, st.channel)}): shield resistance {pct(D.shieldRules.resistance.physical?.[0] ?? 0)}–{pct(D.shieldRules.resistance.physical?.[1] ?? 0)} physical; armour's own resistances <b>{s.armor.pool.physical ?? 1}</b> physical / <b>{s.armor.pool.energy ?? 1}</b> energy; armour damage multiplier {s.armor.mult.physical ?? 1} / {s.armor.mult.energy ?? 1}.
        {s.shield.gens > 2 ? ` ${s.shield.gens} shield generators: regen counted as ${st.regen2 && gensOn(s, o) > 2 ? "2 of them" : `${gensOn(s, o)} of them`} (${k(shieldRegen(s, o))}/s).` : ""}
        {" "}The numbers are game data; these choices are how they are applied, taken from patch notes where marked and unproven where not.
      </Note>
      </details>
      <Note className="mt-3">
        {loaded.map((c) => `${c.label} ${DS[c.id].build}`).join(" · ")} · {D.ships.length} ships · {D.guns.length} guns · {D.missiles.length} missiles
        <br />Health, resistances, fire rates and damage are game data. The order damage takes through shield, armour and hull is from the records' names, not confirmed in game: see <a href="#s-gloss" className="text-accent-300 hover:underline">How it's counted</a>.
      </Note>
    </div>
  );
});
