// What you get: the spot (facts, law, hold, corridor, routes, map views), how to fly in, a
// position check from /showlocation, and target timing. Rendered only when there is a position.
import { Combobox } from "../../ui/Combobox.tsx";
import { Button } from "../../ui/Button.tsx";
import { SliderRow } from "../../ui/Slider.tsx";
import { Table, TableCaption, TableFrame, TBody, TD, TH, THead, TR } from "../../ui/Table.tsx";
import { cn, INK } from "../../ui/tokens.ts";
import type { ReactNode } from "react";
import { ChoiceDetail, ChoiceList, KindDot, LinkButton, ListChoice, Note, PanelSection, PasteBox, RemoveButton, Row, ShowLocationCommand, Warn } from "../bits";
import { LocationPicker } from "../components/LocationPicker";
import { formatDistance, formatDuration, formatKm, formatPercent } from "../lib/format";
import { speedAt, timeToReach } from "../lib/kinematics";
import { ARRIVAL_SLACK, arrivalOf } from "../lib/plan";
import { MAX_FLEET } from "../lib/share";
import type { Universe } from "../lib/types";
import { distance } from "../lib/vec";
import { RUN_SPEED, type Ready } from "../usePlanner";

type Tone = "good" | "warnish" | "bad";
const LAW_TONE: Record<Tone, string> = {
  good: "border-nominal/60 bg-nominal/5",
  warnish: "border-warning/60 bg-warning/5",
  bad: "border-critical/60 bg-critical/10",
};
const LAW_INK: Record<Tone, string> = { good: INK.nominal, warnish: INK.warning, bad: INK.critical };

/** One law / hold line: a coloured label, then what it means. */
const LawLine = ({ tone, label, children }: { tone: Tone; label: string; children: ReactNode }) => (
  <p className={cn("mt-2 mb-0 rounded-md border-l-2 px-2.5 py-1.5 text-xs leading-relaxed text-fg/90", LAW_TONE[tone])}>
    <b className={cn("mr-1.5 font-orbitron text-[10px] font-bold uppercase tracking-[0.08em]", LAW_INK[tone])}>{label}</b>
    {children}
  </p>
);

