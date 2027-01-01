// Map page view state: layers, zones, selection, finders. Lives in the URL (a link is a share) and in
// localStorage (a refresh keeps it). Parse / serialise are pure (tests/map_state.test.ts).
import type { Kind, SystemId } from "./data.ts";
import { SYSTEMS } from "./data.ts";
import { isPointId, MAX_POINT_NAME } from "./point.ts";
import { DEFAULT_SITE_CATS, SITE_CATS, SITE_FINDS } from "./sites.ts";

export type LayerId = "bodies" | "station" | "lz" | "outpost" | "poi" | "lagrange" | "jump" | "asteroid" | "comm" | "om";
export interface LayerDef { id: LayerId; label: string; kinds: Kind[]; def: boolean; /** CSS colour variable */ color: string; hint?: string }

export const LAYERS: LayerDef[] = [
  { id: "bodies", label: "Planets & moons", kinds: ["star", "planet", "moon"], def: true, color: "--color-fg" },
  { id: "lz", label: "Landing zones", kinds: ["lz"], def: true, color: "--color-chart-2" },
  { id: "station", label: "Stations", kinds: ["station"], def: true, color: "--color-chart-1" },
  { id: "jump", label: "Jump points & gateways", kinds: ["jump", "gateway"], def: true, color: "--color-chart-6" },
  { id: "lagrange", label: "Lagrange points", kinds: ["lagrange", "pocket"], def: true, color: "--color-chart-7" },
  { id: "asteroid", label: "Asteroids & belts", kinds: ["asteroid", "belt"], def: true, color: "--color-chart-10" },
  { id: "outpost", label: "Outposts", kinds: ["outpost"], def: true, color: "--color-chart-4" },
  { id: "poi", label: "Points of interest", kinds: ["poi"], def: true, color: "--color-chart-8" },
  { id: "comm", label: "Comm arrays", kinds: ["comm"], def: false, color: "--color-chart-9" },
  { id: "om", label: "Orbital markers (derived)", kinds: [], def: false, color: "--color-muted", hint: "OM-1…6: not in the game files as positions; placed with the planner's fit (√2 × obstruction radius + margin)" },
];
export const LAYER_OF: Record<Kind, LayerId> = Object.fromEntries(LAYERS.flatMap((l) => l.kinds.map((k) => [k, l.id]))) as Record<Kind, LayerId>;

export type ZoneId = "arm" | "mon" | "jam" | "ad";
export const ZONES: { id: ZoneId; label: string; color: string; hint: string }[] = [
  { id: "arm", label: "Armistice", color: "--color-nominal", hint: "armisticeRadius: no weapons inside (stations, cities)" },
  { id: "mon", label: "Monitored (comm coverage)", color: "--color-info", hint: "monitoredRadius: comm arrays and stations; crimes are reported inside" },
  { id: "jam", label: "Jammed", color: "--color-critical", hint: "jammerRadius: comms jammed (Grim HEX)" },
  { id: "ad", label: "Adoption (quantum routing)", color: "--color-chart-6", hint: "adoptionRadius: from outside the ring a jump to this place's moons and stations stops at the place first; from inside it goes direct (seen in flight at Hurston and the Lagrange points)" },
];

export type GroundId = "relief" | "geo" | "wet" | "moist";
export const GROUND: { id: GroundId; label: string; def: boolean }[] = [
  { id: "relief", label: "Terrain relief", def: true },
  { id: "geo", label: "Geology zones", def: false },
  { id: "wet", label: "Wetland (stagnant water)", def: false },
  { id: "moist", label: "Ground wetness (raw, dry to wet)", def: false },
];
const GROUND_IDS = new Set<string>(GROUND.map((g) => g.id));
const DEFAULT_GROUND = GROUND.filter((g) => g.def).map((g) => g.id);

export type Tab = "places" | "mining" | "trade";

