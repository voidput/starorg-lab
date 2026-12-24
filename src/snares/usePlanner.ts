// The planner's state and everything worked out from it: the solved legs, the fleet, the scout,
// best catches, saved plans and the link. Moved out of App.tsx unchanged, so the panels only render.
import { useEffect, useMemo, useRef, useState } from "react";

import type { MapHandle } from "./components/MapView";
import { ownHold, planFleet, type FleetShip } from "./lib/fleet";
import { withMarkers } from "./lib/markers";
import {
  anchorWeights,
  approaches,
  disabledBy,
  GREEN_ZONE,
  bestCatches,
  catchDest,
  catchElsewhere,
  clearElsewhere,
  countsAsBig,
  easeFactor,
  evaluateFor,
  evaluateLeg,
  describeApproach,
  groupOf,
  monitoredAt,
  scanTargets,
  servedWeight,
  solvePlan,
  wayToSpot,
  weightOf,
  type Catch,
  type PlaceGroup,
  type SpreadMode,
} from "./lib/plan";
import { exportPlans, loadPlans, mergePlans, parsePlanFile, storePlans, upsertPlan, type SavedPlan } from "./lib/plans";
import { decodeState, DEFAULT_STATE, encodeState, MAX_FLEET, type FleetRole, type PlanState } from "./lib/share";
import { snareHits } from "./lib/hits";
import { nearestSpots } from "./lib/nearest";
import type { Body, Universe } from "./lib/types";
import { locate, type Place } from "../shared/position/locate.ts";
import { useNow, usePosition } from "../shared/position/usePosition.ts";
import { carried, carrierOf, clockTurns, holdWindow, hostOf, rotateZ, turned, turnIn, turnSpeed, withFix } from "./lib/spin";
import { add, distance, dot, length, sub, type Vec3 } from "./lib/vec";

/** Shown on a first visit, so the page opens on a solved plan rather than a form. */
const EXAMPLE: Partial<PlanState> = {
  system: "Stanton",
  originIds: ["Stanton1", "RR_HUR_L1", "RR_HUR_L2"],
  destIds: ["RR_ARC_L1"],
};

const CATCH_ORDER: Body["kind"][] = ["planet", "city", "jump", "station", "lagrange", "moon", "surface", "other", "asteroid", "star"];

/** How much the scout marks down a spot inside a monitored zone. */
const WATCHED_PENALTY = 0.2;
/** How often the turn clock is re-read, milliseconds: 10 s is 0.4° at Hurston, the fastest big body. */
const CLOCK_STEP = 10_000;
/**
 * How often work too slow for every clock tick is redone, milliseconds. Measured in Stanton: the hits for a
 * pasted position take 340 to 460 ms, the hold window up to 170 ms (720 re-plans when the cover holds an hour
 * either side); everything else on a tick is under 30 ms.
 */
const SLOW_STEP = 60_000;

/** A fleeing ship's speed in m/s, for "how long until they reach safety". */
export const RUN_SPEED = 1000;

/** How hard the scout leans on ease of reach: the flight out from the destination, in metres, that halves a spot's score. */
export const EASE: { label: string; half: number; title: string }[] = [
  { label: "Ignore", half: 0, title: "Rank by traffic alone" },
  { label: "Prefer", half: 500_000, title: "A spot 500 km out from its destination scores half" },
  { label: "Strongly", half: 100_000, title: "A spot 100 km out from its destination scores half" },
];

export const SPREADS: { label: string; value: SpreadMode }[] = [
  { label: "Auto", value: "auto" },
  { label: "Exact", value: "exact" },
  { label: "20 km", value: 20_000 },
  { label: "50 km", value: 50_000 },
  { label: "100 km", value: 100_000 },
];

export interface ScanResult {
  /** Where to plan the catch: the destination, or the jump point its traffic stops at first. */
  destId: string;
  /** Set when `destId` stands in for another place: the gateway whose traffic is caught there. */
  forId?: string;
  best: Catch;
  value: number;
  watched: boolean;
  /** How to fly out to the spot from its destination: the marker to point at, how far, and how far off that line, metres. */
  reach?: { toward: string; distance: number; miss: number };
  /** The solved spot itself. */
  spot?: Vec3;
  /** Set when no line out of the destination passes within reach: the closest quantum line from anywhere, in words. */
  approach?: { text: string; miss: number };
}

