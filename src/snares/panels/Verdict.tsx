// The verdict over the result: how much of the traffic the plan covers, the legs of a re-routed
// plan, and with a fleet, which ship is in focus.
import { SegmentedControl } from "../../ui/SegmentedControl.tsx";
import { cn, INK } from "../../ui/tokens.ts";
import { LinkButton, Note, Warn } from "../bits";
import { formatDistance, formatPercent } from "../lib/format";
import { arrivalOf, tooShort } from "../lib/plan";
import { distance } from "../lib/vec";
import { ROLE_LABEL, type Ready } from "../usePlanner";

const STATUS_INK = { full: INK.nominal, partial: INK.warning, miss: INK.critical, none: INK.neutral } as const;

export function Verdict({ p, className }: { p: Ready; className?: string }) {
  const { legs, activeLeg, update, status, leg, fleetOn, coverage, dampening, nets, state, missed, ships, focus, focusShip, baseLeg, addShip, catchAt, catchThere, switchedOff, slideClear, shipsOff } = p;
  // A gateway picked by hand: say where its traffic can be caught instead of the generic advice.
  const elsewhere = catchAt && baseLeg && status !== "full" && !dampening ? catchAt : undefined;
  // Why a lone snare has no spot in full: runs too short to sit on, routes too far apart, or both.
  const short = leg && !fleetOn && !dampening ? tooShort(leg) : [];
  const wide = !!leg && leg.corridor.phi * leg.corridor.minDistance > leg.reach;
  const shortNames = short.slice(0, 4).map((r) => r.label).join(", ") + (short.length > 4 ? ` and ${short.length - 4} more` : "");
  return (
    <section className={cn("border-b border-line px-3.5 py-3", className)} aria-label="Position">
      <h2 className="mb-2 font-orbitron text-xs font-bold uppercase tracking-[0.16em] text-muted">Position</h2>
      {legs.length > 1 && (
        <SegmentedControl
          aria-label="Leg"
          fullWidth
          size="xs"
          className="mb-2"
          value={String(activeLeg)}
          onValueChange={(v) => update({ activeLeg: Number(v) })}
          options={legs.map((l, index) => ({ value: String(index), label: `Leg ${index + 1} → ${l.dest.name}` }))}
        />
      )}
      {status === "none" && <p className="m-0 text-[13px] text-muted">Pick at least one origin and a destination.</p>}
      {leg && status !== "none" && (
        <>
          <div className="flex items-baseline gap-2.5" data-status={status}>
            <span className={cn("font-orbitron text-3xl font-bold tabular-nums", STATUS_INK[status])}>{formatPercent(coverage)}</span>
            <span className="text-[13px] text-fg/85">
              {fleetOn
                ? `of ${dampening ? "arrivals held" : "routes covered"} by ${nets} ${nets === 1 ? "ship" : "ships"}${status === "full" ? ", in full" : ""}`
                : switchedOff
                  ? `${dampening ? "held" : "covered"} — the ${dampening ? "dampener" : "snare"} is switched off here`
                  : dampening
                  ? status === "full"
                    ? "of arrivals held, in full"
                    : "held — no spot reaches every arrival point"
                  : status === "full"
                    ? "of routes covered, in full"
                    : status === "partial"
                      ? short.length > 0 && !wide
                        ? `of routes cross it — but ${short.length === 1 ? "one run is" : "some runs are"} too short`
                        : "covered — no spot catches every route"
                      : "covered — these routes cannot be snared here"}
            </span>
          </div>
          {status !== "full" && !fleetOn && dampening && !switchedOff && (
            <Warn>
              These routes drop out farther apart than the dampener reaches ({formatDistance(state.dampen)}) around{" "}
              {leg.dest.name}'s arrival sphere ({formatDistance(arrivalOf(leg.dest))}). Showing the spot that holds the most.
              Cover fewer origins, or <LinkButton onClick={() => addShip("split")}>add a second ship</LinkButton>.
            </Warn>
          )}
          {elsewhere && baseLeg && (
            <Warn>
              Traffic to {baseLeg.dest.name} stops at {elsewhere.name} first ({formatDistance(distance(elsewhere.pos, baseLeg.dest.pos))} away,
              hidden on the star map), and the hop on is too short to catch outside {baseLeg.dest.name}'s arrival radius.
              The last run worth catching is the one into {elsewhere.name}.{" "}
              <LinkButton onClick={catchThere}>Plan the catch at {elsewhere.name}</LinkButton>
            </Warn>
          )}
          {switchedOff && !elsewhere && (
            <Warn>
              This spot is too close to {switchedOff.name}'s armistice zone, where the game switches the{" "}
              {dampening ? "dampener" : "snare"} off (game files).{" "}
              {slideClear ? 'Part of the corridor is clear of it: move "Where to sit" on the Spot tab.' : "Pick other origins, or another destination."}
            </Warn>
          )}
          {status !== "full" && !fleetOn && !dampening && !elsewhere && !switchedOff && short.length > 0 && (
            <Warn>
              Too short to catch: {shortNames}. A snare clear of {leg.dest.name}'s arrival radius would reach into the area those ships leave
              from. Pick origins farther out.
            </Warn>
          )}
          {status !== "full" && !fleetOn && !dampening && !elsewhere && !switchedOff && (wide || short.length === 0) && (
            <Warn>
              The routes spread wider than the snare before they clear {leg.dest.name}'s arrival radius (
              {formatDistance(arrivalOf(leg.dest))}). Showing the spot that catches the most. Drop an outlying origin,
              tighten the departure spread, or <LinkButton onClick={() => addShip("split")}>add a ship to split the routes</LinkButton>.
            </Warn>
          )}
          {shipsOff.map((x) => (
            <Warn key={x.ship}>
              Ship {x.ship} is switched off where it sits: too close to {x.by?.name}'s armistice zone (game files). It counts for nothing here.
            </Warn>
          ))}
          {fleetOn && missed.length > 0 && (
            <Warn>
              Not covered in full by any ship: {missed.slice(0, 4).map((r) => r.label).join(", ")}
              {missed.length > 4 ? ` and ${missed.length - 4} more` : ""}. Add a ship to split the routes, or drop an origin.
            </Warn>
          )}
          {fleetOn && (
            <>
              <SegmentedControl
                aria-label="Ship in focus"
                fullWidth
                className="mt-2"
                value={String(focus)}
                onValueChange={(v) => p.setShipIndex(Number(v))}
                options={ships.map((sh, i) => ({
                  value: String(i),
                  disabled: sh.idle,
                  title: sh.idle ? sh.note : `${sh.device.name}: ${ROLE_LABEL[sh.role].toLowerCase()}`,
                  label: (
                    <span className="flex flex-col items-center py-1 leading-tight">
                      <span>Ship {i + 1}</span>
                      <span className="text-[10px] font-medium opacity-80">{ROLE_LABEL[sh.role]}</span>
                    </span>
                  ),
                }))}
              />
              {focusShip && (
                <Note>
                  Ship {focus + 1}, {focusShip.device.name}:{" "}
                  {focusShip.role === "hold"
                    ? `holds what ship ${(focusShip.supports ?? 0) + 1} pulls out, ${formatPercent(leg.evaluation.coverage)} of it.`
                    : focusShip.role === "backstop"
                      ? `second net behind ship ${(focusShip.supports ?? 0) + 1}, on the same ${leg.routes.length} ${leg.routes.length === 1 ? "route" : "routes"}.`
                      : `covers ${leg.routes.length} of ${baseLeg?.routes.length ?? 0} routes${leg.corridor.feasible ? " in full" : ""}.`}
                  {focusShip.note ? ` ${focusShip.note}` : ""}
                </Note>
              )}
              {ships.some((sh) => sh.idle) && (
                <Note>
                  {ships
                    .map((sh, i) => (sh.idle ? `Ship ${i + 1} stands by: ${sh.note}` : ""))
                    .filter(Boolean)
                    .join(" ")}
                </Note>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