export function SpotTab({ p }: { p: Ready }) {
  const { leg, state, update, system, spotDampening, own, focusShip, ships, focus, hold, blockedBy, map, addShip } = p;
  if (!leg) return null;
  return (
    <PanelSection>
      <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[13px]">
        <dt className="text-muted">From {leg.dest.name}</dt>
        <dd className="m-0 text-right font-mono tabular-nums text-fg">{formatDistance(leg.distance)}</dd>
        <dt className="text-muted">Room for error</dt>
        <dd className={cn("m-0 text-right font-mono tabular-nums", leg.evaluation.margin < 0 ? INK.critical : "text-fg")}>
          {leg.evaluation.margin >= 0 ? `±${formatDistance(leg.evaluation.margin)}` : "none"}
        </dd>
        <dt className="text-muted">Coordinates</dt>
        <dd className="m-0 text-right">
          <button
            type="button"
            className="cursor-pointer rounded px-1 font-mono text-xs whitespace-nowrap tabular-nums text-accent-300 hover:bg-elevated hover:text-fg"
            title="Copy as x y z in metres"
            onClick={() => p.copy("coords", leg.snare.map((v) => Math.round(v)).join(" "))}
          >
            {p.copied === "coords" ? "copied" : `${leg.snare.map(formatKm).join(", ")} km`}
          </button>
        </dd>
      </dl>

      {(state.careArmistice || state.careComms) && (
        <div className="mt-1">
          {state.careArmistice &&
            (leg.security.armistice ? (
              <LawLine tone={leg.security.armistice.gap < state.standoff ? "bad" : "good"} label="Armistice">
                {leg.security.armistice.gap < 0
                  ? `Overlaps ${leg.security.armistice.body.name}'s zone by ${formatDistance(-leg.security.armistice.gap)}. Targets land inside it.`
                  : `${leg.security.armistice.body.name}'s zone is ${formatDistance(leg.security.armistice.gap)} from ${
                      spotDampening ? "you" : "the snare's edge"
                    }: about ${formatDuration(leg.security.armistice.gap / RUN_SPEED)} for a target running at ${RUN_SPEED} m/s.`}
                {leg.security.armistice.gap >= 0 && leg.security.armistice.gap < state.standoff && " Closer than your stand-off."}
              </LawLine>
            ) : (
              <LawLine tone="good" label="Armistice">No armistice zone in open space in {system.name}.</LawLine>
            ))}
          {state.careComms &&
            (leg.security.jammedBy.length > 0 ? (
              <LawLine tone="good" label="Dark">
                Inside {leg.security.jammedBy[0].name}'s jammer dead zone ({formatDistance(leg.security.jammedBy[0].jammer ?? 0)}).
                Comm arrays do not see crime here.
              </LawLine>
            ) : leg.security.monitoredBy.length > 0 ? (
              <LawLine tone="warnish" label="Watched">
                Inside the monitored zone of {leg.security.monitoredBy.slice(0, 3).map((b) => b.name).join(", ")}
                {leg.security.monitoredBy.length > 3 ? ` and ${leg.security.monitoredBy.length - 3} more` : ""}. Crime here is
                reported unless the comm array is down.
                {leg.dest.jammer
                  ? ` ${leg.dest.name} jams monitoring within ${formatDistance(leg.dest.jammer)}; this spot is ${formatDistance(
                      Math.max(0, distance(leg.snare, leg.dest.pos) - leg.dest.jammer),
                    )} outside that.`
                  : ""}
              </LawLine>
            ) : (
              <LawLine tone="good" label="Dark">No monitored zone reaches this spot.</LawLine>
            ))}
        </div>
      )}

      {own && focusShip && (
        <LawLine tone={own.gap === 0 ? "good" : "warnish"} label="Dampener">
          {own.gap === 0
            ? `Yours (${formatDistance(focusShip.device.dampen)}) reaches past the snare's edge: a pulled target cannot spool again.`
            : `Pulled targets stop about ${formatDistance(leg.reach)} from you, ${formatDistance(own.gap)} beyond your ${formatDistance(
                focusShip.device.dampen,
              )} dampener. Close that gap before they spool again, or post a holding ship there.`}
          {own.gap > 0 && !ships.some((sh) => sh.role === "hold" && sh.supports === focus) && state.fleet.length < MAX_FLEET && (
            <>
              {" "}
              <LinkButton onClick={() => addShip("hold")}>Add a holding ship</LinkButton>
            </>
          )}
        </LawLine>
      )}

      {hold && (
        <LawLine tone={hold.always || hold.seconds >= 600 ? "good" : "warnish"} label="Holds">
          {hold.always
            ? `${hold.movers.flatMap((c) => c.places.filter((pl) => !pl.on).map((pl) => pl.name)).join(", ")} turn${hold.movers.length === 1 && hold.movers[0].places.length === 1 ? "s" : ""} with ${hold.movers.map((c) => c.body.name).join(", ")}, but this spot keeps its cover through it.`
            : `About ${formatDuration(hold.seconds)} around this moment, then the turn carries the lines off the spot (${hold.movers
                .flatMap((c) => c.places.filter((pl) => !pl.on).map((pl) => pl.name))
                .join(", ")} at up to ${formatDistance(hold.fastest * 60)} a minute). Set the turn again and re-plan.`}
          {hold.host && ` Parked here you are inside ${hold.host.name}'s rotating zone and turn with it; that is counted.`}
        </LawLine>
      )}

      {leg.corridor.feasible && !spotDampening && (!focusShip || focusShip.role === "lead" || focusShip.role === "split") && (
        <div className="mt-3">
          <SliderRow
            label="Where to sit"
            help="Where in the corridor to sit: 0 % is nearest the destination, 100 % farthest out."
            value={state.placement}
            min={0}
            max={1}
            step={0.005}
            fmt={(v) => `${Math.round(v * 100)} %`}
            onChange={(v) => update({ placement: v })}
          />
          <div className="mt-0.5 flex justify-between font-mono text-[11px] tabular-nums text-muted">
            <span>{formatDistance(leg.corridor.minDistance)}</span>
            <span>{formatDistance(leg.corridor.maxDistance)}</span>
          </div>
          <Note>
            Anywhere on this stretch catches every route. Closer to {leg.dest.name} leaves more room for error; farther
            out catches targets earlier.
          </Note>
        </div>
      )}

      <TableFrame className="mt-3" maxHeight="none">
        <Table className="w-full">
          <TableCaption>Routes into {leg.dest.name} and how much of each the spot covers</TableCaption>
          <THead>
            <tr>
              <TH className="text-left">Route</TH>
              <TH title={spotDampening ? "Distance from you to where this route drops out" : "Distance from the snare to the route's centre line"}>
                {spotDampening ? "Drops at" : "Off line"}
              </TH>
              <TH title="Width of the route's possible paths at that point">Width</TH>
              <TH>Cover</TH>
            </tr>
          </THead>
          <TBody>
            {leg.routes.map((route, index) => {
              const r = leg.evaluation.routes[index];
              const blocks = blockedBy.get(route.id);
              return (
                <TR key={route.id}>
                  <TD className="max-w-[11rem] text-left font-sans whitespace-normal">
                    <span className="text-fg">{route.label}</span>
                    {blocks && (
                      <span className="mt-0.5 block text-[11px] text-critical-ink" title={`The straight line passes through ${blocks.join(", ")}; the game will not plot this jump directly.`}>
                        blocked by {blocks.join(", ")}
                      </span>
                    )}
                    {route.via && route.via.length > 0 && (
                      <span
                        className="mt-0.5 block text-[11px] text-warning-ink"
                        title={`A body is in the way, so the game plots this jump through ${route.via.map((v) => v.name).join(", then ")}. The target drops out there and spools again.`}
                      >
                        stops at {route.via.length === 1 ? "the marker" : `${route.via.length} markers`} first
                        {leg.index === 0 && (
                          <>
                            {" · "}
                            <LinkButton
                              title={`Plan the catch at ${route.via[0].name} instead: everything on this plan that stops there first.`}
                              onClick={() => {
                                const stop = route.via?.[0]?.id;
                                if (!stop) return;
                                update({
                                  originIds: leg.routes.filter((rt) => rt.via?.[0]?.id === stop).map((rt) => rt.id),
                                  destIds: [stop],
                                  activeLeg: 0,
                                });
                              }}
                            >
                              catch it there
                            </LinkButton>
                          </>
                        )}
                      </span>
                    )}
                  </TD>
                  <TD>{formatDistance(r.offset)}</TD>
                  <TD>±{formatDistance(r.coneRadius)}</TD>
                  <TD className={r.coverage >= 1 ? undefined : INK.warning}>{formatPercent(r.coverage)}</TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </TableFrame>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <Button size="xs" onClick={() => map.current?.focusSnare()}>Zoom to {spotDampening ? "position" : "snare"}</Button>
        <Button size="xs" onClick={() => map.current?.fitPlan()}>Show routes</Button>
        <Button size="xs" onClick={() => map.current?.fitSystem()}>System</Button>
        <Button size="xs" onClick={() => map.current?.topDown()}>Top-down</Button>
        <Button size="xs" title="Lean the view over: what sits above and below a planet comes apart from it" onClick={() => map.current?.tilt()}>
          Tilt
        </Button>
      </div>
    </PanelSection>
  );
}

export function FlyTab({ p }: { p: Ready }) {
  const { leg, outFromDest, start, bodies, routesIn, approachIndex, setApproachIndex, myDrive, universe, state, update } = p;
  if (!leg) return null;
  return (
    <PanelSection title="Getting there">
      <Note className="mt-0">Quantum toward a marker and cut the drive early. Pick where you start, or see the closest lines from anywhere.</Note>
      {outFromDest && (
        <Note>
          No timing needed: from {leg.dest.name}, point at {outFromDest.toward.name} and fly until {leg.dest.name} reads{" "}
          <b>{formatDistance(outFromDest.distance)}</b>
          {outFromDest.miss > 500 ? `. That line passes ${formatDistance(outFromDest.miss)} from the spot.` : ". That line runs through the spot."}
        </Note>
      )}
      <div className="mt-2.5 flex min-h-8 items-center gap-2 rounded-lg border border-line bg-void/40 px-2">
        <span className="w-4 text-center text-xs text-muted" aria-hidden>⌂</span>
        {start ? (
          <>
            <KindDot kind={start.kind} />
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{start.name}</span>
            <RemoveButton label="Any start" onClick={() => p.setStartId(undefined)} />
          </>
        ) : (
          <span className="text-[13px] text-muted">starting anywhere</span>
        )}
      </div>
      {!start && (
        <LocationPicker
          bodies={bodies}
          placeholder="I'm starting from…"
          onPick={(b) => {
            p.setStartId(b.id);
            setApproachIndex(0);
          }}
        />
      )}
      <ChoiceList>
        {routesIn.length === 0 && <li className="text-[13px] text-muted">No clear quantum line passes this spot from there.</li>}
        {routesIn.map((a, index) => {
          const total = distance(a.from.pos, a.to.pos);
          const eta = myDrive ? myDrive.spool + timeToReach(total - a.remaining, total, myDrive) : undefined;
          return (
            <ListChoice
              key={`${a.from.id}-${a.to.id}`}
              on={index === approachIndex}
              onClick={() => setApproachIndex(index)}
              line={<>{a.from.name} <span className="text-accent-300">→</span> {a.to.name}</>}
            >
              <ChoiceDetail>
                {a.remaining <= arrivalOf(a.to) + ARRIVAL_SLACK ? (
                  <b>finish the jump</b>
                ) : (
                  <>drop out with <b>{formatDistance(a.remaining)}</b> to go</>
                )}
                {a.miss > 500 ? `, then ${formatDistance(a.miss)} sublight` : ", dead on"}
                {eta !== undefined && ` · ${formatDuration(eta)}`}
              </ChoiceDetail>
            </ListChoice>
          );
        })}
      </ChoiceList>
      <Row label="Your drive" htmlFor="mydrive">
        <DriveSelect id="mydrive" label="Your drive" universe={universe} value={state.myDrive} onChange={(id) => update({ myDrive: id })} />
      </Row>
    </PanelSection>
  );
}

export function VerifyTab({ p }: { p: Ready }) {
  const { leg, playerCheck, spotDampening } = p;
  if (!leg) return null;
  return (
    <PanelSection title="Check your position">
      <Note className="mt-0">
        Type <ShowLocationCommand copied={p.copied === "command"} onCopy={() => p.copy("command", "/showlocation")} /> in game chat and paste the result.
      </Note>
      <PasteBox value={p.locationText} onChange={p.setLocationText} />
      {p.locationText.trim() !== "" && !p.player && <Warn>No coordinates found in that text.</Warn>}
      {playerCheck && (
        <div className={cn("mt-2.5 grid gap-1 rounded-lg border px-3 py-2.5 text-[13px]", playerCheck.evaluation.margin >= 0 ? "border-nominal/50 bg-nominal/10" : "border-critical/50 bg-critical/10")}>
          <strong className={playerCheck.evaluation.margin >= 0 ? INK.nominal : INK.critical}>
            {playerCheck.evaluation.margin >= 0
              ? `In position — every ${spotDampening ? "arrival held" : "route covered"}, ${formatDistance(playerCheck.evaluation.margin)} to spare.`
              : `Out of position — ${spotDampening ? "holding" : "covering"} ${formatPercent(playerCheck.evaluation.coverage)} from here.`}
          </strong>
          <span className="text-fg/85">
            {formatDistance(playerCheck.toSnare)} from the planned spot
            {spotDampening
              ? "."
              : `: ${formatDistance(Math.abs(playerCheck.along))} ${playerCheck.along > 0 ? "too far out from" : "too close to"} ${leg.dest.name}, ${formatDistance(playerCheck.lateral)} off the corridor line.`}
          </span>
          {playerCheck.evaluation.margin < 0 && (
            <ul className="m-0 list-disc pl-4 text-xs text-muted">
              {leg.routes.map((route, index) => {
                const r = playerCheck.evaluation.routes[index];
                return r.coverage >= 1 ? null : (
                  <li key={route.id}>
                    {route.label}: {formatPercent(r.coverage)} — {spotDampening ? "drops out" : "line passes"} {formatDistance(r.offset)} away
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </PanelSection>
  );
}

export function TimingTab({ p }: { p: Ready }) {
  const { leg, targetDrive, spotDampening, universe, state, update } = p;
  if (!leg) return null;
  return (
    <PanelSection title="Target timing">
      <Row label="Target's drive" htmlFor="targetdrive" className="mt-0">
        <DriveSelect id="targetdrive" label="Target's drive" universe={universe} value={state.targetDrive} onChange={(id) => update({ targetDrive: id })} />
      </Row>
      {targetDrive ? (
        <TableFrame className="mt-3" maxHeight="none">
          <Table className="w-full">
            <TableCaption>When each route's target reaches you</TableCaption>
            <THead>
              <tr>
                <TH className="text-left">Route</TH>
                <TH title="From the moment the target's drive engages">Reaches you in</TH>
                <TH>At</TH>
              </tr>
            </THead>
            <TBody>
              {leg.routes.map((route, index) => {
                const r = leg.evaluation.routes[index];
                const total = Math.max(1, distance(route.origin, leg.dest.pos) - arrivalOf(leg.dest));
                // A dampener waits at the end of the trip; a snare cuts it short.
                const covered = spotDampening ? total : Math.min(total, Math.max(0, distance(route.origin, leg.dest.pos) - r.along));
                return (
                  <TR key={route.id}>
                    <TD className="max-w-[11rem] truncate text-left font-sans text-fg" title={route.label}>{route.label}</TD>
                    <TD>{formatDuration(targetDrive.spool + timeToReach(covered, total, targetDrive))}</TD>
                    <TD>{Math.round(speedAt(covered, total, targetDrive) / 1000).toLocaleString("en-US")} km/s</TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </TableFrame>
      ) : (
        <Note>Pick a drive to see how long each route takes to reach you.</Note>
      )}
      <Note>Timing is an estimate: it uses the drive's mean acceleration, not the game's exact two-stage curve.</Note>
    </PanelSection>
  );
}

/** Quantum drive picker, grouped by size, searchable. */
function DriveSelect({ id, label, universe, value, onChange }: { id: string; label: string; universe: Universe; value?: string; onChange(id: string | undefined): void }) {
  const drives = Array.isArray(universe.drives) ? universe.drives : [];
  const sizes = [...new Set(drives.map((d) => d.size))].sort((a, b) => a - b);
  const options = [
    { value: "", label: "—" },
    ...sizes.flatMap((size) =>
      drives.filter((d) => d.size === size).map((d) => ({ value: d.id, label: `${d.name} · ${Math.round(d.speed / 1e6)} Mm/s`, group: `Size ${size}` })),
    ),
  ];
  return <Combobox id={id} aria-label={label} className="w-56 max-w-full" placeholder="Pick a drive…" value={value ?? ""} onValueChange={(v) => onChange(v || undefined)} options={options} />;
}
