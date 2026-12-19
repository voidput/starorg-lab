// Blueprints page, Plan view (after StarOrg Codex): a list on the left, the answer on the right. "List: Blueprints"
// lists the blueprints (grouped like the table) and the right pane says how to get the picked one, the best bet
// first; with nothing picked it sums up the list. "List: Missions" turns it around: the released contracts that award
// the listed blueprints, the ones with most still missing first; a picked contract shows its facts and its blueprints
// split into Still missing / Already owned, and a blueprint opened from there has "Back to" the contract. Contracts
// that read the same (title, giver, blueprints) are one entry with ×N and their systems; the pane lists the variants.
// Escape closes the picked blueprint (back to its contract), then the contract.
import { ArrowLeft, ExternalLink, Table2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref, type RefObject } from "react";
import { missionsHref, systemsOf, type BlueprintIndex } from "../contracts/data.ts";
import type { ContractExtra } from "../contracts/extras.ts";
import { Button } from "../ui/Button.tsx";
import { GroupHeader } from "../ui/Groups.tsx";
import { Highlight } from "../ui/Highlight.tsx";
import type { ListItem } from "../ui/listing.ts";
import { OwnMark, ProgressBar } from "../ui/Progress.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { cn } from "../ui/tokens.ts";
import { useMediaQuery } from "../ui/useMediaQuery.ts";
import { isTypingTarget } from "../ui/useSearchKeys.ts";
import type { ListHandle } from "../ui/useRowNav.ts";
import { WindowedList } from "../ui/WindowedList.tsx";
import { AwardBadge, ContractName, n, PaneHeading, WhereDot } from "./bits.tsx";
import { Details, Facts } from "./Details.tsx";
import {
  contractGiver, contractSystems, contractTitle, listSummary, perRunText, restOfType, setSystems, specLine, WHERE,
  type BlueprintView, type ContractAward, type ContractSet,
} from "./model.ts";
import type { BlueprintsState, PlanList } from "./state.ts";
import type { Stat } from "./TableView.tsx";

const ROW_H = 56, HEAD_H = 36, CONTRACT_H = 60;

export interface PlanViewProps {
  ix: BlueprintIndex;
  views: readonly BlueprintView[];
  items: ListItem<BlueprintView, Stat>[];
  /** the listed blueprints (all groups, folded ones too) for the summary */
  rows: readonly BlueprintView[];
  /** the Missions list: contracts folded by title, giver and awards (model.ts foldContracts) */
  sets: ContractSet[] | null;
  st: BlueprintsState;
  set: (p: Partial<BlueprintsState>) => void;
  sel: BlueprintView | undefined;
  owned: ReadonlySet<string>;
  onOwn: (id: string, on: boolean) => void;
  via: Int32Array | null;
  channel: string;
  extras: ReadonlyMap<string, ContractExtra> | null;
  onToggleGroup: (id: string) => void;
  onJump: (id: string) => void;
  handleRef: Ref<ListHandle>;
  resetKey: string;
  /** the Blueprints list's empty state */
  empty: ReactNode;
  /** the Missions list's empty state (says what hides the contracts, with the ways out) */
  emptyMissions: ReactNode;
  /** per contract set id: what sets it apart from entries that would read the same (model.ts setNotes) */
  notes: ReadonlyMap<string, string> | null;
  /** the card's height from 768 px up (CSS): fills the window below the toolbar */
  height: string;
  topRef: RefObject<HTMLDivElement | null>;
}

