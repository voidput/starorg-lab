// Settings survive a refresh. Same localStorage key + shape as the vanilla page had, so saved
// settings carry over. URL params beat saved values. Every storage access is try/catch'd.
import type { SliderKey } from "./state.ts";

export const SKEY = "mcsim:ordnance:v1";
/** restored always */
export const GEN_KEYS: SliderKey[] = ["az", "el", "range", "clos", "obs", "acc", "goal", "lq"];
/** restored only for the same target ship (id or display name) */
export const SHIP_KEYS: SliderKey[] = ["irA", "emA", "csM", "spd", "fl", "ns", "flB", "nsB"];
/** restored only for the same attacker + missile (salvo size, volley size, volley gap) */
export const ATK_KEYS: SliderKey[] = ["n", "vol", "vgap"];
/** current saved-settings version. 2: model defaults flipped (roll "stack", amplifier on pull), so a saved roll /
 * ampOnPull from an older save was the old default, not a choice: dropped. Master mode + volleys added. */
export const SAVE_VERSION = 2;

export interface Saved {
  channel?: string; ship?: string; shipName?: string; atk?: string; atkName?: string; mis?: string;
  dec?: string; noi?: string; n?: number; amp?: boolean;
  /** volley size + gap (same attacker + missile as n) */
  vol?: number; vgap?: number;
  /** saved-settings version (see SAVE_VERSION); absent = 1 */
  sv?: number;
  /** general sliders + view settings (model switches, master mode, matrix filters / sort) */
  v?: Record<string, string | number | boolean>;
  /** per-target-ship sliders */
  t?: Record<string, string | number>;
}

export function loadSaved(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(SKEY) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}

export function writeSaved(s: Saved) {
  try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch { /* private mode / storage blocked: settings just don't persist */ }
}

/** finite number from a saved value, else undefined */
export function savedNum(v: unknown): number | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const n = Number(v);
  return isFinite(n) ? n : undefined;
}
