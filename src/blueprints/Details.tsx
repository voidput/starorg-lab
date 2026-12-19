// Blueprints page detail panel: recipe, craft time, the contracts that can award the blueprint (grouped by giver, with
// award class and odds, linked into the Missions page), other sources of the crafted item, record names.
// Shown in a side panel on wide screens and in a Sheet below that (App.tsx).
import { ExternalLink } from "lucide-react";
import { useState } from "react";
import {
  altSources, craftTime, kindLabel, missionsHref, oddsText, systemsOf, type Award, type BlueprintIndex,
} from "../contracts/data.ts";
import { Button } from "../ui/Button.tsx";
import { Checkbox } from "../ui/Checkbox.tsx";
import { Note } from "../ui/Card.tsx";
import { SectionHeading } from "../ui/SectionHeading.tsx";
import { Dash, Table, TableCaption, TD, TH, TR } from "../ui/Table.tsx";
import { Tag, type TagTone } from "../ui/Tag.tsx";
import { amountText, sourcesByGiver } from "./model.ts";

export const AWARD_TAG: Record<Award["cls"], { tone: TagTone; label: string; tip: string }> = {
  sure: { tone: "nominal", label: "Guaranteed", tip: "Pool awarded at 100 % and holding only this blueprint" },
  pool: { tone: "info", label: "From a pool", tip: "Pool awarded at 100 %, one of several blueprints in it" },
  chance: { tone: "warning", label: "By chance", tip: "Pool awarded with a chance below 100 %" },
  other: { tone: "neutral", label: "Other outcome", tip: "Pool on an outcome slot other than success" },
};

/** contract lines shown before "Show all" */
const FIRST = 40;