/** A system's bodies for the shared position maths (src/shared/position/locate.ts). */
const placesOf = (bodies: Body[]): Place[] =>
  bodies.map((b) => ({
    id: b.id, name: b.name, kind: b.kind, pos: [b.pos[0], b.pos[1], b.pos[2]], loc: b.local && b.rides ? [b.local[0], b.local[1], b.local[2]] : undefined, tw: b.rides,
    radius: b.radius, spin: b.spin, grid: b.grid, q: b.arrival, arm: b.armistice, mon: b.monitored, jam: b.jammer,
  }));

export const ROLE_LABEL: Record<FleetShip["role"], string> = { lead: "Lead", split: "Split", hold: "Hold", backstop: "Backstop" };
export const ROLE_OPTIONS: { value: FleetRole; label: string }[] = [
  { value: "split", label: "Split the routes" },
  { value: "hold", label: "Hold the catch" },
  { value: "backstop", label: "Backstop" },
];

/** Imports are read whole into memory, so cap what gets read. */
const MAX_IMPORT_BYTES = 2_000_000;

/** Storage can throw on access alone when the browser blocks site data. */
export function browserStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function initialState(): PlanState {
  const hash = window.location.hash;
  return hash.length > 1 ? decodeState(hash) : { ...DEFAULT_STATE, ...EXAMPLE };
}

