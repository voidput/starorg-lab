// Filter rail of the Missions page: search, giver / faction / type, systems, law, payout, standing, rewards,
// source, unreleased. Writes straight into the page state (URL + localStorage follow it in App.tsx).
import { Search } from "lucide-react";
import type { ReactNode } from "react";
import { SYSTEMS, type HasKind } from "../contracts/data.ts";
import { Button } from "../ui/Button.tsx";
import { Checkbox } from "../ui/Checkbox.tsx";
import { Combobox } from "../ui/Combobox.tsx";
import { NumberField } from "../ui/NumberField.tsx";
import { SectionHeading } from "../ui/SectionHeading.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { TextInput } from "../ui/TextInput.tsx";
import type { Facet } from "./model.ts";
import { activeFilters, toggle, type MissionsState } from "./state.ts";

const HAS: { id: HasKind; label: string; help: string }[] = [
  { id: "bp", label: "blueprints", help: "Awards at least one blueprint pool" },
  { id: "item", label: "items", help: "Awards at least one item" },
  { id: "rep", label: "reputation", help: "Gives reputation on success" },
];

/** options with their row counts under the current source / unreleased settings; a value from a link that is not in
 *  this view comes first with n 0 and says so in its label (model.ts withCurrent) */
const opts = (all: string, list: Facet[]) => [{ value: "", label: all }, ...list.map((f) => ({ value: f.value, label: f.n ? `${f.label} (${f.n})` : f.label }))];

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={htmlFor} className="text-xs text-muted">{label}</label>
      {children}
    </div>
  );
}

export function Controls({ st, set, facets, onClear, heading = true }: {
  st: MissionsState;
  set: (p: Partial<MissionsState>) => void;
  facets: { givers: Facet[]; factions: Facet[]; types: Facet[] };
  onClear: () => void;
  /** the "Filters" heading (off inside the Sheet, whose title says it) */
  heading?: boolean;
}) {
  const n = activeFilters(st);
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {heading ? (
        <SectionHeading as="h2" className="mb-0" action={n > 0 ? <Button size="xs" variant="ghost" onClick={onClear}>Clear filters ({n})</Button> : undefined}>Filters</SectionHeading>
      ) : n > 0 && <Button size="xs" variant="ghost" className="self-start" onClick={onClear}>Clear filters ({n})</Button>}
      <Field label="Search title, giver, record name" htmlFor="mi-q">
        <TextInput id="mi-q" size="sm" type="search" icon={<Search />} placeholder="e.g. salvage, Headhunters" value={st.q} onChange={(e) => set({ q: e.target.value })} />
      </Field>
      <Field label="Giver">
        <Combobox aria-label="Giver" size="sm" value={st.giver} onValueChange={(v) => set({ giver: v })} options={opts("any giver", facets.givers)} />
      </Field>
      <Field label="Faction (needs or pays reputation)">
        <Combobox aria-label="Faction" size="sm" value={st.faction} onValueChange={(v) => set({ faction: v })} options={opts("any faction", facets.factions)} />
      </Field>
      <Field label="Type">
        <Combobox aria-label="Type" size="sm" value={st.type} onValueChange={(v) => set({ type: v })} options={opts("any type", facets.types)} />
      </Field>
      <Field label="System (any of)">
        <span role="group" aria-label="System" className="inline-flex flex-wrap gap-1">
          {SYSTEMS.map((s) => (
            <Button key={s} size="xs" active={st.sys.includes(s)} onClick={() => set({ sys: toggle(st.sys, s, SYSTEMS) })}>{s}</Button>
          ))}
        </span>
      </Field>
      <Field label="Law">
        <SegmentedControl aria-label="Law" size="xs" value={st.law || "any"} onValueChange={(v) => set({ law: v === "any" ? "" : v })}
          options={[{ value: "any", label: "any" }, { value: "lawful", label: "lawful" }, { value: "illegal", label: "illegal" }] as { value: "any" | "lawful" | "illegal"; label: string }[]} />
      </Field>
      <div className="flex min-w-0 flex-col gap-1">
        <Checkbox label="states a payout" help="Only rows whose files state an amount (most contracts use a calculated reward with no amount)" checked={st.paid || st.pay > 0} disabled={st.pay > 0} onCheckedChange={(v) => set({ paid: v })} />
        <Field label="Minimum payout (aUEC)" htmlFor="mi-pay">
          <NumberField id="mi-pay" size="sm" min={0} step={1000} placeholder="0" value={st.pay > 0 ? st.pay : null} onValueChange={(v) => set({ pay: v && v > 0 ? Math.floor(v) : 0 })} />
        </Field>
      </div>
      <Checkbox label="no standing needed" help="Leaves out rows with a standing rule above 0 reputation" checked={st.norep} onCheckedChange={(v) => set({ norep: v })} />
      <Field label="Rewards (all must hold)">
        <span className="flex flex-wrap gap-x-3">
          {HAS.map((h) => (
            <Checkbox key={h.id} label={h.label} help={h.help} checked={st.has.includes(h.id)} onCheckedChange={() => set({ has: toggle(st.has, h.id, HAS.map((x) => x.id)) })} />
          ))}
        </span>
      </Field>
      <Field label="Source">
        <SegmentedControl aria-label="Source" size="xs" value={st.src} onValueChange={(v) => set({ src: v })}
          options={[
            { value: "c", label: "contracts", tip: "Contract generator records: what mobiGlas offers now (with legacy hauling contracts)" },
            { value: "b", label: "broker", tip: "Older mission broker entries no contract points at; the files do not say whether the game still offers them" },
            { value: "all", label: "all" },
          ] as { value: MissionsState["src"]; label: string; tip?: string }[]} />
      </Field>
      <Checkbox label="include unreleased" help="notForRelease / workInProgress records: developer or test content" checked={st.dev} onCheckedChange={(v) => set({ dev: v })} />
    </div>
  );
}
