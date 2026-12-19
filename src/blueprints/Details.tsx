// Blueprints page, one blueprint: its facts, "How to get it" (the contracts that can award it, surest first, the best
// bet on top: title linked into the Missions page, award badge, odds and pool size, giver, star system, standing
// needed and factions from the missions file, the other blueprints the contract awards), the recipe and craft time,
// other sources of the crafted item, record names. Shown in the DetailPanel (Table, Collection) and in the Plan's
// right pane.
import { ExternalLink } from "lucide-react";
import { useState, type CSSProperties, type ReactNode } from "react";
import { altSources, missionsHref, oddsText, systemsOf, type BlueprintIndex } from "../contracts/data.ts";
import type { ContractExtra } from "../contracts/extras.ts";
import { Button } from "../ui/Button.tsx";
import { Note } from "../ui/Card.tsx";
import { Highlight } from "../ui/Highlight.tsx";
import { OwnMark } from "../ui/Progress.tsx";
import { Dash, Table, TableCaption, TD, TH, TR } from "../ui/Table.tsx";
import { Tag } from "../ui/Tag.tsx";
import { cn } from "../ui/tokens.ts";
import { AwardBadge, ContractName, n, PaneHeading, TONE_VAR } from "./bits.tsx";
import {
  alsoAwards, amountText, contractGiver, contractsOf, contractTitle, perRunText, sizeGradeLabel, whereInfo, whereOf, type BlueprintView, type ContractLine,
} from "./model.ts";

/** contracts shown before "Show all" */
const FIRST = 6;
/** "Also awards" chips shown before "+N more" */
const SIBS = 6;

export interface DetailProps {
  ix: BlueprintIndex;
  views: readonly BlueprintView[];
  v: BlueprintView;
  owned: ReadonlySet<string>;
  channel: string;
  /** missions-file extras per contract id; null while loading or when it failed */
  extras: ReadonlyMap<string, ContractExtra> | null;
  q: string;
  /** show another blueprint (Also awards) */
  onJump: (id: string) => void;
  /** a section after How to get it (the Plan's "Rest of <type>") */
  afterHow?: ReactNode;
}

