// Fire targets saved settings (localStorage "mcsim:fire:v1", same shape as before the UI pass),
// game-version switch, reset, and the ?ship= / ?channel= URL parameters.
import { cancelSave, loadJson, saveJson, saveJsonDebounced } from "../shared/persist.ts";

export const SKEY = "mcsim:fire:v1";

/** saved shape (strings where the old page stored input values) */
export interface Saved {
  gun?: string; channel?: string; ship?: string; shipName?: string; dtype?: string; hit?: string; goal?: string;
  reroll?: boolean; incMis?: boolean; prio?: string; penalty?: string; fShip?: string; fSize?: string; sortKey?: string; sortDir?: number;
}

export const loadSaved = (): Saved => loadJson<Saved>(SKEY) as Saved;
export const saveSettings = (v: Saved) => saveJsonDebounced(SKEY, v, 150);

/** Reset all: forget everything but the game version, reload. */
export function resetAll(channel: string) {
  cancelSave(SKEY);
  saveJson(SKEY, { channel });
  location.href = location.pathname + (channel !== "live" ? `?channel=${channel}` : "");
}

/** Game-version switch: remember it and reload on that channel's data (settings are kept). */
export function switchChannel(channel: string, current: Saved) {
  cancelSave(SKEY);
  saveJson(SKEY, { ...loadSaved(), ...current, channel });
  const q = new URLSearchParams(location.search);
  if (channel === "live") q.delete("channel"); else q.set("channel", channel);
  location.href = location.pathname + (q.toString() ? `?${q}` : "") + location.hash;
}

export function setUrlShip(id: string) {
  const q = new URLSearchParams(location.search); q.set("ship", id);
  history.replaceState(null, "", `${location.pathname}?${q}${location.hash}`);
}

export const readUrl = () => {
  const q = new URLSearchParams(location.search);
  return { ship: q.get("ship"), channel: q.get("channel") };
};
