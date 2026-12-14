// Loadout workbench: saved state (localStorage lab:loadout:v1) and the URL (?b=, or ?ship= [&channel=] for a stock
// build). A share link wins over saved state and is applied once; after that the URL follows the page.
import { buildsQuery, cleanBuild, readBuilds, stockBuild } from "../build/codec.ts";
import type { BuildV1 } from "../build/schema.ts";
import { cancelSave, loadJson, removeJson, saveJsonDebounced } from "../shared/persist.ts";

export const SKEY = "lab:loadout:v1";
export const DEFAULT_SHIP = "AEGS_Gladius";
export interface Saved { build?: BuildV1; dist?: number }

export function loadSaved(): Saved {
  const s = loadJson<{ build: unknown; dist: unknown }>(SKEY);
  const build = cleanBuild(s.build);
  return { ...(build ? { build } : {}), ...(typeof s.dist === "number" && s.dist > 0 ? { dist: s.dist } : {}) };
}
export const saveSoon = (v: Saved) => saveJsonDebounced(SKEY, v, 150);

/** The build the page opens on: ?b= (first one), else ?ship= / ?channel=, else the saved build, else a stock Gladius on LIVE. */
export function initialBuild(search: string): { build: BuildV1; fromUrl: boolean } {
  const q = new URLSearchParams(search);
  const fromB = readBuilds(q, 1)[0];
  if (fromB) return { build: fromB, fromUrl: true };
  const ship = q.get("ship"), ch = q.get("channel");
  if (ship) return { build: stockBuild(ch ?? "live", ship), fromUrl: true };
  const saved = loadSaved().build;
  if (saved) return { build: ch && ch !== saved.ch ? stockBuild(ch, saved.ship) : saved, fromUrl: false };
  return { build: stockBuild(ch ?? "live", DEFAULT_SHIP), fromUrl: false };
}

/** Query string for the page's build (a stock build in short form). */
export const buildSearch = (b: BuildV1) => { const q = buildsQuery([b]).toString(); return q ? `?${q}` : ""; };
export function setUrl(b: BuildV1) {
  history.replaceState(null, "", `${location.pathname}${buildSearch(b)}${location.hash}`);
}
export const shareUrl = (b: BuildV1) => `${location.origin}${location.pathname}${buildSearch(b)}`;

export function resetAll() {
  cancelSave(SKEY);
  removeJson(SKEY);
  location.href = location.pathname;
}
