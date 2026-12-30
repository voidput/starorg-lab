// "My ships": the names of the ships a player has, the same list on every page. It comes from the RSI+ extension on a
// click, or from a fleet file. Least data: names only, kept in this browser only. Never put the list in an address, a
// request, a log or a copied link. The messages with RSI+ are a contract: docs/my-ships.md.
import { useMemo, useSyncExternalStore } from "react";
import { loadJson, removeJson, saveJson } from "./persist.ts";
import { idOfName, type Named } from "./rsiNames.ts";

export const MY_KEY = "lab:myships:v1", MAX_NAMES = 1000;
/** untrusted text -> ship names: strings only, trimmed, cut to a sane length, each once */
export function cleanNames(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.slice(0, MAX_NAMES).flatMap((x) => (typeof x === "string" && x.trim() ? [x.trim().slice(0, 80)] : [])))];
}

export type Status = "ok" | "partial" | "empty" | "error";
export interface Reply { status: Status; names: string[] }
/** RSI+'s answer, or undefined for any other message */
export function readReply(d: unknown): Reply | undefined {
  const m = d as { from?: unknown; type?: unknown; v?: unknown; status?: unknown; ships?: unknown } | null;
  if (!m || typeof m !== "object" || m.from !== "rsi-plus" || m.type !== "ships" || m.v !== 1) return undefined;
  const status = (["ok", "partial", "empty"] as const).find((s) => s === m.status) ?? "error";
  const names = status === "ok" || status === "partial" ? cleanNames(m.ships) : [];
  return { status: status !== "error" && !names.length ? "empty" : status, names };
}

/** Asks RSI+ for the ship names; null = no answer. Call it straight from a click: RSI+ answers a real click only. */
export function askRsiPlus(win: Window = window, ms = 1000): Promise<Reply | null> {
  return new Promise((done) => {
    const end = (r: Reply | null) => { clearTimeout(timer); win.removeEventListener("message", hear); done(r); };
    const hear = (e: MessageEvent) => {
      if (e.source !== win || e.origin !== win.location.origin) return;
      const r = readReply(e.data);
      if (r) end(r);
    };
    const timer = setTimeout(() => end(null), ms);
    win.addEventListener("message", hear);
    win.postMessage({ to: "rsi-plus", type: "ships" }, win.location.origin);
  });
}

// ---------- the list ----------
let names: string[] | undefined;
const heard = new Set<() => void>();
const read = () => (names ??= cleanNames(loadJson<{ ships: unknown }>(MY_KEY).ships));
const tell = () => heard.forEach((f) => f());
export function setMyShips(list: string[]) {
  names = cleanNames(list);
  if (names.length) saveJson(MY_KEY, { ships: names }); else removeJson(MY_KEY);
  tell();
}
const other = (e: StorageEvent) => { if (e.key === MY_KEY || e.key === null) { names = undefined; tell(); } };
const subscribe = (f: () => void) => {
  if (!heard.size) window.addEventListener("storage", other);
  heard.add(f);
  return () => { heard.delete(f); if (!heard.size) window.removeEventListener("storage", other); };
};
/** the names, in every open tab the same */
export const useMyShips = () => useSyncExternalStore(subscribe, read);

/** record ids of the names among a page's ships; names it has no ship for are left out */
export const idsOf = (list: string[], ships: Named[]): Set<string> => new Set(list.flatMap((n) => idOfName(ships, n, n) ?? []));
export function useMyIds(ships: Named[] | undefined): Set<string> {
  const list = useMyShips();
  return useMemo(() => idsOf(list, Array.isArray(ships) ? ships : []), [list, ships]);
}
/** a picker's options with the player's own ships on top */
export function mineFirst<T extends { value: string; group?: string }>(options: T[], mine: Set<string>): T[] {
  const own = options.filter((o) => mine.has(o.value));
  return own.length ? [...own.map((o) => ({ ...o, group: "My ships" })), ...options.filter((o) => !mine.has(o.value)).map((o) => ({ ...o, group: o.group ?? "Other ships" }))] : options;
}
