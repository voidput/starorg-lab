// The StarOrg Lab page registry: one list for the page nav (AppBar) and the home page cards.
// Order is nav order. `group` places a page on the home page and in the top bar's menus (NAV_SECTIONS); `blurb` is for
// the home page. External entries are tools still on their own sites, or installable apps that link to their
// store listing, plus the StarOrg Tools Discord bot ("Apps and extensions"); see docs/plans/specs/unified-lab.md.
export const GROUPS = ["Combat numbers", "Ships and builds", "On foot", "Missions and crafting", "Navigation", "Org events", "Training", "Controls", "Apps and extensions"] as const;
export type Group = (typeof GROUPS)[number];

/** Card mark: a lucide icon name (mapped to the component in src/home/marks.tsx) on a tile tinted with one of the
 * theme's chart colours (1..10). */
export const MARK_ICONS = ["Timer", "Flame", "Rocket", "Wrench", "ListOrdered", "Shield", "ScrollText", "Hammer", "Radar", "Map",
  "ScanEye", "Crosshair", "Gamepad2", "BookOpenText", "Puzzle", "Bot", "Pickaxe", "LoaderPinwheel", "SunMoon", "KeyRound", "Boxes", "ArrowLeftRight", "Plane", "Cpu", "Store"] as const;
export type MarkIcon = (typeof MARK_ICONS)[number];
export type Tint = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

/** `icon` + `tint` = the card mark; `logo` = the app's own logo (public path) shown instead of the icon;
 * `preview` = a screenshot of the page (public path, 800x500 WebP from scripts/capture_previews.mjs). */
type Page = { id: string; label: string; href: string; group?: Group; title?: string; blurb?: string;
  icon?: MarkIcon; tint?: Tint; logo?: string; preview?: string };