export function Details({ ix, row, channel, owned, onOwned }: {
  ix: BlueprintIndex;
  row: number;
  channel: string;
  owned: boolean;
  onOwned: (on: boolean) => void;
}) {
  const d = ix.d;
  const r = d.rows[row];
  const [all, setAll] = useState(false);
  if (!r) return null;
  const groups = sourcesByGiver(ix, row);
  const total = groups.reduce((a, g) => a + g.lines.length, 0);
  const dev = groups.reduce((a, g) => a + g.lines.filter((l) => l.mission.nr).length, 0);
  // lines that would read the same (same title) carry their record name
  const titles = new Map<string, number>();
  for (const g of groups) for (const l of g.lines) if (l.mission.t) titles.set(l.mission.t, (titles.get(l.mission.t) ?? 0) + 1);
  const recipe = Array.isArray(r.r) ? r.r : [];
  const slots = new Set(recipe.map((x) => x[0])).size;
  const maker = r.mf !== undefined ? d.makers[r.mf] : undefined;
  const alt = altSources(r.alt);
  let shown = 0;

  return (
    <div className="flex flex-col gap-4 text-sm">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Tag>{kindLabel(r.kd)}</Tag>
          {r.ty !== undefined && d.types[r.ty] && <Tag>{d.types[r.ty]}</Tag>}
          {r.sz !== undefined && <Tag>S{r.sz}</Tag>}
          {r.cl && <Tag>{r.cl}</Tag>}
          {r.gr !== undefined && <Tag title="Grade from the item tags">grade {r.gr}</Tag>}
          {r.nn && <Tag dashed tone="warning" title="The blueprint states no display name: this is the crafted item's or the record's name">no display name</Tag>}
        </div>
        {maker && <p className="m-0 text-fg/85">{maker[1]} <span className="font-mono text-xs text-muted">{maker[0]}</span></p>}
        <Checkbox label="I own this blueprint" help="Kept in this browser only, never sent anywhere" checked={owned} onCheckedChange={onOwned} />
      </div>

      <section aria-label="Recipe">
        <SectionHeading as="h3" action={r.ct != null ? <span className="font-mono tabular-nums text-fg/85" title="Craft time">{craftTime(r.ct)}</span> : undefined}>Recipe</SectionHeading>
        {recipe.length ? (
          <div className="overflow-x-auto rounded-lg border border-line">
            <Table className="w-full">
              <TableCaption>Recipe of {r.n}: slot, material, amount, minimum quality</TableCaption>
              <thead><TR><TH className="text-left">Slot</TH><TH className="text-left">Material</TH><TH>Amount</TH><TH title="Minimum quality the slot accepts">Min Q</TH></TR></thead>
              <tbody>
                {recipe.map(([slot, mat, qty, minQ], i) => {
                  const m = d.mats[mat];
                  return (
                    <TR key={i}>
                      <TD className="whitespace-normal px-1.5 text-left font-sans">{d.slots[slot] ?? <Dash />}</TD>
                      <TD className="whitespace-normal px-1.5 text-left font-sans">{m?.[0] ?? <Dash />}</TD>
                      <TD className="px-1.5">{m?.[1] === 1 ? `x${amountText(qty)}` : `${amountText(qty)} SCU`}</TD>
                      <TD className="px-1.5">{minQ > 0 ? amountText(minQ) : <Dash />}</TD>
                    </TR>
                  );
                })}
              </tbody>
            </Table>
          </div>
        ) : <p className="m-0 text-muted">The files give no recipe for this blueprint.</p>}
        {r.pick && <Note>Choose <b>{r.pick} of {slots}</b> slots: the files ask for only {r.pick} of them.</Note>}
        {r.rx && <Note>The recipe tree is not the usual shape: rows sharing a slot are alternatives, not all needed. Alternatives are listed, not expanded.</Note>}
        {r.ct == null && <Note>The files state no craft time.</Note>}
      </section>

      <section aria-label="Contracts that award it">
        <SectionHeading as="h3" action={total > 0 ? <a className="inline-flex items-center gap-1 text-accent-300 hover:underline pointer-coarse:min-h-11" href={missionsHref({ bp: r.id, dev: dev ? "1" : undefined, channel })} title={dev ? "Opens Missions with unreleased contracts included" : undefined}>Open all in Missions <ExternalLink aria-hidden className="h-3 w-3" /></a> : undefined}>
          Contracts <span className="font-mono tabular-nums">({(total - dev).toLocaleString("en-US")}{dev ? ` + ${dev.toLocaleString("en-US")} unreleased` : ""})</span>
        </SectionHeading>
        {!total && <p className="m-0 text-muted">No contract in the files names a reward pool with this blueprint.</p>}
        <div className="flex flex-col gap-3">
          {groups.map((g) => {
            if (!all && shown >= FIRST) return null;
            const lines = all ? g.lines : g.lines.slice(0, Math.max(0, FIRST - shown));
            shown += lines.length;
            return (
              <div key={g.giver || "_"}>
                <p className="m-0 mb-1 text-xs font-semibold text-fg/85">{g.giver || <span className="text-muted">No giver stated</span>} <span className="font-mono font-normal tabular-nums text-muted">{g.lines.length}</span></p>
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {lines.map((l) => {
                    const t = AWARD_TAG[l.award.cls];
                    return (
                      <li key={l.mission.id} className="flex flex-col gap-0.5 border-b border-line-soft pb-1.5">
                        <a href={missionsHref({ m: l.mission.id, channel })} className="min-w-0 text-fg hover:text-accent-300 hover:underline pointer-coarse:py-2 [overflow-wrap:anywhere]">
                          {l.mission.t ?? <><span className="font-mono text-xs">{l.mission.k}</span> <Tag dashed title="The game builds this title at run time; the record name is shown">record name</Tag></>}
                          {l.mission.t && (titles.get(l.mission.t) ?? 0) > 1 && <span className="font-mono text-[11px] text-muted"> · {l.mission.k}</span>}
                        </a>
                        <span className="inline-flex flex-wrap items-center gap-1">
                          {l.mission.nr && <Tag tone="warning" dashed title="notForRelease or workInProgress in the files: not counted in the table">unreleased</Tag>}
                          {systemsOf(l.mission.sy).map((s) => <Tag key={s}>{s}</Tag>)}
                          {l.mission.il === 1 && <Tag tone="critical">illegal</Tag>}
                          <Tag tone={t.tone} title={t.tip}>{t.label}</Tag>
                          <span className="font-mono text-xs tabular-nums text-fg/85" title={l.pools > 1 ? `${l.pools} of this contract's pools hold it; the surest is shown` : "Chance the pool is awarded x this blueprint's share of the pool"}>
                            {oddsText(l.award)}{l.pools > 1 ? ` (+${l.pools - 1} pool${l.pools > 2 ? "s" : ""})` : ""}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
        {!all && total > FIRST && <Button size="xs" className="mt-2" onClick={() => setAll(true)}>Show all {total.toLocaleString("en-US")}</Button>}
      </section>

      <section aria-label="Other sources">
        <SectionHeading as="h3">Other sources of the item</SectionHeading>
        {!d.counts.obtain ? <p className="m-0 text-muted">Not read for this build (the item-obtain dump was missing).</p>
          : alt.length ? <div className="flex flex-wrap gap-1">{alt.map((a) => <Tag key={a} tone="violet">{a}</Tag>)}</div>
            : <p className="m-0 text-muted">None in the published data.</p>}
        <Note>Where the crafted item itself can also be found. Starter sets and scenario rewards are not in the published data.</Note>
      </section>

      <section aria-label="Records">
        <SectionHeading as="h3">Records</SectionHeading>
        <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
          <dt className="text-muted">Record</dt><dd className="m-0 font-mono [overflow-wrap:anywhere]">{r.k}</dd>
          <dt className="text-muted">Id</dt><dd className="m-0 font-mono [overflow-wrap:anywhere]">{r.id}</dd>
        </dl>
      </section>
    </div>
  );
}