export interface MapState {
  channel: string;
  sys: SystemId;
  /** selected location id ("" none) */
  sel: string;
  /** name of the selected point when `sel` is a bare spot (point.ts) */
  pn: string;
  /** planet / moon shown as a surface ("" = system view) */
  surf: string;
  layers: LayerId[];
  zones: ZoneId[];
  /** show places the in-game star map hides */
  hid: boolean;
  tilt: boolean;
  /** while a finder rings places: draw only those (and the bodies), not the rest dimmed */
  only: boolean;
  tab: Tab;
  ore: string;
  /** amenity finder: ids (amenities.ts amenityId) a place must all have */
  am: string[];
  /** UEX terminal type filter ("" none) */
  tt: string;
  /** UEX item name ("" none) */
  item: string;
  /** surface site categories drawn (sites.ts SITE_CATS) */
  sc: string[];
  /** ring the sites with a guild hall */
  gh: boolean;
  /** ring the sites that are armistice zones */
  az: boolean;
  /** site finders on (sites.ts SITE_FINDS): ring the sites that match every one */
  sf: string[];
  /** ground layers of the surface view (bodies with a zone map): terrain relief, geology zones */
  zn: GroundId[];
  /** surface view: mark the high points of the relief with their altitude */
  peaks: boolean;
  /** surface view: the game's colour picture instead of the altitude colours */
  photo: boolean;
  /** surface view: day and night */
  day: boolean;
  /** surface view: clouds and weather settings */
  wx: boolean;
}

export const DEFAULT_STATE: MapState = {
  channel: "live", sys: "Stanton", sel: "", pn: "", surf: "", layers: LAYERS.filter((l) => l.def).map((l) => l.id), zones: [], hid: false, tilt: false, only: false, tab: "places", am: [], ore: "", tt: "", peaks: false, photo: true, day: false, wx: false, item: "", sc: DEFAULT_SITE_CATS, gh: false, az: false, sf: [], zn: DEFAULT_GROUND,
};

const LAYER_IDS = new Set<string>(LAYERS.map((l) => l.id));
const ZONE_IDS = new Set<string>(ZONES.map((z) => z.id));
const CAT_IDS = new Set<string>(SITE_CATS.map((c) => c.id));
const FIND_IDS = new Set<string>(SITE_FINDS.map((f) => f.id));
const AM_ID = /^[a-z0-9-]{1,60}$/;
const amList = (v: unknown[]) => [...new Set(v.filter((x): x is string => typeof x === "string" && AM_ID.test(x)))].slice(0, 12);
const csv = (v: string | null | undefined) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** query string -> the parts of the state it sets (unknown / bad values left out) */
export function parseState(search: string): Partial<MapState> {
  const q = new URLSearchParams(search);
  const out: Partial<MapState> = {};
  const ch = q.get("channel");
  if (ch && /^[a-z0-9-]{1,16}$/.test(ch)) out.channel = ch;
  const sys = q.get("sys");
  const s = SYSTEMS.find((x) => x.toLowerCase() === (sys ?? "").toLowerCase());
  if (s) out.sys = s;
  for (const key of ["sel", "surf", "ore", "tt", "item"] as const) {
    const v = q.get(key);
    if (v !== null && v.length <= 200) out[key] = v;
  }
  // the name belongs to the spot: a link to anything else clears it
  if (out.sel !== undefined) out.pn = isPointId(out.sel) ? (q.get("pn") ?? "").slice(0, MAX_POINT_NAME * 2) : "";
  if (q.has("layers")) out.layers = csv(q.get("layers")).filter((x): x is LayerId => LAYER_IDS.has(x));
  if (q.has("zones")) out.zones = csv(q.get("zones")).filter((x): x is ZoneId => ZONE_IDS.has(x));
  if (q.has("am")) out.am = amList(csv(q.get("am")));
  if (q.has("sc")) out.sc = csv(q.get("sc")).filter((x) => CAT_IDS.has(x));
  if (q.has("gh")) out.gh = q.get("gh") === "1";
  if (q.has("az")) out.az = q.get("az") === "1";
  if (q.has("sf")) out.sf = csv(q.get("sf")).filter((x) => FIND_IDS.has(x));
  if (q.has("peaks")) out.peaks = q.get("peaks") === "1";
  if (q.has("photo")) out.photo = q.get("photo") === "1";
  if (q.has("day")) out.day = q.get("day") === "1";
  if (q.has("wx")) out.wx = q.get("wx") === "1";
  if (q.has("zn")) out.zn = csv(q.get("zn")).filter((x): x is GroundId => GROUND_IDS.has(x));
  if (q.has("hid")) out.hid = q.get("hid") === "1";
  if (q.has("tilt")) out.tilt = q.get("tilt") === "1";
  if (q.has("only")) out.only = q.get("only") === "1";
  const tab = q.get("tab");
  if (tab === "places" || tab === "mining" || tab === "trade") out.tab = tab;
  return out;
}

