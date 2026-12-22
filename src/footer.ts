// The StarOrg.tools site footer, for every StarOrg Lab page: a slim always-visible bar that opens a "More" panel
// upward. Same content and rules as SC-ORG-BOT components/Footer.tsx and scsticks FankitNotice.tsx.
//
// Star Citizen Fankit compliance. What must never be hidden behind "More" or restyled below these floors:
// - the Made By The Community mark: the original file, scaled with CSS only (proportional), full opacity,
//   no filters or effects (the Fankit floor is 50 % opacity, unaltered);
// - a trademark notice of at least 10pt, always reachable: the bar carries a one-line notice at 14px and the
//   full disclaimer is one click away in the panel.
// Vanilla DOM and self-contained CSS (sof- prefix) so it drops into the plain pages and the React one alike.
import mark from "./brand/MadeByTheCommunity_White.png";

const DISCORD_URL = "https://discord.gg/yPtCydt6QY";
const BUYMEACOFFEE_URL = "https://buymeacoffee.com/zedwil";
const PATREON_URL = "https://www.patreon.com/cw/StarOrgTools";
const FANKIT_URL = "https://robertsspaceindustries.com/community/fankit";
const REFERRAL_LEADS = [
  { name: "Zedwil", id: "STAR-9KJY-9C9H" },
];
const ROTATE_MS = 10000;
const MARK_ALT = "Star Citizen - Made By The Community";
const SHORT_NOTICE = "Unofficial fan site, not affiliated with the Cloud Imperium group of companies. Star Citizen® is a trademark of Cloud Imperium Rights LLC.";
const DISCLAIMER = "This site is not endorsed by or affiliated with the Cloud Imperium or Roberts Space Industries group of companies. All game content and materials are copyright Cloud Imperium Rights LLC and Cloud Imperium Rights Ltd.. Star Citizen®, Squadron 42®, Roberts Space Industries®, and Cloud Imperium® are registered trademarks of Cloud Imperium Rights LLC. All rights reserved.";
const LINKS: [string, string][] = [
  ["StarOrg Tools", "https://starorg.tools/"],
  ["Wiki", "https://wiki.starorg.tools/"],
  ["Discord", DISCORD_URL],
  ["Fankit", FANKIT_URL],
];

