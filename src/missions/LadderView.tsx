// Ladder view: one giver's (or faction's) contracts by the standing they need, lowest rung first, so "what unlocks
// next" reads top to bottom: each rung is the standing's name and the reputation it asks for, then its contracts.
// Below the rungs, the giver's prerequisite chains as numbered steps. With no giver or faction picked it lists the
// givers of the filtered contracts to pick from. Same filters, sort and search as the other views.
import { ArrowRight, ChevronRight, Waypoints } from "lucide-react";
import { useImperativeHandle, useMemo, useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { Combobox, countBy, FoldAllButton, Highlight, useFolded, type ListHandle } from "../ui/index.ts";
import { cn } from "../ui/tokens.ts";
import { chainSteps, fmtInt, ladderTracks, type Chains, type Entry, type Facet, type MissionView, type Rung } from "./model.ts";
import type { MissionsState } from "./state.ts";
import { EntryLine } from "./ViewParts.tsx";

export function LadderView({ entries, rows, st, set, chains, givers, q, onOpen, listRef, height, empty }: {
  /** filtered, sorted entries (variant sets folded when on) */
  entries: Entry[];
  /** filtered contracts (for the giver picker) */
  rows: MissionView[];
  st: MissionsState;
  set: (p: Partial<MissionsState>) => void;
  chains: Chains;
  givers: Facet[];
  q: string;
  onOpen: (id: string) => void;
  listRef: RefObject<ListHandle | null>;
  height: string;
  empty: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const focusables = () => [...(box.current?.querySelectorAll<HTMLElement>("button") ?? [])];
  useImperativeHandle(listRef, () => ({
    focusIndex: (i) => focusables()[i]?.focus(),
    focusKey: () => focusables()[0]?.focus(),
    scrollToIndex: () => {},
    scrollToKey: () => false,
  }), []);
  const fold = useFolded("lab:missions:fold:ladder");
  const picked = !!(st.giver || st.faction);
  const ladder = useMemo(() => (picked ? ladderTracks(entries) : { open: [], tracks: [] }), [entries, picked]);
  const foldIds = [...(ladder.open.length ? ["open"] : []), ...ladder.tracks.flatMap((t) => t.rungs.map((r) => `${t.id}:${r.id}`))];
  const nRungs = ladder.tracks.reduce((a, t) => a + t.rungs.length, 0);
  const steps = useMemo(() => (picked ? chainSteps(entries, chains) : []), [entries, chains, picked]);
  const byGiver = useMemo(() => (picked ? null : countBy(rows, (v) => v.giver)), [rows, picked]);
  const rungsOf = useMemo(() => {
    if (picked) return null;
    const m = new Map<string, Set<string>>();
    for (const v of rows) if (v.giver && v.standing) { const s = m.get(v.giver) ?? new Set(); s.add(v.standing); m.set(v.giver, s); }
    return m;
  }, [rows, picked]);
  const keyNav = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const list = focusables();
    const at = list.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    const to = list[at + (e.key === "ArrowDown" ? 1 : -1)];
    if (to) { e.preventDefault(); to.focus(); to.scrollIntoView({ block: "nearest" }); }
  };

  const giverOpts = [{ value: "", label: "Pick a giver" }, ...givers.map((g) => ({ value: g.value, label: g.n ? `${g.label} (${g.n})` : g.label }))];

  return (
    <div ref={box} onKeyDown={keyNav} style={{ height }} className="min-w-0 overflow-y-auto overscroll-contain rounded-lg border border-line bg-void/40" id="mi-list">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-line bg-card/95 px-3 py-2 backdrop-blur">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-fg/90"><Waypoints aria-hidden className="h-3.5 w-3.5 text-accent-300" />Ladder for</span>
        <Combobox aria-label="Giver for the ladder" size="sm" className="w-80 max-w-full" value={st.giver} onValueChange={(v) => set({ giver: v })} options={giverOpts} />
        {st.faction && <span className="text-xs text-muted">faction filter on (More filters)</span>}
        {picked && foldIds.length > 0 && (
          <span className="ml-auto flex items-center gap-2 text-xs text-muted">
            <span>{nRungs} rank{nRungs === 1 ? "" : "s"}{ladder.tracks.length > 1 ? ` on ${ladder.tracks.length} scales` : ""} · {steps.length} chain{steps.length === 1 ? "" : "s"}</span>
            <FoldAllButton ids={foldIds} fold={fold} />
          </span>
        )}
      </div>

      {!picked ? (
        <div className="p-3">
          <p className="m-0 mb-3 text-sm text-fg/85">Pick a giver to see its contracts by the standing they need, and the chains that lead from one to the next.</p>
          {byGiver && byGiver.size ? (
            <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-2 p-0">
              {[...byGiver].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([g, n]) => (
                <li key={g}>
                  <button type="button" onClick={() => set({ giver: g })}
                    className="flex w-full min-w-0 items-center gap-2 rounded-lg border border-line bg-card px-3 py-2 text-left transition-colors hover:border-accent/60 hover:bg-elevated/40 pointer-coarse:min-h-11">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold text-fg"><Highlight text={g} q={q} /></span>
                      <span className="block text-[11px] text-muted">{fmtInt(n)} contracts · {rungsOf?.get(g)?.size ?? 0} standing{(rungsOf?.get(g)?.size ?? 0) === 1 ? "" : "s"}</span>
                    </span>
                    <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted" />
                  </button>
                </li>
              ))}
            </ul>
          ) : empty}
        </div>
      ) : !entries.length ? <div className="p-3">{empty}</div> : (
        <div className="flex flex-col gap-1 p-3">
          {ladder.open.length > 0 && (
            <ol className="m-0 flex list-none flex-col p-0">
              <RungBlock id="open" mark="0" name="No standing needed" rep={null} entries={ladder.open} last={!ladder.tracks.length}
                folded={fold.isFolded("open")} onToggle={() => fold.toggle("open")} q={q} sel={st.m} onOpen={onOpen} showGiver={!st.giver} open />
            </ol>
          )}
          {ladder.tracks.map((t, ti) => (
            <section key={t.id} aria-label={`Standing: ${t.label}`} className="min-w-0">
              {(ladder.tracks.length > 1 || ladder.open.length > 0) && (
                <h3 className={cn("m-0 mb-1 flex flex-wrap items-baseline gap-x-2 pl-9 text-xs font-semibold tracking-wide text-accent-300 uppercase", (ti > 0 || ladder.open.length > 0) && "mt-1")}>
                  {t.label}<span className="font-mono text-[11px] font-normal tracking-normal text-muted normal-case">{t.rungs.length} rank{t.rungs.length === 1 ? "" : "s"} · {fmtInt(t.contracts)} contracts</span>
                </h3>
              )}
              <ol className="m-0 flex list-none flex-col p-0">
                {t.rungs.map((r, k) => (
                  <RungBlock key={r.id} id={`${t.id}:${r.id}`} mark={String(k + 1)} name={r.name ?? ""} rep={r.rep} entries={r.entries} contracts={r.contracts}
                    last={k === t.rungs.length - 1} folded={fold.isFolded(`${t.id}:${r.id}`)} onToggle={() => fold.toggle(`${t.id}:${r.id}`)}
                    q={q} sel={st.m} onOpen={onOpen} showGiver={!st.giver} />
                ))}
              </ol>
            </section>
          ))}

          {steps.length > 0 && (
            <section className="mt-2 border-t border-line pt-3" aria-label="Chains">
              <h3 className="m-0 mb-1 text-sm font-semibold text-fg">Chains</h3>
              <p className="m-0 mb-2 text-xs text-muted">Contracts that need another one first (completion tags, broker chains), in steps: each step needs a contract of an earlier one.</p>
              <div className="flex flex-col gap-2">
                {steps.map((c) => (
                  <div key={c.id} className="rounded-lg border border-line-soft bg-card/60 p-2.5">
                    <p className="m-0 mb-2 flex flex-wrap items-baseline gap-2 text-[13px] font-semibold text-fg">
                      {c.label}<span className="font-mono text-[11px] font-normal text-muted">{c.steps.length === 1 ? `step ${c.steps[0].n}` : `steps ${c.steps.map((x) => x.n).join(", ")}`} · {fmtInt(c.contracts)} contracts here</span>
                    </p>
                    <ol className="m-0 flex list-none flex-col gap-1.5 p-0 lg:flex-row lg:items-stretch lg:overflow-x-auto">
                      {c.steps.map(({ n, entries: es }, k) => (
                        <li key={n} className="flex min-w-0 items-stretch gap-1.5 lg:min-w-[15rem] lg:max-w-[22rem] lg:flex-1">
                          {k > 0 && <ArrowRight aria-hidden className="mt-2 hidden h-3.5 w-3.5 shrink-0 text-muted lg:block" />}
                          <div className="min-w-0 flex-1 rounded-md border border-line-soft bg-void/40 p-1">
                            <p className="m-0 px-1.5 pb-0.5 font-mono text-[10.5px] font-semibold tracking-wide text-muted uppercase">Step {n}</p>
                            {es.slice(0, 6).map((e) => <EntryLine key={e.key} e={e} q={q} sel={st.m} onOpen={onOpen} compact />)}
                            {es.length > 6 && <p className="m-0 px-1.5 text-[11px] text-muted">+{es.length - 6} more in this step</p>}
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

/** one rank of the ladder: a numbered marker on the rail, the standing's name and reputation, its contracts */
function RungBlock({ id, mark, name, rep, entries, contracts, last, folded, onToggle, q, sel, onOpen, showGiver, open }: {
  id: string;
  mark: string;
  name: string;
  rep: number | null;
  entries: Entry[];
  contracts?: Rung["contracts"];
  last: boolean;
  folded: boolean;
  onToggle: () => void;
  q: string;
  sel: string;
  onOpen: (id: string) => void;
  showGiver: boolean;
  /** the "no standing needed" rank */
  open?: boolean;
}) {
  const n = contracts ?? entries.reduce((a, e) => a + e.vars.length, 0);
  return (
    <li className="relative grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-2" data-rung={id}>
      <span aria-hidden className="relative flex justify-center">
        {!last && <span className="absolute top-7 bottom-0 w-px bg-line" />}
        <span className={cn("relative z-[1] mt-1 flex h-6 w-6 items-center justify-center rounded-full border font-mono text-[11px] font-semibold",
          open ? "border-nominal/60 bg-nominal/10 text-nominal-ink" : "border-accent/60 bg-primary/20 text-fg")}>{mark}</span>
      </span>
      <section className="min-w-0 pb-3" aria-label={name}>
        <h4 className="m-0">
          <button type="button" aria-expanded={!folded} onClick={onToggle}
            className="flex min-h-8 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left hover:bg-elevated/50 pointer-coarse:min-h-11">
            <ChevronRight aria-hidden className={cn("h-3.5 w-3.5 shrink-0 text-muted transition-transform motion-reduce:transition-none", !folded && "rotate-90")} />
            <span className="min-w-0 truncate text-sm font-semibold text-fg">{name}</span>
            {rep !== null && <span className="shrink-0 rounded-full border border-line px-2 font-mono text-[11px] text-fg/80">{fmtInt(rep)} rep</span>}
            <span className="ml-auto shrink-0 font-mono text-xs text-muted">{fmtInt(entries.length)}{n !== entries.length && <span className="max-sm:hidden"> · {fmtInt(n)} with variants</span>}</span>
          </button>
        </h4>
        {!folded && (
          <div className="mt-0.5 flex flex-col">
            {entries.map((e) => <EntryLine key={e.key} e={e} q={q} sel={sel} onOpen={onOpen} showGiver={showGiver} />)}
          </div>
        )}
      </section>
    </li>
  );
}
