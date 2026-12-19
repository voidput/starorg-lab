// Blueprints page, Collection view (after StarOrg Codex): the progress (owned of total, a bar per category: a click
// shows only that category, again shows all), then the blueprints as tiles in collapsible groups (the Group by
// choice; by category when it is None), each tile with its owned tick or empty ring, spec and best source. A tile
// opens the detail panel. Tiles are laid out in lines and windowed (WindowedList), so 1,700 tiles stay fast.
// Keys: Up / Down move between lines and group heads, Left / Right between the tiles of a line.
import { useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type Ref, type RefObject } from "react";
import type { BlueprintIndex, BlueprintKind } from "../contracts/data.ts";
import { GroupHeader } from "../ui/Groups.tsx";
import { Highlight } from "../ui/Highlight.tsx";
import type { ListGroup } from "../ui/listing.ts";
import { pctOf } from "../ui/progress.ts";
import { OwnMark, ProgressBar } from "../ui/Progress.tsx";
import { cn } from "../ui/tokens.ts";
import type { ListHandle } from "../ui/useRowNav.ts";
import { WindowedList } from "../ui/WindowedList.tsx";
import { AwardBadge, ContractName, n } from "./bits.tsx";
import { specLine, type BlueprintView, type Progress } from "./model.ts";
import type { Stat } from "./TableView.tsx";

type Line =
  | { kind: "group"; key: string; group: ListGroup<BlueprintView, Stat>; folded: boolean }
  | { kind: "line"; key: string; rows: BlueprintView[] };

const TILE_MIN = 232, GAP = 8, TILE_H = 84, HEAD_H = 46;

export interface CollectionViewProps {
  ix: BlueprintIndex;
  groups: ListGroup<BlueprintView, Stat>[];
  prog: Progress;
  kinds: readonly BlueprintKind[];
  onKind: (k: BlueprintKind) => void;
  owned: ReadonlySet<string>;
  onOwn: (id: string, on: boolean) => void;
  via: Int32Array | null;
  q: string;
  folded: ReadonlySet<string>;
  onToggleGroup: (id: string) => void;
  selected: string;
  onOpen: (v: BlueprintView) => void;
  handleRef: Ref<ListHandle>;
  resetKey: string;
  /** shown when nothing is listed */
  empty: ReactNode;
  /** the tile list's height (CSS) */
  height: string;
  /** the tile list's wrapper (the page measures its top for `height`) */
  listTopRef: RefObject<HTMLDivElement | null>;
}