export function PlanView({ ix, views, items, rows, sets, st, set, sel, owned, onOwn, via, channel, extras, onToggleGroup, onJump, handleRef, resetKey, empty, emptyMissions, notes, height, topRef }: PlanViewProps) {
  const d = ix.d;
  const byMission = st.list === "missions";
  const curSet = byMission && st.pc ? sets?.find((x) => x.vars.some((c) => c.id === st.pc)) : undefined;
  const cur = curSet?.vars.find((c) => c.id === st.pc);
  const back = cur && sel && cur.awards.some((a) => a.v.id === sel.id) ? cur : undefined;
  const pane = useRef<HTMLDivElement>(null);
  const narrow = !useMediaQuery("(min-width: 48rem)");
  const [restAll, setRestAll] = useState(false);
  useEffect(() => setRestAll(false), [st.bp]);

  // Escape: the picked blueprint closes first (back to the contract it was opened from), then the picked contract;
  // not while typing, and not when a dialog or popover has the key
  const bp = st.bp, pc = st.pc;
  useEffect(() => {
    if (!bp && !pc) return;
    const on = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (isTypingTarget(document.activeElement)) return;
      if (document.querySelector("[role=dialog][data-state=open], [data-radix-popper-content-wrapper]")) return;
      e.preventDefault();
      set(bp ? { bp: "" } : { pc: "" });
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [bp, pc, set]);
  // a new pick: the pane starts at its top
  useEffect(() => { pane.current?.scrollTo({ top: 0 }); }, [st.bp, st.pc]);
  const reveal = () => { if (narrow) requestAnimationFrame(() => pane.current?.scrollIntoView({ block: "start", behavior: "smooth" })); };

  const pickBlueprint = (v: BlueprintView) => { set({ bp: v.id === st.bp ? "" : v.id }); if (v.id !== st.bp) reveal(); };
  const pickContract = (x: ContractSet) => { const on = x.vars.some((c) => c.id === st.pc); set({ pc: on ? "" : x.id, bp: "" }); if (!on) reveal(); };

  // the Missions list's rows: a title wraps to two lines when it would not fit the rail (row height from its length
  // and the rail's measured width), and entries that would read the same get a third line saying what differs
  const [railW, setRailW] = useState(0);
  const rail = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = rail.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setRailW(el.clientWidth));
    ro.observe(el);
    setRailW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const railB = Math.floor((railW || 360) / 20) * 20;
  const titleLines = (x: ContractSet) => {
    // px left for the title: the rail less padding, the right column ("12 missing") and the ×N badge; ~6.9 px a
    // character at 13 px semibold; one estimated to fit is still cut with an ellipsis, never overflows)
    const room = Math.max(120, railB - 24 - 84 - (x.vars.length > 1 ? 34 : 0));
    return contractTitle(x.c.mission, d).length * 6.9 > room ? 2 : 1;
  };
  const contractH = (x: ContractSet) => CONTRACT_H + (titleLines(x) - 1) * 17 + (notes?.has(x.id) ? 16 : 0);
  const list = byMission ? (
    <WindowedList<ContractSet> id="bp-results" label="Contracts that award the listed blueprints" items={sets ?? []} itemKey={(x) => x.id} itemHeight={contractH}
      handleRef={handleRef} resetKey={`${resetKey}|${railB}|${notes?.size ?? 0}`} className="min-h-0 flex-1"
      empty={emptyMissions}
      renderItem={(x, s) => {
        const c = x.c;
        const on = x.vars.some((v) => v.id === st.pc);
        const where = [contractGiver(d, c.mission), setSystems(x)].filter(Boolean).join(" · ");
        const note = notes?.get(x.id);
        const two = titleLines(x) === 2;
        return (
          <button type="button" tabIndex={s.tabIndex} aria-current={on ? "true" : undefined} onClick={() => pickContract(x)}
            aria-label={`${contractTitle(c.mission, d)}${x.vars.length > 1 ? `, ${x.vars.length} variants` : ""}${note ? `, ${note}` : ""}: ${c.missing ? `${c.missing} missing` : "all owned"}, ${c.owned} of ${c.total} owned`}
            className={cn("grid h-full w-full grid-cols-[minmax(0,1fr)_auto] content-center items-center gap-x-2.5 gap-y-0.5 border-b border-line-soft px-3 text-left outline-offset-[-2px]",
              on ? "bg-primary/12 shadow-[inset_3px_0_0_var(--color-accent)]" : "hover:bg-elevated/50")}>
            <span className="flex min-w-0 items-start gap-1.5">
              <span className={cn("min-w-0 text-[13px] leading-[17px] font-semibold", two ? "line-clamp-2 [overflow-wrap:anywhere]" : "truncate")} title={contractTitle(c.mission, d)}><ContractName m={c.mission} d={d} q={st.q} /></span>
              {x.vars.length > 1 && <span className="mt-px shrink-0 rounded-full border border-line px-1.5 font-mono text-[10px] text-muted" title={`${x.vars.length} contracts with this title, giver and blueprints (other systems, records or odds)`}>×{x.vars.length}</span>}
            </span>
            <span className={cn("text-right font-mono text-[11px] whitespace-nowrap", two && "self-start")}>
              {c.missing ? <span className="font-semibold text-warning-ink">{n(c.missing)} missing</span> : <span className="text-nominal-ink">all owned</span>}
            </span>
            <span className="min-w-0 truncate text-[11.5px] text-muted">{where ? <Highlight text={where} q={st.q} /> : "Giver and system not stated"}</span>
            <span className="flex items-center justify-end gap-1.5">
              <ProgressBar value={c.owned} total={c.total} barClassName="w-8" />
              <span className="font-mono text-[11px] whitespace-nowrap text-muted">{n(c.owned)} of {n(c.total)} owned</span>
            </span>
            {note && <span className="col-span-2 min-w-0 truncate text-[11px] text-info-ink" title={`Sets this entry apart from others with the same title and giver: ${note}`}><Highlight text={note} q={st.q} /></span>}
          </button>
        );
      }} />
  ) : (
    <WindowedList<ListItem<BlueprintView, Stat>> id="bp-results" label="Blueprints" items={items} itemKey={(x) => x.key}
      itemHeight={(x) => (x.kind === "group" ? HEAD_H : ROW_H)} handleRef={handleRef} resetKey={resetKey} className="min-h-0 flex-1"
      empty={empty}
      renderItem={(x, s) => {
        if (x.kind === "group") {
          const g = x.group;
          return (
            <div className="flex h-full items-center border-b border-line bg-elevated/40 px-1">
              <GroupHeader label={g.label} count={g.count} folded={x.folded} onToggle={() => onToggleGroup(g.id)} tabIndex={s.tabIndex}
                stat={<span className="font-mono tabular-nums">{n(g.stat.n)}/{n(g.stat.of)}</span>} />
            </div>
          );
        }
        const v = x.row, on = v.id === st.bp, o = owned.has(v.id);
        const hit = via ? via[v.i] : -1;
        const mi = hit >= 0 ? hit : v.bestMission;
        const src = mi >= 0 ? (ix.live[v.i] ?? []).find((t) => t.mission === mi) : undefined;
        return (
          <button type="button" tabIndex={s.tabIndex} aria-current={on ? "true" : undefined} onClick={() => pickBlueprint(v)}
            className={cn("grid h-full w-full grid-cols-[1.1rem_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-0.5 border-b border-line-soft px-3 text-left outline-offset-[-2px]",
              on ? "bg-primary/12 shadow-[inset_3px_0_0_var(--color-accent)]" : "hover:bg-elevated/50")}>
            <span className="row-span-2"><OwnMark state={o ? "owned" : "missing"} /></span>
            <span className="min-w-0 truncate text-[13px] font-semibold"><Highlight text={v.name} q={st.q} /></span>
            <span className="row-span-2 flex flex-col items-end gap-1">
              <AwardBadge award={src?.award ?? null} />
              <span className="font-mono text-[10.5px] text-muted">{v.contracts ? `${n(v.contracts)} contract${v.contracts === 1 ? "" : "s"}` : "—"}</span>
            </span>
            <span className="min-w-0 truncate text-[11.5px] text-muted">
              {hit >= 0 && src ? <>via <span className="text-fg/80"><ContractName m={d.missions[mi]} d={d} q={st.q} /></span></> : <Highlight text={specLine(v)} q={st.q} />}
            </span>
          </button>
        );
      }} />
  );

  const awardRow = (a: ContractAward) => {
    const run = perRunText(a.award);
    return (
      <li key={a.v.id}>
        <button type="button" onClick={() => set({ bp: a.v.id })}
          className="grid w-full grid-cols-[1.1rem_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-lg border border-line-soft bg-void/30 px-3 py-2 text-left hover:border-accent/50 hover:bg-elevated/40">
          <OwnMark state={a.owned ? "owned" : "missing"} />
          <span className="grid min-w-0">
            <span className="truncate text-[13px] font-semibold"><Highlight text={a.v.name} q={st.q} /></span>
            <span className="truncate text-[11.5px] text-muted">{specLine(a.v)}</span>
          </span>
          <span className="flex flex-col items-end gap-1">
            <AwardBadge award={a.award} />
            {run && <span className="font-mono text-[10.5px] text-muted">≈{run} per run</span>}
          </span>
        </button>
      </li>
    );
  };

  let right;
  if (sel) {
    const o = owned.has(sel.id);
    const rt = restOfType(views, sel);
    const REST = 24;
    const restOwned = rt.rows.filter((x) => owned.has(x.id)).length;
    const restSection = rt.rows.length > 0 && (
      <section aria-labelledby={`rest-${sel.id}`} className="flex flex-col gap-2">
        <PaneHeading id={`rest-${sel.id}`} extra={`${n(restOwned)} of ${n(rt.rows.length)} owned`}>Rest of {rt.label}</PaneHeading>
        <ul className="m-0 grid list-none gap-1 p-0 sm:grid-cols-2">
          {(restAll ? rt.rows : rt.rows.slice(0, REST)).map((x) => {
            const xo = owned.has(x.id);
            return (
              <li key={x.id} className="flex min-w-0 items-center gap-1.5">
                <OwnMark state={xo ? "owned" : "missing"} onToggle={() => onOwn(x.id, !xo)} hint={`Mark ${x.name} as ${xo ? "not owned" : "owned"}`} className="h-7 w-7 shrink-0" />
                <button type="button" onClick={() => onJump(x.id)} title={`${x.name}: ${specLine(x)}`}
                  className="min-w-0 flex-1 truncate rounded-sm py-0.5 text-left text-xs text-fg/90 hover:text-accent-300 hover:underline pointer-coarse:min-h-11">
                  <Highlight text={x.name} q={st.q} />
                </button>
              </li>
            );
          })}
        </ul>
        {!restAll && rt.rows.length > REST && <Button size="xs" variant="ghost" className="w-fit" onClick={() => setRestAll(true)}>Show all {n(rt.rows.length)}</Button>}
      </section>
    );
    right = (
      <div className="flex flex-col gap-4">
        {back && (
          <button type="button" onClick={() => set({ bp: "" })}
            className="-mb-1 inline-flex w-fit items-center gap-1.5 rounded-sm text-xs text-accent-300 hover:underline pointer-coarse:min-h-11">
            <ArrowLeft aria-hidden className="h-3.5 w-3.5" />Back to <ContractName m={back.mission} d={d} q="" />
          </button>
        )}
        <header className="flex items-start gap-3">
          <div className="grid min-w-0 flex-1 gap-1">
            <h2 className="m-0 text-lg leading-tight font-bold [overflow-wrap:anywhere]"><Highlight text={sel.name} q={st.q} /></h2>
            <p className="m-0 truncate text-xs text-muted">{specLine(sel)}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <OwnMark variant="badge" state={o ? "owned" : "missing"} onToggle={() => onOwn(sel.id, !o)} hint={`Mark ${sel.name} as ${o ? "not owned" : "owned"}`} className="h-8 px-0.5" />
            <Button size="xs" variant="secondary" icon={<Table2 aria-hidden className="h-3.5 w-3.5" />} onClick={() => set({ view: "table" })} className="max-sm:hidden">Show in Table</Button>
            <Button size="icon" variant="ghost" aria-label="Close" title="Close" onClick={() => set({ bp: "" })}><X aria-hidden className="h-4 w-4" /></Button>
          </div>
        </header>
        <Facts v={sel} q={st.q} />
        <Details key={sel.id} ix={ix} views={views} v={sel} owned={owned} channel={channel} extras={extras} q={st.q} onJump={onJump} afterHow={restSection} />
      </div>
    );
  } else if (byMission && cur) {
    const m = cur.mission, x = extras?.get(m.id);
    const lack = cur.awards.filter((a) => !a.owned), have = cur.awards.filter((a) => a.owned);
    const facts: [string, string][] = [
      ["Giver", contractGiver(d, m) || "not stated"],
      ["System", systemsOf(m.sy).join(", ") || "not stated"],
      ...(x ? [["Standing", x.standing ?? "none stated"] as [string, string]] : []),
      ...(x?.factions.length ? [["Faction", x.factions.join(", ")] as [string, string]] : []),
      ...(x?.type ? [["Type", x.type] as [string, string]] : []),
    ];
    right = (
      <div className="flex flex-col gap-4">
        <header className="flex items-start gap-3">
          <div className="grid min-w-0 flex-1 gap-1">
            <h2 className="m-0 text-lg leading-tight font-bold [overflow-wrap:anywhere]"><ContractName m={m} d={d} q={st.q} /></h2>
            <dl className="m-0 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted">
              {facts.map(([k, val]) => <div key={k} className="flex gap-1"><dt>{k}</dt><dd className="m-0 text-fg/90"><Highlight text={val} q={st.q} /></dd></div>)}
            </dl>
            <p className="m-0 truncate font-mono text-[10.5px] text-muted/80" title={`Record name: ${m.k}`}>{m.k}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <a href={missionsHref({ m: m.id, channel })} className="inline-flex min-h-7 items-center gap-1 rounded-md border border-line bg-elevated/70 px-2 text-xs font-semibold hover:border-accent/60 pointer-coarse:min-h-11">
              <span className="max-sm:sr-only">Missions page</span><ExternalLink aria-hidden className="h-3.5 w-3.5" />
            </a>
            <Button size="icon" variant="ghost" aria-label="Close contract" title="Close" onClick={() => set({ pc: "" })}><X aria-hidden className="h-4 w-4" /></Button>
          </div>
        </header>
        <div className="grid gap-1.5 rounded-lg border border-line-soft bg-void/30 px-3.5 py-2.5">
          <span className="flex flex-wrap items-baseline gap-1.5 text-sm">
            <b className="text-lg leading-none tabular-nums">{n(cur.owned)}</b>
            <span className="text-muted">of {n(cur.total)} listed blueprint{cur.total === 1 ? "" : "s"} it awards owned</span>
            {cur.missing > 0 && <span className="ml-auto font-mono text-xs font-semibold text-warning-ink">{n(cur.missing)} missing</span>}
          </span>
          <ProgressBar value={cur.owned} total={cur.total} label="Owned" tone="nominal" />
        </div>
        <section aria-labelledby="pc-lack" className="flex flex-col gap-2">
          <PaneHeading id="pc-lack" extra={n(lack.length)}>Still missing</PaneHeading>
          {lack.length ? <ul className="m-0 grid list-none gap-1.5 p-0 2xl:grid-cols-2">{lack.map(awardRow)}</ul>
            : <p className="m-0 text-xs text-muted">Nothing: you own every listed blueprint it awards.</p>}
        </section>
        {have.length > 0 && (
          <section aria-labelledby="pc-have" className="flex flex-col gap-2">
            <PaneHeading id="pc-have" extra={n(have.length)}>Already owned</PaneHeading>
            <ul className="m-0 grid list-none gap-1.5 p-0 2xl:grid-cols-2">{have.map(awardRow)}</ul>
          </section>
        )}
        {curSet && curSet.vars.length > 1 && (
          <section aria-labelledby="pc-vars" className="flex flex-col gap-2">
            <PaneHeading id="pc-vars" extra={n(curSet.vars.length)}>Variants</PaneHeading>
            <p className="m-0 text-xs text-muted">Same title, giver and blueprints; they differ by system, record or odds. Pick one for its facts and odds.</p>
            <ul className="m-0 grid list-none gap-1 p-0">
              {curSet.vars.map((c) => {
                const on = c.id === cur.id;
                return (
                  <li key={c.id} className="flex min-w-0 items-center gap-2">
                    <button type="button" aria-current={on ? "true" : undefined} onClick={() => set({ pc: c.id })}
                      className={cn("flex min-w-0 flex-1 items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs pointer-coarse:min-h-11",
                        on ? "border-accent bg-primary/12" : "border-line-soft hover:border-accent/50 hover:bg-elevated/40")}>
                      <span className="shrink-0 text-fg/90">{contractSystems(c.mission) || "no system stated"}</span>
                      <span className="min-w-0 truncate font-mono text-[10.5px] text-muted" title={c.mission.k}>{c.mission.k}</span>
                    </button>
                    <a href={missionsHref({ m: c.mission.id, channel })} aria-label={`Open ${c.mission.k} on the Missions page`} title="Missions page"
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted hover:bg-elevated/60 hover:text-accent-300 pointer-coarse:h-11 pointer-coarse:w-11">
                      <ExternalLink aria-hidden className="h-3.5 w-3.5" />
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    );
  } else if (byMission) {
    const list = (sets ?? []).flatMap((x) => x.vars);
    const withMissing = list.filter((c) => c.missing > 0).length;
    const missingIds = new Set(list.flatMap((c) => c.awards.filter((a) => !a.owned).map((a) => a.v.id)));
    right = (
      <div className="mx-auto grid max-w-lg gap-4 pt-6 text-center">
        <div className="grid gap-1">
          <h2 className="m-0 text-base font-semibold">Pick a contract</h2>
          <p className="m-0 text-xs text-muted">The released contracts that award the listed blueprints, the ones with most still missing first. Pick one (or press Down from the search, then the arrow keys) to see what it awards, what you still lack and how sure each is.</p>
        </div>
        <dl className="m-0 grid grid-cols-3 gap-2 text-left">
          {([["Contracts", list.length], ["With something missing", withMissing], ["Blueprints still missing", missingIds.size]] as [string, number][]).map(([k, val]) => (
            <div key={k} className="rounded-lg border border-line-soft bg-void/30 px-3 py-2"><dt className="text-[11px] text-muted">{k}</dt><dd className="m-0 text-lg font-bold tabular-nums">{n(val)}</dd></div>
          ))}
        </dl>
      </div>
    );
  } else {
    const s = listSummary(rows, owned);
    const missing = s.total - s.owned;
    right = (
      <div className="mx-auto grid max-w-lg gap-4 pt-6">
        <div className="grid gap-1 text-center">
          <h2 className="m-0 text-base font-semibold">Pick a blueprint</h2>
          <p className="m-0 text-xs text-muted">How to get it shows here: the best bet first, then the other contracts, surest first. Press Down from the search, then the arrow keys, or click one on the left.</p>
        </div>
        <div className="grid gap-1.5 rounded-lg border border-line-soft bg-void/30 px-3.5 py-2.5">
          <span className="flex items-baseline gap-1.5 text-sm"><b className="text-lg leading-none tabular-nums">{n(s.owned)}</b><span className="text-muted">of {n(s.total)} listed owned</span>
            <span className="ml-auto font-mono text-xs text-warning-ink">{n(missing)} to get</span></span>
          <ProgressBar value={s.owned} total={s.total} label="Owned" />
        </div>
        <section aria-labelledby="plan-where" className="flex flex-col gap-2">
          <PaneHeading id="plan-where" extra="of the ones still to get">Where from</PaneHeading>
          <ul className="m-0 grid list-none gap-1 p-0">
            {WHERE.map((w) => (
              <li key={w.id}>
                <button type="button" onClick={() => set({ where: [w.id] })} title={`Show only: ${w.label}`}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-elevated/50 pointer-coarse:min-h-11">
                  <WhereDot where={w.id} /><span className="flex-1">{w.label}</span>
                  <span className="font-mono tabular-nums text-fg/90">{n(s.missingWhere[w.id])}</span>
                  <span className="w-20"><ProgressBar value={s.missingWhere[w.id]} total={missing} /></span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    );
  }

  return (
    <div ref={topRef} style={{ "--plan-h": height } as CSSProperties}
      className="card grid min-w-0 grid-cols-1 overflow-hidden p-0 md:h-(--plan-h) md:grid-cols-[minmax(18rem,26rem)_minmax(0,1fr)]">
      <div ref={rail} className="flex h-[55dvh] min-h-0 flex-col border-b border-line md:h-auto md:border-r md:border-b-0">
        <div className="flex shrink-0 items-center gap-2 border-b border-line-soft px-3 py-1.5">
          <span className="font-orbitron text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted" aria-hidden>List</span>
          <SegmentedControl<PlanList> aria-label="List" size="xs" value={st.list} onValueChange={(list) => set({ list, pc: "" })}
            options={[{ value: "bp", label: "Blueprints" }, { value: "missions", label: "Missions" }]} />
          <span className="ml-auto font-mono text-[11px] text-muted tabular-nums">{n(byMission ? sets?.length ?? 0 : rows.length)}</span>
        </div>
        {list}
      </div>
      <div ref={pane} className="min-h-0 scroll-mt-[calc(var(--hdr,3.5rem)+0.5rem)] overflow-y-auto overscroll-contain bg-[linear-gradient(180deg,color-mix(in_srgb,var(--color-primary)_5%,var(--color-card)),var(--color-card)_12rem)] px-4 pt-4 pb-6 sm:px-5">
        {right}
      </div>
    </div>
  );
}
