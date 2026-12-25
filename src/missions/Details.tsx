// Detail body for one contract (inside the kit DetailPanel: side panel on wide screens, Sheet on narrow ones): the
// facts at a glance, description, its variants (same title, giver, type, standing and rewards in other systems / places), requirements
// and what it unlocks as contracts to open, rewards (payout or "calculated", reputation, items, blueprint pools with
// the Blueprints page's award tags, odds and pool size, each blueprint linking there), record names.
import { ArrowUpRight, ExternalLink } from "lucide-react";
import { useState, type ReactNode } from "react";
import { blueprintsHref, gapsOf, MISSION_CHANGES, oddsText, poolAwards, removedOf, versionsOf, type MissionIndex } from "../contracts/data.ts";
import { VersionHistory } from "../contracts/Versions.tsx";
import { Button, Highlight, SectionHeading, Tag } from "../ui/index.ts";
import { AwardBadge } from "./AwardBadge.tsx";
import {
  DIFFICULTY, diffRanges, factionName, fmtInt, fmtMoney, fmtNum, grantersOf, itemGroups, longSpan, rangeText, RQ_LABEL, scopeName, SOURCE_LABEL,
  standingLabel, timerText, varRange, viewOf, type MissionView,
} from "./model.ts";

const LINK = "text-accent-300 hover:underline";
const LIST_MAX = 8;

