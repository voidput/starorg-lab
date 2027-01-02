// Mining and resources page, the Planets tab: pick a body or belt, see its biomes and what spawns in each, then every
// spawn of the body in one table. The files tie spawns to places in two ways (areas with multipliers; grounds with
// densities on Nyx I) and for most moons not at all: the tab says which. Pure parts in planets.ts.
import { ExternalLink } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { Alert } from "../ui/Alert.tsx";
import { Button } from "../ui/Button.tsx";
import { Card, InsetPanel, Note } from "../ui/Card.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { Highlight } from "../ui/Highlight.tsx";
import { Select } from "../ui/Select.tsx";
import { Dash, Table, TableCaption, TableFrame, TBody, TD, TH, THead, TR } from "../ui/Table.tsx";
import { Tag } from "../ui/Tag.tsx";
import { cn } from "../ui/tokens.ts";
import { LINK } from "./BestRefineries.tsx";
import { numText, pctText, type ResourcesData } from "./data.ts";
import {
  bestIn, filterPlanets, missingText, planetGroups, rocksFor, rowMatches, shortName, signatureOf, SPAWN_KINDS, spawnsIn, timesText,
  type Biome, type Here, type Planet, type Spawn,
} from "./planets.ts";
import type { ResourcesState } from "./state.ts";

export interface PlanetsTabProps {
  d: ResourcesData; channel: string; st: ResourcesState; set: (p: Partial<ResourcesState>) => void;
  onMineral: (id: string) => void; onResource: (id: string) => void;
}
type Open = (s: Spawn) => (() => void) | undefined;

