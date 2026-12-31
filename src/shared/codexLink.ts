// Link that hands a place over to the StarOrg Codex app (its Navigation plugin):
//   starorg-codex://nav/go?v=1&body=Nyx1&loc=-861870,164967,488168&n=Western%20Expanse
// The keys and their format are a contract with Codex, which refuses a link with any other key: pinned by
// tests/codex_link.test.ts, written down in docs/open-in-codex.md. Pure.

export interface CodexPlace {
  /** map id of the planet or moon: Nyx1, Stanton1b */
  body: string;
  /** metres in the body's own turning frame (`loc` in map.json / map-sites.json), not a system position */
  loc: readonly number[];
  name?: string;
  ch?: string;
  /** Lab place id, so Codex can link back; ids change between builds */
  sel?: string;
}

const MAX_NAME = 80, MAX_LINK = 2048;

/** the link, or undefined when the place has no usable spot on a body */
export function codexLink({ body, loc, name, ch, sel }: CodexPlace): string | undefined {
  if (!body || loc.length !== 3 || !loc.every(Number.isFinite)) return undefined;
  // whole metres; + 0 turns -0 into 0
  let url = `starorg-codex://nav/go?v=1&body=${encodeURIComponent(body)}&loc=${loc.map((x) => (Math.round(x) + 0).toFixed(0)).join(",")}`;
  // cut by characters, not UTF-16 halves: encodeURIComponent throws on a lone half
  const n = Array.from((name ?? "").trim()).slice(0, MAX_NAME).join("").trim();
  if (n) url += `&n=${encodeURIComponent(n)}`;
  if (ch === "live" || ch === "ptu") url += `&ch=${ch}`;
  const back = sel ? `&sel=${encodeURIComponent(sel)}` : "";
  if (url.length + back.length <= MAX_LINK) url += back;
  return url.length <= MAX_LINK ? url : undefined;
}

/** shown beside the buttons: the link came with Codex 2.1.0 (2026-12-28), the plugin is off until switched on there */
export const CODEX_NEEDS = "Needs the StarOrg Codex app 2.1 or newer, with Navigation on under Settings > Add-ons > Plugins.";