export function usePlanner() {
  const [universe, setUniverse] = useState<Universe>();
  const [error, setError] = useState<string>();
  const [state, setState] = useState<PlanState>(initialState);
  const [startId, setStartId] = useState<string>();
  const [approachIndex, setApproachIndex] = useState(0);
  const [menu, setMenu] = useState<{ body: Body; x: number; y: number }>();
  const [copied, setCopied] = useState<string>();
  const [catches, setCatches] = useState<{ key: string; list: Catch[] }>();
  const [allChips, setAllChips] = useState(false);
  /** Kinds of place the searches leave out. A search setting, not part of the plan or its link. */
  const [skipGroups, setSkipGroups] = useState<PlaceGroup[]>([]);
  // Leave the small fry out of both searches (see `isBig`). A place given its own priority counts again.
  const [bigOnly, setBigOnly] = useState(true);
  /** Index into EASE: how much the scout marks a spot down for a long sublight leg. Also a search setting. */
  const [ease, setEase] = useState(0);
  const [scan, setScan] = useState<{
    key: string;
    done: number;
    total: number;
    results: ScanResult[];
    /** Every destination scanned so far, ranked: what "nearest spots from here" picks from. */
    all: ScanResult[];
  }>();
  /** What a second press will wipe: "reset", or the id of a saved plan. */
  const [armed, setArmed] = useState<string>();
  const [plans, setPlans] = useState<SavedPlan[]>(() => loadPlans(browserStorage()));
  const [planName, setPlanName] = useState("");
  const [planNote, setPlanNote] = useState<string>();
  const scanRun = useRef(0);
  const map = useRef<MapHandle>(null);

  useEffect(() => {
    const controller = new AbortController();
    const file = state.channel === "ptu" ? "universe-ptu.json" : "universe.json";
    setError(undefined);
    fetch(`${import.meta.env.BASE_URL}snares/${file}`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
        return res.json();
      })
      .then((data: Universe) => setUniverse(data))
      .catch((err: Error) => {
        if (err.name !== "AbortError") setError(err.message);
      });
    return () => controller.abort();
  }, [state.channel]);

  // The link is the plan: keep the address bar current without adding history.
  const encoded = encodeState(state);
  useEffect(() => {
    window.history.replaceState(null, "", `#${encoded}`);
  }, [encoded]);

  const system = universe?.systems.find((s) => s.name === state.system) ?? universe?.systems[0];
  // Orbital markers are not in the data file: they are derived from each body.
  // Places in a body's rotating zone, equatorial markers included, sit where the
  // plan's turn of that body puts them; so the markers are added before the turn.
  // The turn of each body comes from the clock (see `clockTurn`), re-read every few seconds; a fix the
  // pilot set by hand or from a pasted reading (`state.turnFix`, degrees off the clock) is added on top.
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), CLOCK_STEP);
    return () => window.clearInterval(timer);
  }, []);
  // What is too slow to redo on every tick (the hold window, the hits for a pasted position) is redone
  // once a minute, or at once when the plan itself changes.
  const slowTick = Math.floor(clock / SLOW_STEP);
  const clocked = useMemo(() => clockTurns(system?.bodies ?? [], clock), [system, clock]);
  const turns = useMemo(() => withFix(clocked, state.turnFix), [clocked, state.turnFix]);
  const turnsKey = JSON.stringify(turns);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the turns' content, not the object
  const bodies = useMemo(() => turned(withMarkers(system?.bodies ?? []), turns), [system, turnsKey]);
  const byId = useMemo(() => new Map(bodies.map((b) => [b.id, b])), [bodies]);

  // Not caring about armistice means planning as if no zone were there.
  const standoff = state.careArmistice ? state.standoff : 0;
  const ship = universe?.interdictors.find((i) => i.id === state.ship);
  // How close to an armistice zone the device still works (game files); the planner's default for a custom fit.
  const greenZone = state.mode === "dampen" ? ship?.dampenGreenZone : ship?.snareGreenZone;
  const legs = useMemo(
    () =>
      solvePlan({
        bodies,
        originIds: state.originIds,
        destIds: state.destIds,
        spread: state.spread,
        drift: state.drift,
        radius: state.radius,
        placement: state.placement,
        mode: state.mode,
        dampenRange: state.dampen,
        standoff,
        greenZone,
      }),
    [bodies, state.originIds, state.destIds, state.spread, state.drift, state.radius, state.placement, state.mode, state.dampen, standoff, greenZone],
  );
  const activeLeg = Math.min(state.activeLeg, Math.max(0, legs.length - 1));
  const baseLeg = legs[activeLeg];
  // A gateway picked by hand as the last stop: its traffic stops at the hidden jump point first, and the
  // catch belongs there (see `catchDest`). A route change into one is left alone: the next leg starts at it.
  const catchAt = baseLeg && activeLeg === legs.length - 1 ? catchElsewhere(baseLeg, bodies) : undefined;

  // The fleet: the lead as solved, plus whatever ships were added, each with a leg of its own.
  const interdictors = universe?.interdictors;
  const fleetPlan = useMemo(() => {
    if (!baseLeg) return undefined;
    const own = interdictors?.find((i) => i.id === state.ship);
    const lead = { name: own?.name ?? "Custom", radius: state.radius, dampen: state.dampen, snareGreenZone: own?.snareGreenZone, dampenGreenZone: own?.dampenGreenZone };
    const members = state.fleet.map((m) => {
      const found = interdictors?.find((i) => i.id === m.ship);
      return { role: m.role, device: found ? { name: found.name, radius: found.snareRadius, dampen: found.dampenRange, snareGreenZone: found.snareGreenZone, dampenGreenZone: found.dampenGreenZone } : lead };
    });
    return planFleet(baseLeg, lead, members, { bodies, placement: state.placement, standoff });
  }, [baseLeg, interdictors, state.ship, state.radius, state.dampen, state.fleet, bodies, state.placement, standoff]);
  const [shipIndex, setShipIndex] = useState(0);
  const ships = fleetPlan?.ships ?? [];
  // An idle ship has no spot to look at, so focus falls back to the lead.
  const focus = ships[shipIndex] && !ships[shipIndex].idle ? shipIndex : 0;
  const focusShip = ships[focus];
  // Everything below reads `leg`: with a fleet, that is the ship in focus.
  const leg = focusShip?.leg ?? baseLeg;
  const fleetOn = ships.length > 1;
  const others = useMemo(
    () => ships.map((sh, i) => ({ sh, i })).filter(({ sh, i }) => i !== focus && !sh.idle).map(({ sh, i }) => ({ leg: sh.leg, label: `${i + 1} ${ROLE_LABEL[sh.role].toUpperCase()}` })),
    [ships, focus],
  );
  const mapLegs = useMemo(() => legs.map((l, i) => (i === activeLeg && leg ? leg : l)), [legs, activeLeg, leg]);

  const start = startId ? byId.get(startId) : undefined;
  // No way in to a spot where the device is switched off: there is nothing to do there.
  const routesIn = useMemo(
    () => (leg && !leg.security.disabledBy ? approaches(leg.snare, bodies, { from: start, limit: 4 }) : []),
    [leg, bodies, start],
  );
  const approach = routesIn[Math.min(approachIndex, routesIn.length - 1)];

  // Your position, shared with the map (src/shared/position): read in its own system, carried along by a
  // body's turn when it was taken inside that body's rotating zone.
  const { fix } = usePosition();
  const now = useNow(!!fix, 30_000);
  const fixPlaces = useMemo(() => placesOf(universe?.systems.find((s) => s.name === fix?.sys)?.bodies ?? []), [universe, fix?.sys]);
  const located = useMemo(() => (fix && fixPlaces.length ? locate(fix.pos, fix.t, now, fixPlaces, {}) : undefined), [fix, fixPlaces, now]);
  const playerAt = fix && located && fix.sys === system?.name ? located.at : undefined;
  const playerKey = playerAt ? playerAt.join() : "";
  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the coordinates, not the array
  const player = useMemo<Vec3 | undefined>(() => playerAt, [playerKey]);
  const playerCheck = useMemo(() => {
    if (!player || !leg) return undefined;
    const rel = sub(player, leg.dest.pos);
    const along = dot(rel, leg.direction);
    const green = leg.mode === "dampen" ? focusShip?.device.dampenGreenZone : focusShip?.device.snareGreenZone;
    return {
      /** The armistice zone that switches the device off at the pasted position, if any. */
      off: disabledBy(player, bodies, green ?? GREEN_ZONE[leg.mode]),
      evaluation: evaluateLeg(leg, player),
      toSnare: distance(player, leg.snare),
      along: along - leg.distance,
      lateral: Math.sqrt(Math.max(0, length(rel) ** 2 - along ** 2)),
    };
  }, [player, leg, bodies, focusShip]);

  const update = (patch: Partial<PlanState>) => setState((s) => ({ ...s, ...patch }));
  const catchThere = () => {
    if (catchAt) update({ destIds: state.destIds.map((id, i) => (i === activeLeg ? catchAt.id : id)) });
  };
  const origins = state.originIds.map((id) => byId.get(id)).filter((b): b is Body => !!b);
  const dests = state.destIds.map((id) => byId.get(id)).filter((b): b is Body => !!b);

  // Picked places that turn with a planet or moon, by the body carrying them. The
  // orbital markers a route stops at count too: they turn with their body.
  const pickedKey = `${state.originIds.join()}|${state.destIds.join()}`;
  const carriers = useMemo(() => {
    const found = new Map<string, { body: Body; places: Body[] }>();
    const stops = legs.flatMap((l) => l.routes.flatMap((r) => (r.via ?? []).map((v) => v.id)));
    for (const id of [...pickedKey.split(/[|,]/), ...stops]) {
      const place = byId.get(id);
      const body = place ? carrierOf(place, byId) : undefined;
      if (!place || !body) continue;
      const entry = found.get(body.id) ?? { body, places: [] };
      if (!entry.places.includes(place)) entry.places.push(place);
      found.set(body.id, entry);
    }
    return [...found.values()];
  }, [pickedKey, byId, legs]);

  // How long the planned spot keeps its cover while those places turn away.
  const hold = useMemo(() => {
    const movers = carriers.filter((c) => c.places.some((p) => !p.on));
    const role = focusShip?.role;
    // A ship at rest inside any body's rotating zone turns with it, whether or not a picked place does.
    const host = hostOf(leg?.snare ?? [0, 0, 0], bodies);
    if (!leg || !system || (movers.length === 0 && !host) || leg.routes.length === 0 || leg.evaluation.coverage <= 0 || leg.security.disabledBy) return undefined;
    if (role === "hold" || role === "backstop") return undefined;
    const picked = new Set(pickedKey.split(/[|,]/));
    // Enough of the system to plot routes: what can block a jump, what a jump stops
    // at first (Lagrange points and jump points, see `stopOverOf`), and what was picked.
    const few = system.bodies.filter(
      (b) => picked.has(b.id) || b.kind === "star" || b.kind === "planet" || b.kind === "moon" || b.kind === "lagrange" || b.kind === "jump",
    );
    const coverAt = (seconds: number) => {
      const later = { ...turns };
      for (const c of movers) later[c.body.id] = (later[c.body.id] ?? 0) + turnIn(c.body, seconds);
      const then = solvePlan({
        bodies: turned(withMarkers(few), later),
        originIds: state.originIds,
        destIds: state.destIds,
        spread: state.spread,
        drift: state.drift,
        radius: state.radius,
        placement: state.placement,
        mode: state.mode,
        dampenRange: state.dampen,
        standoff,
        greenZone,
      })[activeLeg];
      if (!then) return 0;
      const spot = host ? carried(leg.snare, host, seconds) : leg.snare;
      // `then` is the lead's plan; `leg` may be a fleet ship's, with its own device.
      return evaluateFor(leg, then, spot).coverage;
    };
    const limit = 3600;
    const window = holdWindow(coverAt, leg.evaluation.coverage * 0.98, 10, limit);
    const fastest = Math.max(0, ...movers.flatMap((c) => c.places.filter((p) => !p.on).map((p) => turnSpeed(p, c.body))));
    // How fast a ship parked at the spot is carried, metres per second.
    const hostSpeed = host?.spin ? (2 * Math.PI * Math.hypot(leg.snare[0] - host.pos[0], leg.snare[1] - host.pos[1])) / (host.spin * 3600) : 0;
    return { seconds: window.before + window.after, always: window.before >= limit && window.after >= limit, host, hostSpeed, fastest, movers };
    // Keyed on the plan (`encoded` holds every setting, the fixes included), the ship in focus and the data,
    // not on the clock's every tick: up to 720 re-plans, redone once a minute (see `SLOW_STEP`).
    // eslint-disable-next-line react-hooks/exhaustive-deps -- leg, bodies and turns follow from these and the tick
  }, [encoded, focus, system, interdictors, slowTick]);
  const targetDrive = universe?.drives.find((d) => d.id === state.targetDrive);
  const myDrive = universe?.drives.find((d) => d.id === state.myDrive);
  const monitorReach = bodies.find((b) => b.monitored)?.monitored ?? 50_000_000;
  const dampening = state.mode === "dampen";
  // Values typed over the ship's own are a custom fit, and say so.
  const stock = !!ship && (ship.snareRadius === 0 || ship.snareRadius === state.radius) && ship.dampenRange === state.dampen;

  // Suggestions belong to one destination, snare and spread; anything else is stale.
  // Hand-set weights travel in the link as `id:weight` pairs; that string is also their identity.
  const weightsKey = Object.entries(state.weights)
    .map(([id, weight]) => `${id}:${weight}`)
    .join(",");
  const weights = useMemo(() => anchorWeights(bodies, state.weights), [bodies, weightsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // The reverse of the plan: everything a snare at the pasted position would pull out.
  // About 400 ms in Stanton, so not redone on every clock tick: once a minute while the turn moves on.
  const fixKey = JSON.stringify(state.turnFix);
  const hits = useMemo(
    () => (player ? snareHits(player, bodies, { radius: state.radius, spread: state.spread, weights }) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- bodies and weights follow from these and the tick
    [player, system, fixKey, slowTick, state.radius, state.spread, weightsKey],
  );
  // A snare at the pasted position inside the green-zone cut-off is switched off: its hits are moot.
  const hitsOff = useMemo(
    () => (player ? disabledBy(player, bodies, ship?.snareGreenZone ?? GREEN_ZONE.snare) : undefined),
    [player, bodies, ship?.snareGreenZone],
  );
  const skipKey = `${skipGroups.join()}|${bigOnly}`;
  const easeHalf = EASE[ease]?.half ?? 0;
  const counted = (b: Body) => !skipGroups.includes(groupOf(b)) && (!bigOnly || countsAsBig(b, bodies, weights));
  const deviceKey = `${system?.name}|${state.radius}|${state.spread}|${state.mode}|${state.dampen}|${weightsKey}|${standoff}|${state.careComms}|${skipKey}|${easeHalf}|${greenZone}`;
  const catchKey = `${deviceKey}|${state.destIds[0] ?? ""}`;
  const catchOptions = { radius: state.radius, spread: state.spread, mode: state.mode, dampenRange: state.dampen, weights, standoff, greenZone, placement: state.placement, include: counted };

  // A scan belongs to one system and one device; a change to either stops it.
  useEffect(() => () => void scanRun.current++, [deviceKey]);
  const scanned = scan?.key === deviceKey ? scan : undefined;
  const runScan = () => {
    const run = ++scanRun.current;
    const targets = scanTargets(bodies).filter(counted);
    const found: ScanResult[] = [];
    let next = 0;
    // In slices, so the page stays responsive and the list fills in as it goes.
    const slice = () => {
      if (run !== scanRun.current) return;
      const started = performance.now();
      while (next < targets.length && performance.now() - started < 40) {
        // A gateway's traffic is caught at the jump point every far jump stops at first (see `catchDest`).
        const dest = state.mode === "dampen" ? targets[next] : catchDest(targets[next], bodies, state.radius);
        const [best] = bestCatches(bodies, dest, { ...catchOptions, limit: 1 });
        // Traffic on a route scales with both ends: busy origins into a busy stop.
        if (best) {
          // The spot sits a few hundred km from its destination at most, far
          // inside any monitored zone's reach, so the destination stands for it.
          // A jammer's dead zone is tens of km across, so there the planned spot itself decides.
          const planned = solvePlan({
            bodies,
            originIds: best.originIds,
            destIds: [dest.id],
            spread: state.spread,
            drift: state.drift,
            radius: state.radius,
            placement: state.placement,
            mode: state.mode,
            dampenRange: state.dampen,
            standoff,
            greenZone,
          })[0];
          // A spot the game switches the device off at is no spot (see `disabledBy`).
          if (planned?.security.disabledBy) {
            next++;
            continue;
          }
          const spot = planned?.snare;
          const watched = monitoredAt(dest.jammer && spot ? spot : dest.pos, bodies).length > 0;
          // Watched space is a worse place to work, when that matters to you.
          const penalty = state.careComms && watched ? WATCHED_PENALTY : 1;
          // So is a spot a long way out: the nearer the destination, the less there is to fly or time.
          const way = spot ? wayToSpot(spot, dest, bodies, planned.reach) : {};
          const line = way.out;
          const reach = line ? { toward: line.via ? `${line.toward.name} (by way of ${line.via.name})` : line.toward.name, distance: line.distance, miss: line.miss } : undefined;
          const approach = way.approach ? { text: describeApproach(way.approach), miss: way.approach.miss } : undefined;
          const easy = easeFactor(spot ? distance(spot, dest.pos) : Infinity, easeHalf);
          found.push({
            destId: dest.id,
            ...(dest !== targets[next] ? { forId: targets[next].id } : {}),
            best,
            // The traffic the spot serves: the place, and everything whose jumps stop there first. A gateway
            // stands for itself here, though the catch is at its jump point: counted once.
            value: best.score * servedWeight(targets[next], bodies, weights) * penalty * easy,
            watched,
            reach,
            spot,
            ...(approach ? { approach } : {}),
          });
        }
        next++;
      }
      found.sort(
        (a, b) =>
          b.value - a.value ||
          b.best.originIds.length - a.best.originIds.length ||
          b.best.maxDistance - a.best.maxDistance ||
          b.best.margin - a.best.margin,
      );
      setScan({ key: deviceKey, done: next, total: targets.length, results: found.slice(0, 8), all: [...found] });
      if (next < targets.length) window.setTimeout(slice, 0);
    };
    slice();
  };
  // Nearest spots from here: the scan's spots ranked by value / (1 + fly time) with your drive, else the ship's stock one.
  const hereDrive = myDrive ?? universe?.drives.find((d) => d.id === ship?.drive);
  const fromHere = useMemo(
    () => (player && scanned && scanned.done >= scanned.total ? nearestSpots(scanned.all, player, bodies, hereDrive) : undefined),
    [player, scanned, bodies, hereDrive],
  );
  const suggestions = catches?.key === catchKey ? catches.list : undefined;
  const findCatches = () => {
    const dest = byId.get(state.destIds[0] ?? "");
    if (!dest) return;
    // A gateway's traffic is caught at the jump point every far jump stops at first, as in the scan.
    const at = state.mode === "dampen" ? dest : catchDest(dest, bodies, state.radius);
    const list = bestCatches(bodies, at, catchOptions);
    // The plan moves to the jump point with it: against the gateway these origins cover nothing.
    const moved = at.id !== dest.id && list.length > 0;
    setCatches({ key: moved ? `${deviceKey}|${at.id}` : catchKey, list });
    if (list[0]) update({ originIds: list[0].originIds, activeLeg: 0, ...(moved ? { destIds: [at.id, ...state.destIds.slice(1)] } : {}) });
  };
  const describeCatch = (c: Catch) => {
    const names = c.originIds
      .map((id) => byId.get(id))
      .filter((b): b is Body => !!b && b.kind !== "asteroid")
      // Lead with the places that carry the weight.
      .sort((a, b) => weightOf(b, weights) - weightOf(a, weights) || CATCH_ORDER.indexOf(a.kind) - CATCH_ORDER.indexOf(b.kind))
      .map((b) => b.name);
    const bases = c.originIds.length - c.major;
    return {
      weight: Math.round(c.score),
      title: `${c.major} location${c.major === 1 ? "" : "s"}${bases ? ` + ${bases} asteroid base${bases === 1 ? "" : "s"}` : ""}`,
      names: names.slice(0, 6).join(", ") + (names.length > 6 ? `, +${names.length - 6} more` : ""),
    };
  };

  // A first press arms a destructive button, a second within a few seconds goes through.
  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(undefined), 4000);
    return () => window.clearTimeout(timer);
  }, [armed]);

  /** Drop everything worked out for the plan on screen, ready for a different one. */
  const clearWork = () => {
    scanRun.current++;
    setArmed(undefined);
    setStartId(undefined);
    setApproachIndex(0);
    setShipIndex(0);
    setMenu(undefined);
    setCatches(undefined);
    setAllChips(false);
    setScan(undefined);
  };

  /** Back to a blank plan: every setting, weight, scan result and pasted position. Saved plans stay. */
  const resetAll = () => {
    if (armed !== "reset") {
      setArmed("reset");
      return;
    }
    clearWork();
    setState({ ...DEFAULT_STATE, channel: state.channel, system: system?.name ?? DEFAULT_STATE.system });
    setPlanName("");
    map.current?.fitSystem();
  };

  const commitPlans = (next: SavedPlan[], note: string) => {
    setPlans(next);
    setPlanNote(
      storePlans(browserStorage(), next) ? note : "This browser is blocking storage, so plans last only until the tab closes. Export to keep them.",
    );
  };

  const defaultPlanName =
    dests.length > 0
      ? `${origins.length} ${origins.length === 1 ? "origin" : "origins"} → ${dests.map((d) => d.name).join(" → ")}`
      : `${system?.name ?? "New"} plan`;

  const savePlan = () => {
    const name = planName.trim() || defaultPlanName;
    const next = upsertPlan(plans, name, state);
    commitPlans(next, next.length === plans.length ? `Updated "${name}".` : `Saved "${name}".`);
    setPlanName("");
  };

  const openPlan = (plan: SavedPlan) => {
    clearWork();
    setState(plan.state);
    setPlanNote(undefined);
  };

  const deletePlan = (plan: SavedPlan) => {
    if (armed !== plan.id) {
      setArmed(plan.id);
      return;
    }
    setArmed(undefined);
    commitPlans(plans.filter((p) => p.id !== plan.id), `Deleted "${plan.name}".`);
  };

  const exportAll = () => {
    const now = new Date();
    const list = plans.length > 0 ? plans : [{ name: defaultPlanName, savedAt: now.toISOString(), state }];
    const url = URL.createObjectURL(new Blob([exportPlans(list, now)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `snares-plans-${now.toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setPlanNote(`Exported ${list.length} ${list.length === 1 ? "plan" : "plans"}.`);
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      if (file.size > MAX_IMPORT_BYTES) throw new Error("That file is too large to be a plan file.");
      const incoming = parsePlanFile(await file.text());
      const next = mergePlans(plans, incoming);
      const added = next.length - plans.length;
      commitPlans(next, added > 0 ? `Imported ${added} ${added === 1 ? "plan" : "plans"}.` : "Those plans are already saved here.");
    } catch (err) {
      setPlanNote(`Import failed. ${err instanceof Error ? err.message : ""}`.trim());
    }
  };

  const copy = (label: string, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(label);
      window.setTimeout(() => setCopied((c) => (c === label ? undefined : c)), 1400);
    });
  };

  /** Switch star system: a plan belongs to one, so the picks and weights go. */
  const pickSystem = (name: string) => {
    if (name === system?.name) return;
    setStartId(undefined);
    setMenu(undefined);
    update({ system: name, originIds: [], destIds: [], activeLeg: 0, weights: {} });
  };

  /** Switch game build (LIVE / PTU); the plan stays. */
  const pickChannel = (ch: PlanState["channel"]) => {
    if (ch === state.channel) return;
    setStartId(undefined);
    setMenu(undefined);
    update({ channel: ch });
  };

  const blockedBy = new Map<string, string[]>();
  for (const b of leg?.blocked ?? []) blockedBy.set(b.routeId, [...(blockedBy.get(b.routeId) ?? []), b.by.name]);
  // With a fleet the verdict is the fleet's: each route counts its best net.
  // A lone ship at a spot where the game switches its device off (see `disabledBy`) catches nothing, whatever
  // the geometry says. `planFleet` leaves such a net out of its coverage the same way.
  const switchedOff = fleetOn ? undefined : leg?.security.disabledBy;
  // The slider can still fix it when another part of the corridor is clear.
  const slideClear = !!switchedOff && !!leg && clearElsewhere(leg, bodies, greenZone);
  const shipsOff = fleetOn ? ships.map((sh, i) => ({ ship: i + 1, by: sh.idle ? undefined : sh.leg.security.disabledBy })).filter((x) => x.by) : [];
  const coverage = switchedOff ? 0 : ((fleetOn ? fleetPlan?.coverage : leg?.evaluation.coverage) ?? 0);
  const covered = fleetOn ? coverage >= 0.999 : !switchedOff && !!leg?.corridor.feasible;
  const status: "none" | "full" | "partial" | "miss" = !baseLeg || baseLeg.routes.length === 0 ? "none" : covered ? "full" : coverage > 0 ? "partial" : "miss";
  const nets = ships.filter((sh) => !sh.idle && sh.role !== "hold" && !sh.leg.security.disabledBy).length;
  const missed = fleetOn ? (fleetPlan?.routes.filter((r) => r.coverage < 0.999) ?? []) : [];
  // What this view is about: the focused ship's own mode, which for a holder is dampening.
  const spotDampening = leg?.mode === "dampen";
  const own = leg && leg.mode === "snare" && !leg.security.disabledBy && focusShip && leg.routes.length > 0 ? ownHold(leg, focusShip.device.dampen) : undefined;
  // The no-timing line out of the destination, or, when that passes outside the device's reach, the closest line from anywhere.
  const wayOut = useMemo(() => (leg && !leg.security.disabledBy ? wayToSpot(leg.snare, leg.dest, bodies, leg.reach) : {}), [leg, bodies]);
  const outFromDest = wayOut.out;
  const approachOut = wayOut.approach;
  const addShip = (role: FleetRole) => {
    if (state.fleet.length < MAX_FLEET) update({ fleet: [...state.fleet, { role }] });
  };
  const hasResult = !!leg && status !== "none";

  return {
    universe, error, state, update, encoded, system, bodies, byId, standoff, legs, activeLeg, baseLeg,
    fleetPlan, ships, focus, focusShip, setShipIndex, leg, fleetOn, others, mapLegs,
    fix, located, now, start, setStartId, routesIn, approach, approachIndex, setApproachIndex,
    player, playerCheck, origins, dests, carriers, turns, clocked, hold, targetDrive, myDrive, monitorReach, ship, dampening, stock,
    weights, hits, hitsOff, skipGroups, setSkipGroups, bigOnly, setBigOnly, ease, setEase, easeHalf, scanned, runScan, fromHere, hereDrive, suggestions, findCatches, describeCatch,
    allChips, setAllChips, menu, setMenu, copied, copy, armed, resetAll,
    plans, planName, setPlanName, planNote, defaultPlanName, savePlan, openPlan, deletePlan, exportAll, importFile,
    pickSystem, pickChannel, map,
    blockedBy, coverage, status, switchedOff, slideClear, shipsOff, nets, missed, spotDampening, own, outFromDest, approachOut, addShip, hasResult,
    catchAt, catchThere,
  };
}

export type Planner = ReturnType<typeof usePlanner>;
/** The planner once game data is in: what every panel renders from. */
export type Ready = Planner & { universe: Universe; system: NonNullable<Planner["system"]> };
