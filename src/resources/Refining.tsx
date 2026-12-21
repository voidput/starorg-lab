// Mining and resources page, the Refining tab and the "Best refineries" block of the details. Refinery yield bonuses
// per ore are player-reported to UEX Corp (public/resources-uex.json, scripts/build_refineries.py), not game data: the
// game servers set them. Three views: the ore x refinery matrix, one ore's refineries best first, one refinery's ores
// best first. Below them the refining methods of the game files, with UEX's 1-3 ratings beside the game's words.
// Pure parts in refining.ts.
import { ExternalLink } from "lucide-react";
import { useMemo } from "react";
import { Alert } from "../ui/Alert.tsx";
import { Card, Note } from "../ui/Card.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { Select } from "../ui/Select.tsx";
import { Dash, Table, TableCaption, TableFrame, TD, TH, TR } from "../ui/Table.tsx";
import { Tag } from "../ui/Tag.tsx";
import { cn } from "../ui/tokens.ts";
import { bonusInk, Jump, LINK, UexSource } from "./BestRefineries.tsx";
import { findMineral, type ResourcesData } from "./data.ts";
import {
  bestFor, bonusText, dayOf, findOre, findStation, matrix, methodCheck, oreEntries, oresAt, rankForOre, stationLabel, stationMapHref, stationOrder,
  uexMethod, unmatchedOres, type OreEntry, type RefineryData,
} from "./refining.ts";
import type { RefView, ResourcesState } from "./state.ts";

const OUT = "inline-flex w-fit items-center gap-1 rounded-md border border-line bg-elevated/50 px-2 py-1 text-xs text-accent-300 hover:border-accent pointer-coarse:min-h-11";
/** "Agricium (Ore)" -> "Agricium" for the narrow matrix heads */
const shortOre = (n: string) => n.replace(/\s*\((Ore|Raw|R)\)\s*$/i, "").replace(/^Raw\s+/i, "").replace(/^Construction Material\s+/i, "Constr. ").replace(/^Construction\s+/i, "Constr. ");



// ---------------------------------------------------------------- the tab

export interface RefiningTabProps {
  u: RefineryData | null;
  /** the file failed to load */
  err: string;
  d: ResourcesData;
  channel: string;
  st: ResourcesState;
  set: (p: Partial<ResourcesState>) => void;
  onMineral: (id: string) => void;
  onResource: (id: string) => void;
  onRetry: () => void;
}

