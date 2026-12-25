// The Missions finder bar, the same in every view (after the StarOrg Codex Blueprints finder): search and the view
// picker on top; one filter row of chips with counts (Type, System, Law, Rewards); then the list tools, in the same
// order as on the Blueprints page: Group by, Sort and its direction, Collapse all, More filters (giver, faction,
// standing, payout, source, unreleased), Clear filters (always there, disabled when nothing is set; not the search).
// Writes straight into the page state (URL + localStorage follow it in App.tsx).
import { Columns3, GitCompare, LayoutGrid, Table2 } from "lucide-react";
import { useState, type ReactNode, type RefObject } from "react";
import { SYSTEMS, versionsOf, type HasKind, type MissionsData, type Versions } from "../contracts/data.ts";
import { VersionField } from "../contracts/Versions.tsx";
import {
  Button, Checkbox, Combobox, FacetChips, MoreFilters, NumberField, SearchBox, SegmentedControl, Select, SortControl, ViewPicker,
  type FacetOption,
} from "../ui/index.ts";
import { cn } from "../ui/tokens.ts";
import { GROUP_OPTIONS, REWARDS, SORT_OPTIONS, typeChips, type Facet, type Filtered, type RewardKey } from "./model.ts";
import { clearMore, dirNum, dirStr, moreCount, type GroupKey, type MissionsState, type SortKey, type ViewKey } from "./state.ts";

/** type chips shown before "more" */
const TYPE_TOP = 6;

const VIEWS = [
  { id: "table" as const, label: "Table", icon: <Table2 />, hint: "Table: one row per contract (or per set of variants)" },
  { id: "cards" as const, label: "Cards", icon: <LayoutGrid />, hint: "Cards: one card per contract, grouped as chosen" },
  { id: "ladder" as const, label: "Ladder", icon: <Columns3 />, hint: "Ladder: a giver's contracts by the standing they need, and its chains" },
  { id: "compare" as const, label: "Versions", icon: <GitCompare />, hint: "Compare versions: what was added, changed and removed between two game builds we have snapshots of" },
];

function Field({ label, htmlFor, children, hint }: { label: string; htmlFor?: string; children: ReactNode; hint?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={htmlFor} className="text-xs font-medium text-fg/85">{label}</label>
      {children}
      {hint && <span className="text-[11px] leading-snug text-muted">{hint}</span>}
    </div>
  );
}

const Divider = () => <span aria-hidden className="mx-1 hidden h-5 w-px shrink-0 bg-line sm:block" />;

export function TopBar({ st, set, searchRef, onDown, listId }: {
  st: MissionsState;
  set: (p: Partial<MissionsState>) => void;
  searchRef: RefObject<HTMLInputElement | null>;
  onDown: () => void;
  listId: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <SearchBox ref={searchRef} value={st.q} onChange={(q) => set({ q })} onDown={onDown} controls={listId}
        label="Search contracts, givers, factions, places and the blueprints and items they award"
        placeholder="Search contracts, givers, factions, places, blueprints, items" className="min-w-0 flex-1" />
      <ViewPicker<ViewKey> value={st.view} onChange={(view) => set({ view })} views={VIEWS} labelsFrom="md" className="shrink-0" />
    </div>
  );
}