// Colours, fonts and the focus ring read the shared theme tokens (src/ui/theme.css), with the old values as
// fallback so the bar looks right on a page without the theme. The mark and notice rules use literal sizes on
// purpose: no token change may push them under the Fankit floor.
const CSS = `
/* a short page: the content takes the spare height so the footer sits at the bottom of the window, not mid-page */
body:has(> footer.sof) { min-height:100dvh; display:flex; flex-direction:column; }
body:has(> footer.sof) > #root { flex:1 0 auto; min-width:0; }
.sof { margin-top:24px; border-top:1px solid var(--color-line, #243045); background:color-mix(in srgb, var(--color-void, #05070b) 94%, transparent); color:var(--color-muted, #94a3b8);
  font:14px/1.45 var(--font-sans, ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif); }
.sof *, .sof *::before, .sof *::after { box-sizing:border-box; }
.sof a { color:color-mix(in srgb, var(--color-fg, #f8fafc) 80%, var(--color-muted, #94a3b8)); text-decoration:none; } .sof a:hover { color:var(--color-fg, #fff); text-decoration:underline; }
.sof-in { max-width:1680px; margin:0 auto; padding:0 16px; }
.sof-bar { display:flex; flex-wrap:wrap; align-items:center; gap:8px 16px; padding-top:8px; padding-bottom:8px; }
/* Fankit floor: original file, proportional CSS scale only, 40px, full opacity, no filter, always shown */
.sof .sof-mark { width:40px; height:40px; max-width:none; flex:none; opacity:1; filter:none; display:block; visibility:visible; }
/* Fankit floor: one-line trademark notice at 14px, always shown */
.sof .sof-line { margin:0; flex:1 1 18rem; min-width:0; font-size:14px; line-height:1.4; color:var(--color-muted, #94a3b8); display:block; visibility:visible; }
.sof-acts { display:flex; align-items:center; gap:6px; flex:none; flex-wrap:wrap; }
.sof-btn { display:inline-flex; align-items:center; gap:6px; min-height:36px; padding:0 10px; border:1px solid transparent; border-radius:6px; background:none; color:var(--color-muted, #94a3b8);
  font:600 12px/1 var(--font-sans, ui-sans-serif,system-ui,sans-serif); letter-spacing:.06em; text-transform:uppercase; cursor:pointer; transition:color .15s, background-color .15s; }
.sof-btn:hover { color:var(--color-fg, #fff); background:color-mix(in srgb, var(--color-elevated, #1e293b) 60%, transparent); text-decoration:none !important; }
.sof-btn:focus-visible, .sof a:focus-visible, .sof button:focus-visible { outline:2px solid var(--focus-ring-color, #5fb3ff); outline-offset:2px; }
.sof-btn.coffee { color:#ffdd00; } .sof-btn.coffee:hover { background:rgba(255,221,0,.1); color:#ffdd00; }
.sof-btn svg { width:14px; height:14px; transition:transform .15s; } .sof-btn[aria-expanded=true] svg { transform:rotate(180deg); }
@media (pointer:coarse) { .sof-btn { min-height:44px; } }
@media (prefers-reduced-motion:reduce) { .sof-btn, .sof-btn svg { transition:none; } }
.sof-ref { display:inline-flex; align-items:center; gap:6px; padding:2px 4px 2px 10px; border:1px solid var(--color-line, rgba(51,65,85,.6)); border-radius:8px; background:var(--color-card, #0c1018); }
.sof-ref code { font:700 12px/1 var(--font-mono, ui-monospace,Menlo,Consolas,monospace); color:var(--color-accent-300, #5fb3ff); }
.sof-ref button { min-width:28px; min-height:28px; border:0; background:none; color:var(--color-muted, #94a3b8); cursor:pointer; font:12px var(--font-sans, ui-sans-serif,system-ui,sans-serif); border-radius:4px; }
.sof-ref button:hover { color:var(--color-fg, #fff); }
.sof-ref a { font:700 10px/1 var(--font-orbitron, ui-sans-serif,system-ui,sans-serif); letter-spacing:.08em; text-transform:uppercase; color:var(--color-on-accent, #8cc8ff); background:var(--color-primary, rgba(95,179,255,.2)); padding:8px 8px; border-radius:4px; }
.sof-ref a:hover { background:var(--color-accent, rgba(95,179,255,.3)); text-decoration:none; color:var(--color-on-accent, #fff); }
.sof-panel { display:grid; gap:20px 32px; grid-template-columns:minmax(0,2fr) minmax(0,1fr) minmax(0,1fr); padding-top:20px; padding-bottom:8px; border-bottom:1px solid var(--color-line-soft, #18202e); }
@media (max-width:820px) { .sof-panel { grid-template-columns:1fr; } .sof-bar .sof-ref { display:none; } }
.sof-panel[hidden] { display:none; }
.sof-panel p { margin:0 0 8px; font-size:14px; line-height:1.5; }
.sof-panel h3 { margin:0 0 8px; font:700 10px/1.2 var(--font-orbitron, ui-sans-serif,system-ui,sans-serif); letter-spacing:.14em; text-transform:uppercase; color:var(--color-muted, #64748b); }
.sof-panel ul { list-style:none; margin:0; padding:0; display:grid; gap:6px; }
.sof-panel .sof-small { font-size:12px; color:var(--color-muted, #64748b); margin:6px 0 0; }
.sof-sr { position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap; }
/* docked (turret sim): fixed to the bottom of the viewport; "More" opens upward over the page */
.sof.sof-dock { position:fixed; left:0; right:0; bottom:0; margin:0; z-index:var(--layer-appbar, 30); backdrop-filter:blur(12px); }
.sof.sof-dock .sof-panel { max-height:calc(100dvh - var(--hdr, 0px) - 80px); overflow-y:auto; overscroll-behavior:contain; }
@media (max-width:700px) {
  .sof.sof-dock .sof-bar .sof-acts > :not([data-sof="more"]) { display:none; }
  /* compact docked bar on a phone: mark over a 44px More icon on the left, the notice beside them (about 100px tall at 320px).
     The mark (40px, full opacity) and the 14px notice stay visible, as above. */
  .sof.sof-dock .sof-bar { display:grid; grid-template-columns:44px minmax(0,1fr); grid-template-rows:auto auto; gap:2px 10px; align-items:center; padding:6px 12px; }
  .sof.sof-dock .sof-bar > a:first-child { grid-column:1; grid-row:1; justify-self:center; }
  .sof.sof-dock .sof-line { grid-column:2; grid-row:1 / span 2; line-height:1.3; }
  .sof.sof-dock .sof-acts { grid-column:1; grid-row:2; }
  .sof.sof-dock [data-sof="more"] { min-width:44px; min-height:44px; padding:0; justify-content:center; }
  .sof.sof-dock [data-sof="more"] span { position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap; }
}
`;

