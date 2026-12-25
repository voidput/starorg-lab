// Parts the three Missions views share: the group-head stat, a contract card (Cards view), a compact contract line
// (Ladder view). The list height comes from src/ui/useFillHeight.ts.
import { Boxes, Layers, Package } from "lucide-react";
import type { KeyboardEvent } from "react";
import { Highlight, type ListGroup } from "../ui/index.ts";
import { VersionTag } from "../contracts/Versions.tsx";
import { cn } from "../ui/tokens.ts";
import { AwardDot, awardHint } from "./AwardBadge.tsx";
import { AWARD_LABEL, entryBest, entryHas, entryPay, entrySys, fmtInt, fmtShort, type Entry, type GroupStat, type MissionView } from "./model.ts";

/** reputation as the row pays it: the guild's amount (marked G) and the company's, each on its own; "≠" between them
 *  when the two differ, "·" when they match. One amount alone when only one side is paid. */
export function RepSplit({ v, long }: { v: MissionView; long?: boolean }) {
  const f = long ? fmtInt : fmtShort;
  const g = v.guildRep !== null && (
    <><span className="mr-0.5 rounded-xs border border-current px-0.5 font-sans text-[9px] font-semibold leading-none" aria-hidden>G</span><span className="sr-only">guild </span>+{f(v.guildRep)}</>
  );
  if (v.guildRep === null) return <>+{f(v.rep)}</>;
  if (v.ownRep === null) return <>{g}</>;
  return (
    <>
      {g}
      {v.repDiffers ? <span className="mx-0.5 font-sans text-warning-ink" aria-hidden>≠</span> : <span className="mx-0.5 font-sans text-muted" aria-hidden>·</span>}
      <span className="sr-only">{v.repDiffers ? ", differs from company " : ", company "}</span>+{f(v.ownRep)}
    </>
  );
}


/** "12 with blueprints · 8k–25k aUEC" on a group head (contracts counted with their variants) */
export function GroupStatText({ g }: { g: ListGroup<Entry, GroupStat> }) {
  const s = g.stat;
  if (!s) return null;
  return (
    <span className="flex items-center gap-3 text-[11px]">
      {s.contracts !== g.count && <span className="max-md:hidden" title="Contracts, variants counted">{fmtInt(s.contracts)} contracts</span>}
      {s.bp > 0 && <span className="inline-flex items-center gap-1"><Boxes aria-hidden className="h-3 w-3" />{fmtInt(s.bp)}<span className="max-sm:hidden"> with blueprints</span></span>}
      {s.pay && <span className="font-mono max-sm:hidden" title="Stated payouts in this group">{s.pay[0] === s.pay[1] ? fmtShort(s.pay[0]) : `${fmtShort(s.pay[0])}–${fmtShort(s.pay[1])}`} aUEC</span>}
    </span>
  );
}

/** the reward line of a card or ladder line: payout or "calculated", reputation, blueprints with the surest award, items */
export function RewardLine({ e, className }: { e: Entry; className?: string }) {
  const v = e.v;
  const pay = entryPay(e);
  const best = entryBest(e);
  const bps = Math.max(...e.vars.map((x) => x.bps));
  const calc = e.vars.some((x) => x.calc);
  return (
    <span className={cn("flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-xs", className)}>
      <span className="font-mono tabular-nums text-fg/90">
        {pay ? <>{pay[0] === pay[1] ? fmtInt(pay[0]) : `${fmtShort(pay[0])}–${fmtShort(pay[1])}`} <span className="font-sans text-muted">{v.cur || "aUEC"}</span></>
          : calc ? <span className="font-sans text-muted" title="The game works the payout out at run time: the files carry no number">payout calculated</span> : <span className="font-sans text-muted">no payout stated</span>}
      </span>
      {(v.rep > 0 || v.crep) && <span className={cn("font-mono tabular-nums", v.rep ? "text-nominal-ink" : "text-muted")} title={v.repTitle}>{v.rep ? <><RepSplit v={v} long /> rep</> : "rep calculated"}</span>}
      {bps > 0 && best && (
        <span className="inline-flex items-center gap-1" title={awardHint(best)}>
          <AwardDot cls={best} /><span className="text-fg/90">{bps} blueprint{bps === 1 ? "" : "s"}</span><span className="text-muted max-sm:hidden">· {AWARD_LABEL[best]}</span>
        </span>
      )}
      {v.items > 0 && <span className="inline-flex items-center gap-1 text-muted"><Package aria-hidden className="h-3 w-3" />{v.items} item{v.items === 1 ? "" : "s"}</span>}
    </span>
  );
}

/** card height (px), fixed for the windowed list */
export const CARD_H = 156;

