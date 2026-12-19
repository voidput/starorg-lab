// The blueprints this browser owns: a set of blueprint record GUIDs in localStorage, never sent anywhere. Ids are the
// same on LIVE and PTU, so one list serves both. Idea and key discipline from the earlier prior-art owned.ts.
import { loadJson, saveJson } from "../shared/persist.ts";

export const OWNED_KEY = "lab:blueprints:owned:v1";

/** saved shape */
export interface OwnedStore { v: 1; ids: string[] }

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** owned ids from a saved value: only lower-case GUID strings, anything else dropped */
export function parseOwned(v: unknown): Set<string> {
  const ids = v && typeof v === "object" && !Array.isArray(v) ? (v as { ids?: unknown }).ids : undefined;
  return new Set(Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string" && GUID.test(x)) : []);
}

export const loadOwned = (): Set<string> => parseOwned(loadJson(OWNED_KEY));

export function saveOwned(owned: ReadonlySet<string>) {
  saveJson(OWNED_KEY, { v: 1, ids: [...owned].sort() } satisfies OwnedStore);
}

/** a new set with `id` flipped (or set to `on`) */
export function toggleOwned(owned: ReadonlySet<string>, id: string, on?: boolean): Set<string> {
  const next = new Set(owned);
  const want = on ?? !next.has(id);
  if (want) next.add(id); else next.delete(id);
  return next;
}