/** the facts strip under a blueprint's name: category, type, size / grade, maker, craft time */
export function Facts({ v, q }: { v: BlueprintView; q: string }) {
  const items: [string, ReactNode][] = [
    ["Category", v.kindLabel],
    ["Type", v.type ? <Highlight text={v.type} q={q} /> : <Dash />],
    ["Size", sizeGradeLabel(v) || <Dash />],
    ["Maker", v.maker ? <><Highlight text={v.maker} q={q} /> <span className="font-mono text-[11px] text-muted">{v.makerCode}</span></> : <Dash />],
    ["Craft time", v.craft ? <span className="font-mono tabular-nums">{v.craft}</span> : <Dash />],
  ];
  return (
    <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-line-soft bg-void/30 px-3 py-2.5 text-xs sm:grid-cols-3">
      {items.map(([k, val]) => (
        <div key={k} className="min-w-0">
          <dt className="text-[11px] text-muted">{k}</dt>
          <dd className="m-0 truncate text-fg/90">{val}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Details({ ix, views, v, owned, channel, extras, q, onJump, afterHow }: DetailProps) {
  const d = ix.d;
  const r = d.rows[v.i];
  const [all, setAll] = useState(false);
  const [sibOpen, setSibOpen] = useState<Set<number>>(() => new Set());
  if (!r) return null;
  const lines = contractsOf(ix, v.i);
  const live = lines.filter((l) => !l.dev), dev = lines.filter((l) => l.dev);
  const shown = all ? lines : lines.slice(0, FIRST);
  const recipe = Array.isArray(r.r) ? r.r : [];
  const slots = new Set(recipe.map((x) => x[0])).size;
  const alt = altSources(r.alt);
  // contracts whose titles read the same carry their record name
  const titles = new Map<string, number>();
  for (const l of lines) if (l.mission.t) titles.set(l.mission.t, (titles.get(l.mission.t) ?? 0) + 1);

  const card = (l: ContractLine, i: number) => {
    const w = whereInfo(whereOf(l.award));
    const best = i === 0 && !l.dev;
    const x = extras?.get(l.mission.id);
    const giver = contractGiver(d, l.mission);
    const sys = systemsOf(l.mission.sy);
    const perRun = l.award.cls === "sure" || l.award.cls === "other" ? null : perRunText(l.award);
    const sibs = alsoAwards(ix, views, l.mi, v.i);
    const open = sibOpen.has(l.mi) || sibs.length <= SIBS + 1;
    const facts: [string, ReactNode][] = [
      ["Giver", giver ? <Highlight text={giver} q={q} /> : <span className="text-muted">not stated</span>],
      ["System", sys.length ? <Highlight text={sys.join(", ")} q={q} /> : <span className="text-muted">not stated</span>],
    ];
    if (x) {
      facts.push(["Standing", x.standing ?? <span className="text-muted">none stated</span>]);
      if (x.factions.length) facts.push(["Faction", <Highlight text={x.factions.join(", ")} q={q} />]);
      if (x.type) facts.push(["Type", x.type]);
    }
    return (
      <li key={l.mi} style={{ "--c": TONE_VAR[w.tone] } as CSSProperties}
        className={cn("relative grid min-w-0 gap-1.5 rounded-[10px] border py-3 pr-3 pl-12",
          best ? "border-[color-mix(in_srgb,var(--c)_50%,transparent)] bg-[color-mix(in_srgb,var(--c)_7%,var(--color-card))]" : "border-line-soft bg-void/30",
          l.dev && "border-dashed")}>
        <span aria-hidden className={cn("absolute top-3 left-3 grid place-items-center rounded-full font-mono font-bold",
          best ? "h-7 w-7 bg-(--c) text-[13px] text-void" : "h-6 w-6 border-[1.5px] border-(--c) text-[11px] text-(--c)")}>{i + 1}</span>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {best && <span className="font-orbitron text-[10px] font-bold uppercase tracking-[0.12em] text-(--c)">Best bet</span>}
          <AwardBadge award={l.award} />
          {l.award.cls === "chance" && <span className="font-mono text-[11px] tabular-nums text-fg/80" title="Chance the pool is awarded x this blueprint's share of the pool, as the files state them">{oddsText(l.award)}</span>}
          {perRun && <span className="font-mono text-[11px] tabular-nums text-muted" title="Per completion, assuming one draw per award (the files do not state it)">≈{perRun} per run</span>}
          {l.award.cls === "chance" && l.award.size > 1 && <span className="font-mono text-[11px] text-muted">pool of {l.award.size}</span>}
          {l.pools > 1 && <span className="font-mono text-[11px] text-muted" title="Pools of this contract that hold it; the surest is shown">+{l.pools - 1} pool{l.pools > 2 ? "s" : ""}</span>}
          {l.dev && <Tag tone="warning" dashed title="notForRelease or workInProgress in the files: developer or test content">unreleased</Tag>}
          {l.mission.il === 1 && <Tag tone="critical">illegal</Tag>}
        </div>
        <a href={missionsHref({ m: l.mission.id, dev: l.dev ? "1" : undefined, channel })}
          className={cn("group/ct inline-flex w-fit max-w-full items-start gap-1 font-semibold leading-snug text-fg hover:text-accent-300 [overflow-wrap:anywhere]", best ? "text-[15px]" : "text-sm")}
          title={`Open ${contractTitle(l.mission, ix.d)} on the Missions page`}>
          <ContractName m={l.mission} d={ix.d} q={q} />
          <ExternalLink aria-hidden className="mt-1 h-3 w-3 shrink-0 text-muted group-hover/ct:text-accent-300" />
        </a>
        {!l.mission.t && <span className="text-[11px] text-muted">The game builds this title at run time; the name is the record name split into words (<span className="font-mono">{l.mission.k}</span>).</span>}
        {l.mission.t && (titles.get(l.mission.t) ?? 0) > 1 && <span className="-mt-1 truncate font-mono text-[10.5px] text-muted/80" title={l.mission.k}>{l.mission.k}</span>}
        <dl className="m-0 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted">
          {facts.map(([k, val]) => <div key={k} className="flex min-w-0 gap-1"><dt>{k}</dt><dd className="m-0 min-w-0 text-fg/90">{val}</dd></div>)}
        </dl>
        {sibs.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 text-xs">
            <span className="mr-0.5 text-muted">Also awards</span>
            {(open ? sibs : sibs.slice(0, SIBS)).map((s) => {
              const own = owned.has(s.v.id);
              return (
                <button key={s.v.id} type="button" onClick={() => onJump(s.v.id)}
                  title={`${s.v.name}: ${whereInfo(whereOf(s.award)).label}${own ? ", owned" : ""}`}
                  className="inline-flex h-6 max-w-full items-center gap-1 rounded-md border border-line bg-elevated/50 px-1.5 text-fg/90 hover:border-accent hover:text-accent-300 pointer-coarse:h-9">
                  {own && <OwnMark state="owned" className="[&_svg]:h-3 [&_svg]:w-3" />}
                  <span className="truncate">{s.v.name}</span>
                </button>
              );
            })}
            {!open && (
              <button type="button" className="rounded-sm px-1 text-accent-300 hover:underline pointer-coarse:min-h-9"
                onClick={() => setSibOpen((s0) => new Set(s0).add(l.mi))}>+{sibs.length - SIBS} more</button>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-5 text-sm">
      <section aria-labelledby={`how-${v.id}`} className="flex flex-col gap-2">
        <PaneHeading id={`how-${v.id}`} extra={lines.length ? `${n(live.length)} contract${live.length === 1 ? "" : "s"}${dev.length ? ` + ${n(dev.length)} unreleased` : ""}` : undefined}>How to get it</PaneHeading>
        {!live.length && (
          <div className="rounded-lg border border-dashed border-line px-3.5 py-3 text-xs text-muted">
            <span className="mb-0.5 block text-sm font-semibold text-fg">No released contract awards this blueprint</span>
            No contract in the files names a reward pool with it{dev.length ? " (only unreleased ones, listed below)" : ""}. Starter sets, shops and events are not in the published data.
          </div>
        )}
        {lines.length > 0 && <ol className="m-0 grid list-none gap-2 p-0">{shown.map(card)}</ol>}
        <div className="flex flex-wrap items-center gap-2">
          {!all && lines.length > FIRST && <Button size="xs" onClick={() => setAll(true)}>Show all {n(lines.length)} contracts</Button>}
          {lines.length > 0 && (
            <a className="inline-flex items-center gap-1 text-xs text-accent-300 hover:underline pointer-coarse:min-h-11"
              href={missionsHref({ bp: v.id, dev: dev.length ? "1" : undefined, channel })}>
              All of them on the Missions page <ExternalLink aria-hidden className="h-3 w-3" />
            </a>
          )}
        </div>
      </section>

      {afterHow}

      <section aria-labelledby={`rec-${v.id}`} className="flex flex-col gap-2">
        <PaneHeading id={`rec-${v.id}`} extra={v.craft ? <span className="font-mono tabular-nums text-fg/85" title="Craft time">{v.craft}</span> : undefined}>Recipe</PaneHeading>
        {recipe.length ? (
          <div className="overflow-x-auto rounded-lg border border-line-soft">
            <Table className="w-full">
              <TableCaption>Recipe of {r.n}: slot, material, amount, minimum quality</TableCaption>
              <thead><TR><TH className="text-left">Slot</TH><TH className="text-left">Material</TH><TH>Amount</TH><TH title="Minimum quality the slot accepts">Min Q</TH></TR></thead>
              <tbody>
                {recipe.map(([slot, mat, qty, minQ], i) => {
                  const m = d.mats[mat];
                  return (
                    <TR key={i}>
                      <TD className="whitespace-normal px-2 text-left font-sans text-muted">{d.slots[slot] ?? <Dash />}</TD>
                      <TD className="whitespace-normal px-2 text-left font-sans">{m?.[0] ? <Highlight text={m[0]} q={q} /> : <Dash />}</TD>
                      <TD className="px-2">{m?.[1] === 1 ? `x${amountText(qty)}` : `${amountText(qty)} SCU`}</TD>
                      <TD className="px-2">{minQ > 0 ? amountText(minQ) : <Dash />}</TD>
                    </TR>
                  );
                })}
              </tbody>
            </Table>
          </div>
        ) : <p className="m-0 text-xs text-muted">The files give no recipe for this blueprint.</p>}
        {r.pick && <Note>Choose <b>{r.pick} of {slots}</b> slots: the files ask for only {r.pick} of them.</Note>}
        {r.rx && <Note>The recipe tree is not the usual shape: rows sharing a slot are alternatives, not all needed.</Note>}
        {r.ct == null && <Note>The files state no craft time.</Note>}
      </section>

      <section aria-labelledby={`alt-${v.id}`} className="flex flex-col gap-2">
        <PaneHeading id={`alt-${v.id}`}>Other sources of the item</PaneHeading>
        {!d.counts.obtain ? <p className="m-0 text-xs text-muted">Not read for this build (the item-obtain dump was missing).</p>
          : alt.length ? <div className="flex flex-wrap gap-1">{alt.map((a) => <Tag key={a} tone="violet">{a}</Tag>)}</div>
            : <p className="m-0 text-xs text-muted">None in the published data.</p>}
      </section>

      <section aria-labelledby={`ids-${v.id}`} className="flex flex-col gap-2">
        <PaneHeading id={`ids-${v.id}`}>Records</PaneHeading>
        <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
          <dt className="text-muted">Record</dt><dd className="m-0 font-mono [overflow-wrap:anywhere]"><Highlight text={r.k} q={q} /></dd>
          <dt className="text-muted">Id</dt><dd className="m-0 font-mono [overflow-wrap:anywhere]">{r.id}</dd>
        </dl>
        {v.noName && <Note>The blueprint states no display name: the name shown is the crafted item's or the record's.</Note>}
      </section>
    </div>
  );
}
