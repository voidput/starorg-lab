// Page registry (src/ui/pages.ts): ids unique, every local page has its html file and vite input, home groups.
// Run: node --no-warnings tests/pages.test.ts
import { existsSync, readFileSync } from "node:fs";
import { GROUPS, MARK_ICONS, NAV_SECTIONS, PAGES, homeGroups } from "../src/ui/pages.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const root = new URL("../", import.meta.url);
const vite = readFileSync(new URL("vite.config.ts", root), "utf8");

ok(new Set(PAGES.map((p) => p.id)).size === PAGES.length, "page ids are unique");
ok(PAGES[0].id === "home" && PAGES[0].href === "./", "home is first");
for (const p of PAGES) {
  if (p.href.startsWith("http")) { ok(p.label.endsWith("↗") && p.href.startsWith("https://"), `${p.id}: external link is https and marked`); continue; }
  const file = p.href === "./" ? "index.html" : p.href.slice(2);
  ok(existsSync(new URL(file, root)), `${p.id}: ${file} exists`);
  ok(vite.includes(`"${file}"`), `${p.id}: ${file} is a vite input`);
}
const inputs = [...vite.matchAll(/"([a-z0-9_-]+\.html)"/g)].map((m) => m[1]);
const files = new Set(PAGES.map((p) => (p.href === "./" ? "index.html" : p.href.slice(2))));
ok(inputs.every((f) => files.has(f)), "every vite input has a registry entry");

// Crawler files (public/): the sitemap and llms.txt list every local page; llms.txt links only data files that exist.
const SITE = "https://lab.starorg.tools/";
const pubText = (f: string) => readFileSync(new URL(`public/${f}`, root), "utf8");
const sitemap = pubText("sitemap.xml"), llms = pubText("llms.txt"), robots = pubText("robots.txt");
const urls = [...files].filter((f) => f.endsWith(".html")).map((f) => SITE + (f === "index.html" ? "" : f));
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
ok(locs.length === urls.length && urls.every((u) => locs.includes(u)), "sitemap.xml lists exactly the local pages");
ok(urls.every((u) => u === SITE || llms.includes(`](${u})`)), "llms.txt links every local page");
const llmsLocal = [...llms.matchAll(/\]\(https:\/\/lab\.starorg\.tools\/([^)]+)\)/g)].map((m) => m[1]);
ok(llmsLocal.every((f) => files.has(f) || existsSync(new URL(`public/${f}`, root))), "llms.txt links only pages and files that exist");
ok(llms.startsWith("# StarOrg Lab\n\n> "), "llms.txt opens with the title and a summary quote");
ok(robots.includes(`Sitemap: ${SITE}sitemap.xml`) && /^Allow: \/$/m.test(robots), "robots.txt allows crawling and names the sitemap");
ok(pubText("CNAME").trim() === new URL(SITE).host, "crawler files use the CNAME host");

const groups = homeGroups();
const cards = groups.flatMap((g) => g.cards);
ok(groups.every((g, i) => i === 0 || GROUPS.indexOf(g.group) > GROUPS.indexOf(groups[i - 1].group)), "home groups keep GROUPS order");
ok(cards.length === PAGES.length - 1, "every page but home has one home card");
ok(cards.every((c) => c.title.length > 0 && c.blurb.length > 0), "every card has a title and a blurb");
ok(cards.find((c) => c.id === "ordnance")?.title === "Missiles & countermeasures", "card title overrides the nav label");
const inNav = NAV_SECTIONS.flatMap((s) => s.pages);
ok(inNav.length === PAGES.length - 1 && new Set(inNav.map((p) => p.id)).size === inNav.length, "every page but home is in exactly one menu of the top bar");
ok(NAV_SECTIONS.length <= 5 && NAV_SECTIONS.every((s) => s.pages.length > 0 && s.pages.length <= 9), "at most five menus, none empty or too long");
ok(groups.at(-1)?.group === "Apps and extensions" && ["bot", "codex", "rsiplus"].every((id) => groups.at(-1)!.cards.some((c) => c.id === id)),
  "app store links are home cards in the last group");
