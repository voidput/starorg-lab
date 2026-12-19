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

// ---------------------------------------------------------------- export / import (a JSON file the user keeps)

export const EXPORT_KIND = "starorg-lab/blueprints-owned";

/** the export file: { kind, v, exported, ids } with the ids sorted */
export function ownedFile(owned: ReadonlySet<string>, now = new Date()): string {
  return `${JSON.stringify({ kind: EXPORT_KIND, v: 1, exported: now.toISOString(), ids: [...owned].sort() }, null, 1)}\n`;
}

/** file name of an export: starorg-lab-blueprints-owned-2026-12-19.json */
export const ownedFileName = (now = new Date()): string => `starorg-lab-blueprints-owned-${now.toISOString().slice(0, 10)}.json`;

export type ImportRead = { ok: true; ids: Set<string>; skipped: number } | { ok: false; error: string };

/** an import file's ids: our export ({ kind: EXPORT_KIND, v: 1, ids: [...] }; an object without that exact kind, or
 *  with another version, is refused) or a bare JSON array of ids. GUIDs in any case are taken
 *  (lower-cased); other entries are skipped and counted. Not JSON, the wrong shape or no id at all is an error. */
export function readOwnedFile(text: string): ImportRead {
  let j: unknown;
  try { j = JSON.parse(text); } catch { return { ok: false, error: "This file is not JSON." }; }
  // an object must be this page's export (its kind and a version this page reads); a bare array of ids is taken too
  if (j && typeof j === "object" && !Array.isArray(j)) {
    const o = j as { kind?: unknown; v?: unknown };
    if (o.kind === undefined) return { ok: false, error: `This file does not say what it is (no "kind"); only an owned-blueprints export of this page (kind "${EXPORT_KIND}") or a plain list of ids can be imported.` };
    if (o.kind !== EXPORT_KIND) return { ok: false, error: `This is not an owned-blueprints export (its kind is ${JSON.stringify(o.kind).slice(0, 60)}, expected "${EXPORT_KIND}").` };
    if (o.v !== 1) return { ok: false, error: typeof o.v === "number" && o.v > 1 ? `This owned-blueprints export is version ${o.v}, from a newer version of the page; this page reads version 1.` : `This owned-blueprints export has no supported version (expected "v": 1).` };
  }
  const raw = Array.isArray(j) ? j : j && typeof j === "object" ? (j as { ids?: unknown }).ids : undefined;
  if (!Array.isArray(raw)) return { ok: false, error: "No list of blueprint ids in this file (expected an export of this page)." };
  const ids = new Set<string>();
  let skipped = 0;
  for (const x of raw) {
    const s = typeof x === "string" ? x.trim().toLowerCase() : "";
    if (GUID.test(s)) ids.add(s); else skipped++;
  }
  if (!ids.size) return { ok: false, error: raw.length ? "None of the entries is a blueprint id." : "The list in this file is empty." };
  return { ok: true, ids, skipped };
}

export interface ImportDiff {
  /** in the file, not owned yet */
  add: string[];
  /** owned, not in the file (removed only by Replace) */
  drop: string[];
  /** in both */
  same: number;
  /** ids in the file this game version does not have (kept: the other version may) */
  unknown: number;
}

/** what an import changes; `known` = the blueprint ids of the data shown */
export function importDiff(cur: ReadonlySet<string>, incoming: ReadonlySet<string>, known: ReadonlySet<string>): ImportDiff {
  const add: string[] = [], drop: string[] = [];
  let same = 0, unknown = 0;
  for (const id of incoming) {
    if (cur.has(id)) same++; else add.push(id);
    if (!known.has(id)) unknown++;
  }
  for (const id of cur) if (!incoming.has(id)) drop.push(id);
  return { add: add.sort(), drop: drop.sort(), same, unknown };
}

/** the owned set after an import: merge adds, replace takes the file as it is */
export const applyImport = (cur: ReadonlySet<string>, incoming: ReadonlySet<string>, mode: "merge" | "replace"): Set<string> =>
  mode === "replace" ? new Set(incoming) : new Set([...cur, ...incoming]);
