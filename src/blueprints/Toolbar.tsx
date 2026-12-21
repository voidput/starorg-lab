// Blueprints page toolbar, the same in every view (after the StarOrg Codex Blueprints finder): the mode (All / Owned /
// Not owned, each with its count), the search, the view picker; Category and Where from chips with counts; Sort, Group
// by, Collapse / Expand all, More filters (type, maker, size, material, giver, star system), Clear filters (not the
// mode or the search); the owned progress with export / import of the owned list.
import { Columns2, Download, GitCompare, LayoutGrid, Table2, Upload, X } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { KINDS, SYSTEMS, versionFilterText, versionsOf, type BlueprintKind, type BlueprintMission, type BlueprintsData, type SystemName } from "../contracts/data.ts";
import { VersionField } from "../contracts/Versions.tsx";
import { Tag } from "../ui/Tag.tsx";
import { Button } from "../ui/Button.tsx";
import { Combobox } from "../ui/Combobox.tsx";
import { FacetChips } from "../ui/FacetChips.tsx";
import { FoldAllButton, type Folded } from "../ui/Groups.tsx";
import { MoreFilters } from "../ui/MoreFilters.tsx";
import { ProgressBar } from "../ui/Progress.tsx";
import { SearchBox } from "../ui/SearchBox.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { Select } from "../ui/Select.tsx";
import { SortControl } from "../ui/SortControl.tsx";
import { useMediaQuery } from "../ui/useMediaQuery.ts";
import { ViewPicker } from "../ui/ViewPicker.tsx";
import { ContractName, n } from "./bits.tsx";
import { GROUPS, moreCount, SORT_OPTS, WHERE, type Counts, type Facets, type GroupBy, type Where } from "./model.ts";
import { clearFilters, clearMore, isFiltered, type BlueprintsState, type View } from "./state.ts";

export const VIEWS: { id: View; label: string; icon: ReactNode; hint: string }[] = [
  { id: "table", label: "Table", icon: <Table2 />, hint: "Table: every blueprint in one sortable table" },
  { id: "collection", label: "Collection", icon: <LayoutGrid />, hint: "Collection: what you own, as tiles by category" },
  { id: "plan", label: "Plan", icon: <Columns2 />, hint: "Plan: a list on the left, how to get it on the right" },
  { id: "compare", label: "Versions", icon: <GitCompare />, hint: "Compare versions: what was added, changed and removed between two game builds we have snapshots of" },
];

const SORT_EXTRA: Record<string, string> = { kind: "Category", mats: "Materials" };

type Opt = { value: string; label: string; group?: string };
/** options plus the current value when this build lacks it (a link from another build), marked as such */
const withCurrent = (opts: Opt[], value: string): Opt[] =>
  !value || opts.some((o) => o.value === value) ? opts : [opts[0], { value, label: `${value} (not in this build)` }, ...opts.slice(1)];

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex min-w-0 flex-col gap-1">
    <span className="text-xs text-muted" aria-hidden>{label}</span>
    {children}
  </div>
);

export interface ToolbarProps {
  st: BlueprintsState;
  set: (p: Partial<BlueprintsState>) => void;
  counts: Counts;
  fc: Facets;
  /** owned of the rows passing every filter but the mode */
  prog: { owned: number; total: number };
  /** the contract of the `m` filter */
  mission?: BlueprintMission;
  /** the data `mission` is from (its giver, for a derived name) */
  data: BlueprintsData;
  groupIds: string[];
  fold: Folded;
  searchRef?: Ref<HTMLInputElement>;
  onSearchDown: () => void;
  onExport: () => void;
  onImport: () => void;
  ownedTotal: number;
  /** a note beside the controls (matches in folded groups) */
  notice?: ReactNode;
}