export function FilterRow({ st, set, d, counts, wrap }: {
  st: MissionsState;
  set: (p: Partial<MissionsState>) => void;
  d: MissionsData;
  counts: Filtered["counts"];
  /** chips wrap (inside the phone Sheet) instead of scrolling sideways */
  wrap?: boolean;
}) {
  const [allTypes, setAllTypes] = useState(false);
  const types = typeChips((Array.isArray(d.types) ? d.types : []).map(([k, label]) => ({ value: k, label, n: counts.type.get(k) ?? 0 })),
    st.type, TYPE_TOP, allTypes);
  const typeOpts: FacetOption<string>[] = types.order;
  const shown: FacetOption<string>[] = types.shown;
  const hiddenN = types.hidden;
  const rewSel: RewardKey[] = [...st.has, ...(st.paid ? ["pay" as const] : [])];
  const chip = "max-sm:w-full";

  return (
    <div className={cn("flex min-w-0 flex-wrap gap-x-1 gap-y-1.5", wrap ? "flex-col items-stretch gap-y-3" : "items-center")}>
      <div className={cn("flex min-w-0 gap-1", wrap ? "flex-col items-start" : "items-center", chip)}>
        <FacetChips label="Type" stack={wrap} options={shown} selected={st.type} onChange={(type) => set({ type })} />
        {(hiddenN > 0 || allTypes) && typeOpts.length > TYPE_TOP && (
          <button type="button" onClick={() => setAllTypes(!allTypes)} aria-expanded={allTypes}
            className="inline-flex min-h-7 shrink-0 items-center rounded-full px-2 text-xs font-medium text-accent-300 hover:underline pointer-coarse:min-h-11">
            {allTypes ? "fewer" : `+${hiddenN} more`}
          </button>
        )}
      </div>
      {!wrap && <Divider />}
      <FacetChips label="System" stack={wrap} className={chip} options={SYSTEMS.map((s) => ({ value: s, label: s, n: counts.sys.get(s) ?? 0 }))}
        selected={st.sys} onChange={(sys) => set({ sys })} />
      {!wrap && <Divider />}
      <FacetChips label="Law" stack={wrap} className={chip} multiple={false}
        options={[{ value: "lawful", label: "Lawful", n: counts.law.get("lawful") ?? 0, tone: "nominal" }, { value: "illegal", label: "Illegal", n: counts.law.get("illegal") ?? 0, tone: "critical" }]}
        selected={st.law ? [st.law] : []} onChange={(v) => set({ law: (v[0] ?? "") as MissionsState["law"] })} />
      {!wrap && <Divider />}
      <FacetChips label="Rewards" stack={wrap} className={chip} options={REWARDS.map((r) => ({ value: r.id, label: r.label, n: counts.rew.get(r.id) ?? 0, title: r.help }))}
        selected={rewSel} onChange={(v) => set({ has: v.filter((x): x is HasKind => x !== "pay"), paid: v.includes("pay") })} />
      {(d.spawns || st.ace) && !wrap && <Divider />}
      {(d.spawns || st.ace) && (
        <FacetChips label="Pilots" stack={wrap} className={chip} multiple={false}
          options={[{ value: "ace", label: "Ace pilots", n: counts.ace, tone: "critical",
            title: d.spawns
              ? "An ace flies in a hostile group the contract spawns: an NPC in the Ace Interceptor helmet with the Ace Interceptor flight suit or a Sol-III piece"
              : `This file (${d.build}) has no spawn data, so no contract can be called ace or not` }]}
          selected={st.ace ? ["ace"] : []} onChange={(v) => set({ ace: v[0] === "ace" })} />
      )}
      {d.seen && !wrap && <Divider />}
      {d.seen && (
        <FacetChips label="Version" stack={wrap} className={chip} multiple={false}
          options={[{ value: "new", label: "New in this build", n: counts.ver.get("new") ?? 0, tone: "info",
            title: `First seen in ${d.build}, the build of this file, by the first-seen index of the published dumps (Added in names the game version). Changed in a build: More filters, Game version.` }]}
          selected={st.ver === "new" ? ["new"] : []} onChange={(v) => set({ ver: v[0] ? "new" : "", vb: "" })} />
      )}
    </div>
  );
}

/** Group by and Sort (both layouts) */
function GroupSort({ st, set }: { st: MissionsState; set: (p: Partial<MissionsState>) => void }) {
  return (
    <>
      <div className="flex min-w-0 items-center gap-1" title={st.view === "ladder" ? "The ladder groups by the standing each contract needs" : undefined}>
        <span className="shrink-0 text-xs text-muted" aria-hidden>Group</span>
        <Select size="sm" aria-label="Group by" className="w-auto min-w-[8.5rem]" value={st.group} disabled={st.view === "ladder"}
          options={GROUP_OPTIONS.map((g) => ({ value: g.value, label: g.label }))} onValueChange={(g) => set({ group: g as GroupKey })} />
      </div>
      <SortControl value={st.sort} dir={dirNum(st.dir)} options={SORT_OPTIONS}
        onChange={(s) => set({ sort: s.key as SortKey, dir: dirStr(s.dir) })} />
    </>
  );
}

/** a phone: one "Filters (n)" button for the whole finder (chips, variant folding, grouping, sort, More filters) in a
 *  Sheet, so the list starts near the top of the screen; `children` = extra tools (Collapse all) */
export function PhoneFilters({ st, set, d, counts, facets, nFilters, onClear, fold, children }: {
  st: MissionsState;
  set: (p: Partial<MissionsState>) => void;
  d: MissionsData;
  counts: Filtered["counts"];
  facets: { givers: Facet[]; factions: Facet[]; guilds: Facet[]; added: Facet[] };
  nFilters: number;
  onClear: () => void;
  /** the Fold variants switch */
  fold: ReactNode;
  children?: ReactNode;
}) {
  return (
    <MoreFilters label="Filters" active={nFilters} onClear={onClear}>
      <div className="flex flex-col gap-3">
        <FilterRow st={st} set={set} d={d} counts={counts} wrap />
        <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-line-soft pt-3">
          {fold}
          <GroupSort st={st} set={set} />
          {children}
        </div>
        <div className="border-t border-line-soft pt-3"><MoreFields st={st} set={set} facets={facets} vs={versionsOf(d)} seen={!!d.seen} /></div>
      </div>
    </MoreFilters>
  );
}