export function RefiningTab({ u, err, d, channel, st, set, onMineral, onResource, onRetry }: RefiningTabProps) {
  const ores = useMemo(() => (u ? oreEntries(u, d) : []), [u, d]);
  const order = useMemo(() => (u ? stationOrder(u) : []), [u]);
  if (err) return <Alert tone="critical" title="Failed to load the refinery bonuses" action={<button type="button" className={OUT} onClick={onRetry}>Retry</button>}>{err}</Alert>;
  if (!u) return <Card><p className="m-0 text-sm text-muted" role="status">Loading refinery bonuses…</p></Card>;

  const asked = st.ore ? findOre(ores, st.ore) : undefined;
  const ore = asked ?? ores[0];
  const si = findStation(u, st.ref);
  const station = si >= 0 ? si : order[0]?.i ?? -1;
  // a link naming an ore or refinery UEX has not reported: say so, and what is shown instead
  const badOre = st.rv === "ore" && !!st.ore && !asked;
  const badRef = st.rv === "ref" && !!st.ref && si < 0;
  const unmatched = unmatchedOres(ores);
  const pickOre = (key: string) => set({ rv: "ore", ore: key });
  const pickRef = (i: number) => set({ rv: "ref", ref: u.stations[i]?.k ?? "" });

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Alert tone="info" title={<>Refinery bonuses: UEX, player-reported, snapshot {dayOf(u.fetched) ?? "date not known"}</>}>
        <UexSource u={u} channel={channel} /> A bonus is the extra (or lost) refined yield in percent that a refinery gives one ore.
      </Alert>
      {badOre && (
        <Alert tone="warning" title="Ore not in the refinery reports" action={<button type="button" className={OUT} onClick={() => set({ ore: "" })}>Dismiss</button>}>
          UEX has no refinery bonus for <span className="font-mono text-xs">{st.ore}</span>{ore ? <>; showing {ore.name} instead</> : null}.
        </Alert>
      )}
      {badRef && (
        <Alert tone="warning" title="Refinery not in the reports" action={<button type="button" className={OUT} onClick={() => set({ ref: "" })}>Dismiss</button>}>
          No refinery has the key <span className="font-mono text-xs">{st.ref}</span>{station >= 0 ? <>; showing {u.stations[station].n} instead</> : null}.
        </Alert>
      )}
      <div className="card flex min-w-0 flex-wrap items-center gap-2 p-2.5 sm:p-3">
        <SegmentedControl<RefView> aria-label="Refining view" value={st.rv} onValueChange={(rv) => set({ rv })} className="max-sm:w-full max-sm:[&>*]:flex-1"
          options={[
            { value: "matrix", label: "All", title: "Every refinery against every ore" },
            { value: "ore", label: "By ore", title: "One ore: its refineries, best first" },
            { value: "ref", label: "By refinery", title: "One refinery: its ores, best first" },
          ]} />
        {st.rv === "ore" && ore && (
          <div className="w-full sm:w-64">
            <Select aria-label="Ore" size="sm" value={ore.key} onValueChange={(v) => set({ ore: v })}
              options={ores.map((o) => ({ value: o.key, label: `${o.name} (${o.rows.length})` }))} />
          </div>
        )}
        {st.rv === "ref" && station >= 0 && (
          <div className="w-full sm:w-64">
            <Select aria-label="Refinery" size="sm" value={u.stations[station].k} onValueChange={(v) => set({ ref: v })}
              options={order.map(({ s }) => ({ value: s.k, label: s.n, group: s.s }))} />
          </div>
        )}
        <span className="text-xs text-muted tabular-nums">{u.stations.length} refineries · {ores.length} ores · {ores.reduce((a, o) => a + o.rows.length, 0)} reported bonuses</span>
      </div>

      {st.rv === "matrix" && <Matrix u={u} ores={ores} order={order} onOre={pickOre} onRef={pickRef} />}
      {st.rv === "ore" && ore && <OreView u={u} d={d} o={ore} channel={channel} onRef={pickRef} onMineral={onMineral} onResource={onResource} />}
      {st.rv === "ref" && station >= 0 && <RefView u={u} i={station} ores={ores} channel={channel} onOre={pickOre} />}

      {unmatched.length > 0 && (
        <Note>UEX ores that match no resource of this game version (shown under UEX's name, not linked): {unmatched.join(", ")}.</Note>
      )}
      <Methods u={u} d={d} />
    </div>
  );
}

function Matrix({ u, ores, order, onOre, onRef }: { u: RefineryData; ores: OreEntry[]; order: { i: number; s: RefineryData["stations"][number] }[]; onOre: (k: string) => void; onRef: (i: number) => void }) {
  const cells = useMemo(() => matrix(ores), [ores]);
  return (
    <TableFrame maxHeight="calc(100dvh - var(--hdr, 3.5rem) - 6rem)">
      <Table>
        <TableCaption>Refinery yield bonuses, player-reported to UEX: one row per refinery, one column per ore, the bonus in percent</TableCaption>
        <thead><TR>
          <TH className="sticky left-0 z-[3] text-left">Refinery</TH>
          <TH className="text-left">System</TH>
          {ores.map((o) => (
            <TH key={o.key} className="px-1 text-center">
              <button type="button" onClick={() => onOre(o.key)} className={cn(LINK, "rounded-sm font-semibold")} title={`${o.name}: every refinery, best first`}>{shortOre(o.name)}</button>
            </TH>
          ))}
        </TR></thead>
        <tbody>
          {order.map(({ i, s }) => (
            <TR key={s.k}>
              <TD className="sticky left-0 z-[1] bg-card text-left font-sans">
                <button type="button" onClick={() => onRef(i)} className={cn(LINK, "rounded-sm")} title={`${stationLabel(s)}: its ores, best first`}>{s.n}</button>
              </TD>
              <TD className="text-left font-sans text-muted">{s.s}</TD>
              {ores.map((o) => {
                const c = cells.get(i)?.get(o.key);
                return (
                  <TD key={o.key} className={cn("px-1 text-center", c ? bonusInk(c[0]) : "text-muted")}
                    title={c ? `${stationLabel(s)}, ${o.name}: ${bonusText(c[0])} (UEX, player-reported${c[1] ? `, last updated on UEX ${c[1]}` : ""})` : `${stationLabel(s)}, ${o.name}: not reported`}>
                    {c ? bonusText(c[0]) : <Dash />}
                  </TD>
                );
              })}
            </TR>
          ))}
        </tbody>
      </Table>
    </TableFrame>
  );
}

