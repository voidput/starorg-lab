// Blueprints page filter rail: search, kind, type, size, maker, material, source, giver, owned. Rendered once by
// PageShell (sticky aside from the rail breakpoint, a Sheet opened from the top bar below it).
import { Search } from "lucide-react";
import type { ReactNode } from "react";
import type { BlueprintKind } from "../contracts/data.ts";
import { Button } from "../ui/Button.tsx";
import { Combobox } from "../ui/Combobox.tsx";
import { Filter } from "../ui/FilterBar.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { TextInput } from "../ui/TextInput.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";
import type { Facets } from "./model.ts";
import { clearFilters, isFiltered, type BlueprintsState } from "./state.ts";

const STACK = "flex-col items-stretch gap-1";

type Opt = { value: string; label: string; group?: string };
/** options plus the current value when this build lacks it (a link from another build), marked so the user sees which
 *  filter emptied the table */
const withCurrent = (opts: Opt[], value: string): Opt[] =>
  !value || opts.some((o) => o.value === value) ? opts : [opts[0], { value, label: `${value} (not in this build)` }, ...opts.slice(1)];

/** filter label with its help as a tooltip on the label only: a tooltip around the control would take the first
 *  Escape meant for an open list or the filter Sheet */
const Help = ({ help, children }: { help: string; children: ReactNode }) => (
  <Tooltip content={help}><span className="cursor-help underline decoration-dotted underline-offset-2">{children}</span></Tooltip>
);
const n = (x: number) => x.toLocaleString("en-US");

export function Controls({ st, set, fc, ownedCount }: {
  st: BlueprintsState;
  set: (p: Partial<BlueprintsState>) => void;
  fc: Facets;
  ownedCount: number;
}) {
  const kinds = Array.isArray(fc.kinds) ? fc.kinds : [];
  const sizes = Array.isArray(fc.sizes) ? fc.sizes : [];
  const toggleKind = (k: BlueprintKind) => set({ kind: st.kind.includes(k) ? st.kind.filter((x) => x !== k) : [...st.kind, k] });
  const toggleSize = (z: number) => set({ size: st.size.includes(z) ? st.size.filter((x) => x !== z) : [...st.size, z].sort((a, b) => a - b) });
  return (
    <div className="flex flex-col gap-3.5">
      <Filter label={<Help help="Name, record name or a material; every word must match">Search</Help>} htmlFor="bp-q" className={STACK}>
        <TextInput id="bp-q" size="sm" type="search" icon={<Search />} placeholder="name, record, material" value={st.q}
          onChange={(e) => set({ q: e.target.value })} className="w-full" />
      </Filter>
      <Filter label="Kind" className={STACK}>
        <span role="group" aria-label="Kind" className="flex flex-wrap gap-1">
          {kinds.map((k) => (
            <Button key={k.id} size="xs" active={st.kind.includes(k.id)} onClick={() => toggleKind(k.id)} title={`${n(k.n)} blueprints`}>
              {k.label} <span className="font-mono tabular-nums text-muted">{n(k.n)}</span>
            </Button>
          ))}
        </span>
      </Filter>
      <Filter label="Type" className={STACK}>
        <Combobox aria-label="Type" size="sm" className="w-full" value={st.type} onValueChange={(v) => set({ type: v })}
          options={withCurrent([{ value: "", label: "all types" }, ...(Array.isArray(fc.types) ? fc.types : []).map((t) => ({ value: t.value, label: `${t.value} (${n(t.n)})` }))], st.type)} />
      </Filter>
      <Filter label={<Help help="Item size from the files; armour has a class (light, medium, heavy) instead and has no size">Size</Help>} className={STACK}>
        <span role="group" aria-label="Size" className="flex flex-wrap gap-1">
          {sizes.map((z) => <Button key={z} size="xs" className="min-w-8 font-mono" active={st.size.includes(z)} onClick={() => toggleSize(z)} aria-label={`Size ${z}`}>S{z}</Button>)}
        </span>
      </Filter>
      <Filter label="Maker" className={STACK}>
        <Combobox aria-label="Maker" size="sm" className="w-full" value={st.mfr} onValueChange={(v) => set({ mfr: v })}
          options={withCurrent([{ value: "", label: "all makers" }, ...(Array.isArray(fc.makers) ? fc.makers : []).map((m) => ({ value: m.code, label: `${m.name} (${n(m.n)})` }))], st.mfr)} />
      </Filter>
      <Filter label={<Help help="Blueprints whose recipe uses this material">Material</Help>} className={STACK}>
        <Combobox aria-label="Material" size="sm" className="w-full" value={st.mat} onValueChange={(v) => set({ mat: v })}
          options={withCurrent([{ value: "", label: "any material" }, ...(Array.isArray(fc.mats) ? fc.mats : []).map((m) => ({ value: m.name, label: `${m.name} (${n(m.n)})`, group: m.item ? "Items" : "Resources" }))], st.mat)} />
      </Filter>
      <Filter label={<Help help="Whether a released contract in the files can award the blueprint (unreleased contracts do not count)">Source</Help>} className={STACK}>
        <SegmentedControl aria-label="Source" size="xs" fullWidth value={st.from || "any"} onValueChange={(v) => set({ from: v === "any" ? "" : v })}
          options={[
            { value: "any", label: "any" },
            { value: "mission", label: "from a contract", tip: "A contract's reward pool holds it" },
            { value: "none", label: "no known mission", tip: "No contract in the files names a pool with it" },
          ]} />
      </Filter>
      <Filter label={<Help help="Blueprints the released contracts of this giver can award">Giver</Help>} className={STACK}>
        <Combobox aria-label="Giver" size="sm" className="w-full" value={st.giver} onValueChange={(v) => set({ giver: v })}
          options={withCurrent([{ value: "", label: "any giver" }, ...(Array.isArray(fc.givers) ? fc.givers : []).map((g) => ({ value: g.name, label: `${g.name} (${n(g.n)})` }))], st.giver)} />
      </Filter>
      <Filter label={<Help help="Your ticks stay in this browser only">Owned <span className="font-mono tabular-nums">({n(ownedCount)} ticked)</span></Help>} className={STACK}>
        <SegmentedControl aria-label="Owned" size="xs" fullWidth value={st.own || "all"} onValueChange={(v) => set({ own: v === "all" ? "" : v })}
          options={[{ value: "all", label: "all" }, { value: "owned", label: "owned" }, { value: "missing", label: "missing" }]} />
      </Filter>
      <Button size="xs" variant="ghost" className="self-start" disabled={!isFiltered(st)} onClick={() => set(clearFilters(st))}>Clear filters</Button>
    </div>
  );
}
