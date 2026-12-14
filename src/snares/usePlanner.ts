// The planner's state and everything worked out from it: the solved legs, the fleet, the scout,
// best catches, saved plans and the link. Moved out of App.tsx unchanged, so the panels only render.
import { useEffect, useMemo, useRef, useState } from "react";

import type { MapHandle } from "./components/MapView";
import { ownHold, planFleet, type FleetShip } from "./lib/fleet";
import { withMarkers } from "./lib/markers";
import {
  anchorWeights,
  approaches,
  bestCatches,
  easeFactor,
  evaluateLeg,
  flyOut,
  groupOf,
  monitoredAt,
  scanTargets,
  solvePlan,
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
import { carrierOf, holdWindow, rotateZ, turned, turnIn, turnSpeed } from "./lib/spin";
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
  destId: string;
  best: Catch;
  value: number;
  watched: boolean;
  /** How to fly out to the spot from its destination: the marker to point at, how far, and how far off that line, metres. */
  reach?: { toward: string; distance: number; miss: number };
  /** The solved spot itself. */
  spot?: Vec3;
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
  // Places in a body's rotating zone sit where the plan's turn of that body puts them.
  const turnsKey = JSON.stringify(state.turns);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the turns' content, not the object
  const bodies = useMemo(() => withMarkers(turned(system?.bodies ?? [], state.turns)), [system, turnsKey]);
  const byId = useMemo(() => new Map(bodies.map((b) => [b.id, b])), [bodies]);

  // Not caring about armistice means planning as if no zone were there.
  const standoff = state.careArmistice ? state.standoff : 0;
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
      }),
    [bodies, state.originIds, state.destIds, state.spread, state.drift, state.radius, state.placement, state.mode, state.dampen, standoff],
  );
  const activeLeg = Math.min(state.activeLeg, Math.max(0, legs.length - 1));
  const baseLeg = legs[activeLeg];

  // The fleet: the lead as solved, plus whatever ships were added, each with a leg of its own.
  const interdictors = universe?.interdictors;
  const fleetPlan = useMemo(() => {
    if (!baseLeg) return undefined;
    const lead = { name: interdictors?.find((i) => i.id === state.ship)?.name ?? "Custom", radius: state.radius, dampen: state.dampen };
    const members = state.fleet.map((m) => {
      const found = interdictors?.find((i) => i.id === m.ship);
      return { role: m.role, device: found ? { name: found.name, radius: found.snareRadius, dampen: found.dampenRange } : lead };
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
  const routesIn = useMemo(
    () => (leg ? approaches(leg.snare, bodies, { from: start, limit: 4 }) : []),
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
    return {
      evaluation: evaluateLeg(leg, player),
      toSnare: distance(player, leg.snare),
      along: along - leg.distance,
      lateral: Math.sqrt(Math.max(0, length(rel) ** 2 - along ** 2)),
    };
  }, [player, leg]);

  const update = (patch: Partial<PlanState>) => setState((s) => ({ ...s, ...patch }));
  const origins = state.originIds.map((id) => byId.get(id)).filter((b): b is Body => !!b);
  const dests = state.destIds.map((id) => byId.get(id)).filter((b): b is Body => !!b);

  // Picked places that turn with a planet or moon, by the body carrying them.
  const pickedKey = `${state.originIds.join()}|${state.destIds.join()}`;
  const carriers = useMemo(() => {
    const found = new Map<string, { body: Body; places: Body[] }>();
    for (const id of pickedKey.split(/[|,]/)) {
      const place = byId.get(id);
      const body = place ? carrierOf(place, byId) : undefined;
      if (!place || !body) continue;
      const entry = found.get(body.id) ?? { body, places: [] };
      if (!entry.places.includes(place)) entry.places.push(place);
      found.set(body.id, entry);
    }
    return [...found.values()];
  }, [pickedKey, byId]);

  // How long the planned spot keeps its cover while those places turn away.
  const hold = useMemo(() => {
    const movers = carriers.filter((c) => c.places.some((p) => !p.on));
    const role = focusShip?.role;
    if (!leg || !system || movers.length === 0 || leg.routes.length === 0 || leg.evaluation.coverage <= 0) return undefined;
    if (role === "hold" || role === "backstop") return undefined;
    const ids = new Set(leg.routes.map((r) => r.id));
    const picked = new Set(pickedKey.split(/[|,]/));
    // Enough of the system to plot routes: what can block a jump, and what was picked.
    const few = system.bodies.filter((b) => picked.has(b.id) || b.kind === "star" || b.kind === "planet" || b.kind === "moon");
    // A ship at rest inside a body's rotating zone turns with it.
    const host = movers.map((c) => c.body).find((b) => b.grid && distance(leg.snare, b.pos) < b.grid);
    const coverAt = (seconds: number) => {
      const turns = { ...state.turns };
      for (const c of movers) turns[c.body.id] = (turns[c.body.id] ?? 0) + turnIn(c.body, seconds);
      const then = solvePlan({
        bodies: withMarkers(turned(few, turns)),
        originIds: state.originIds,
        destIds: state.destIds,
        spread: state.spread,
        drift: state.drift,
        radius: state.radius,
        placement: state.placement,
        mode: state.mode,
        dampenRange: state.dampen,
        standoff,
      })[activeLeg];
      if (!then) return 0;
      const spot = host ? add(host.pos, rotateZ(sub(leg.snare, host.pos), turnIn(host, seconds))) : leg.snare;
      const routes = then.routes.filter((r) => ids.has(r.id));
      return evaluateLeg({ ...then, routes, drops: then.drops.filter((d) => ids.has(d.id)) }, spot).coverage;
    };
    const limit = 3600;
    const window = holdWindow(coverAt, leg.evaluation.coverage * 0.98, 10, limit);
    const fastest = Math.max(...movers.flatMap((c) => c.places.filter((p) => !p.on).map((p) => turnSpeed(p, c.body))));
    return { seconds: window.before + window.after, always: window.before >= limit && window.after >= limit, host, fastest, movers };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- state fields listed one by one
  }, [carriers, leg, system, focusShip?.role, pickedKey, turnsKey, state.spread, state.drift, state.radius, state.placement, state.mode, state.dampen, standoff, activeLeg]);
  const targetDrive = universe?.drives.find((d) => d.id === state.targetDrive);
  const myDrive = universe?.drives.find((d) => d.id === state.myDrive);
  const monitorReach = bodies.find((b) => b.monitored)?.monitored ?? 50_000_000;
  const ship = universe?.interdictors.find((i) => i.id === state.ship);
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
  const hits = useMemo(
    () => (player ? snareHits(player, bodies, { radius: state.radius, spread: state.spread, drift: state.drift, weights }) : undefined),
    [player, bodies, state.radius, state.spread, state.drift, weights],
  );
  const skipKey = skipGroups.join();
  const easeHalf = EASE[ease]?.half ?? 0;
  const counted = (b: Body) => !skipGroups.includes(groupOf(b));
  const deviceKey = `${system?.name}|${state.radius}|${state.spread}|${state.mode}|${state.dampen}|${weightsKey}|${standoff}|${state.careComms}|${skipKey}|${easeHalf}`;
  const catchKey = `${deviceKey}|${state.destIds[0] ?? ""}`;
  const catchOptions = { radius: state.radius, spread: state.spread, mode: state.mode, dampenRange: state.dampen, weights, standoff, drift: state.drift, include: counted };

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
        const [best] = bestCatches(bodies, targets[next], { ...catchOptions, limit: 1 });
        // Traffic on a route scales with both ends: busy origins into a busy stop.
        if (best) {
          // The spot sits a few hundred km from its destination at most, far
          // inside any monitored zone's reach, so the destination stands for it.
          // A jammer's dead zone is tens of km across, so there the planned spot itself decides.
          const dest = targets[next];
          const spot = solvePlan({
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
          })[0]?.snare;
          const watched = monitoredAt(dest.jammer && spot ? spot : dest.pos, bodies).length > 0;
          // Watched space is a worse place to work, when that matters to you.
          const penalty = state.careComms && watched ? WATCHED_PENALTY : 1;
          // So is a spot a long way out: the nearer the destination, the less there is to fly or time.
          const line = spot ? flyOut(spot, dest, bodies) : undefined;
          const reach = line ? { toward: line.toward.name, distance: line.distance, miss: line.miss } : undefined;
          const easy = easeFactor(spot ? distance(spot, dest.pos) : Infinity, easeHalf);
          found.push({ destId: targets[next].id, best, value: best.score * weightOf(targets[next], weights) * penalty * easy, watched, reach, spot });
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
    const list = bestCatches(bodies, dest, catchOptions);
    setCatches({ key: catchKey, list });
    if (list[0]) update({ originIds: list[0].originIds, activeLeg: 0 });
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
  const coverage = (fleetOn ? fleetPlan?.coverage : leg?.evaluation.coverage) ?? 0;
  const covered = fleetOn ? coverage >= 0.999 : !!leg?.corridor.feasible;
  const status: "none" | "full" | "partial" | "miss" = !baseLeg || baseLeg.routes.length === 0 ? "none" : covered ? "full" : coverage > 0 ? "partial" : "miss";
  const nets = ships.filter((sh) => !sh.idle && sh.role !== "hold").length;
  const missed = fleetOn ? (fleetPlan?.routes.filter((r) => r.coverage < 0.999) ?? []) : [];
  // What this view is about: the focused ship's own mode, which for a holder is dampening.
  const spotDampening = leg?.mode === "dampen";
  const own = leg && leg.mode === "snare" && focusShip && leg.routes.length > 0 ? ownHold(leg, focusShip.device.dampen) : undefined;
  const outFromDest = leg ? flyOut(leg.snare, leg.dest, bodies) : undefined;
  const addShip = (role: FleetRole) => {
    if (state.fleet.length < MAX_FLEET) update({ fleet: [...state.fleet, { role }] });
  };
  const hasResult = !!leg && status !== "none";

  return {
    universe, error, state, update, encoded, system, bodies, byId, standoff, legs, activeLeg, baseLeg,
    fleetPlan, ships, focus, focusShip, setShipIndex, leg, fleetOn, others, mapLegs,
    fix, located, now, start, setStartId, routesIn, approach, approachIndex, setApproachIndex,
    player, playerCheck, origins, dests, carriers, hold, targetDrive, myDrive, monitorReach, ship, dampening, stock,
    weights, hits, skipGroups, setSkipGroups, ease, setEase, easeHalf, scanned, runScan, fromHere, hereDrive, suggestions, findCatches, describeCatch,
    allChips, setAllChips, menu, setMenu, copied, copy, armed, resetAll,
    plans, planName, setPlanName, planNote, defaultPlanName, savePlan, openPlan, deletePlan, exportAll, importFile,
    pickSystem, pickChannel, map,
    blockedBy, coverage, status, nets, missed, spotDampening, own, outFromDest, addShip, hasResult,
  };
}

export type Planner = ReturnType<typeof usePlanner>;
/** The planner once game data is in: what every panel renders from. */
export type Ready = Planner & { universe: Universe; system: NonNullable<Planner["system"]> };
