// Detail panel for one contract: description, offer, requirements, rewards (aUEC, reputation, items, blueprint pools
// with every blueprint and its odds), needs / unlocks, record names. Side panel on wide screens, Sheet on narrow ones.
import { ExternalLink } from "lucide-react";
import { useState, type ReactNode } from "react";
import { blueprintsHref, oddsText, poolAwards, type MissionIndex } from "../contracts/data.ts";
import { Badge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { SectionHeading } from "../ui/SectionHeading.tsx";
import { Tag } from "../ui/Tag.tsx";
import {
  DIFFICULTY, factionName, fmtInt, fmtMoney, fmtNum, grantersOf, itemGroups, RQ_LABEL, scopeName, SOURCE_LABEL,
  standingLabel, viewOf,
} from "./model.ts";

const LINK = "text-accent-300 hover:underline";
const LIST_MAX = 8;

function Fact({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="contents">
      <dt className="text-xs text-muted">{k}</dt>
      <dd className="m-0 min-w-0 text-xs text-fg/90 tabular-nums [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
const Facts = ({ children }: { children: ReactNode }) => <dl className="m-0 grid grid-cols-[minmax(6.5rem,auto)_1fr] gap-x-3 gap-y-1">{children}</dl>;
const Muted = ({ children }: { children: ReactNode }) => <span className="text-muted">{children}</span>;
/** minutes: the files state no unit; the values fit minutes */
const Minutes = ({ n }: { n: number }) => <>{fmtNum(n)} <Muted>min (unit assumed)</Muted></>;

/** contract rows as buttons that open them; long lists fold after LIST_MAX. Lines that would read the same (same
 *  title and giver) carry their record name. `extra` adds a note per row (e.g. the tag count it grants). */
function RowList({ ix, rows, onOpen, extra }: { ix: MissionIndex; rows: number[]; onOpen: (id: string) => void; extra?: (row: number) => ReactNode }) {
  const [all, setAll] = useState(false);
  const list = all ? rows : rows.slice(0, LIST_MAX);
  const seen = new Map<string, number>();
  for (const g of rows) { const v = viewOf(ix, g), k = `${v.title}|${v.giver ?? ""}`; seen.set(k, (seen.get(k) ?? 0) + 1); }
  return (
    <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
      {list.map((g) => {
        const v = viewOf(ix, g);
        const dup = (seen.get(`${v.title}|${v.giver ?? ""}`) ?? 0) > 1 && !v.untitled;
        const rec = ix.d.rows[g]?.k ?? "";
        return (
          <li key={g} className="flex min-w-0 items-baseline gap-2">
            <button type="button" onClick={() => onOpen(v.id)} className="min-w-0 flex-1 truncate rounded-sm py-0.5 text-left text-xs text-fg/90 hover:text-accent-300 hover:underline pointer-coarse:min-h-11" title={[v.untitled ? `${v.title} (record name)` : v.title, dup ? rec : ""].filter(Boolean).join("\n")}>
              {v.unreleased && <span className="text-warning-ink">unreleased · </span>}
              <span className={v.untitled ? "font-mono" : undefined}>{v.title}</span>
              {v.giver && <span className="text-muted"> · {v.giver}</span>}
              {dup && <span className="font-mono text-[11px] text-muted"> · {rec}</span>}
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
      <p className={`m-0 whitespace-pre-line text-[13px] leading-relaxed text-fg/85 ${long && !all ? "line-clamp-5" : ""}`}>{text}</p>
      {long && <Button size="xs" variant="ghost" className="mt-1 -ml-2" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show less" : "Show the whole description"}</Button>}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 border-t border-line-soft pt-3">
      <SectionHeading as="h3">{title}</SectionHeading>
      {children}
    </section>
  );
}

export function Details({ ix, i, channel, onOpen }: { ix: MissionIndex; i: number; channel: string; onOpen: (id: string) => void }) {
  const d = ix.d, r = d.rows[i];
  if (!r) return null;
  const v = viewOf(ix, i);
  const desc = r.d !== undefined ? d.descs[r.d] : "";
  const places = (r.pl ?? []).map((p) => d.places[p]?.[0]).filter(Boolean);
  const pools = poolAwards(d, r);
  const items = itemGroups(r);
  const needs = ix.needs[i] ?? [];
  const unlocks = ix.unlocks[i] ?? [];
  const excluded = (r.ex ?? []).map((t) => grantersOf(d, t, i));
  const rq = r.rq ?? [];
  const df = r.df && r.df.some((x) => x > 0) ? r.df : null;
  const itemName = (it: number) => {
    const e = d.items[it];
    return e?.[1] ? <>{e[1]}</> : <><span className="font-mono">{e?.[0] ?? `item ${it}`}</span> <Tag dashed title="The files give no display name for this item: its class name is shown">class name</Tag></>;
  };
  const chain = (r.ch ?? []).filter((g) => d.rows[g]);
  const assoc = (r.as ?? []).filter((g) => d.rows[g]);
  const hasReq = rq.length > 0 || !!r.cs || r.buy !== undefined || needs.length > 0 || excluded.length > 0 || chain.length > 0;
  /** tag count a row adds per completion towards one `pre` entry (its giv counts for those tags, added up) */
  const adds = (tags: number[]) => (g: number) => (d.rows[g]?.giv ?? []).reduce((a, [t, c]) => a + (tags.includes(t) ? c : 0), 0);

  return (
    <article className="flex min-w-0 flex-col gap-3" aria-label={`Contract: ${v.title}`}>
      <div>
        <div className="flex flex-wrap items-center gap-1.5">
          {v.type && <Tag tone="info">{v.type}</Tag>}
          {v.law === 0 && <Tag tone="nominal">lawful</Tag>}
          {v.law === 1 && <Tag tone="critical">illegal</Tag>}
          {v.sys.map((s) => <Tag key={s}>{s}</Tag>)}
          {r.s === "b" && <Tag tone="warning" dashed title="Broker entry: an older mission record no contract points at">broker</Tag>}
          {v.unreleased && <Tag tone="warning" title="notForRelease / workInProgress: developer or test content">unreleased</Tag>}
        </div>
        <h2 className={`mt-1.5 mb-0 text-base font-semibold text-fg [overflow-wrap:anywhere] ${v.untitled ? "font-mono text-sm" : ""}`}>{v.title}</h2>
        {v.untitled && <p className="m-0 mt-0.5 text-xs text-muted">Record name: the game builds this title at run time.</p>}
        {v.giver && <p className="m-0 mt-0.5 text-xs text-muted">{v.giver}</p>}
      </div>

      {desc ? <Description text={desc} key={r.id} />
        : <p className="m-0 text-xs text-muted">{d.redacted ? "The published data for this build carries no description text." : "The files give no description."}</p>}

      <Section title="Offer">
        <Facts>
          {v.giver && <Fact k="Giver">{v.giver}</Fact>}
          {v.type && <Fact k="Type">{v.type}</Fact>}
          <Fact k="Law">{v.law === null ? <Muted>not stated</Muted> : v.law ? "illegal" : "lawful"}</Fact>
          <Fact k="Systems">{v.sys.length ? v.sys.join(", ") : <Muted>no place stated</Muted>}</Fact>
          {places.length > 0 && <Fact k="Places">{places.join(", ")}</Fact>}
          {r.sub !== undefined && <Fact k="Location variants">{r.sub} <Muted>subcontracts (their places count for the system)</Muted></Fact>}
          <Fact k="Source">{SOURCE_LABEL[r.s]}</Fact>
          {r.sh === 0 && <Fact k="Sharing">cannot be shared</Fact>}
          {r.once && <Fact k="Once only">yes</Fact>}
          {r.cd !== undefined && <Fact k="Cooldown"><Minutes n={r.cd} /></Fact>}
          {r.ttc !== undefined && <Fact k="Time to complete"><Minutes n={r.ttc} /></Fact>}
          {r.mp !== undefined && <Fact k="Max players">{r.mp}</Fact>}
          {df && <Fact k="Difficulty">{DIFFICULTY.map((n, k) => `${n} ${df[k] || "—"}`).join(" · ")}</Fact>}
          {r.dl !== undefined && <Fact k="Broker difficulty">{r.dl}</Fact>}
        </Facts>
      </Section>

      <Section title="Requirements">
        {!hasReq ? <p className="m-0 text-xs text-muted">The files state none.</p> : (
          <div className="flex flex-col gap-2">
            {(rq.length > 0 || r.cs || r.buy !== undefined) && (
              <Facts>
                {rq.map(([f, sc, lo, hi, mode], k) => (
                  <Fact key={k} k={RQ_LABEL[mode] ?? "Standing"}>
                    {standingLabel(d, lo, hi, mode)} <Muted>· {f < 0 ? <>{scopeName(d, sc)} <span title="The rule names no faction: the scope is the giver's own NPC standing">(no faction stated)</span></> : <>{factionName(d, f)} ({scopeName(d, sc)})</>}</Muted>
                  </Fact>
                ))}
                {r.cs && <Fact k="CrimeStat">{r.cs[0] ?? "any"} to {r.cs[1] ?? "any"}</Fact>}
                {r.buy !== undefined && <Fact k="Buy-in">{fmtMoney(r.buy)}</Fact>}
              </Facts>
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

      <Section title="Rewards">
        <div className="flex flex-col gap-2">
          <Facts>
            <Fact k="Payout">
              {v.pay !== null ? <>{fmtMoney(v.pay, v.cur)}{v.payMax !== null && v.payMax !== v.pay && <Muted> · up to {fmtMoney(v.payMax, v.cur)}</Muted>}</>
                : v.calc ? <Muted>calculated: the files carry no amount</Muted> : <Muted>none stated</Muted>}
            </Fact>
            {(r.rep ?? []).map(([f, sc, a], k) => (
              <Fact key={k} k={k === 0 ? "Reputation" : ""}>
                <span className={a < 0 ? "text-critical-ink" : undefined}>{a > 0 ? "+" : ""}{fmtInt(a)}</span> <Muted>· {factionName(d, f)} ({scopeName(d, sc)})</Muted>
              </Fact>
            ))}
            {(r.crep ?? []).map(([f, sc], k) => (
              <Fact key={`c${k}`} k={k === 0 && !(r.rep ?? []).length ? "Reputation" : ""}>
                <Muted>calculated: the files carry no amount</Muted> <Muted>· {factionName(d, f)} ({scopeName(d, sc)})</Muted>
              </Fact>
            ))}
            {(r.sp ?? []).map(([s, p], k) => (
              <Fact key={`sp${k}`} k={k === 0 ? "Scenario progress" : ""}><span className="font-mono">{s}</span>{p != null && <> +{fmtNum(p)}</>}</Fact>
            ))}
          </Facts>

          {(items.always.length > 0 || items.groups.length > 0) && (
            <div className="min-w-0">
              <p className="m-0 mb-1 text-xs text-muted">Items</p>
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
            <div className="min-w-0">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <p className="m-0 text-xs text-muted">Blueprint pools</p>
                <a className={`inline-flex items-center gap-1 text-xs ${LINK} pointer-coarse:min-h-11`} href={blueprintsHref({ m: r.id, channel })}>
                  Blueprints this contract awards <ExternalLink aria-hidden className="h-3 w-3" />
                </a>
              </div>
              {pools.map((p, k) => (
                <div key={k} className="mb-2 rounded-md border border-line-soft p-2">
                  <p className="m-0 flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-mono text-fg/85 [overflow-wrap:anywhere]">{p.pool.n}</span>
                    {p.oc ? <Tag dashed title="On an outcome slot other than success">other outcome</Tag> : <Badge variant={p.chance >= 1 ? "nominal" : "warning"}>{p.chance >= 1 ? "always" : `${fmtNum(p.chance * 100)} % chance`}</Badge>}
                    <Muted>{p.awards.length} blueprint{p.awards.length === 1 ? "" : "s"}</Muted>
                  </p>
                  <ul className="m-0 mt-1 flex list-none flex-col p-0">
                    {p.awards.map((a) => (
                      <li key={a.id} className="flex min-w-0 items-baseline justify-between gap-2 text-xs">
                        <a className={`min-w-0 truncate py-0.5 ${LINK} pointer-coarse:py-3`} href={blueprintsHref({ bp: a.id, channel })} title={`Open ${a.name} in Blueprints`}>{a.name}</a>
                        <span className="shrink-0 tabular-nums text-muted">{oddsText(a.award)}</span>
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

      <Section title="Records">
        <Facts>
          <Fact k="Record"><span className="font-mono">{r.k}</span></Fact>
          {r.gn !== undefined && d.gens[r.gn] && <Fact k="Generator"><span className="font-mono">{d.gens[r.gn]}</span></Fact>}
          <Fact k="Id"><span className="font-mono">{r.id}</span></Fact>
        </Facts>
      </Section>
    </article>
  );
}