export const PAGES = [
  { id: "home", label: "Lab", href: "./" },
  { id: "ttk", label: "Time to kill", href: "./ttk.html", group: "Combat numbers", icon: "Timer", tint: 3, preview: "./previews/ttk.webp",
    blurb: "Ship guns and missiles against a ship's shields, armour and hull: compare up to 8 builds, LIVE and PTU." },
  { id: "fire", label: "Fire targets", href: "./fire.html", group: "Combat numbers", icon: "Flame", tint: 6, preview: "./previews/fire.webp",
    blurb: "Which components burn, what a fire costs a ship, and the order to kill parts in." },
  { id: "ordnance", label: "Missiles & CM", href: "./ordnance.html", group: "Combat numbers", icon: "Rocket", tint: 2, preview: "./previews/ordnance.webp", title: "Missiles & countermeasures",
    blurb: "Lock ranges, signatures, flares and noise needed, missile by missile." },
  { id: "loadout", label: "Loadout", href: "./loadout.html", group: "Ships and builds", icon: "Wrench", tint: 1, preview: "./previews/loadout.webp", title: "Loadout workbench",
    blurb: "Swap a ship's parts, set its power pips and read what they add up to: DPS, shields, cooling, signature and how far off it is noticed, with a link that reproduces the build." },
  { id: "ship", label: "Ships", href: "./ship.html", group: "Ships and builds", icon: "Plane", tint: 10, preview: "./previews/ship.webp",
    blurb: "A page for every ship: guns, shields, speed, cargo and upkeep, how each figure places among ships of its size, and the closest rivals." },
  { id: "ranking", label: "Ranking", href: "./ranking.html", group: "Ships and builds", icon: "ListOrdered", tint: 7, preview: "./previews/ranking.webp",
    blurb: "Every ship's stock build in one sortable table: DPS, shield, armour and hull, LIVE and PTU." },
  { id: "components", label: "Components", href: "./components.html", group: "Ships and builds", icon: "Cpu", tint: 2, preview: "./previews/components.webp", title: "Component tier list",
    blurb: "Power plants, coolers, shields, quantum drives, radars and guns in tiers by size: pips, damage, EM and IR, as found and crafted." },
  { id: "repair", label: "Repair", href: "./repair.html", group: "Ships and builds", icon: "Hammer", tint: 5, preview: "./previews/repair.webp", title: "Repair costs",
    blurb: "What a field repair takes per ship: hull, armour and component health, RMC canisters, aUEC and time. Fighters first." },
  { id: "rrr", label: "RRR", href: "./rrr.html", group: "Ships and builds", icon: "Rocket", tint: 9, preview: "./previews/rrr.webp", title: "RRR calculator",
    blurb: "Repair, rearm, refuel: what a carrier's hold has to carry to service a fleet, line by line, and how many services it covers." },
  { id: "cargo", label: "Cargo grids", href: "./cargo.html", group: "Ships and builds", icon: "Boxes", tint: 4, preview: "./previews/cargo.webp",
    blurb: "A ship's cargo grids in 3D, cell by cell: which boxes fit from 1 to 32 SCU, a full load or your own, up to six ships side by side." },
  { id: "kit", label: "FPS kit", href: "./kit.html", group: "On foot", icon: "Shield", tint: 4, preview: "./previews/kit.webp",
    blurb: "Build an armour kit: what it lets through per body zone and damage type, temperature, radiation, storage and mass." },
  { id: "missions", label: "Missions", href: "./missions.html", group: "Missions and crafting", icon: "ScrollText", tint: 2, preview: "./previews/missions.webp",
    blurb: "Every contract in the files: giver, type, system, payout, standing needed, reputation earned and the blueprints it can award." },
  { id: "blueprints", label: "Blueprints", href: "./blueprints.html", group: "Missions and crafting", icon: "Hammer", tint: 8, preview: "./previews/blueprints.webp",
    blurb: "Crafting blueprints: materials and craft time, which contracts award each one and at what odds, and a list of the ones you own." },
  { id: "resources", label: "Mining", href: "./resources.html", group: "Missions and crafting", icon: "Pickaxe", tint: 6, preview: "./previews/resources.webp", title: "Mining and resources",
    blurb: "Every mineral and resource: where it is mined, what spawns on each planet by biome, the quality it rolls there, how hard the rock is, what it refines into and which blueprints use it." },
  { id: "snares", label: "Snares", href: "./snares.html", group: "Navigation", icon: "Radar", tint: 5, preview: "./previews/snares.webp",
    blurb: "Quantum interdiction planner: where to park a snare or dampener so every route into a destination passes through it." },
  { id: "hauling", label: "Hauling", href: "./hauling.html", group: "Navigation", icon: "Map", tint: 7, preview: "./previews/hauling.webp", title: "Hauling route",
    blurb: "Read hauling contracts off your screenshots in the browser and get the pickup and drop-off order that fits your hold." },
  { id: "shops", label: "Shops", href: "./shops.html", group: "Navigation", icon: "Store", tint: 2, preview: "./previews/shops.webp",
    blurb: "Which shops sell an item and for how much, what each city and station sells, a shopping list with the fewest stops, and where to refine. Player-reported prices." },
  { id: "trade", label: "Trade routes", href: "./trade.html", group: "Navigation", icon: "ArrowLeftRight", tint: 8, preview: "./previews/trade.webp",
    blurb: "What to buy where and sell where with your hold and your money, no contract needed: worst, mean and best profit from a month of player-reported prices." },
  { id: "daylight", label: "Daylight", href: "./daylight.html", group: "Navigation", icon: "SunMoon", tint: 10, preview: "./previews/daylight.webp",
    blurb: "Which towns, outposts and regions are in light right now, how long it lasts, and the next sunrise and sunset, for every planet and moon that turns." },
  { id: "cz", label: "CZ timer", href: "./cz.html", group: "Navigation", icon: "KeyRound", tint: 3, preview: "./previews/cz.webp", title: "Contested zone timers",
    blurb: "When Pyro's executive hangars open and close, with their five lights, keycard printer countdowns and the Ruin Station vault door." },
  { id: "map", label: "Map", href: "./map.html", group: "Navigation", icon: "Map", tint: 4, preview: "./previews/map.webp",
    blurb: "Interactive map of Stanton, Pyro and Nyx: locations by type, mining resources, armistice and monitored zones, trade terminals." },
  { id: "wheel", label: "Wheel", href: "./wheel.html", group: "Org events", icon: "LoaderPinwheel", tint: 2, preview: "./previews/wheel.webp", title: "Quick wheel",
    blurb: "A prize wheel for org events: names, a prize, spin to win, elimination or round robin. A fair pick; the names stay in your browser." },
  { id: "hullprint", label: "Hullprint ↗", href: "https://hullprint.starorg.tools/", group: "Training", icon: "ScanEye", tint: 9, preview: "./previews/hullprint.webp",
    blurb: "Name the ship from its silhouette or target hologram (separate site)." },
  { id: "sim", label: "Turret sim ↗", href: "https://mcsim.starorg.tools/", group: "Training", icon: "Crosshair", tint: 3, preview: "./previews/sim.webp",
    blurb: "Multicrew turret firing arcs and coverage on 3D ships (separate site)." },
  { id: "binds", label: "Bindings ↗", href: "https://bindscape.starorg.tools/", group: "Controls", icon: "Gamepad2", tint: 10, preview: "./previews/binds.webp",
    blurb: "See and edit your binds per stick and button (separate site)." },
  { id: "bot", label: "StarOrg Tools ↗", href: "https://starorg.tools/", group: "Apps and extensions", icon: "Bot", tint: 2, logo: "./marks/starorg.webp",
    blurb: "The Discord bot and web app for Star Citizen orgs: events with ship and crew seats, fleet boards, attendance and after-action reports." },
  { id: "codex", label: "StarOrg Codex ↗", href: "https://apps.microsoft.com/detail/9NWHZD6MLMLD", group: "Apps and extensions", icon: "BookOpenText", tint: 7, logo: "./marks/codex.webp",
    blurb: "Clearer item, ship and mission text in game: sizes, grades and stats in the names, built from your own install and removable in one click." },
  { id: "rsiplus", label: "RSI+ ↗", href: "https://chromewebstore.google.com/detail/jpdcafgdkkhgffohcddpebmippacbide", group: "Apps and extensions", icon: "Puzzle", tint: 1, logo: "./marks/rsiplus.svg",
    blurb: "The tools the RSI site is missing: hangar and buyback explorers, a CCU planner and Spectrum read tracking. Installs in Chrome, Edge and Brave." },
] as const satisfies readonly Page[];
export type PageId = (typeof PAGES)[number]["id"];

