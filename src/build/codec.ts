// The build's URL form: ?b=<base64url(JSON)>, repeatable in order for compare (?b=<A>&b=<B>), never b2. Same codec as
// TTK's ?s= (src/shared/b64u.ts). ?ship=<id>[&channel=ptu] stays the short form of one stock build.
// Unknown fields survive decode and re-encode, so a link opened on another page loses nothing.
import { b64u, readB64uJson } from "../shared/b64u.ts";
import { NAME_MAX, POWER_CATS, type BuildV1, type PowerCat } from "./schema.ts";

/** longest `b` value read (a stock link is ~60 chars, a fully swapped fighter under 600, a capital's missiles more) */
export const B_MAX = 8192;
const ID_MAX = 120;

export const stockBuild = (ch: string, ship: string): BuildV1 => ({ v: 1, ch, ship });

/** true when the build carries nothing but ship + channel (+ name / page data) */
export const isStock = (b: BuildV1) => !b.slots && !b.power && !b.off;

/** A cleaned copy: empty slots / power / off dropped, fixed fields first, unknown fields kept in their order. */
export function normalizeBuild(b: BuildV1): BuildV1 {
  const { v: _v, ch, ship, slots, power, off, name, ...rest } = b;
  const out: BuildV1 = { v: 1, ch, ship };
  if (slots && Object.keys(slots).length) out.slots = { ...slots };
  if (power && Object.keys(power).length) out.power = { ...power };
  if (off && off.length) out.off = [...off];
  if (name) out.name = name.slice(0, NAME_MAX);
  for (const [k, x] of Object.entries(rest)) if (x !== undefined) out[k] = x;
  return out;
}

export const encode = (b: BuildV1): string => b64u(JSON.stringify(normalizeBuild(b)));

const isId = (s: unknown): s is string => typeof s === "string" && s.length > 0 && s.length <= ID_MAX;

/** Check a decoded object; bad optional entries are dropped (one bad slot does not void the link), a bad core is null. */
export function cleanBuild(o: unknown): BuildV1 | null {
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const r = o as Record<string, unknown>;
  if (r.v !== 1 || !isId(r.ch) || !isId(r.ship)) return null;
  const out: BuildV1 = { ...r, v: 1, ch: r.ch, ship: r.ship };
  delete out.slots; delete out.power; delete out.off; delete out.name;
  if (r.slots && typeof r.slots === "object" && !Array.isArray(r.slots)) {
    const s = Object.fromEntries(Object.entries(r.slots).filter(([k, x]) => k.length <= ID_MAX * 2 && (x === null || isId(x)))) as Record<string, string | null>;
    if (Object.keys(s).length) out.slots = s;
  }
  if (r.power && typeof r.power === "object" && !Array.isArray(r.power)) {
    const p: Partial<Record<PowerCat, number>> = {};
    for (const c of POWER_CATS) { const x = (r.power as Record<string, unknown>)[c]; if (typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 1000) p[c] = x; }
    if (Object.keys(p).length) out.power = p;
  }
  if (Array.isArray(r.off)) {
    const f = [...new Set(r.off.filter((k): k is string => typeof k === "string" && k.length > 0 && k.length <= ID_MAX * 2))];
    if (f.length) out.off = f;
  }
  if (typeof r.name === "string" && r.name.trim()) out.name = r.name.slice(0, NAME_MAX);
  if (out.x != null && (typeof out.x !== "object" || Array.isArray(out.x))) delete out.x;
  return normalizeBuild(out);
}

/** One `b` value -> a build, or null (empty, oversize, not base64url JSON, not a v1 build). */
export function decode(s: string | null | undefined): BuildV1 | null {
  if (!s || s.length > B_MAX) return null;
  return cleanBuild(readB64uJson(s));
}

/** Every `b` in a query string, in order, undecodable ones left out; at most `max`. */
export function readBuilds(search: string | URLSearchParams, max = 8): BuildV1[] {
  const q = typeof search === "string" ? new URLSearchParams(search) : search;
  return q.getAll("b").map(decode).filter((b): b is BuildV1 => !!b).slice(0, max);
}

/** Query string for a set of builds: one stock build alone = ?ship=<id>[&channel=ptu] (channel left out for LIVE), else b repeated. */
export function buildsQuery(bs: BuildV1[]): URLSearchParams {
  const q = new URLSearchParams();
  if (bs.length === 1 && isStock(bs[0]) && !bs[0].name && bs[0].x == null && Object.keys(bs[0]).length === 3) {
    q.set("ship", bs[0].ship);
    if (bs[0].ch !== "live") q.set("channel", bs[0].ch);
    return q;
  }
  for (const b of bs) q.append("b", encode(b));
  return q;
}
