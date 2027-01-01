// "From your position" block (map details panel): nearest places, zones the point is inside, height / latitude over a
// turning body and its turn calibration, distance from the selected place, and the hand-off to the snare planner.
import { Crosshair, Radar } from "lucide-react";
import { useMemo, useState } from "react";
import type { Index } from "./data.ts";
import { KIND_LABEL } from "./Details.tsx";
import { bearing, fmtBearing, fmtDist, fmtLatLon, groundDist, latLon } from "./geo.ts";
import { fmtClock, fmtHours } from "./sky.ts";
import { dist, placeAt, rotateZ, standingAt, turnAt, turnFrom, type Clock, type Located, type Place, type ZoneKind } from "../shared/position/locate.ts";
import { fmtAge, positionStore, type Fix, type Turns } from "../shared/position/store.ts";
import { Button } from "../ui/Button.tsx";
import { Combobox } from "../ui/Combobox.tsx";
import { SectionHeading } from "../ui/SectionHeading.tsx";
import { Tag } from "../ui/Tag.tsx";

const ZONE_LABEL: Record<ZoneKind, string> = { arm: "Armistice", mon: "Monitored", jam: "Jammed", q: "Arrival sphere", grid: "Rotating zone" };
const ZONE_TONE = { arm: "nominal", mon: "info", jam: "critical", q: "neutral", grid: "violet" } as const;
const ZONE_HINT: Record<ZoneKind, string> = {
  arm: "armisticeRadius: no weapons inside",
  mon: "monitoredRadius: crime is reported inside. The game files give every comm array and station the same 50,000 km default, so this is a default, not a per-array value.",
  jam: "jammerRadius: comms jammed",
  q: "quantum.arrivalRadius: ships arriving here drop out this far from the centre",
  grid: "the body's rotating zone (gridRadius): a parked ship turns with the body",
};

/** local time where the player is: hour on a 24-hour face, day or night, real hours to the next sunrise and sunset */
export interface MeSky { hour: number; up: boolean; next?: { rise: number; set: number }; /** real hours per turn */ day: number }

