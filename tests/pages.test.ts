// Page registry (src/ui/pages.ts): ids unique, every local page has its html file and vite input, home groups.
// Run: node --no-warnings tests/pages.test.ts
import { existsSync, readFileSync } from "node:fs";
import { GROUPS, NAV_PAGES, PAGES, homeGroups } from "../src/ui/pages.ts";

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

const groups = homeGroups();
const cards = groups.flatMap((g) => g.cards);
ok(groups.every((g, i) => i === 0 || GROUPS.indexOf(g.group) > GROUPS.indexOf(groups[i - 1].group)), "home groups keep GROUPS order");
ok(cards.length === PAGES.length - 1, "every page but home has one home card");
ok(cards.every((c) => c.title.length > 0 && c.blurb.length > 0), "every card has a title and a blurb");
ok(cards.find((c) => c.id === "ordnance")?.title === "Missiles & countermeasures", "card title overrides the nav label");
ok(NAV_PAGES.every((p) => !("nav" in p)) && NAV_PAGES.length < PAGES.length, "nav row leaves out home-only entries");
ok(groups.at(-1)?.group === "Apps and extensions" && ["codex", "rsiplus"].every((id) => groups.at(-1)!.cards.some((c) => c.id === id) && !NAV_PAGES.some((p) => p.id === id)),
  "app store links are home cards in the last group, off the nav row");
ok(NAV_PAGES.some((p) => p.id === "home") && NAV_PAGES.some((p) => p.id === "sim"), "nav row keeps home and the sim link");
// registry table of docs/plans/specs/unified-lab.md: loadout = loadout.html, "Loadout", Ships and builds, after the combat pages
const lo = PAGES.find((p) => p.id === "loadout");
ok(!!lo && lo.href === "./loadout.html" && lo.label === "Loadout" && "group" in lo && lo.group === "Ships and builds", "loadout: id, file, label and group as the registry table");
ok(GROUPS.indexOf("Ships and builds") === GROUPS.indexOf("Combat numbers") + 1 && GROUPS.indexOf("Ships and builds") < GROUPS.indexOf("Navigation"), "Ships and builds sits between Combat numbers and Navigation");
ok(PAGES.findIndex((p) => p.id === "loadout") === PAGES.findIndex((p) => p.id === "ordnance") + 1, "loadout follows the combat pages in nav order");

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("pages: all ok");