const CHEVRON = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3.5 10l4.5-4.5L12.5 10"/></svg>`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ext = (href: string, text: string, cls = "") => `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer"${cls ? ` class="${cls}"` : ""}>${text}</a>`;
const refChip = () => `<span class="sof-ref"><span class="sof-sr">Star Citizen referral code from <span data-sof="lead"></span>:</span><code data-sof="code"></code>`
  + `<button type="button" data-sof="copy" aria-label="Copy referral code" title="Copy referral code">Copy</button><a data-sof="enlist" target="_blank" rel="noopener noreferrer">Enlist</a></span>`;

export interface FooterOptions {
  /** fix the bar to the bottom of the viewport (turret sim): "More" opens upward as an overlay and the bar's
   *  height is written to --ftr on :root so the HUD keeps clear of it. Under 700px the bar shows only the mark,
   *  the notice and "More" as an icon button (the other links are in the panel). */
  dock?: boolean;
}

/** Add the site footer to the end of <body>. Safe to call once per page; a second call does nothing. */
export function mountFooter(opts: FooterOptions = {}): void {
  if (document.querySelector("footer.sof")) return;
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.append(style);

  const el = document.createElement("footer");
  el.className = opts.dock ? "sof sof-dock" : "sof";
  el.innerHTML = `
  <div class="sof-in sof-panel" id="sof-panel" hidden>
    <div>
      <p data-sof="disclaimer">${esc(DISCLAIMER)}</p>
      <p>StarOrg Lab reads its numbers from the Star Citizen game files. Models marked as hypothesis on each page are not confirmed in game.</p>
    </div>
    <div>
      <h3>Explore</h3>
      <ul>${LINKS.map(([t, u]) => `<li>${ext(u, esc(t))}</li>`).join("")}</ul>
    </div>
    <div>
      <h3>Support</h3>
      <ul><li>${ext(BUYMEACOFFEE_URL, "Buy me a coffee")}</li><li>${ext(PATREON_URL, "Patreon")}</li></ul>
      <p class="sof-small">Voluntary. StarOrg Lab is free and open source, and stays free.</p>
      <h3 style="margin-top:14px">New to Star Citizen?</h3>
      ${refChip()}
      <p class="sof-small">Referral code courtesy of <span data-sof="lead"></span>.</p>
    </div>
  </div>
  <div class="sof-in sof-bar">
    ${ext(FANKIT_URL, `<img class="sof-mark" src="${mark}" alt="${MARK_ALT}" width="40" height="40" loading="lazy" decoding="async">`)}
    <p class="sof-line">${esc(SHORT_NOTICE)}</p>
    <div class="sof-acts">
      ${ext(DISCORD_URL, "Discord", "sof-btn")}
      ${ext(BUYMEACOFFEE_URL, "Coffee", "sof-btn coffee")}
      ${refChip()}
      <button type="button" class="sof-btn" data-sof="more" aria-expanded="false" aria-controls="sof-panel"><span>More</span>${CHEVRON}</button>
    </div>
  </div>`;
  document.body.append(el);
  if (opts.dock) {
    const bar = el.querySelector<HTMLElement>(".sof-bar")!;
    const setFtr = () => document.documentElement.style.setProperty("--ftr", `${Math.ceil(bar.getBoundingClientRect().height)}px`);
    setFtr();
    new ResizeObserver(setFtr).observe(bar);
  }

  const all = (k: string) => [...el.querySelectorAll<HTMLElement>(`[data-sof="${k}"]`)];
  let lead = 0;
  const showLead = () => {
    const l = REFERRAL_LEADS[lead];
    for (const x of all("lead")) x.textContent = l.name;
    for (const x of all("code")) x.textContent = l.id;
    for (const x of all("enlist")) (x as HTMLAnchorElement).href = `https://www.robertsspaceindustries.com/enlist?referral=${l.id}`;
    for (const x of all("copy")) x.textContent = "Copy";
  };
  showLead();
  if (REFERRAL_LEADS.length > 1) window.setInterval(() => { lead = (lead + 1) % REFERRAL_LEADS.length; showLead(); }, ROTATE_MS);

  const more = el.querySelector<HTMLButtonElement>('[data-sof="more"]')!, panel = el.querySelector<HTMLElement>("#sof-panel")!;
  const setOpen = (open: boolean) => {
    panel.hidden = !open;
    more.setAttribute("aria-expanded", String(open));
    more.querySelector("span")!.textContent = open ? "Less" : "More";
    if (open && !opts.dock) panel.scrollIntoView({ block: "nearest" });
  };
  more.addEventListener("click", () => setOpen(panel.hasAttribute("hidden")));
  el.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) { setOpen(false); more.focus(); } });
  document.addEventListener("mousedown", (e) => { if (!panel.hidden && !el.contains(e.target as Node)) setOpen(false); });
  el.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-sof="copy"]');
    if (!b) return;
    navigator.clipboard?.writeText(REFERRAL_LEADS[lead].id).then(() => { b.textContent = "Copied"; }, () => { /* clipboard blocked: the code is on screen to copy by hand */ });
  });
}