export function FromYou({ ix, fix, channel, noGrids, at, places, turns, now, sel, sky, clock, onSelect, onCentre }: {
  /** channel the map shows now (the hand-off opens Snares on it) */
  channel: string;
  /** no rotating-zone radii were loaded for that channel */
  noGrids: boolean;
  ix: Index; fix: Fix; at: Located; places: Place[]; turns: Turns; now: number; sel: string; sky?: MeSky;
  /** the turn clock: places a selected site that turns with a body */
  clock?: Clock;
  onSelect(id: string): void; onCentre(): void;
}) {
  const byId = new Map(places.map((p) => [p.id, p]));
  const over = at.over;
  const selP = sel ? byId.get(sel) : undefined;
  const selAt = selP ? placeAt(selP, byId, turns, now, clock) : undefined;
  /** compass heading and ground distance to a place on the body the player is over (needs the player's longitude) */
  const way = (p: Place | undefined) => {
    if (!p?.loc || !over || over.lon === undefined || p.tw !== over.body.id) return undefined;
    const ll = latLon(p.loc, over.body.radius ?? 0), deg = bearing(over.lat, over.lon, ll.lat, ll.lon);
    return deg === undefined ? undefined : { deg, ground: groundDist(over.lat, over.lon, ll.lat, ll.lon, over.body.radius ?? 0) };
  };
  const selWay = way(selP);
  const snares = `./snares.html#${new URLSearchParams({ ch: channel === "ptu" ? "ptu" : "live", s: fix.sys, scout: "me" })}`;

  return (
    <section aria-labelledby="from-you" className="flex min-w-0 flex-col gap-2 border-b border-line-soft pb-3">
      <SectionHeading as="h3" id="from-you" description={<>{fix.sys} · {fmtAge(now - fix.t)}{fix.src === "link" ? " · from a link" : ""}</>}
        action={<Button size="xs" icon={<Crosshair aria-hidden className="h-3.5 w-3.5" />} onClick={onCentre}>Centre on me</Button>}>
        From your position
      </SectionHeading>
      <ol className="m-0 flex list-none flex-col p-0 text-xs">
        {at.nearest.map(({ place, d }) => (
          <li key={place.id}>
            <button type="button" onClick={() => onSelect(place.id)} className="flex w-full items-baseline justify-between gap-2 rounded px-1 py-1 text-left hover:bg-elevated/60 pointer-coarse:py-2.5">
              <span className="min-w-0 truncate text-fg/90">{place.name} <span className="text-muted">· {KIND_LABEL[place.kind as keyof typeof KIND_LABEL] ?? place.kind}</span></span>
              <span className="shrink-0 font-mono tabular-nums text-fg/85">{way(place) && <span className="text-chart-5" title="Compass heading to fly">{fmtBearing(way(place)!.deg)} · </span>}{fmtDist(d)}</span>
            </button>
          </li>
        ))}
      </ol>
      {at.unturned > 0 && over && (
        <p className="m-0 text-xs text-muted">{at.unturned} more {at.unturned === 1 ? "place turns" : "places turn"} with {over.body.name} and {at.unturned === 1 ? "is" : "are"} left out: where {at.unturned === 1 ? "it is" : "they are"} depends on the turn (set it below).</p>
      )}
      {at.zones.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-xs">
          {at.zones.slice(0, 8).map((z) => (
            <li key={`${z.kind}-${z.place.id}`} className="flex flex-wrap items-center gap-1.5">
              <Tag tone={ZONE_TONE[z.kind]} dashed={!z.sure} title={ZONE_HINT[z.kind]}>{ZONE_LABEL[z.kind]}</Tag>
              <span className="text-fg/85">{z.place.name} ({fmtDist(z.r)})</span>
              {!z.sure && <span className="text-muted" title={`${z.place.name} turns with its body; without the turn it may or may not be this close`}>maybe: turn unknown</span>}
            </li>
          ))}
          {at.zones.length > 8 && <li className="text-muted">+{at.zones.length - 8} more</li>}
        </ul>
      ) : <p className="m-0 text-xs text-muted">Inside no armistice, monitored, jammer, arrival or rotating zone.</p>}
      {noGrids && <p className="m-0 text-xs text-muted" title="gridRadius is read from the snare planner's universe file of the same channel">No rotating-zone sizes for {channel.toUpperCase()} data: height, latitude, turn and rotating zones are not shown.</p>}
      {over && <Over over={over} fix={fix} ix={ix} places={places} turns={turns} sky={sky} clock={clock} />}
      {selP && selWay && (
        <p className="m-0 rounded-lg border border-chart-5/50 bg-void/40 px-2.5 py-2 text-xs text-fg/90" title={`Shortest way over the ground from where you are to ${selP.name}. North is ${over!.body.name}'s pole; the heading changes a little as you go, so paste again on the way.${over!.lonFrom === "clock" ? " Your longitude is from the turn clock: if the marker is off, so is the heading." : ""}`}>
          Heading to {selP.name}: <b className="font-mono text-sm font-medium tabular-nums text-chart-5">{fmtBearing(selWay.deg)}</b> · {fmtDist(selWay.ground)} over the ground
        </p>
      )}
      {selP && selP.id !== at.nearest[0]?.place.id && (
        <p className="m-0 text-xs text-fg/85">
          {selAt ? <>From {selP.name}: <b className="font-mono font-medium tabular-nums">{fmtDist(dist(at.at, selAt))}</b></>
            : <>{selP.name} turns with {byId.get(selP.tw ?? "")?.name ?? "its body"}: distance unknown until that body's turn is set.</>}
        </p>
      )}
      {at.farOut && <p className="m-0 text-xs text-warning-ink">Farther from the star than anything in {fix.sys} (×1.5): probably read in another system.</p>}
      <div className="flex flex-wrap gap-1.5">
        <Button size="xs" variant="primary" icon={<Radar aria-hidden className="h-3.5 w-3.5" />} onClick={() => { location.href = snares; }}
          title="Open the snare planner's Scout with your position (it travels in this tab's session, not the link)">Plan a snare from here</Button>
      </div>
      <p className="m-0 text-[11px] leading-snug text-muted">
        Model: the pasted numbers are read as {fix.sys}'s coordinates in metres (assumed). Distances are straight lines from the point
        {over && over.advanced > 0.05 ? `, moved on ${over.advanced.toFixed(1)}° by ${over.body.name}'s turn since you pasted` : ""}.
        {fix.sys === "Nyx" && !over ? " Nyx II and III have placeholder sizes and no turn data in the game files: height and zones there are not shown." : ""}
      </p>
    </section>
  );
}