/** The top bar's menus: short names over the home page's groups. A page is in the menu of its group. */
const SECTIONS: { label: string; groups: readonly Group[] }[] = [
  { label: "Combat", groups: ["Combat numbers", "On foot"] },
  { label: "Ships", groups: ["Ships and builds"] },
  { label: "Missions", groups: ["Missions and crafting"] },
  { label: "Navigation", groups: ["Navigation"] },
  { label: "More", groups: ["Org events", "Training", "Controls", "Apps and extensions"] },
];
export interface NavPage { id: PageId; label: string; href: string; icon?: MarkIcon }
export const NAV_SECTIONS: { label: string; pages: NavPage[] }[] = SECTIONS.map(({ label, groups }) => ({
  label,
  pages: PAGES.flatMap((p) => ("group" in p && groups.includes(p.group) ? [{ id: p.id, label: p.label, href: p.href, icon: p.icon }] : [])),
}));

/** Home page cards, grouped in GROUPS order; groups with no page are left out. */
export type HomeCard = { id: string; href: string; title: string; blurb: string; icon: MarkIcon; tint: Tint; logo?: string; preview?: string };
export function homeGroups(): { group: Group; cards: HomeCard[] }[] {
  return GROUPS.map((group) => ({
    group,
    cards: PAGES.flatMap((p) => ("group" in p && p.group === group
      ? [{ id: p.id, href: p.href, title: "title" in p ? p.title : p.label, blurb: p.blurb, icon: p.icon, tint: p.tint,
        logo: "logo" in p ? p.logo : undefined, preview: "preview" in p ? p.preview : undefined }] : [])),
  })).filter((g) => g.cards.length > 0);
}