// registry table of docs/plans/specs/unified-lab.md: loadout = loadout.html, "Loadout", Ships and builds, after the combat pages
const lo = PAGES.find((p) => p.id === "loadout");
ok(!!lo && lo.href === "./loadout.html" && lo.label === "Loadout" && "group" in lo && lo.group === "Ships and builds", "loadout: id, file, label and group as the registry table");
ok(GROUPS.indexOf("Ships and builds") === GROUPS.indexOf("Combat numbers") + 1 && GROUPS.indexOf("Ships and builds") < GROUPS.indexOf("Navigation"), "Ships and builds sits between Combat numbers and Navigation");
ok(PAGES.findIndex((p) => p.id === "loadout") === PAGES.findIndex((p) => p.id === "ordnance") + 1, "loadout follows the combat pages in nav order");
// docs/plans/specs/missions-and-blueprints.md: both pages on the nav row, in their own group after On foot, after kit in nav order, missions first
const mc = groups.find((g) => g.group === "Missions and crafting");
ok(!!mc && mc.cards.map((c) => c.id).join() === "missions,blueprints,resources", "Missions and crafting holds missions, blueprints, then mining and resources");
ok(GROUPS.indexOf("Missions and crafting") === GROUPS.indexOf("On foot") + 1, "Missions and crafting follows On foot");
ok(PAGES.findIndex((p) => p.id === "missions") === PAGES.findIndex((p) => p.id === "kit") + 1
  && PAGES.findIndex((p) => p.id === "blueprints") === PAGES.findIndex((p) => p.id === "kit") + 2, "missions and blueprints follow kit in nav order");
ok(["missions", "blueprints"].every((id) => NAV_SECTIONS.find((x) => x.label === "Missions")!.pages.some((p) => p.id === id)), "missions and blueprints are in the Missions menu");
ok(PAGES.find((p) => p.id === "missions")?.href === "./missions.html" && PAGES.find((p) => p.id === "blueprints")?.href === "./blueprints.html",
  "missions and blueprints link their html files");
// docs/quick-wheel.md: the quick wheel in its own group, after Navigation and before the training and app links; on the nav row after the map
const oe = groups.find((g) => g.group === "Org events");
ok(!!oe && oe.cards.map((c) => c.id).join() === "wheel" && oe.cards[0].title === "Quick wheel", "Org events holds the quick wheel");
ok(GROUPS.indexOf("Org events") === GROUPS.indexOf("Navigation") + 1 && GROUPS.indexOf("Org events") < GROUPS.indexOf("Apps and extensions"), "Org events follows Navigation, before the apps");
ok(PAGES.findIndex((p) => p.id === "wheel") === PAGES.findIndex((p) => p.id === "map") + 1, "wheel comes after the map");
// home card marks and previews (scripts/capture_previews.mjs writes public/previews/<id>.webp)
const pub = (path: string) => new URL(`public/${path.replace(/^\.?\//, "")}`, root);
ok(cards.every((c) => (MARK_ICONS as readonly string[]).includes(c.icon) && c.tint >= 1 && c.tint <= 10), "every card has a mark: a known icon and a chart tint");
ok(cards.filter((c) => c.logo).every((c) => existsSync(pub(c.logo!))), "every app logo file exists in public/");
ok(["bot", "codex", "rsiplus"].every((id) => !!cards.find((c) => c.id === id)?.logo), "the installable apps show their own logo");
const withPreview = cards.filter((c) => c.preview);
ok(withPreview.every((c) => existsSync(pub(c.preview!))), `every preview file exists (${withPreview.map((c) => c.id).join(", ")})`);
ok(withPreview.every((c) => c.preview === `./previews/${c.id}.webp`), "previews are public/previews/<id>.webp");
ok(cards.every((c) => c.preview || ["bot", "codex", "rsiplus"].includes(c.id)), "every tool card has a preview (apps: logo only)");
const capture = readFileSync(new URL("scripts/capture_previews.mjs", root), "utf8");
ok(withPreview.every((c) => capture.includes(`  ${c.id}: {`)), "every preview has a capture entry in scripts/capture_previews.mjs");

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("pages: all ok");