export function Toolbar({ st, set, counts, fc, prog, mission, data, groupIds, fold, searchRef, onSearchDown, onExport, onImport, ownedTotal, notice }: ToolbarProps) {
  const more = moreCount(st);
  const vs = versionsOf(data);
  const sortOpts = SORT_OPTS.some((o) => o.value === st.sort) ? SORT_OPTS : [...SORT_OPTS, { value: st.sort, label: SORT_EXTRA[st.sort] ?? st.sort }];
  const groupedHere = st.group !== "" || st.view === "collection";
  // the Plan's Missions list has its own order (most still missing first): grouping and sorting do not apply to it
  const planMissions = st.view === "plan" && st.list === "missions";
  const phone = !useMediaQuery("(min-width: 40rem)");
  const mode = (
    <SegmentedControl aria-label="Show" value={st.own || "all"} onValueChange={(v) => set({ own: v === "all" ? "" : v as "owned" | "missing" })}
      className="max-sm:w-full max-sm:[&>*]:flex-1"
      options={[
        { value: "all", label: <>All <span className="font-mono font-normal tabular-nums opacity-75">{n(counts.mode.all)}</span></>, "aria-label": `All, ${n(counts.mode.all)}` },
        { value: "owned", label: <>Owned <span className="font-mono font-normal tabular-nums opacity-75">{n(counts.mode.owned)}</span></>, "aria-label": `Owned, ${n(counts.mode.owned)}` },
        { value: "missing", label: <>Not owned <span className="font-mono font-normal tabular-nums opacity-75">{n(counts.mode.missing)}</span></>, "aria-label": `Not owned, ${n(counts.mode.missing)}` },
      ]} />
  );
  const search = (
    <SearchBox ref={searchRef} value={st.q} onChange={(q) => set({ q })} onDown={onSearchDown} label="Search blueprints and the contracts that award them"
      placeholder="Blueprint, maker, contract, giver, faction, system" controls="bp-results" className="min-w-0 flex-[1_1_16rem] sm:max-w-xl" />
  );
  const progress = (
    <>
      <ProgressBar value={prog.owned} total={prog.total} label="Owned" barClassName="w-24 sm:w-28" />
      <span className="text-xs whitespace-nowrap text-muted tabular-nums"><b className="font-semibold text-fg">{n(prog.owned)}</b> owned of {n(prog.total)}</span>
    </>
  );
  const viewPicker = <ViewPicker value={st.view} onChange={(view) => set({ view })} views={VIEWS} labelsFrom="md" className="ml-auto lg:ml-2" />;
  const chips = (stack?: boolean) => (
    <>
      <FacetChips<BlueprintKind> label="Category" stack={stack} selected={st.kind} onChange={(kind) => set({ kind })}
        options={KINDS.map((k) => ({ value: k.id, label: k.label, n: counts.kind.get(k.id) ?? 0 }))} />
      <FacetChips<Where> label="Where from" stack={stack} selected={st.where} onChange={(where) => set({ where })}
        options={WHERE.map((w) => ({ value: w.id, label: w.label, n: counts.where.get(w.id) ?? 0, tone: w.tone, title: w.tip }))} />
      {data.seen && (
        <FacetChips<"new"> label="Version" stack={stack} multiple={false} selected={st.ver === "new" ? ["new"] : []} onChange={(v) => set({ ver: v[0] ? "new" : "", vb: "" })}
          options={[{ value: "new", label: "New in this build", n: counts.ver.get("new") ?? 0, tone: "info",
            title: `First seen in ${data.build}, the build of this file, by the first-seen index of the published dumps (Added in names the game version). Changed in a build: More filters, Game version.` }]} />
      )}
    </>
  );
  const listTools = (
    <>
      <div className="flex min-w-0 items-center gap-1" title={planMissions ? "The Missions list is ordered by most still missing; Group and Sort apply to the Blueprints list" : undefined}>
        <span className="shrink-0 text-xs text-muted" aria-hidden>Group</span>
        <Select size="sm" aria-label="Group by" className="w-auto min-w-[8.5rem]" value={st.group || "none"} disabled={planMissions}
          options={GROUPS.map((g) => ({ value: g.value || "none", label: g.label === "None" && st.view === "collection" ? "None (Category)" : g.label }))}
          onValueChange={(v) => set({ group: (v === "none" ? "" : v) as GroupBy })} />
      </div>
      <SortControl value={st.sort} dir={st.dir} options={sortOpts} onChange={(s) => set({ sort: s.key, dir: s.dir })} disabled={planMissions} />
      {groupedHere && groupIds.length > 1 && !planMissions && <FoldAllButton ids={groupIds} fold={fold} />}
      {planMissions && <span className="text-[11px] text-muted">Ordered by most still missing</span>}
    </>
  );
  const moreFields = (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Type">
          <Combobox aria-label="Type" size="sm" className="w-full" value={st.type} onValueChange={(type) => set({ type })}
            options={withCurrent([{ value: "", label: "all types" }, ...fc.types.map((t) => ({ value: t.value, label: `${t.value} (${n(t.n)})` }))], st.type)} />
        </Field>
        <Field label="Maker">
          <Combobox aria-label="Maker" size="sm" className="w-full" value={st.mfr} onValueChange={(mfr) => set({ mfr })}
            options={withCurrent([{ value: "", label: "all makers" }, ...fc.makers.map((m) => ({ value: m.code, label: `${m.name} (${n(m.n)})` }))], st.mfr)} />
        </Field>
        <Field label="Added in">
          <Combobox aria-label="Added in" size="sm" className="w-full" value={st.added} onValueChange={(added) => set({ added })}
            options={withCurrent([{ value: "", label: "any version" }, ...fc.added.map((a) => ({ value: a.value, label: `${a.value} (${n(a.n)})` }))], st.added)} />
        </Field>
        <Field label="Material">
          <Combobox aria-label="Material" size="sm" className="w-full" value={st.mat} onValueChange={(mat) => set({ mat })}
            options={withCurrent([{ value: "", label: "any material" }, ...fc.mats.map((m) => ({ value: m.name, label: `${m.name} (${n(m.n)})`, group: m.item ? "Items" : "Resources" }))], st.mat)} />
        </Field>
        <Field label="Giver">
          <Combobox aria-label="Giver" size="sm" className="w-full" value={st.giver} onValueChange={(giver) => set({ giver })}
            options={withCurrent([{ value: "", label: "any giver" }, ...fc.givers.map((g) => ({ value: g.name, label: `${g.name} (${n(g.n)})` }))], st.giver)} />
        </Field>
      </div>
      <div className="mt-3 flex flex-col gap-2.5">
        <FacetChips<string> label="Size" wrap selected={st.size.map(String)} onChange={(v) => set({ size: v.map(Number) })}
          options={fc.sizes.map((z) => ({ value: String(z), label: `S${z}` }))} />
        <FacetChips<SystemName> label="System" wrap selected={st.sys} onChange={(sys) => set({ sys })}
          options={SYSTEMS.map((s) => ({ value: s, label: s, n: fc.systems.find((x) => x.name === s)?.n ?? 0, title: `Blueprints a released contract in ${s} awards` }))} />
        <p className="m-0 text-[11px] text-muted">Giver and system: of the released contracts that award it. Armour has a class instead of a size.</p>
      </div>
      <div className="mt-3 border-t border-line-soft pt-3">
        <VersionField v={vs} seen={!!data.seen} ver={st.ver} vb={st.vb} idPrefix="bp" onChange={(p) => set(p)} />
      </div>
    </>
  );
  const awardedBy = st.m && (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-md border border-accent/50 py-0.5 pr-0.5 pl-2 text-xs">
      <span className="shrink-0 text-muted">Awarded by</span>
      <span className="min-w-0 truncate text-fg">{mission ? <ContractName m={mission} d={data} q="" /> : <span className="font-mono">{st.m}</span>}</span>
      <Button size="icon" variant="ghost" aria-label="Remove the contract filter" title="Remove the contract filter" onClick={() => set({ m: "" })}><X aria-hidden className="h-3.5 w-3.5" /></Button>
    </span>
  );
  const verTag = st.ver && (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1">
      <Tag tone="info">{versionFilterText(data.build, st)}</Tag>
      <Button size="icon" variant="ghost" aria-label="Remove the game-version filter" title="Remove the game-version filter" onClick={() => set({ ver: "", vb: "" })}><X aria-hidden className="h-3.5 w-3.5" /></Button>
    </span>
  );
  const owned = (
    <div className="ml-auto flex items-center gap-1">
      <Button size="xs" variant="ghost" icon={<Download aria-hidden className="h-3.5 w-3.5" />} onClick={onExport} disabled={!ownedTotal}
        title="Download your owned list as a JSON file"><span>Export<span className="max-sm:sr-only"> owned</span></span></Button>
      <Button size="xs" variant="ghost" icon={<Upload aria-hidden className="h-3.5 w-3.5" />} onClick={onImport}
        title="Read an owned list from a JSON file (shows what changes first)"><span>Import<span className="max-sm:sr-only"> owned</span></span></Button>
    </div>
  );

  // a phone: search, the view picker and one Filters button; the mode, chips, grouping, sort, More filters and the
  // owned list's export / import open in a Sheet, so the list starts near the top of the screen
  if (phone) {
    const nAll = (st.own ? 1 : 0) + st.kind.length + st.where.length + more + (st.ver === "new" ? 1 : 0);
    return (
      <section aria-label="Find blueprints" className="card flex min-w-0 flex-col gap-2 p-2.5">
        {/* the owned count sits beside the search: the row below holds Filters and four view buttons, no room left at 390 px */}
        <div className="flex min-w-0 items-center gap-2">
          {search}
          <span className="shrink-0 text-[11px] whitespace-nowrap text-muted tabular-nums"><b className="font-semibold text-fg">{n(prog.owned)}</b>/{n(prog.total)} owned</span>
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <MoreFilters label="Filters" active={nAll} onClear={() => set({ ...clearFilters(st), own: "" })} clearLabel="Clear filters and mode">
            <div className="flex flex-col gap-3">
              {mode}
              <div className="flex min-w-0 items-center gap-2">{progress}</div>
              <div className="flex min-w-0 flex-col gap-3">{chips(true)}</div>
              <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-line-soft pt-3">{listTools}</div>
              <div className="border-t border-line-soft pt-3">{moreFields}</div>
              <div className="flex border-t border-line-soft pt-2">{owned}</div>
            </div>
          </MoreFilters>
          {viewPicker}
        </div>
        {(awardedBy || verTag || notice) && <div className="flex min-w-0 flex-wrap items-center gap-2">{awardedBy}{verTag}{notice}</div>}
      </section>
    );
  }

  return (
    <section aria-label="Find blueprints" className="card flex min-w-0 flex-col gap-2.5 p-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {mode}
        {search}
        <div className="flex min-w-0 items-center gap-2 max-lg:order-last max-lg:w-full lg:ml-auto">
          {progress}
          {viewPicker}
        </div>
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">{chips()}</div>

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {listTools}
        <MoreFilters active={more} onClear={() => set(clearMore(st))}>{moreFields}</MoreFilters>
        <Button size="xs" variant="ghost" disabled={!isFiltered(st)} onClick={() => set(clearFilters(st))}>Clear filters</Button>
        {awardedBy}
        {verTag}
        {notice}
        {owned}
      </div>
    </section>
  );
}