export function CollectionView({ ix, groups, prog, kinds, onKind, owned, onOwn, via, q, folded, onToggleGroup, selected, onOpen, handleRef, resetKey, empty, height, listTopRef }: CollectionViewProps) {
  const wrap = useRef<HTMLDivElement>(null);
  // tiles per line, from the list's width; `measured` once known (a reveal waits for it: lines change with it)
  const [cols, setCols] = useState(4);
  const [measured, setMeasured] = useState(false);
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const fit = () => { setCols(Math.max(1, Math.floor((el.clientWidth - 16 + GAP) / (TILE_MIN + GAP)))); setMeasured(true); };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const lines = useMemo(() => {
    const out: Line[] = [];
    for (const g of groups) {
      const f = folded.has(g.id);
      out.push({ kind: "group", key: `g:${g.id}`, group: g, folded: f });
      if (f) continue;
      for (let k = 0; k < g.rows.length; k += cols) out.push({ kind: "line", key: `l:${g.id}:${k / cols}`, rows: g.rows.slice(k, k + cols) });
    }
    return out;
  }, [groups, folded, cols]);

  // the page's handle speaks row ids; the list's keys are lines: map a row id to its line
  const inner = useRef<ListHandle>(null);
  const lineOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const x of lines) if (x.kind === "line") for (const v of x.rows) m.set(v.id, x.key);
    return m;
  }, [lines]);
  useImperativeHandle(handleRef, () => ({
    focusIndex: (i) => inner.current?.focusIndex(i),
    focusKey: (k) => inner.current?.focusKey(lineOf.get(k) ?? k),
    scrollToIndex: (i, how) => inner.current?.scrollToIndex(i, how),
    scrollToKey: (k, how) => (measured && !!inner.current && inner.current.scrollToKey(lineOf.get(k) ?? k, how)),
  }), [lineOf, measured]);

  // Left / Right between the tiles of a line (Up / Down belong to the list)
  const onTileKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const tiles = [...(e.currentTarget.closest("[data-line]")?.querySelectorAll<HTMLElement>("[data-tile]") ?? [])];
    const at = tiles.indexOf(e.currentTarget);
    const to = tiles[at + (e.key === "ArrowRight" ? 1 : -1)];
    if (to) { e.preventDefault(); to.focus(); }
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="card grid min-w-0 grid-cols-1 overflow-hidden bg-[linear-gradient(90deg,color-mix(in_srgb,var(--color-primary)_8%,var(--color-card)),var(--color-card)_45%)] md:grid-cols-[15rem_minmax(0,1fr)]">
        <div className="grid content-center gap-1.5 border-b border-line-soft px-4 py-3 max-sm:py-2 md:border-r md:border-b-0">
          <span className="font-orbitron text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">Collection</span>
          <span className="flex items-baseline gap-1.5">
            <b className="text-2xl leading-none font-bold tabular-nums">{n(prog.owned)}</b>
            <span className="text-sm text-muted">/ {n(prog.total)} owned</span>
            <span className="ml-auto font-mono text-xs font-semibold text-accent-300">{pctOf(prog.owned, prog.total)}%</span>
          </span>
          <ProgressBar value={prog.owned} total={prog.total} label="Owned" />
        </div>
        {/* a phone: one line of categories that scrolls sideways, so the tiles start higher up (each button is
            `relative`: its sr-only text would otherwise sit at the far end and widen the page) */}
        <div role="group" aria-label="Progress per category (a category filters the list)" className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-1 p-1.5 max-sm:no-scrollbar max-sm:flex max-sm:overflow-x-auto max-sm:overscroll-x-contain">
          {prog.kinds.map((k) => {
            const on = kinds.includes(k.kind);
            return (
              <button key={k.kind} type="button" aria-pressed={on} title={on ? "Show every category" : `Only ${k.label}`} onClick={() => onKind(k.kind)}
                className={cn("relative grid min-w-0 gap-1.5 rounded-md border px-2.5 py-1.5 text-left pointer-coarse:min-h-11 max-sm:w-36 max-sm:shrink-0",
                  on ? "border-accent/60 bg-primary/15" : "border-transparent hover:bg-elevated/60")}>
                <span className="flex items-baseline justify-between gap-1.5 text-xs font-semibold">
                  <span className={cn("truncate", on ? "text-accent-300" : "text-fg/90")}>{k.label}</span>
                  <span className="shrink-0 font-mono text-[11px] font-medium text-muted">{n(k.owned)}/{n(k.total)}</span>
                </span>
                <ProgressBar value={k.owned} total={k.total} />
                <span className="sr-only">{k.owned} of {k.total} owned</span>
              </button>
            );
          })}
        </div>
      </div>

      <div ref={(el) => { wrap.current = el; listTopRef.current = el; }} className="min-w-0">
        <WindowedList<Line> id="bp-results" label="Blueprints" items={lines} itemKey={(x) => x.key}
          itemHeight={(x) => (x.kind === "group" ? HEAD_H : TILE_H + GAP)} handleRef={inner} resetKey={`${resetKey}|${cols}`}
          className="rounded-lg border border-line bg-void/20 px-2" style={{ height: lines.length ? height : undefined }}
          empty={empty}
          renderItem={(x, s) => {
            if (x.kind === "group") {
              const g = x.group;
              return (
                <div className="flex h-full items-end border-b border-line-soft pb-1">
                  <GroupHeader label={<span className="text-sm font-bold">{g.label}</span>} count={g.count} folded={x.folded} onToggle={() => onToggleGroup(g.id)} tabIndex={s.tabIndex}
                    stat={<><span className="font-mono text-xs tabular-nums max-sm:hidden">{n(g.stat.n)} / {n(g.stat.of)} owned</span><ProgressBar value={g.stat.n} total={g.stat.of} barClassName="w-16 sm:w-40" /></>} />
                </div>
              );
            }
            return (
              <div data-line className="grid h-full pt-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, columnGap: GAP }}>
                {x.rows.map((v, k) => {
                  const o = owned.has(v.id);
                  const hit = via ? via[v.i] : -1;
                  const mi = hit >= 0 ? hit : v.bestMission;
                  const src = mi >= 0 ? (ix.live[v.i] ?? []).find((t) => t.mission === mi) : undefined;
                  const sel = v.id === selected;
                  return (
                    <div key={v.id} className="relative min-w-0" style={{ height: TILE_H }}>
                      <button type="button" data-tile tabIndex={k === 0 ? s.tabIndex : -1} aria-haspopup="dialog" onKeyDown={onTileKey} onClick={() => onOpen(v)}
                        aria-label={`${v.name}, ${o ? "owned" : "not owned"}`}
                        className={cn("flex h-full w-full min-w-0 flex-col justify-center gap-0.5 rounded-lg border py-2 pr-2.5 pl-9 text-left outline-offset-[-2px] transition-colors",
                          sel ? "border-accent bg-primary/12 shadow-glow-sm" : o ? "border-nominal/25 bg-card hover:border-accent/50" : "border-line-soft bg-card hover:border-accent/50 hover:bg-elevated/40")}>
                        <span className="truncate text-[13px] font-semibold"><Highlight text={v.name} q={q} /></span>
                        <span className="truncate text-[11.5px] text-muted"><Highlight text={specLine(v)} q={q} /></span>
                        <span className="mt-0.5 flex min-w-0 items-center gap-1.5">
                          <AwardBadge award={src?.award ?? null} />
                          {hit >= 0 && src
                            ? <span className="min-w-0 truncate text-[11px] text-muted">via <ContractName m={ix.d.missions[mi]} d={ix.d} q={q} /></span>
                            : v.contracts > 0 && <span className="shrink-0 font-mono text-[11px] text-muted">{n(v.contracts)} contract{v.contracts === 1 ? "" : "s"}</span>}
                        </span>
                      </button>
                      <span className="absolute top-2 left-1.5">
                        <OwnMark state={o ? "owned" : "missing"} onToggle={() => onOwn(v.id, !o)} hint={`Mark ${v.name} as ${o ? "not owned" : "owned"}`} tabIndex={-1} className="h-7 w-7" />
                      </span>
                    </div>
                  );
                })}
              </div>
            );
          }} />
      </div>
    </div>
  );
}