/** one contract (or variant set) as a card: title, giver, systems, law, standing, rewards */
export function ContractCard({ e, q, selected, tabIndex, onOpen, onKeyDown, via }: {
  e: Entry;
  /** what the search matched besides title and giver */
  via?: string | null;
  q: string;
  selected: boolean;
  tabIndex: number;
  onOpen: () => void;
  onKeyDown?: (ev: KeyboardEvent<HTMLButtonElement>) => void;
}) {
  const v = e.v;
  const sys = entrySys(e);
  return (
    <button type="button" tabIndex={tabIndex} onClick={onOpen} onKeyDown={onKeyDown} aria-current={selected || undefined}
      aria-label={`${v.title}${v.giver ? `, ${v.giver}` : ""}${e.vars.length > 1 ? `, ${e.vars.length} variants` : ""}`}
      style={{ height: CARD_H - 10 }}
      className={cn(
        "group flex w-full min-w-0 flex-col gap-1.5 overflow-hidden rounded-lg border bg-card p-3 text-left transition-colors outline-offset-2",
        selected ? "border-accent shadow-glow-sm" : "border-line hover:border-accent/50 hover:bg-elevated/40",
      )}>
      <span className="flex min-w-0 items-center gap-1.5 text-[11px]">
        <span className="min-w-0 truncate font-medium tracking-wide text-muted uppercase">{v.type ?? "no type stated"}</span>
        {v.law !== null && <span className={cn("inline-flex shrink-0 items-center gap-1", v.law ? "text-critical-ink" : "text-nominal-ink")}><span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", v.law ? "bg-critical" : "bg-nominal")} />{v.law ? "illegal" : "lawful"}</span>}
        <span className="ml-auto flex shrink-0 items-center gap-1">
          {v.ace && <span className="rounded border border-critical/60 px-1 text-[10px] font-semibold text-critical-ink" title="An ace pilot flies in a hostile group this contract spawns">ace</span>}
          <VersionTag ver={v.ver} />
          {v.added?.version && <span className="rounded border border-line px-1 font-mono text-[10px] text-fg/80">added {v.added.version}</span>}
          {sys.map((s) => <span key={s} className="rounded border border-info/40 px-1 text-[10px] font-semibold text-info-ink">{s}</span>)}
          {e.vars.length > 1 && <span className="inline-flex items-center gap-0.5 rounded-full border border-line px-1.5 font-mono text-[10px] text-muted" title={`${e.vars.length} variants: they differ only by system, place or payout`}><Layers aria-hidden className="h-2.5 w-2.5" />{e.vars.length}</span>}
        </span>
      </span>
      <span className={cn("line-clamp-2 min-h-[2.5rem] text-sm leading-5 font-semibold text-fg group-hover:text-accent-300", v.untitled && "font-medium italic text-fg/80")}>
        <Highlight text={v.title} q={q} />
      </span>
      <span className="flex min-w-0 items-center gap-1.5 text-xs text-fg/75">
        <span className="min-w-0 truncate">{v.giver ? <Highlight text={v.giver} q={q} /> : <span className="text-muted">no giver stated</span>}</span>
        <span className="shrink-0 text-muted">·</span>
        {via ? <span className="min-w-0 truncate text-muted">via <Highlight text={via} q={q} /></span>
          : <span className={cn("shrink-0", v.standing ? "text-fg/75" : "text-muted")} title={v.minRep != null ? `${fmtInt(v.minRep)} reputation` : undefined}>{v.standing ? `needs ${v.standing}` : "no standing needed"}</span>}
      </span>
      <RewardLine e={e} className="mt-auto border-t border-line-soft pt-1.5" />
    </button>
  );
}

/** one compact line for a contract (ladder rungs, chain steps) */
export function EntryLine({ e, q, sel, onOpen, showGiver, compact }: { e: Entry; q: string; sel: string; onOpen: (id: string) => void; showGiver?: boolean; /** title only (chain steps) */ compact?: boolean }) {
  const v = e.v;
  const on = entryHas(e, sel);
  return (
    <button type="button" onClick={() => onOpen(on ? sel : v.id)} aria-current={on || undefined}
      title={compact ? [v.title, v.giver, entrySys(e).join(", ")].filter(Boolean).join(" · ") : undefined}
      className={cn("flex w-full min-w-0 flex-col gap-0.5 rounded-md border px-2.5 py-1.5 text-left transition-colors pointer-coarse:min-h-11", !compact && "sm:flex-row sm:items-center sm:gap-3",
        on ? "border-accent bg-primary/15" : "border-transparent hover:border-line hover:bg-elevated/40")}>
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <span className={cn("min-w-0 truncate text-[13px] text-fg", v.untitled && "italic text-fg/80")}><Highlight text={v.title} q={q} /></span>
        {e.vars.length > 1 && <span className="shrink-0 rounded-full border border-line px-1.5 font-mono text-[10px] text-muted" title="variants: they differ only by system, place or payout">×{e.vars.length}</span>}
        {showGiver && v.giver && <span className="min-w-0 shrink truncate text-xs text-muted">{v.giver}</span>}
      </span>
      {!compact && (
        <span className="flex shrink-0 items-center gap-3 text-xs text-muted">
          <span className="max-sm:hidden">{entrySys(e).join(", ") || "no place"}</span>
          <RewardLine e={e} className="flex-nowrap" />
        </span>
      )}
    </button>
  );
}