function Fact({ k, children, wide }: { k: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-2 min-w-0" : "min-w-0"}>
      <dt className="text-[11px] font-medium tracking-wide text-muted uppercase">{k}</dt>
      <dd className="m-0 mt-0.5 min-w-0 text-[13px] text-fg/90 tabular-nums [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
const Facts = ({ children }: { children: ReactNode }) => <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-2.5">{children}</dl>;
const Line = ({ k, children }: { k: string; children: ReactNode }) => (
  <div className="contents">
    <dt className="text-xs text-muted">{k}</dt>
    <dd className="m-0 min-w-0 text-xs text-fg/90 tabular-nums [overflow-wrap:anywhere]">{children}</dd>
  </div>
);
const Lines = ({ children }: { children: ReactNode }) => <dl className="m-0 grid grid-cols-[minmax(6.5rem,auto)_1fr] gap-x-3 gap-y-1">{children}</dl>;
const Muted = ({ children }: { children: ReactNode }) => <span className="text-muted">{children}</span>;
/** minutes: the files state no unit; the values fit minutes */
const Minutes = ({ n }: { n: number }) => <>{fmtNum(n)} <Muted>min (unit assumed)</Muted></>;
/** a timer with its variation ("5 ± 2 min"); 2 hours and up also in hours or days */
const Timer = ({ t }: { t: readonly [number, number] }) => {
  const span = longSpan(t[0]);
  return <>{timerText(t)} <Muted>min{span ? ` (${span})` : ""}</Muted></>;
};

/** a variant's own est. time and difficulty digits (where its set's differ) */
export function VariantNumbers({ v, className }: { v: MissionView; className?: string }) {
  return (
    <span className={`shrink-0 font-mono text-[11px] tabular-nums text-muted ${className ?? ""}`}
      title={[v.ttc != null ? `Est. time ${fmtNum(v.ttc)} min (unit assumed)` : "No est. time stated", v.df ? `Difficulty ${DIFFICULTY.map((n, k) => `${n} ${v.df![k] || "—"}`).join(", ")}` : "No difficulty stated"].join("\n")}>
      {v.ttc != null ? `${fmtNum(v.ttc)} min` : "– min"}{v.df ? ` · D ${v.df.map((x) => x || "–").join("/")}` : ""}
    </span>
  );
}

/** contract rows as buttons that open them; long lists fold after LIST_MAX. Lines that would read the same (same
 *  title and giver) carry their systems, else their record name. `extra` adds a note per row (e.g. the count it adds). */
function RowList({ ix, rows, onOpen, extra }: { ix: MissionIndex; rows: number[]; onOpen: (id: string) => void; extra?: (row: number) => ReactNode }) {
  const [all, setAll] = useState(false);
  const list = all ? rows : rows.slice(0, LIST_MAX);
  const seen = new Map<string, number>();
  for (const g of rows) { const v = viewOf(ix, g), k = `${v.title}|${v.giver ?? ""}`; seen.set(k, (seen.get(k) ?? 0) + 1); }
  return (
    <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0">
      {list.map((g) => {
        const v = viewOf(ix, g);
        const dup = (seen.get(`${v.title}|${v.giver ?? ""}`) ?? 0) > 1 && !v.untitled;
        return (
          <li key={g} className="flex min-w-0 items-baseline gap-2">
            <button type="button" onClick={() => onOpen(v.id)} className="group min-w-0 flex-1 truncate rounded-sm py-0.5 text-left text-xs text-fg/90 hover:text-accent-300 pointer-coarse:min-h-11" title={[v.untitled ? `${v.title} (name derived from the record)` : v.title, v.record].join("\n")}>
              {v.unreleased && <span className="text-warning-ink">unreleased · </span>}
              <span className={v.untitled ? "italic group-hover:underline" : "group-hover:underline"}>{v.title}</span>
              {v.giver && <span className="text-muted"> · {v.giver}</span>}
              {dup && <span className="text-[11px] text-muted"> · {v.sys.length ? v.sys.join(", ") : <span className="font-mono">{v.record}</span>}</span>}
            </button>
            {extra && <span className="shrink-0 font-mono text-xs tabular-nums text-muted">{extra(g)}</span>}
          </li>
        );
      })}
      {rows.length > LIST_MAX && (
        <li><Button size="xs" variant="ghost" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${rows.length}`}</Button></li>
      )}
    </ul>
  );
}

/** long descriptions fold to a few lines so the offer and rewards stay in reach */
function Description({ text }: { text: string }) {
  const [all, setAll] = useState(false);
  const long = text.length > 360 || text.split("\n").length > 6;
  return (
    <div className="min-w-0">
      <p className={`m-0 whitespace-pre-line text-[13px] leading-relaxed text-fg/80 ${long && !all ? "line-clamp-5" : ""}`}>{text}</p>
      {long && <Button size="xs" variant="ghost" className="mt-1 -ml-2" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show less" : "Show the whole description"}</Button>}
    </div>
  );
}

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="min-w-0 border-t border-line-soft pt-3">
      <SectionHeading as="h3" action={aside}>{title}</SectionHeading>
      {children}
    </section>
  );
}

/** the line under the detail's title (DetailPanel's title is the contract's title, wrapped: shown once) */
export function detailSubtitle(v: MissionView): string {
  return [v.giver, v.type].filter(Boolean).join(" · ") || (v.untitled ? "name derived from the record: the game builds the title at run time" : "");
}

export function Details({ ix, i, channel, onOpen, variants, hidden, onReveal, revealLabel = "Clear filters", q = "" }: {
  ix: MissionIndex;
  /** the search: blueprint and item names it matches are marked */
  q?: string;
  i: number;
  channel: string;
  onOpen: (id: string) => void;
  /** the other contracts of its variant set (same title, giver, type, standing, rewards and prerequisites), in list order */
  variants?: MissionView[];
  /** the filters hide it from the list */
  hidden?: boolean;
  onReveal?: () => void;
  /** the reveal button's words (what it clears) */
  revealLabel?: string;
}) {
  const d = ix.d, r = d.rows[i];
  if (!r) return null;
  const v = viewOf(ix, i);
  const desc = r.d !== undefined ? d.descs[r.d] : "";
  const pools = poolAwards(d, r);
  const items = itemGroups(r);
  const needs = ix.needs[i] ?? [];
  const unlocks = ix.unlocks[i] ?? [];
  const excluded = (r.ex ?? []).map((t) => grantersOf(d, t, i));
  const rq = r.rq ?? [];
  const df = r.df && r.df.some((x) => x > 0) ? r.df : null;
  const itemName = (it: number) => {
    const e = d.items[it];
    return e?.[1] ? <Highlight text={e[1]} q={q} /> : <><span className="font-mono">{e?.[0] ?? `item ${it}`}</span> <Tag dashed title="The files give no display name for this item: its class name is shown">class name</Tag></>;
  };
  const chain = (r.ch ?? []).filter((g) => d.rows[g]);
  const assoc = (r.as ?? []).filter((g) => d.rows[g]);
  const hasReq = rq.length > 0 || !!r.cs || r.buy !== undefined || needs.length > 0 || excluded.length > 0 || chain.length > 0;
  /** tag count a row adds per completion towards one `pre` entry (its giv counts for those tags, added up) */
  const adds = (tags: number[]) => (g: number) => (d.rows[g]?.giv ?? []).reduce((a, [t, c]) => a + (tags.includes(t) ? c : 0), 0);
  const others = (variants ?? []).filter((x) => x.id !== v.id);
  // a folded set: est. time and difficulty as their spread over the variants (each variant's own in the list below)
  const set = others.length ? [v, ...others] : null;
  const ttcR = set ? varRange(set, (x) => x.ttc) : null;
  const dfR = set ? diffRanges(set) : null;
  const ttcVaries = !!ttcR && (ttcR.lo !== ttcR.hi || ttcR.n < set!.length);
  const dfVaries = !!dfR && (dfR.some((x) => x && x.lo !== x.hi) || set!.some((x) => !x.df));
  // timers come from contract generators: broker entries state none
  const timers = r.rs !== undefined || r.cd !== undefined || r.lt !== undefined || r.ra !== undefined;
  const ra = r.ra ?? 0;
  const timerSig = (x: MissionView) => { const y = d.rows[x.i]; return JSON.stringify([y?.rs, y?.cd, y?.cdv, y?.ra, y?.ab, y?.lt]); };
  const timersVary = !!set && new Set(set.map(timerSig)).size > 1;
  const repLine = v.rep > 0 ? `+${fmtInt(v.rep)}` : v.crep ? "calculated" : null;

  return (
    <article className="flex min-w-0 flex-col gap-3.5" aria-label={`Contract: ${v.title}`}>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {v.law === 0 && <Tag tone="nominal">lawful</Tag>}
          {v.law === 1 && <Tag tone="critical">illegal</Tag>}
          {v.sys.map((s) => <Tag key={s} tone="info">{s}</Tag>)}
          {r.once && <Tag tone="violet" title="The files mark it as once only">once only</Tag>}
          {r.s === "b" && <Tag tone="warning" dashed title="Broker entry: an older mission record no contract points at">broker</Tag>}
          {v.unreleased && <Tag tone="warning" title="notForRelease / workInProgress: developer or test content">unreleased</Tag>}
          {v.untitled && <Tag dashed title={`The game builds this title at run time: the name shown is the record name ${v.record} split into words (Record, below, has it as the files write it)`}>name from record</Tag>}
        </div>
        {hidden && (
          <p className="m-0 flex flex-wrap items-center gap-2 rounded-md border border-warning/40 bg-warning/10 px-2 py-1 text-xs text-warning-ink">
            The current {revealLabel === "Clear filters" ? "filters hide" : revealLabel === "Clear search" ? "search hides" : "search and filters hide"} it from the list.
            {onReveal && <Button size="xs" variant="ghost" onClick={onReveal}>{revealLabel}</Button>}
          </p>
        )}
      </div>

      <Facts>
        <Fact k="Giver">{v.giver ?? <Muted>not stated</Muted>}</Fact>
        <Fact k="Type">{v.type ?? <Muted>not stated</Muted>}</Fact>
        <Fact k="Payout">
          {v.pay !== null ? <>{fmtMoney(v.pay, v.cur)}{v.payMax !== null && v.payMax !== v.pay && <Muted> · up to {fmtMoney(v.payMax, v.cur)}</Muted>}</>
            : v.calc ? <span title="The game works the amount out at run time: the files carry no number">calculated</span> : <Muted>none stated</Muted>}
        </Fact>
        {v.repParts.length > 1 ? (
          <Fact k="Reputation" wide>
            <span className="flex flex-col gap-0.5">
              {v.repParts.map((p, k) => (
                <span key={k}><span className="text-nominal-ink">+{fmtInt(p.amount)}</span> {p.name} <Muted>· {p.guild ? "guild" : p.scope}</Muted></span>
              ))}
              {v.repDiffers && <span><Tag tone="warning">guild and company amounts differ</Tag></span>}
            </span>
          </Fact>
        ) : (
          <Fact k="Reputation">{repLine ? <><span className={v.rep > 0 ? "text-nominal-ink" : undefined}>{repLine}</span>{v.repParts[0] && <Muted> · {v.repParts[0].name}</Muted>}</> : <Muted>none stated</Muted>}</Fact>
        )}
        <Fact k="Standing needed">{v.standing ? <>{v.standing}{v.minRep != null && <Muted> · {fmtInt(v.minRep)} rep</Muted>}</> : <Muted>none</Muted>}</Fact>
        <Fact k="Law">{v.law === null ? <Muted>not stated</Muted> : v.law ? "illegal" : "lawful"}</Fact>
        <Fact k="Systems" wide={v.places.length > 0}>
          {v.sys.length ? v.sys.join(", ") : <Muted>no place stated</Muted>}
          {v.places.length > 0 && <Muted> · {v.places.join(", ")}</Muted>}
        </Fact>
        {dfVaries && dfR ? (
          <Fact k={`Difficulty · ${set!.length} variants`} wide>
            <span className="inline-flex flex-wrap gap-x-3 gap-y-0.5" title="Low–high over the variants that state it; each variant's own is in Variants below">
              {DIFFICULTY.map((n, k) => <span key={n}><Muted>{n}</Muted> {dfR[k] ? rangeText(dfR[k]!) : "—"}</span>)}
            </span>
          </Fact>
        ) : df && <Fact k="Difficulty" wide><span className="inline-flex flex-wrap gap-x-3 gap-y-0.5">{DIFFICULTY.map((n, k) => <span key={n}><Muted>{n}</Muted> {df[k] || "—"}</span>)}</span></Fact>}
        {r.dl !== undefined && <Fact k="Broker difficulty">{r.dl}</Fact>}
        {ttcVaries && ttcR ? (
          <Fact k={`Est. time · ${set!.length} variants`}>
            <span title={`Low–high over the ${ttcR.n} variant${ttcR.n === 1 ? "" : "s"} that state it${ttcR.n < set!.length ? ` (${set!.length - ttcR.n} state none)` : ""}; each variant's own is in Variants below`}>
              {rangeText(ttcR)} <Muted>min (unit assumed)</Muted>
            </span>
            {r.ttc !== undefined && <Muted> · this one {fmtNum(r.ttc)}</Muted>}
          </Fact>
        ) : r.ttc !== undefined && <Fact k="Est. time"><Minutes n={r.ttc} /></Fact>}
        <Fact k="Once only">{r.once ? "yes" : <Muted>not stated</Muted>}</Fact>
        {r.mp !== undefined && <Fact k="Max players">{r.mp}</Fact>}
        {v.added && (
          <Fact k="Added" wide>
            {v.added.version ? <>{v.added.version}{v.added.ptuOnly && <Muted> · PTU only so far</Muted>}<Muted> · first seen in build {v.added.build}{v.added.channel ? ` (${v.added.channel})` : ""}</Muted></>
              : <>{v.added.label.slice(2)} or earlier <Muted>· already in the oldest published build ({v.added.build})</Muted></>}
          </Fact>
        )}
        {r.sh === 0 && <Fact k="Sharing">cannot be shared</Fact>}
      </Facts>

      {desc ? <Description text={desc} key={r.id} />
        : <p className="m-0 text-xs text-muted">{d.redacted ? "The published data for this build carries no description text." : "The files give no description."}</p>}

      {others.length > 0 && (
        <Section title={`Variants (${others.length + 1})`}>
          <p className="m-0 text-xs text-muted">Same title, giver, type, standing, rewards and prerequisites; they differ only by system, place, record, payout, est. time, timers or difficulty.</p>
          <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0">
            {[v, ...others].map((x) => (
              <li key={x.id}>
                <button type="button" disabled={x.id === v.id} onClick={() => onOpen(x.id)}
                  className="flex w-full min-w-0 items-baseline gap-2 rounded-sm py-0.5 text-left text-xs text-fg/90 enabled:hover:text-accent-300 disabled:text-fg pointer-coarse:min-h-11">
                  <span className={x.id === v.id ? "font-semibold" : "hover:underline"}>{x.sys.length ? x.sys.join(", ") : "no place stated"}</span>
                  <span className="min-w-0 flex-1 truncate text-muted">{x.places.length ? x.places.join(", ") : <span className="font-mono">{x.record}</span>}</span>
                  {(ttcVaries || dfVaries) && <VariantNumbers v={x} />}
                  {x.id === v.id && <span className="shrink-0 text-[11px] text-muted">shown</span>}
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {timers && (
        <Section title="Timers">
          <Lines>
            {r.rs && <Line k="Respawn"><span title="The contract generator's respawnTime and its variation: read as the wait before the board offers this contract again">{r.rs[0] > 0 || r.rs[1] > 0 ? <Timer t={r.rs} /> : <>0 <Muted>min (no wait stated)</Muted></>}</span></Line>}
            <Line k="Cooldown">{r.once ? <Muted>once only</Muted> : r.cd !== undefined ? <span title="Personal cooldown after completing it"><Timer t={[r.cd, r.cdv ?? 0]} /></span> : <Muted>no personal cooldown</Muted>}</Line>
            <Line k="If abandoned">{ra & 1 ? <>can be accepted again{r.ab && (r.ab[0] > 0 || r.ab[1] > 0) && <> after <Timer t={r.ab} /></>}</> : <Muted>cannot be accepted again</Muted>}</Line>
            <Line k="If failed">{ra & 2 ? "can be accepted again" : <Muted>cannot be accepted again</Muted>}</Line>
            {r.lt && <Line k="Offer lifetime"><span title="The contract's instance lifetime and its variation"><Timer t={r.lt} /></span></Line>}
          </Lines>
          <p className="m-0 mt-1.5 text-[11px] text-muted">The files' numbers. No unit is stated (the values fit minutes), nor how a ± variation is applied.{timersVary && " Its variants state other timers: these are this variant's."}</p>
        </Section>
      )}

      {d.spawns && r.s !== "b" && (
        <Section title="Spawns" aside={v.ace ? <Tag tone="critical">ace pilots</Tag> : undefined}>
          {r.sw?.length ? (
            <Lines>
              {r.sw.map(([role, wave, skill, ace], k) => (
                <Line key={k} k={`${role}s${wave > 0 ? ` (wave ${wave})` : ""}`}>
                  {ace ? <span className="font-semibold text-critical-ink">ace pilots</span> : <Muted>no ace</Muted>}
                  {skill >= 0 && <Muted> · pilot skill {skill}</Muted>}
                </Line>
              ))}
            </Lines>
          ) : <p className="m-0 text-xs text-muted">The spawn data lists no ship groups for this contract.</p>}
          <p className="m-0 mt-1.5 text-[11px] text-muted">An ace is an NPC in the Ace Interceptor helmet with the Ace Interceptor flight suit or a Sol-III piece, read from the crew the group's ships carry.</p>
        </Section>
      )}

      <Section title="Requirements">
        {!hasReq ? <p className="m-0 text-xs text-muted">The files state none.</p> : (
          <div className="flex flex-col gap-2">
            {(rq.length > 0 || r.cs || r.buy !== undefined) && (
              <Lines>
                {rq.map(([f, sc, lo, hi, mode], k) => (
                  <Line key={k} k={RQ_LABEL[mode] ?? "Standing"}>
                    {standingLabel(d, lo, hi, mode)} <Muted>· {f < 0 ? <>{scopeName(d, sc)} <span title="The rule names no faction: the scope is the giver's own NPC standing">(no faction stated)</span></> : <>{factionName(d, f)} ({scopeName(d, sc, f)})</>}</Muted>
                  </Line>
                ))}
                {r.cs && <Line k="CrimeStat">{r.cs[0] ?? "any"} to {r.cs[1] ?? "any"}</Line>}
                {r.buy !== undefined && <Line k="Buy-in">{fmtMoney(r.buy)}</Line>}
              </Lines>
            )}
            {needs.map((rows, k) => {
              const cnt = r.pre?.[k]?.[1] ?? 1;
              const add = adds(r.pre?.[k]?.[0] ?? []);
              const ones = rows.every((g) => add(g) === 1);
              return (
                <div key={k} className="min-w-0">
                  <p className="m-0 text-xs text-fg/90">
                    {cnt === 1 && ones
                      ? <>Needs one completion of {rows.length === 1 ? "this contract" : "one of these contracts"}:</>
                      : <>Needs a completion count of <b className="tabular-nums">{fmtInt(cnt)}</b> from {rows.length === 1 ? "this contract" : "these contracts"} <Muted>(each completion adds the count shown)</Muted>:</>}
                  </p>
                  {rows.length ? <RowList ix={ix} rows={rows} onOpen={onOpen} extra={(g) => `+${fmtInt(add(g))}`} /> : <p className="m-0 text-xs text-muted">No contract in the files grants the tag it needs.</p>}
                </div>
              );
            })}
            {chain.length > 0 && (
              <div className="min-w-0">
                <p className="m-0 text-xs text-fg/90">Broker chain: the files list {chain.length === 1 ? "this entry" : "these entries"} as required first:</p>
                <RowList ix={ix} rows={chain} onOpen={onOpen} />
              </div>
            )}
            {excluded.map((rows, k) => (
              <div key={`x${k}`} className="min-w-0">
                <p className="m-0 text-xs text-fg/90">Must not have completed:</p>
                {rows.length ? <RowList ix={ix} rows={rows} onOpen={onOpen} /> : <p className="m-0 text-xs text-muted">A tag no contract in the files grants.</p>}
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="Unlocks">
        {unlocks.length ? (
          <>
            <p className="m-0 text-xs text-fg/90">Completing it counts towards:</p>
            <RowList ix={ix} rows={unlocks} onOpen={onOpen} />
          </>
        ) : <p className="m-0 text-xs text-muted">No contract in the files needs it.</p>}
        {assoc.length > 0 && (
          <div className="mt-2 min-w-0">
            <p className="m-0 text-xs text-fg/90">Same broker chain <Muted>(chain.associated in the files)</Muted>:</p>
            <RowList ix={ix} rows={assoc} onOpen={onOpen} />
          </div>
        )}
      </Section>

      <Section title="Rewards">
        <div className="flex flex-col gap-2.5">
          {((r.rep ?? []).length > 0 || (r.crep ?? []).length > 0 || (r.sp ?? []).length > 0) && (
            <Lines>
              {(r.rep ?? []).map(([f, sc, a], k) => (
                <Line key={k} k={k === 0 ? "Reputation" : ""}>
                  <span className={a < 0 ? "text-critical-ink" : undefined}>{a > 0 ? "+" : ""}{fmtInt(a)}</span> <Muted>· {factionName(d, f)} ({scopeName(d, sc, f)})</Muted>
                </Line>
              ))}
              {(r.crep ?? []).map(([f, sc], k) => (
                <Line key={`c${k}`} k={k === 0 && !(r.rep ?? []).length ? "Reputation" : ""}>
                  <Muted>calculated, no amount in the files · {factionName(d, f)} ({scopeName(d, sc, f)})</Muted>
                </Line>
              ))}
              {(r.sp ?? []).map(([s, p], k) => (
                <Line key={`sp${k}`} k={k === 0 ? "Scenario progress" : ""}><span className="font-mono">{s}</span>{p != null && <> +{fmtNum(p)}</>}</Line>
              ))}
            </Lines>
          )}

          {(items.always.length > 0 || items.groups.length > 0) && (
            <div className="min-w-0">
              <p className="m-0 mb-1 text-[11px] font-medium tracking-wide text-muted uppercase">Items</p>
              <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-xs text-fg/90">
                {items.always.map((x, k) => (
                  <li key={k}>{fmtNum(x[1])} × {itemName(x[0])}{x.length > 4 && <> <Tag dashed title="On an outcome slot other than success">other outcome</Tag></>}</li>
                ))}
              </ul>
              {items.groups.map((g) => (
                <div key={g.choice} className="mt-1.5">
                  <p className="m-0 text-xs text-muted">Choice group {g.choice + 1} <span title="weighting as stated in the files">(weighting)</span></p>
                  <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-xs text-fg/90">
                    {g.entries.map((x, k) => (
                      <li key={k}>{fmtNum(x[1])} × {itemName(x[0])} <Muted>· {fmtNum(x[3])}</Muted>{x.length > 4 && <> <Tag dashed>other outcome</Tag></>}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {pools.length > 0 && (
            <div className="flex min-w-0 flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="m-0 text-[11px] font-medium tracking-wide text-muted uppercase">Blueprints</p>
                <a className={`inline-flex items-center gap-1 text-xs ${LINK} pointer-coarse:min-h-11`} href={blueprintsHref({ m: r.id, channel })}>
                  All in Blueprints <ExternalLink aria-hidden className="h-3 w-3" />
                </a>
              </div>
              {pools.map((p, k) => (
                <div key={k} className="rounded-md border border-line-soft bg-void/30">
                  <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line-soft px-2.5 py-1.5 text-xs">
                    <span className="font-medium text-fg/90">{p.oc ? "Other outcome" : p.chance >= 1 ? "Every completion" : `${fmtNum(p.chance * 100)} % of completions`}</span>
                    <Muted>· pool of {p.awards.length}</Muted>
                    <span className="ml-auto min-w-0 truncate font-mono text-[10.5px] text-muted" title={p.pool.n}>{p.pool.n}</span>
                  </p>
                  <ul className="m-0 flex list-none flex-col p-1">
                    {p.awards.map((a) => (
                      <li key={a.id}>
                        <a href={blueprintsHref({ bp: a.id, channel })} title={`Open ${a.name} in Blueprints`}
                          className="group flex min-w-0 items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-elevated/60 pointer-coarse:min-h-11">
                          <span className="min-w-0 flex-1 truncate text-fg/90 group-hover:text-accent-300"><Highlight text={a.name} q={q} /></span>
                          <AwardBadge cls={a.award.cls} detail={a.award.cls === "sure" ? undefined : oddsText(a.award)} />
                          <ArrowUpRight aria-hidden className="h-3 w-3 shrink-0 text-muted group-hover:text-accent-300" />
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
          {!pools.length && !items.always.length && !items.groups.length && !(r.rep ?? []).length && !(r.crep ?? []).length && v.pay === null && !v.calc && (
            <p className="m-0 text-xs text-muted">The files state no reward.</p>
          )}
        </div>
      </Section>

      <Section title="Changes between builds">
        <VersionHistory v={versionsOf(d)} r={r} names={MISSION_CHANGES} gaps={gapsOf(removedOf(d, versionsOf(d)), r.id)} />
      </Section>

      <Section title="Records">
        <Lines>
          <Line k="Record"><span className="font-mono">{r.k}</span></Line>
          {r.gn !== undefined && d.gens[r.gn] && <Line k="Generator"><span className="font-mono">{d.gens[r.gn]}</span></Line>}
          <Line k="Source">{SOURCE_LABEL[r.s]}</Line>
          {r.sub !== undefined && <Line k="Location variants">{r.sub} <Muted>subcontracts (their places count for the system)</Muted></Line>}
          <Line k="Id"><span className="font-mono">{r.id}</span></Line>
        </Lines>
      </Section>
    </article>
  );
}
