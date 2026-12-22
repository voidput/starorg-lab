// The StarOrg Lab page registry: one list for the page nav (AppBar) and the home page cards.
// Order is nav order. `group` and `blurb` drive the home page; `nav: false` keeps an entry off the nav row
// (home card only). External entries are tools still on their own sites; see docs/plans/specs/unified-lab.md.
export const GROUPS = ["Combat numbers", "Ships and builds", "On foot", "Navigation", "Training", "Controls"] as const;
export type Group = (typeof GROUPS)[number];

type Page = { id: string; label: string; href: string; group?: Group; title?: string; blurb?: string; nav?: boolean };

export const PAGES = [
  { id: "home", label: "Lab", href: "./" },
  { id: "ttk", label: "Time to kill", href: "./ttk.html", group: "Combat numbers",
    blurb: "Ship guns and missiles against a ship's shields, armour and hull: compare up to 8 builds, LIVE and PTU." },
  { id: "fire", label: "Fire targets", href: "./fire.html", group: "Combat numbers",
    blurb: "Which components burn, what a fire costs a ship, and the order to kill parts in." },
  { id: "ordnance", label: "Missiles & CM", href: "./ordnance.html", group: "Combat numbers", title: "Missiles & countermeasures",
    blurb: "Lock ranges, signatures, flares and noise needed, missile by missile." },
  { id: "ranking", label: "Ranking", href: "./ranking.html", group: "Ships and builds",
    blurb: "Every ship's stock build in one sortable table: DPS, shield, armour and hull, LIVE and PTU." },
  { id: "repair", label: "Repair", href: "./repair.html", group: "Ships and builds", title: "Repair costs",
    blurb: "What a field repair takes per ship: hull, armour and component health, RMC canisters, aUEC and time. Fighters first." },
  { id: "rrr", label: "RRR", href: "./rrr.html", group: "Ships and builds", title: "RRR calculator",
    blurb: "Repair, rearm, refuel: what a carrier's hold has to carry to service a fleet, line by line, and how many services it covers." },
  { id: "kit", label: "FPS kit", href: "./kit.html", group: "On foot",
    blurb: "On-foot loadout: armour protection by body zone, carried weight and speed, attachments, and how fast a weapon kills through it." },
  { id: "snares", label: "Snares", href: "./snares.html", group: "Navigation",
    blurb: "Quantum interdiction planner: where to park a snare or dampener so every route into a destination passes through it." },
  { id: "map", label: "Map", href: "./map.html", group: "Navigation",
    blurb: "Interactive map of Stanton, Pyro and Nyx: locations by type, mining resources, armistice and monitored zones, trade terminals." },
  { id: "hullprint", label: "Hullprint ↗", href: "https://hullprint.starorg.tools/", group: "Training", nav: false,
    blurb: "Name the ship from its silhouette or target hologram (separate site)." },
  { id: "sim", label: "Turret sim ↗", href: "https://mcsim.starorg.tools/", group: "Training",
    blurb: "Multicrew turret firing arcs and coverage on 3D ships (separate site)." },
  { id: "binds", label: "Bindings ↗", href: "https://bindscape.starorg.tools/", group: "Controls", nav: false,
    blurb: "See and edit your binds per stick and button (separate site)." },
] as const satisfies readonly Page[];
export type PageId = (typeof PAGES)[number]["id"];

/** Entries on the AppBar nav row. */
export const NAV_PAGES = PAGES.filter((p) => !("nav" in p && p.nav === false));

/** Home page cards, grouped in GROUPS order; groups with no page are left out. */
export function homeGroups(): { group: Group; cards: { id: string; href: string; title: string; blurb: string }[] }[] {
  return GROUPS.map((group) => ({
    group,
    cards: PAGES.flatMap((p) => ("group" in p && p.group === group
      ? [{ id: p.id, href: p.href, title: "title" in p ? p.title : p.label, blurb: p.blurb }] : [])),
  })).filter((g) => g.cards.length > 0);
}