function OreView({ u, d, o, channel, onRef, onMineral, onResource }: {
  u: RefineryData; d: ResourcesData; o: OreEntry; channel: string; onRef: (i: number) => void; onMineral: (id: string) => void; onResource: (id: string) => void;
}) {
  const ranked = rankForOre(u, o);
  const best = ranked[0]?.value;
  const mineral = o.res ? findMineral(d, o.res) : undefined;
  return (
    <Card title={o.name} description={<>{ranked.length} refineries reported, best bonus first. <UexSource u={u} channel={channel} compact /></>}>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
        {mineral && <Jump onClick={() => onMineral(mineral.id)} title={`Where ${mineral.name} is mined`}>{mineral.name} on Mining</Jump>}
        {o.res && <Jump onClick={() => onResource(o.res!)} title={`${o.name}: forms, cargo and refining`}>{o.name} on Resources</Jump>}
        {!o.res && <span className="text-muted">UEX's name; no resource of this game version matches it.</span>}
      </div>
      <div className="overflow-x-auto rounded-lg border border-line-soft">
        <Table className="w-full">
          <TableCaption>Refineries for {o.name}: refinery, system, bonus, date last updated on UEX</TableCaption>
          <thead><TR>
            <TH className="text-left">Refinery</TH><TH className="text-left">System</TH>
            <TH title="Extra (or lost) refined yield in percent, player-reported to UEX">Bonus</TH>
            <TH className="text-left" title="The date this row was last updated on UEX (its date_modified field)">Updated on UEX</TH>
            <TH className="text-left max-sm:hidden"><span className="sr-only">Map</span></TH>
          </TR></thead>
          <tbody>
            {ranked.map((r) => {
              const href = stationMapHref(r.station, channel);
              return (
                <TR key={r.station.k}>
                  <TD className="px-2 text-left font-sans">
                    <Jump onClick={() => onRef(r.i)} title={`${stationLabel(r.station)}: its ores, best first`}>{r.station.n}</Jump>
                    {r.value === best && best > 0 && <Tag tone="nominal" className="ml-1.5" title="The highest bonus reported for this ore">Best</Tag>}
                  </TD>
                  <TD className="px-2 text-left font-sans text-muted">{r.station.s}</TD>
                  <TD className={cn("px-2", bonusInk(r.value))}>{bonusText(r.value)}</TD>
                  <TD className="px-2 text-left text-muted">{r.date ?? "not known"}</TD>
                  <TD className="px-2 text-left max-sm:hidden">{href ? <a className={LINK} href={href} title={`${stationLabel(r.station)} on the map`}>Map</a> : <Dash />}</TD>
                </TR>
              );
            })}
          </tbody>
        </Table>
      </div>
    </Card>
  );
}

function RefView({ u, i, ores, channel, onOre }: { u: RefineryData; i: number; ores: OreEntry[]; channel: string; onOre: (k: string) => void }) {
  const s = u.stations[i];
  const list = oresAt(ores, i);
  const href = stationMapHref(s, channel);
  return (
    <Card title={`${s.n} · ${s.s}`} description={<>{list.length} ores reported, best bonus first. <UexSource u={u} channel={channel} compact /></>}
      action={href ? <a className={OUT} href={href} title={`${stationLabel(s)} on the map`}>On the map <ExternalLink aria-hidden className="h-3 w-3" /></a> : undefined}>
      <div className="overflow-x-auto rounded-lg border border-line-soft">
        <Table className="w-full">
          <TableCaption>Ores at {stationLabel(s)}: ore, bonus, date last updated on UEX</TableCaption>
          <thead><TR>
            <TH className="text-left">Ore</TH>
            <TH title="Extra (or lost) refined yield in percent, player-reported to UEX">Bonus</TH>
            <TH className="text-left" title="The date this row was last updated on UEX (its date_modified field)">Updated on UEX</TH>
          </TR></thead>
          <tbody>
            {list.map((x) => (
              <TR key={x.ore.key}>
                <TD className="px-2 text-left font-sans"><Jump onClick={() => onOre(x.ore.key)} title={`${x.ore.name}: every refinery, best first`}>{x.ore.name}</Jump></TD>
                <TD className={cn("px-2", bonusInk(x.value))}>{bonusText(x.value)}</TD>
                <TD className="px-2 text-left text-muted">{x.date ?? "not known"}</TD>
              </TR>
            ))}
          </tbody>
        </Table>
      </div>
    </Card>
  );
}

function Methods({ u, d }: { u: RefineryData; d: ResourcesData }) {
  const methods = Array.isArray(d.methods) ? d.methods : [];
  if (!methods.length) return <Note>The refining methods were not in this build's game data.</Note>;
  const differs = methods.filter((m) => methodCheck(m, uexMethod(u, m.name)) === "differs").length;
  return (
    <Card title="Refining methods" description="The nine methods of the refinery screen, from the game files: their rating words for yield, cost and time. Beside them UEX's 1–3 ratings (player-reported); yield and cost are compared, speed is not (the game ranks the nine times 1–9).">
      <div className="overflow-x-auto rounded-lg border border-line-soft">
        <Table className="w-full">
          <TableCaption>Refining methods: name, yield, cost and time from the game files, then UEX's yield, cost and speed ratings</TableCaption>
          <thead><TR>
            <TH className="text-left">Method</TH><TH className="text-left">Yield</TH><TH className="text-left">Cost</TH><TH className="text-left">Time</TH>
            <TH className="text-left" title="UEX's yield / cost / speed ratings, 1 (low) to 3 (high), player-reported">UEX yield / cost / speed</TH>
          </TR></thead>
          <tbody>
            {methods.map((m) => {
              const x = uexMethod(u, m.name), check = methodCheck(m, x);
              return (
                <TR key={m.name}>
                  <TD className="px-2 text-left font-sans">{m.name}</TD>
                  <TD className="px-2 text-left font-sans">{m.yield ?? <Dash />}</TD>
                  <TD className="px-2 text-left font-sans">{m.cost ?? <Dash />}</TD>
                  <TD className="px-2 text-left font-sans">{m.time ?? <Dash />}</TD>
                  <TD className="px-2 text-left">
                    {x ? `${x.y ?? "?"} / ${x.c ?? "?"} / ${x.s ?? "?"}` : <Dash />}
                    {check === "differs" && <Tag tone="warning" className="ml-1.5" title="UEX's yield or cost rating does not match the game's rating word for this method; the game words are the authority">Differs</Tag>}
                  </TD>
                </TR>
              );
            })}
          </tbody>
        </Table>
      </div>
      <Note>
        The words are the game's. No record ties a method to an ore, and the yield, cost and time numbers are worked out on the game servers.
        {" "}UEX's yield and cost ratings are compared with the game's words (Low, Moderate, High as 1, 2, 3); speed is not compared, since the game
        ranks the nine times 1–9 and UEX rates speed 1–3.
        {differs > 0 && <> They differ for {differs} method{differs === 1 ? "" : "s"}: trust the game words.</>}
      </Note>
    </Card>
  );
}