/** height / latitude over the host body; longitude once its turn is set from a paste taken at a known place */
function Over({ over, fix, ix, places, turns, sky, clock }: { over: NonNullable<Located["over"]>; fix: Fix; ix: Index; places: Place[]; turns: Turns; sky?: MeSky; clock?: Clock }) {
  const store = positionStore();
  const body = over.body;
  const sites = places.filter((p) => p.tw === body.id && p.loc && Math.hypot(p.loc[0], p.loc[1]) > 1);
  const [pick, setPick] = useState("");
  const site = sites.find((s) => s.id === pick);
  const deg = site && body.pos ? turnFrom(fix.pos, site.loc!, body.pos) : undefined;
  // what the calibration implies: how far the fix sits from the site at that turn (should be small)
  const turnedSite = site?.loc && body.pos && deg !== undefined ? rotateZ(site.loc, deg) : undefined;
  const off = turnedSite && body.pos ? dist(fix.pos, [body.pos[0] + turnedSite[0], body.pos[1] + turnedSite[1], body.pos[2] + turnedSite[2]]) : undefined;
  // sites the fix could be standing at (same height and latitude): one click sets the turn
  const here = useMemo(() => (turns[body.id] ? [] : standingAt(fix.pos, body, places).filter((h) => !ix.byId.get(h.place.id)?.site?.g && !ix.byId.get(h.place.id)?.pt).slice(0, 4)), [fix.pos, body, places, turns, ix]);
  // the turn in use against the clock's, both at the moment of the fix: what to send to get the clock corrected
  const own = turnAt(turns, body, fix.t), byClock = body.spin ? clock?.({ id: body.id, spin: body.spin }, fix.t) : undefined;
  const clockOff = own !== undefined && byClock !== undefined ? ((own - byClock + 540) % 360) - 180 : undefined;
  const report = own !== undefined ? `${body.id} turn ${own.toFixed(3)} at ${Math.round(fix.t)}${byClock !== undefined ? ` (clock ${byClock.toFixed(3)}, off ${clockOff!.toFixed(3)})` : ""}` : "";
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid gap-1 rounded-lg border border-line bg-void/40 px-2.5 py-2 text-xs">
      <p className="m-0 text-fg/90">
        Over <b className="font-medium">{body.name}</b>: {over.alt >= 0 ? `${fmtDist(over.alt)} up` : `${fmtDist(-over.alt)} under the surface radius`} · {over.lon !== undefined ? `${fmtLatLon(over.lat, over.lon)}${over.lonFrom === "clock" ? " (longitude from the turn clock: worked out)" : ""}` : `${Math.abs(over.lat).toFixed(1)}° ${over.lat >= 0 ? "N" : "S"}, longitude needs the turn`}
      </p>
      {sky && (
        <p className="m-0 text-fg/90" title={`One day of ${body.name} is ${fmtHours(sky.day)} real time. ${over.lonFrom === "clock" ? "From the turn rate in the game files and a fitted clock" : "From the turn you set"}; level horizon.`}>
          Local time <b className="font-mono font-medium tabular-nums">{fmtClock(sky.hour)}</b> · {sky.up ? "day" : "night"}
          {sky.next ? <> · {sky.up ? `sunset in ${fmtHours(sky.next.set)}` : `sunrise in ${fmtHours(sky.next.rise)}`}</> : <> · {sky.up ? "the star does not set here" : "the star does not rise here"}</>}
        </p>
      )}
      {turns[body.id] ? (
        <p className="m-0 text-muted">
          {body.name}'s turn is set (advanced at its {body.spin?.toFixed(2)} h day since).{" "}
          <button type="button" className="cursor-pointer text-accent-300 underline decoration-dotted underline-offset-2 hover:text-fg" onClick={() => store.setTurn(body.id, undefined)}>Forget it</button>
          {clockOff !== undefined && <>
            {" "}The clock was {Math.abs(clockOff).toFixed(1)}° {clockOff >= 0 ? "behind" : "ahead"} ({fmtDist((Math.abs(clockOff) * Math.PI / 180) * (body.radius ?? 0))} at the equator).{" "}
            <button type="button" title={`Copies: ${report}. Send it to get the clock corrected for everyone.`} className="cursor-pointer text-accent-300 underline decoration-dotted underline-offset-2 hover:text-fg"
              onClick={() => { void navigator.clipboard?.writeText(report).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1400); }).catch(() => {}); }}>{copied ? "Copied" : "Copy the reading"}</button>
          </>}
        </p>
      ) : sites.length > 0 ? (
        <>
          <p className="m-0 text-muted" title="The game files give the rate of the turn, not where it is now. One paste taken at a known place on this body fixes it.">
            {over.lonFrom === "clock" ? `${body.name}'s turn is taken from the clock. To correct it: paste while standing at a known place there, then pick it.` : `Set the turn: paste while standing at a known place on ${body.name}, then pick it.`}
          </p>
          {here.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-fg/85" title="Named sites at your latitude: the ones you can be standing at, whatever the turn. Pick the one you see.">Standing at</span>
              {here.map((h) => (
                <Button key={h.place.id} size="xs" variant="primary" title={`Sets ${body.name}'s turn so that you are at ${h.place.name} (${fmtDist(h.miss)} north or south of it)`}
                  onClick={() => store.setTurn(body.id, { deg: h.deg, t: fix.t })}>{h.place.name}?</Button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <Combobox size="sm" className="w-52 max-w-full" aria-label={`Place on ${body.name} you are at`} placeholder="I am at…" value={pick} onValueChange={setPick}
              options={sites.map((s) => ({ value: s.id, label: s.name, group: KIND_LABEL[s.kind as keyof typeof KIND_LABEL] ?? s.kind }))} />
            <Button size="xs" disabled={deg === undefined} onClick={() => { if (deg !== undefined) { store.setTurn(body.id, { deg, t: fix.t }); setPick(""); } }}>Set the turn</Button>
          </div>
          {off !== undefined && <p className={off > 50_000 ? "m-0 text-warning-ink" : "m-0 text-muted"}>At that turn you are {fmtDist(off)} from {site!.name}{off > 50_000 ? ": too far to be standing there; paste again at the place." : "."}</p>}
        </>
      ) : null}
      {ix.byId.get(body.id)?.k === "moon" && !body.spin && <p className="m-0 text-muted">No turn rate in the game files for {body.name}.</p>}
    </div>
  );
}
