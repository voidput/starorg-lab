// FPS kit: saved state (localStorage lab:kit:v1: settings, last kit, saved kits) and the URL
// (?k=<kit>&s=<settings>&channel=ptu, channel left out for LIVE as on TTK and Fire).
import { cancelSave, loadJson, removeJson, saveJson, saveJsonDebounced } from "../shared/persist.ts";
import { b64u } from "../shared/share.ts";
import { encodeKit, isEmptyKit } from "./schema.ts";
import { initialState, keptOnReset, SETTINGS_REV, shareSettings, type Saved, type SavedKit, type St } from "./state.ts";

export const SKEY = "lab:kit:v1";

export const loadSaved = (): Saved => loadJson<Saved>(SKEY) as Saved;

export const toSaved = (st: St): Saved => ({ rev: SETTINGS_REV, channel: st.channel, settings: st.settings, last: st.kit, kits: st.saved });
export const saveSoon = (st: St) => saveJsonDebounced(SKEY, toSaved(st), 150);

/** query string that reproduces the page: the kit, the model settings that differ from the defaults, the channel */
export function pageQuery(st: St): string {
  const q = new URLSearchParams();
  const more = st.more ?? [];
  // a compare link keeps every kit; the shown one stays first even when empty, so the order survives
  if (more.length || !isEmptyKit(st.kit)) q.set("k", encodeKit(st.kit));
  for (const k of more) q.append("k", encodeKit(k));
  const s = shareSettings(st.settings);
  if (s) q.set("s", b64u(JSON.stringify(s)));
  if (st.channel !== "live") q.set("channel", st.channel);
  const t = q.toString();
  return t ? `?${t}` : "";
}

/** keep the address bar on the current kit (replaceState: no history entry per pick) */
export function setUrl(st: St) {
  history.replaceState(null, "", `${location.pathname}${pageQuery(st)}${location.hash}`);
}
export const shareUrl = (st: St) => `${location.origin}${location.pathname}${pageQuery(st)}`;

/** the page as a first visit shows it, with the saved kits (they are the user's work, not settings) */
export const freshState = (saved: SavedKit[], channels: string[]): St => ({ ...initialState("", {}, channels).st, saved });

/** for a page whose data never came in: clear the settings, the channel and the current kit and load again; saved kits stay (they are the user's work, not settings).
 *  `page` = the page's saved kits, undefined before the page has state (storage's list is kept then). */
export function resetAll(page?: SavedKit[]) {
  const keep = keptOnReset(page, loadSaved());
  cancelSave(SKEY);
  if (keep.length) saveJson(SKEY, { kits: keep }); else removeJson(SKEY);
  location.href = location.pathname;
}