/** state -> query string. Defaults are left out, except channel and system (a link always says what it shows). */
export function toSearch(st: MapState): string {
  const q = new URLSearchParams();
  q.set("channel", st.channel);
  q.set("sys", st.sys);
  if (st.sel) q.set("sel", st.sel);
  if (st.pn && isPointId(st.sel)) q.set("pn", st.pn);
  if (st.surf) q.set("surf", st.surf);
  if (!sameSet(st.layers, DEFAULT_STATE.layers)) q.set("layers", LAYERS.map((l) => l.id).filter((id) => st.layers.includes(id)).join(","));
  if (st.zones.length) q.set("zones", ZONES.map((z) => z.id).filter((id) => st.zones.includes(id)).join(","));
  if (st.hid) q.set("hid", "1");
  if (st.tilt) q.set("tilt", "1");
  if (st.only) q.set("only", "1");
  if (st.tab !== "places") q.set("tab", st.tab);
  if (st.am.length) q.set("am", st.am.join(","));
  if (st.ore) q.set("ore", st.ore);
  if (st.tt) q.set("tt", st.tt);
  if (st.item) q.set("item", st.item);
  if (!sameSet(st.sc, DEFAULT_STATE.sc)) q.set("sc", SITE_CATS.map((c) => c.id).filter((id) => st.sc.includes(id)).join(","));
  if (st.gh) q.set("gh", "1");
  if (st.az) q.set("az", "1");
  if (st.sf.length) q.set("sf", SITE_FINDS.map((f) => f.id).filter((id) => st.sf.includes(id)).join(","));
  if (st.peaks) q.set("peaks", "1");
  if (!st.photo) q.set("photo", "0");
  if (st.day) q.set("day", "1");
  if (st.wx) q.set("wx", "1");
  if (!sameSet(st.zn, DEFAULT_GROUND)) q.set("zn", GROUND.map((g) => g.id).filter((id) => st.zn.includes(id)).join(",") || "none");
  return q.toString().replace(/%2C/g, ",").replace(/%3A/g, ":");
}

/** saved (localStorage) < URL < defaults filled in */
export function mergeState(saved: Partial<MapState>, url: Partial<MapState>): MapState {
  const clean = (p: Partial<MapState>): Partial<MapState> => {
    const o: Partial<MapState> = {};
    if (typeof p.channel === "string") o.channel = p.channel;
    if (typeof p.pn === "string") o.pn = p.pn;
    if (p.sys && SYSTEMS.includes(p.sys)) o.sys = p.sys;
    for (const key of ["sel", "surf", "ore", "tt", "item"] as const) if (typeof p[key] === "string") o[key] = p[key];
    if (Array.isArray(p.layers)) o.layers = p.layers.filter((x) => LAYER_IDS.has(x));
    if (Array.isArray(p.zones)) o.zones = p.zones.filter((x) => ZONE_IDS.has(x));
    if (Array.isArray(p.am)) o.am = amList(p.am);
    if (Array.isArray(p.sc)) o.sc = p.sc.filter((x) => CAT_IDS.has(x));
    if (typeof p.gh === "boolean") o.gh = p.gh;
    if (typeof p.az === "boolean") o.az = p.az;
    if (Array.isArray(p.sf)) o.sf = p.sf.filter((x) => FIND_IDS.has(x));
    for (const key of ["peaks", "photo", "day", "wx"] as const) if (typeof p[key] === "boolean") o[key] = p[key];
    if (Array.isArray(p.zn)) o.zn = p.zn.filter((x) => GROUND_IDS.has(x));
    if (typeof p.hid === "boolean") o.hid = p.hid;
    if (typeof p.tilt === "boolean") o.tilt = p.tilt;
    if (typeof p.only === "boolean") o.only = p.only;
    if (p.tab === "places" || p.tab === "mining" || p.tab === "trade") o.tab = p.tab;
    return o;
  };
  // a shared link is a whole view: selection / finders from a saved session don't leak into it
  const fromUrl = Object.keys(url).some((k) => k !== "channel");
  const base = fromUrl ? { ...clean(saved), sel: "", pn: "", surf: "", am: [], ore: "", tt: "", item: "", only: false, gh: false, az: false, sf: [] } : clean(saved);
  return { ...DEFAULT_STATE, ...base, ...clean(url) };
}
