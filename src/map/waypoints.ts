// Waypoints: marked points (point.ts) the browser keeps, and the link that shares a list of them.
//   map.html?channel=live&sys=Nyx&surf=Nyx1#wp=Nyx1:-842841_-350728_408189:Meet%20here,Nyx1:...
// The list is in the hash, which is not sent to the host. A list from a link is only shown: it is saved when the
// reader says so. Pure (tests/map_waypoints.test.ts); the browser side is useWaypoints.ts.
import { isPointId, pointName } from "./point.ts";

export interface Waypoint {
  /** point id (point.ts): the body and the spot on it */
  id: string;
  /** name as typed; shown through pointName */
  n: string;
}

export const MAX_WAYPOINTS = 200;

/** saved or shared data -> usable waypoints: bad rows dropped, one per spot, cut to MAX_WAYPOINTS */
export function cleanWaypoints(raw: unknown): Waypoint[] {
  const out = new Map<string, Waypoint>();
  for (const w of Array.isArray(raw) ? raw : []) {
    if (out.size >= MAX_WAYPOINTS) break;
    if (!w || typeof w.id !== "string" || !isPointId(w.id) || out.has(w.id)) continue;
    out.set(w.id, { id: w.id, n: typeof w.n === "string" ? pointName(w.n) : "" });
  }
  return [...out.values()];
}

/** `more` after `list`: a spot that is there already keeps its name, and nothing goes past MAX_WAYPOINTS */
export function addWaypoints(list: Waypoint[], more: Waypoint[]): Waypoint[] {
  const have = new Set(list.map((w) => w.id));
  const add = more.filter((w) => !have.has(w.id) && !!have.add(w.id)).slice(0, Math.max(0, MAX_WAYPOINTS - list.length));
  return add.length ? [...list, ...add] : list;
}

/** the first "Waypoint N" not in use */
export function nextName(list: Waypoint[]): string {
  const used = new Set(list.map((w) => w.n));
  let i = 1;
  while (used.has(`Waypoint ${i}`)) i++;
  return `Waypoint ${i}`;
}

// chat apps end a link at a bracket or quote: escape those too
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** the hash part that carries a list ("" for none) */
export const encodeWaypoints = (list: Waypoint[]): string =>
  (list.length ? `wp=${list.map((w) => `${w.id.slice(2)}:${enc(pointName(w.n))}`).join(",")}` : "");

const parts = (hash: string) => hash.replace(/^#/, "").split("&").filter(Boolean);

/** the waypoints a hash carries; empty when there are none or none can be read */
export function decodeWaypoints(hash: string): Waypoint[] {
  const p = parts(hash).find((x) => x.startsWith("wp="));
  if (!p) return [];
  let list = p.slice(3);
  // an app that escaped the whole link once more left no separator readable: take that off first
  if (!list.includes(":")) try { list = decodeURIComponent(list); } catch { return []; }
  return cleanWaypoints(list.split(",").map((row) => {
    const m = /^([^:]+:[^:]+):(.*)$/.exec(row);
    if (!m) return null;
    try { return { id: `p:${m[1]}`, n: decodeURIComponent(m[2]) }; } catch { return { id: `p:${m[1]}`, n: "" }; }
  }));
}

/** the hash without its waypoints ("" when nothing is left) */
export function withoutWaypoints(hash: string): string {
  const rest = parts(hash).filter((x) => !x.startsWith("wp="));
  return rest.length ? `#${rest.join("&")}` : "";
}
