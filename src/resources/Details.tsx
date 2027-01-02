// Mining and resources page, the detail panels. MineralDetails: what the mineral refines into, its quality curve and
// the place overrides, the rock physics, every body or belt that spawns it with that place's quality, a rock line
// and the difficulty estimate, then the hand-placed spots (after the StarOrg Codex Mining detail). ResourceDetails:
// group, density, raw and refined forms, quality, volatility, cargo items and the refining methods. A number the
// files do not hold says "not known". Both link on: the other tab, the Map's mining tab, the Blueprints page.
import { ChevronRight, ExternalLink } from "lucide-react";
import { useState, type ReactNode } from "react";
import { PaneHeading } from "../blueprints/bits.tsx";
import { Note } from "../ui/Card.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { Dash, Table, TableCaption, TD, TH, TR } from "../ui/Table.tsx";
import { Tag } from "../ui/Tag.tsx";
import { cn } from "../ui/tokens.ts";
import {
  blueprintsWithHref, curveOf, curveSource, curveText, difficultyText, findResource, fullScale, GRADE_LABEL, HIGH, kindLabel, mapOreHref, numText, pctText,
  physicsOf, placeName, rangeText, scaleNote, shareText, sortPlaces, spotName, topSteps, type Curve, type Grade, type Mineral, type Place,
  type PlaceSort, type Resource, type ResourcesData,
} from "./data.ts";
import { BestRefineries, TAP } from "./BestRefineries.tsx";
import type { RefineryData } from "./refining.ts";

const LINK = "text-accent-300 underline-offset-2 hover:underline";
const OUT = "inline-flex w-fit items-center gap-1 rounded-md border border-line bg-elevated/50 px-2 py-1 text-xs text-accent-300 hover:border-accent pointer-coarse:min-h-11";
export const GRADE_INK: Record<Grade, string> = { easy: "text-nominal-ink", medium: "text-warning-ink", hard: "text-critical-ink" };
const SPOTS_FIRST = 12;

const Quiet = ({ children }: { children: ReactNode }) => <p className="m-0 text-xs leading-relaxed text-muted">{children}</p>;
const Line = ({ children }: { children: ReactNode }) => <p className="m-0 text-[13px] leading-relaxed">{children}</p>;
/** a link that stays on the page (the other tab, another row) */
const Jump = ({ onClick, title, children }: { onClick: () => void; title?: string; children: ReactNode }) => (
  <button type="button" onClick={onClick} title={title} className={cn(LINK, TAP, "rounded-sm text-left")}>{children}</button>
);
const Out = ({ href, title, children }: { href: string; title?: string; children: ReactNode }) => (
  <a href={href} title={title} className={OUT}>{children} <ExternalLink aria-hidden className="h-3 w-3" /></a>
);
const stepsText = (c: Curve): string => c.steps.map((s) => `${s[0]}${s[1] !== null ? ` (${pctText(s[1])})` : ""}`).join(" · ");

/** the curves of a mineral or a resource: the base one with its shown steps, then each place override */
function Quality({ curves, places }: { curves: Curve[]; places?: boolean }) {
  const base = curves.find((c) => c.loc === null), over = curves.filter((c) => c.loc !== null);
  if (!base && !over.length) return <Quiet>Not known: no quality curve in the game data.</Quiet>;
  return (
    <div className="flex flex-col gap-1">
      {base && <Line>Base curve: rolls {curveText(base)}{base.high !== null && <> · <b className="font-semibold">{pctText(base.high)}</b> of rolls at {HIGH} or more (est.)</>}</Line>}
      {base && base.steps.length > 0 && <Quiet>Shows as {stepsText(base)}</Quiet>}
      {over.map((o) => (
        <Line key={o.loc}>
          <span className="font-medium">{o.loc}</span> override: rolls {curveText(o)}{o.high !== null && <> · {pctText(o.high)} at {HIGH} or more (est.)</>}
          {places && <span className="text-muted"> · {o.places ? `applies to ${o.places} place${o.places === 1 ? "" : "s"} below` : "no body or belt of the mining data is that place, so it is applied to no row"}</span>}
        </Line>
      ))}
      {base && !over.length && <Quiet>No place override: every place rolls the base curve.</Quiet>}
    </div>
  );
}