export function PlanetsTab({ d, channel, st, set, onMineral, onResource }: PlanetsTabProps) {
  const all = d.planets ?? [];
  const sysKey = st.sys.join(",");
  const list = useMemo(() => filterPlanets(all, { q: st.q, sys: st.sys }), [all, st.q, sysKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const groups = useMemo(() => planetGroups(list), [list]);
  const names = useMemo(() => new Map(d.minerals.map((m) => [m.id, shortName(m.name)])), [d]);

  const p = list.find((x) => x.id === st.p) ?? groups[0]?.rows[0];
  // a link may open a place far down the side list: scroll the list (not the page) to it
  const nav = useRef<HTMLElement>(null);
  const shown = p?.id;
  useEffect(() => {
    const box = nav.current, el = box?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!box || !el) return;
    const a = box.getBoundingClientRect(), b = el.getBoundingClientRect();
    if (b.top < a.top || b.bottom > a.bottom) box.scrollTop += b.top - a.top - a.height / 2;
  }, [shown]);

  if (!all.length) return <Alert tone="warning" title="No planet data for this version">This version's file does not say what spawns where. Try the other game version.</Alert>;
  const scan = signatureOf(st.q);
  if (!p) {
    return (
      <Card>
        <EmptyState title="Nothing matches" action={<Button size="xs" onClick={() => set({ q: "", sys: [] })}>Clear search and filters</Button>}>
          {scan !== null ? `No rock, alone or in a cluster of one kind, adds up to ${numText(scan)}.` : "No body, biome or resource has that name here."}
        </EmptyState>
      </Card>
    );
  }
  const bad = !!st.p && !all.some((p) => p.id === st.p);
  const open: Open = (s) => (s.m ? () => onMineral(s.m!) : s.r ? () => onResource(s.r!) : undefined);

  return (
    <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[13rem_minmax(0,1fr)]">
      <div className="lg:hidden">
        <Select aria-label="Planet, moon or belt" value={p.id} onValueChange={(id) => set({ p: id })} className="w-full"
          options={groups.flatMap((g) => g.rows.map((x) => ({ value: x.id, label: x.name, group: g.label })))} />
      </div>
      <nav ref={nav} aria-label="Planets, moons and belts" className="card max-h-[calc(100dvh-var(--hdr,3.5rem)-9.5rem)] overflow-y-auto p-2 max-lg:hidden">
        {groups.map((g) => (
          <div key={g.label} className="mb-2 last:mb-0">
            <h3 className="m-0 px-2 py-1 text-xs font-medium text-muted">{g.label}</h3>
            <ul className="m-0 list-none p-0">
              {g.rows.map((x) => (
                <li key={x.id}>
                  <button type="button" aria-current={x.id === p.id ? "true" : undefined} onClick={() => set({ p: x.id })}
                    className={cn("flex w-full items-baseline justify-between gap-2 rounded-md px-2 py-1 text-left text-[13px] hover:bg-elevated",
                      x.id === p.id && "bg-elevated font-medium text-accent-300")}>
                    <span className="min-w-0 truncate"><Highlight text={x.name} q={st.q} /></span>
                    {x.biomes.length > 0 && <span className="shrink-0 text-[11px] text-muted" title={`${x.biomes.length} ${x.rules === "ground" ? "ground types" : "biomes"} with their own spawns`}>{x.biomes.length}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="flex min-w-0 flex-col gap-3">
        {bad && <Alert tone="warning" title="Place not in this build" action={<Button size="xs" variant="ghost" onClick={() => set({ p: "" })}>Dismiss</Button>}>Nothing here is called <span className="font-mono text-xs">{st.p}</span>; showing {p.name}.</Alert>}
        {scan !== null && <ScanAnswer p={p} scan={scan} />}
        <Body p={p} q={st.q} channel={channel} open={open} names={names} stale={p.rules === "areas" && !!d.areasBuild && d.areasBuild !== d.build ? d.areasBuild : null} />
      </div>
    </div>
  );
}

function ScanAnswer({ p, scan }: { p: Planet; scan: number }) {
  const hits = p.rows.flatMap((s) => { const c = s.n ? rocksFor(s, scan) : null; return c ? [{ s, c }] : []; }).sort((a, b) => a.c - b.c);
  return (
    <Alert tone="info" title={`Scanner reads ${numText(scan)} on ${p.name}`}>
      {hits.length ? <>It can be {hits.map((h, i) => <span key={h.s.k + h.s.n}>{i ? ", or " : ""}<b>{h.c} × {shortName(h.s.n)}</b></span>)}. </> : <>Nothing that spawns here adds up to it. </>}
      A cluster shows the sum of its rocks: that is how the scanner is known to behave, not a number in the files.
    </Alert>
  );
}

function Body({ p, q, channel, open, names, stale }: { p: Planet; q: string; channel: string; open: Open; names: Map<string, string>; stale: string | null }) {
  const belt = p.type === "Belt", ground = p.rules === "ground";
  const kinds = SPAWN_KINDS.filter((k) => p.rows.some((s) => s.n && s.k === k.id));
  return (
    <>
      <Card id="s-planet" title={p.name}
        description={[belt ? "Belt or asteroid field" : p.type, p.sys].filter(Boolean).join(" · ")}
        action={belt || !p.sys ? undefined : (
          <a className={cn(LINK, "inline-flex items-center gap-1 text-xs")} href={`./map.html?channel=${encodeURIComponent(channel)}&sys=${encodeURIComponent(p.sys)}&sel=${encodeURIComponent(p.id)}`}>
            On the map <ExternalLink aria-hidden className="h-3 w-3" />
          </a>
        )}>
        {p.rules === "areas" && <p className="m-0 max-w-[75ch] text-sm">{p.name} has {p.biomes.length === 1 ? "one biome" : `${p.biomes.length} biomes`} with different spawns. Everywhere else, all of the table below can spawn.</p>}
        {ground && <p className="m-0 max-w-[75ch] text-sm">{p.name} ties every spawn to a rock, soil or plant cover. A higher density should mean more of it, but the files state no unit, so compare only within one mining kind.</p>}
        {!p.rules && <p className="m-0 max-w-[75ch] text-sm">{belt ? "Belts have no biomes: everything below can spawn anywhere in it." : `The game files give no biome rule for ${p.name}: they list what spawns, not where on the surface.`}</p>}
        {stale && <Note>Biome rules read from build {stale}; the rest of the page is newer.</Note>}
        {p.biomes.length > 0 && (
          <div className="mt-3 grid min-w-0 gap-2 sm:grid-cols-2 2xl:grid-cols-3">
            {p.biomes.map((b) => <BiomePanel key={b.n} p={p} b={b} q={q} open={open} />)}
          </div>
        )}
        {p.land.length > 0 && <Note><b>Landforms:</b> {p.land.join(", ")}. The files do not link these to spawns.</Note>}
      </Card>
      <Card id="s-spawns" title={belt ? "What spawns here" : `Everything on ${p.name}`}>
        <TableFrame>
          <Table>
            <TableCaption>{`What spawns on ${p.name}: share of its mining kind, where it is best, other minerals in the rock, rocks per patch, scanner signature`}</TableCaption>
            <THead>
              <TR>
                <TH className="text-left">Resource</TH>
                {!ground && <TH title="Share of the spawns of its own kind on this body. Kinds do not compare with each other">Share</TH>}
                {p.rules && <TH className="text-left">{ground ? "Ground" : "Biome"}</TH>}
                <TH className="text-left" title="Other minerals the same rock can hold">Also in the rock</TH>
                {!ground && <TH title="Average rocks in one patch (estimate)">Patch</TH>}
                <TH title="Scanner signature of one rock">Signature</TH>
              </TR>
            </THead>
            {kinds.map((k) => (
              <TBody key={k.id}>
                <TR><TH className="static h-7 text-left" scope="rowgroup" colSpan={6} title={k.hint}>{k.label}</TH></TR>
                {p.rows.map((s, i) => (s.n && s.k === k.id ? (
                  <TR key={i}>
                    <TD className="text-left"><Name s={s} q={q} open={open} />{s.tier && <span className="text-xs text-muted"> {s.tier}</span>}</TD>
                    {!ground && <TD>{s.share === null ? <Dash /> : pctText(s.share)}</TD>}
                    {p.rules && <TD className="text-left min-w-[9rem] whitespace-normal font-sans text-xs">{bestIn(p, i) || <span className="text-muted">anywhere</span>}</TD>}
                    <TD className="text-left whitespace-normal font-sans text-xs text-muted">{s.with.length ? s.with.map((id) => names.get(id) ?? id).join(", ") : <Dash />}</TD>
                    {!ground && <TD>{s.patch === null ? <Dash /> : numText(s.patch, 1)}</TD>}
                    <TD>{s.sig === null ? <Dash /> : numText(s.sig, 0)}</TD>
                  </TR>
                ) : null))}
              </TBody>
            ))}
          </Table>
        </TableFrame>
      </Card>
    </>
  );
}

function BiomePanel({ p, b, q, open }: { p: Planet; b: Biome; q: string; open: Open }) {
  const here = spawnsIn(p, b), gone = missingText(p, b);
  return (
    <InsetPanel className="p-3">
      <div className="flex items-center gap-2">
        <h3 className="m-0 text-sm font-semibold"><Highlight text={b.n} q={q} /></h3>
        {here.length > 0 && b.all !== 1 && <Tag tone={b.all > 1 ? "nominal" : "warning"} title={`${timesText(b.all)} the chance elsewhere on the body, for everything that spawns here`}>everything {timesText(b.all)}</Tag>}
      </div>
      {b.look.length > 0 && <p className="m-0 mt-0.5 text-xs text-muted" title={b.look.join(", ")}>Look for: {b.look.slice(0, 5).join(", ")}</p>}
      {here.length === 0 ? <p className="m-0 mt-2 text-[13px]">Nothing spawns here.</p> : (
        <dl className="m-0 mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px]">
          {SPAWN_KINDS.map((k) => {
            const of = here.filter((h) => h.s.k === k.id);
            return of.length ? (
              <div key={k.id} className="contents">
                <dt className="text-xs leading-5 text-muted" title={k.hint}>{k.id === "plant" ? "Pick up" : k.label.replace("-mined", "")}</dt>
                <dd className="m-0 flex flex-wrap gap-x-3 gap-y-0.5">{of.map((h) => <Chip key={h.i} h={h} usual={b.all} q={q} open={open} />)}</dd>
              </div>
            ) : null;
          })}
        </dl>
      )}
      {gone && here.length > 0 && <p className="m-0 mt-2 text-xs text-muted">Not here: {gone}</p>}
    </InsetPanel>
  );
}

function Chip({ h, usual, q, open }: { h: Here; /** the biome's own multiplier, shown once in its heading */ usual: number; q: string; open: Open }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Name s={h.s} q={q} open={open} />
      {h.d !== null ? <span className="font-mono text-[11px] tabular-nums text-muted" title="Density in the planet's file">{numText(h.d, 4)}</span>
        : h.x !== usual && <Tag tone={h.x > usual ? "nominal" : "warning"} title={`${timesText(h.x)} the chance it has elsewhere on the body`}>{timesText(h.x)}</Tag>}
    </span>
  );
}

function Name({ s, q, open }: { s: Spawn; q: string; open: Open }) {
  const go = open(s), hit = q.trim() !== "" && rowMatches(s, q);
  const text = <span className={cn("font-sans", hit && "rounded-[3px] bg-warning/30 px-px text-fg")}>{shortName(s.n)}</span>;
  return go ? <button type="button" className={cn(LINK, "text-left text-[13px]")} onClick={go}>{text}</button> : <span className="text-[13px]">{text}</span>;
}