export function ListTools({ st, set, facets, nFilters, onClear, children, vs, seen }: {
  st: MissionsState;
  /** the file's snapshot build table and whether it has a first-seen index (Game version field) */
  vs: Versions | null;
  seen: boolean;
  set: (p: Partial<MissionsState>) => void;
  facets: { givers: Facet[]; factions: Facet[]; guilds: Facet[]; added: Facet[] };
  nFilters: number;
  onClear: () => void;
  /** extra tools at the end (Collapse all) */
  children?: ReactNode;
}) {
  const nMore = moreCount(st);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 sm:ml-auto">
      <GroupSort st={st} set={set} />
      {children}
      <MoreFilters active={nMore} onClear={() => set(clearMore(st))}>
        <MoreFields st={st} set={set} facets={facets} vs={vs} seen={seen} />
      </MoreFilters>
      <Button size="xs" variant="ghost" disabled={nFilters === 0} onClick={onClear} title="Chips and More filters back to their defaults (the search stays)">Clear filters</Button>
    </div>
  );
}

/** the More filters fields: giver, faction, most reputation needed, minimum payout, no standing, source, unreleased */
function MoreFields({ st, set, facets, vs, seen }: { st: MissionsState; set: (p: Partial<MissionsState>) => void; facets: { givers: Facet[]; factions: Facet[]; guilds: Facet[]; added: Facet[] }; vs: Versions | null; seen: boolean }) {
  const opt = (all: string, list: Facet[]) => [{ value: "", label: all }, ...list.map((f) => ({ value: f.value, label: f.n ? `${f.label} (${f.n})` : f.label }))];
  return (
        <div className="flex flex-col gap-3">
          <p className="m-0 text-[11px] leading-snug text-muted">A count is how many contracts that value has under the source and unreleased settings.</p>
          <Field label="Giver">
            <Combobox aria-label="Giver" size="sm" value={st.giver} onValueChange={(v) => set({ giver: v })} options={opt("Any giver", facets.givers)} />
          </Field>
          <Field label="Faction" hint="Pays reputation with it, or needs standing with it">
            <Combobox aria-label="Faction" size="sm" value={st.faction} onValueChange={(v) => set({ faction: v })} options={opt("Any faction", facets.factions)} />
          </Field>
          <Field label="Guild" hint="Pays reputation with this guild (career board contracts)">
            <Combobox aria-label="Guild" size="sm" value={st.guild} onValueChange={(v) => set({ guild: v })} options={opt("Any guild", facets.guilds)} />
          </Field>
          <Field label="Added in" hint="Game version the contract first appeared in the files">
            <Combobox aria-label="Added in" size="sm" value={st.added} onValueChange={(v) => set({ added: v })} options={opt("Any version", facets.added)} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Most reputation needed" htmlFor="mi-maxrep" hint="Leaves out contracts whose standing needs more">
              <NumberField id="mi-maxrep" size="sm" min={0} step={500} placeholder="any" value={st.maxrep > 0 ? st.maxrep : null}
                onValueChange={(v) => set({ maxrep: v && v > 0 ? Math.floor(v) : 0 })} />
            </Field>
            <Field label="Minimum payout (aUEC)" htmlFor="mi-pay" hint="Stated payouts only">
              <NumberField id="mi-pay" size="sm" min={0} step={1000} placeholder="any" value={st.pay > 0 ? st.pay : null}
                onValueChange={(v) => set({ pay: v && v > 0 ? Math.floor(v) : 0 })} />
            </Field>
          </div>
          <Checkbox label="No standing needed" help="Leaves out contracts with a standing rule above 0 reputation" checked={st.norep} onCheckedChange={(v) => set({ norep: v })} />
          <Field label="Source">
            <SegmentedControl aria-label="Source" size="xs" value={st.src} onValueChange={(v) => set({ src: v })}
              options={[
                { value: "c", label: "Contracts", tip: "Contract generator records: what mobiGlas offers now (with legacy hauling contracts)" },
                { value: "b", label: "Broker", tip: "Older mission broker entries no contract points at; the files do not say whether the game still offers them" },
                { value: "all", label: "All" },
              ] as { value: MissionsState["src"]; label: string; tip?: string }[]} />
          </Field>
          <Checkbox label="Include unreleased" help="notForRelease / workInProgress records: developer or test content" checked={st.dev} onCheckedChange={(v) => set({ dev: v })} />
          <VersionField v={vs} seen={seen} ver={st.ver} vb={st.vb} idPrefix="mi" onChange={(p) => set(p)} srcs={st.src === "b" ? ["b"] : st.src === "all" ? ["c", "l", "b"] : ["c", "l"]} />
        </div>
  );
}