// ---------------------------------------------------------------- mineral

export interface MineralDetailsProps {
  /** open a body or belt on the Planets tab */
  onPlace?: (loc: string) => void;
  d: ResourcesData;
  m: Mineral;
  channel: string;
  /** show a resource on the Resources tab */
  onResource: (id: string) => void;
  /** UEX refinery bonuses (null: not loaded) */
  uex?: RefineryData | null;
  /** open the Refining tab on one ore */
  onRefining?: (ore: string) => void;
  /** open the Calculator on this mineral (its charge window; the rock's scanner values are the player's to enter) */
  onCalc?: (id: string) => void;
}

export function MineralDetails({ d, m, channel, onResource, uex = null, onRefining, onCalc, onPlace }: MineralDetailsProps) {
  const [sort, setSort] = useState<PlaceSort>("common");
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const [allSpots, setAllSpots] = useState(false);
  const places = sortPlaces(m, sort);
  const key = (p: Place) => `${p.ore}|${p.loc}|${p.rock}`;
  const spots = allSpots ? m.spots : m.spots.slice(0, SPOTS_FIRST);
  const refined = m.refined ? findResource(d, m.refined.id) : undefined;
  const used = refined?.bps ? refined : m.res ? findResource(d, m.res) : undefined;
  // the map opens one star system: the one with most of this mineral's places
  const sysCount = new Map<string, number>();
  for (const p of m.places) if (p.sys) sysCount.set(p.sys, (sysCount.get(p.sys) ?? 0) + 1);
  const mapSys = [...sysCount].sort((a, b) => b[1] - a[1])[0]?.[0];
  const physics = d.counts.physics;

  return (
    <div className="flex flex-col gap-5 text-sm">
      <div className="flex flex-col gap-2">
        <p className="m-0 text-xs text-muted">
          {m.kinds.map(kindLabel).join(", ") || "No place in the mining data"}{m.tier ? ` · ${m.tier}` : ""} · <span className="font-mono select-all">{m.ores.join(", ") || m.id}</span>
        </p>
        <div className="flex flex-wrap gap-2">
          {m.map[0] && mapSys && <Out href={mapOreHref({ ore: m.map[0], sys: mapSys, channel })} title={`Show where ${m.name} is mined on the ${mapSys} map`}>On the map</Out>}
          {used?.bps ? <Out href={blueprintsWithHref({ mat: used.name, channel })} title={`Crafting blueprints whose recipe names ${used.name}`}>{used.bps} blueprint{used.bps === 1 ? "" : "s"} use {used.name}</Out> : null}
        </div>
      </div>

      <section aria-labelledby="m-refined" className="flex flex-col gap-1.5">
        <PaneHeading id="m-refined">Raw to refined</PaneHeading>
        {m.refined ? (
          <>
            <Line>Refines into <Jump onClick={() => onResource(m.refined!.id)} title={`Show ${m.refined.name} on the Resources tab`}>{m.refined.name}</Jump>.</Line>
            <Quiet>Refining yield: not in the game files. Yields, costs and times are worked out on the game servers; the refinery bonuses below are player-reported.</Quiet>
          </>
        ) : <Quiet>The game data names no refined form: it is sold as it is.</Quiet>}
        {m.res && <Line>Group, density and cargo: <Jump onClick={() => onResource(m.res!)} title={`Show ${m.name} on the Resources tab`}>{m.name} on Resources</Jump></Line>}
      </section>

      {m.refined && m.res && onRefining && <BestRefineries u={uex} d={d} ids={[m.res]} channel={channel} onOpen={onRefining} />}

      <section aria-labelledby="m-quality" className="flex flex-col gap-1.5">
        <PaneHeading id="m-quality">Quality</PaneHeading>
        <Quality curves={m.curves} places />
      </section>

      <section aria-labelledby="m-physics" className="flex flex-col gap-1.5">
        <PaneHeading id="m-physics">Rock physics</PaneHeading>
        {m.elements.length ? (
          <>
            {m.elements.map((e) => (
              <Line key={e.ore}>
                {m.elements.length > 1 && <><span className="font-mono text-[11px] text-muted">{e.ore}</span> · </>}
                resistance {numText(e.res, 3)} · instability {numText(e.inst, 2)} · optimal window at {e.mid !== null ? pctText(e.mid) : "–"}
                {e.rand ? ` (± ${pctText(e.rand)})` : ""}, thinness {numText(e.thin, 3)}{e.boom !== null && ` · explosion ×${numText(e.boom, 2)}`}
                {e.d && <> · <span className={GRADE_INK[e.d.g]} title={difficultyText(e)}>{GRADE_LABEL[e.d.g]}</span></>}
              </Line>
            ))}
            <Quiet>From the MineableElement records. Rock mass is not in them: it is rolled when a rock spawns.</Quiet>
            {onCalc && m.kinds.includes("ship") && (
              <Line><Jump onClick={() => onCalc(m.id)} title={`Open the Calculator on ${m.name}: enter a rock's mass, resistance and instability from your scanner to see if your lasers can break it`}>Check a {m.name} rock in the Calculator</Jump></Line>
            )}
          </>
        ) : <Quiet>{physics ? "Not known: no MineableElement record for this ore." : "Not known: the mining physics were not in this build's data."}</Quiet>}
      </section>

      <section aria-labelledby="m-places" className="flex flex-col gap-2">
        <PaneHeading id="m-places" extra={m.places.length ? <span className="font-mono tabular-nums text-fg/85">{m.places.length}</span> : undefined}>Where found</PaneHeading>
        {m.places.length > 1 && (
          <SegmentedControl aria-label="Sort places" size="xs" value={sort} onValueChange={setSort} className="w-fit"
            options={[
              { value: "common", label: "Most common", title: "By mining kind, then spawn weight" },
              { value: "quality", label: "Best quality", title: `Highest estimated chance of a roll at ${HIGH} or more first; rows with a quality scale below 1 or an unknown curve after the others` },
            ]} />
        )}
        {!m.places.length ? (
          <Quiet>{m.spots.length ? "No body or belt spawns it: only the spots below place it." : "Not known: no body, belt or spot in the mining data places it."}</Quiet>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-line-soft">
            <Table className="w-full">
              <TableCaption>Places that spawn {m.name}: body or belt, kind, quality curve, share of rolls at {HIGH} or more, difficulty</TableCaption>
              <thead><TR>
                <TH className="w-7 px-0"><span className="sr-only">Details</span></TH>
                <TH className="text-left">Body or belt</TH>
                <TH className="text-left">Kind</TH>
                <TH className="text-left" title="The place's quality curve: an override for the place, else the base curve">Quality</TH>
                <TH title={`Estimated share of rolls at ${HIGH} or more on this place's curve (a normal curve cut to its range; quality scales not applied)`}>≥ {HIGH}</TH>
                <TH className="text-left" title="An estimate from resistance, instability and the charge window">Difficulty</TH>
              </TR></thead>
              <tbody>
                {places.map((p) => {
                  const k = key(p), on = open.has(k), c = curveOf(m, p), e = physicsOf(m, p), full = fullScale(p), top = topSteps(c);
                  const note = scaleNote(p);
                  return [
                    <TR key={k}>
                      <TD className="px-0 text-center">
                        <button type="button" aria-expanded={on} aria-label={`${on ? "Hide" : "Show"} the rock at ${placeName(p)}`}
                          onClick={() => setOpen((s) => { const n = new Set(s); if (on) n.delete(k); else n.add(k); return n; })}
                          className="inline-grid h-7 w-7 place-items-center rounded-sm text-muted hover:text-fg pointer-coarse:h-11 pointer-coarse:w-9">
                          <ChevronRight aria-hidden className={cn("h-3.5 w-3.5 transition-transform motion-reduce:transition-none", on && "rotate-90")} />
                        </button>
                      </TD>
                      <TD className="px-2 text-left font-sans" title={p.loc}>{onPlace && d.planets?.some((x) => x.id === p.loc) ? <button type="button" className="text-left text-accent-300 underline-offset-2 hover:underline" title={`What spawns on ${p.place}, by biome`} onClick={() => onPlace(p.loc)}>{placeName(p)}</button> : placeName(p)}</TD>
                      <TD className="px-2 text-left font-sans text-muted">{kindLabel(p.kind)}</TD>
                      <TD className="px-2 text-left" title={curveText(c)}>
                        {rangeText(c)}{" "}
                        {p.src === "override" ? <Tag tone="info" title={curveSource(m, p)}>{(c?.loc ?? "").replace(/ System$/, "")}</Tag>
                          : p.src === "unknown" ? <Tag tone="warning" dashed title={curveSource(m, p)}>?</Tag> : null}
                      </TD>
                      <TD className={cn("px-2", !full && "text-muted")} title={note ?? undefined}>{pctText(c?.high)}{full ? "" : "*"}</TD>
                      <TD className={cn("px-2 text-left font-sans", e?.d ? GRADE_INK[e.d.g] : "text-muted")} title={e ? difficultyText(e) : undefined}>{e?.d ? GRADE_LABEL[e.d.g] : "Not known"}</TD>
                    </TR>,
                    on && (
                      <TR key={`${k}+`}>
                        <TD colSpan={6} className="bg-void/40 px-3 py-2 text-left font-sans whitespace-normal">
                          <div className="flex flex-col gap-1 text-xs leading-relaxed">
                            <p className="m-0"><b className="font-semibold">Quality here:</b> rolls {curveText(c)} ({p.src === "unknown" ? "curve not known, base shares shown" : curveSource(m, p)}){c?.high != null && ` · ${pctText(c.high)} of rolls at ${HIGH} or more (est.)`}</p>
                            {top.top.length > 0 && <p className="m-0">Best rolls: {top.top.map((s) => `${s[0]} → ${s[1] !== null ? pctText(s[1]) : "not known"}`).join(" · ")}{top.share !== null && ` (together ${pctText(top.share)}, est.)`}</p>}
                            {note && <p className="m-0 text-warning-ink">* Quality scale ×{p.qs.join(", ×")} in this rock: the data does not say how the game applies it, so the real share may be lower.</p>}
                            <p className="m-0 text-muted">Rock: {p.tier ?? "tier not known"} · {kindLabel(p.kind)}-mined · {m.name} {shareText(p.min, p.max)}{p.with.length > 0 && ` · also ${p.with.join(", ")}`}{p.sig !== null && ` · signature ${numText(p.sig, 0)}`}{p.share !== null && ` · spawn weight ${numText(p.share, 4)}`}</p>
                            <p className="m-0 text-muted">Difficulty (estimate): {e?.d ? `${GRADE_LABEL[e.d.g]} · ${difficultyText(e)}` : `not known: ${physics ? "no physics record for this ore" : "the mining physics were not in this build's data"}`}.</p>
                            <p className="m-0 font-mono text-[11px] text-muted select-all">{p.rock}</p>
                          </div>
                        </TD>
                      </TR>
                    ),
                  ];
                })}
              </tbody>
            </Table>
          </div>
        )}
        {m.places.some((p) => !fullScale(p)) && <Quiet>* The rock scales quality below 1 there; how the game applies the scale is not in the data.</Quiet>}
      </section>

      {m.spots.length > 0 && (
        <section aria-labelledby="m-spots" className="flex flex-col gap-2">
          <PaneHeading id="m-spots" extra={<span className="font-mono tabular-nums text-fg/85">{m.spots.length}</span>}>Hand-placed spots</PaneHeading>
          <div className="overflow-x-auto rounded-lg border border-line-soft">
            <Table className="w-full">
              <TableCaption>Spots that place {m.name}: spot, spawn point, share of its slots</TableCaption>
              <thead><TR><TH className="text-left">Spot</TH><TH className="text-left">Spawn point</TH><TH title="Share of the spawn point's slots that place this rock">Slot share</TH></TR></thead>
              <tbody>
                {spots.map((s, i) => (
                  <TR key={i}>
                    <TD className="max-w-[14rem] truncate px-2 text-left font-sans" title={s.area}>{spotName(s)}</TD>
                    <TD className="max-w-[12rem] truncate px-2 text-left font-sans text-muted" title={s.configs.join(", ")}>{s.configs.join(", ") || <Dash />}</TD>
                    <TD className="px-2">{pctText(s.share)}</TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          </div>
          {m.spots.length > SPOTS_FIRST && <Jump onClick={() => setAllSpots((x) => !x)}>{allSpots ? "Show fewer" : `Show all ${m.spots.length} spots`}</Jump>}
          <Quiet>Spots roll the base curve: the data does not say which system a spot is in, so no override is applied. Spot names are the files' own (slot presets), not place names.</Quiet>
        </section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- resource

export interface ResourceDetailsProps {
  d: ResourcesData;
  r: Resource;
  channel: string;
  onResource: (id: string) => void;
  /** show a mineral on the Mining tab */
  onMineral: (id: string) => void;
  uex?: RefineryData | null;
  onRefining?: (ore: string) => void;
}

export function ResourceDetails({ d, r, channel, onResource, onMineral, uex = null, onRefining }: ResourceDetailsProps) {
  const mineral = r.mineral ? d.minerals.find((m) => m.id === r.mineral) : undefined;
  const refines = !!r.refined || !!r.rawFrom?.length;
  const volatile = (r.vol ?? 0) > 0;
  return (
    <div className="flex flex-col gap-5 text-sm">
      <div className="flex flex-col gap-2">
        <p className="m-0 text-xs text-muted">{r.group}{r.sub ? ` · ${r.sub}` : ""}{r.tier ? ` · ${r.tier}` : ""} · <span className="font-mono select-all">{r.id}</span></p>
        {r.desc && <p className="m-0 text-[13px] leading-relaxed text-fg/85">{r.desc}</p>}
        <div className="flex flex-wrap gap-2">
          {r.bps ? <Out href={blueprintsWithHref({ mat: r.name, channel })} title={`Crafting blueprints whose recipe names ${r.name}`}>Used by {r.bps} blueprint{r.bps === 1 ? "" : "s"}</Out> : null}
        </div>
      </div>

      <section aria-labelledby="r-forms" className="flex flex-col gap-1.5">
        <PaneHeading id="r-forms">Raw and refined</PaneHeading>
        {r.refined && <Line>Refines into <Jump onClick={() => onResource(r.refined!.id)}>{r.refined.name}</Jump>.</Line>}
        {r.rawFrom?.length ? <Line>Refined from {r.rawFrom.map((x, i) => <span key={x.id}>{i > 0 && ", "}<Jump onClick={() => onResource(x.id)}>{x.name}</Jump></span>)}.</Line> : null}
        {!refines && <Quiet>Neither a raw nor a refined form in the game data.</Quiet>}
        {mineral && <Line>Where it is mined: <Jump onClick={() => onMineral(mineral.id)} title={`Show ${mineral.name} on the Mining tab`}>{mineral.name} on Mining</Jump> <span className="text-muted">({mineral.places.length} place{mineral.places.length === 1 ? "" : "s"}{mineral.spots.length ? `, ${mineral.spots.length} spot${mineral.spots.length === 1 ? "" : "s"}` : ""})</span></Line>}
        <Line>Density: {r.density !== undefined ? `${numText(r.density, 3)} g/cm³` : <span className="text-muted">not stated (the record keeps the default 1)</span>}</Line>
      </section>

      {refines && onRefining && <BestRefineries u={uex} d={d} ids={r.refined ? [r.id] : (r.rawFrom ?? []).map((x) => x.id)} channel={channel} onOpen={onRefining} />}

      {r.curves?.length ? (
        <section aria-labelledby="r-quality" className="flex flex-col gap-1.5">
          <PaneHeading id="r-quality">Quality</PaneHeading>
          <Quality curves={r.curves} />
        </section>
      ) : null}

      {(r.vol !== undefined || r.decay !== undefined) && (
        <section aria-labelledby="r-vol" className="flex flex-col gap-1.5">
          <PaneHeading id="r-vol">Volatility</PaneHeading>
          <Line>Volatility factor {numText(r.vol, 3)}{r.decay !== undefined && <> · loses {numText(r.decay, 4)} health per second while carried</>}</Line>
          {volatile && d.damage.map((g, i) => (
            <Quiet key={i}>Cargo damage ({g.configs.join(", ")}): impacts under {numText(g.minSpeed, 1)} m/s do nothing; damage counts {numText(g.grace, 0)} s after loading; an explosion does {numText(g.boom, 0)} damage over {numText(g.rMin, 1)}–{numText(g.rMax, 1)} m.</Quiet>
          ))}
        </section>
      )}

      <section aria-labelledby="r-cargo" className="flex flex-col gap-2">
        <PaneHeading id="r-cargo">Cargo items</PaneHeading>
        {r.cargo?.length ? (
          <div className="overflow-x-auto rounded-lg border border-line-soft">
            <Table className="w-full">
              <TableCaption>Cargo items that hold {r.name}: name, class, type, capacity</TableCaption>
              <thead><TR><TH className="text-left">Item</TH><TH className="text-left">Type</TH><TH title="Capacity of one item, in SCU">SCU</TH></TR></thead>
              <tbody>
                {r.cargo.map((c) => (
                  <TR key={c.cls}>
                    <TD className="px-2 text-left font-sans" title={c.cls}>{c.name}</TD>
                    <TD className="px-2 text-left font-sans text-muted">{c.kind || <Dash />}</TD>
                    <TD className="px-2">{c.scu != null ? numText(c.scu, 3) : <Dash />}</TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          </div>
        ) : <Quiet>No cargo item in the files holds it.</Quiet>}
      </section>

      {refines && d.methods.length > 0 && (
        <section aria-labelledby="r-methods" className="flex flex-col gap-2">
          <PaneHeading id="r-methods">Refining methods</PaneHeading>
          <div className="overflow-x-auto rounded-lg border border-line-soft">
            <Table className="w-full">
              <TableCaption>Refining methods: name, yield, cost and speed ratings</TableCaption>
              <thead><TR><TH className="text-left">Method</TH><TH className="text-left">Yield</TH><TH className="text-left">Cost</TH><TH className="text-left">Speed</TH></TR></thead>
              <tbody>
                {d.methods.map((x) => (
                  <TR key={x.name}>
                    <TD className="px-2 text-left font-sans">{x.name}</TD>
                    <TD className="px-2 text-left font-sans">{x.yield ?? <Dash />}</TD>
                    <TD className="px-2 text-left font-sans">{x.cost ?? <Dash />}</TD>
                    <TD className="px-2 text-left font-sans">{x.time ?? <Dash />}</TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          </div>
          <Note>The ratings are the refinery screen's words. No record ties a method to a resource, and the yield, cost and time numbers are worked out on the game servers.{onRefining && <> UEX's ratings beside them: <Jump onClick={() => onRefining(r.refined ? r.id : r.rawFrom?.[0]?.id ?? "")}>Refining tab</Jump>.</>}</Note>
        </section>
      )}

      <Quiet>Prices are not shown: they are player-reported, not in the game files.</Quiet>
    </div>
  );
}
