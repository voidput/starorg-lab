// The StarOrg Lab pages, in page-nav order; the turret sim lives on its own site.
export const PAGES = [
  { id: "home", label: "Lab", href: "./" },
  { id: "ttk", label: "Time to kill", href: "./ttk.html" },
  { id: "fire", label: "Fire targets", href: "./fire.html" },
  { id: "ordnance", label: "Missiles & CM", href: "./ordnance.html" },
  { id: "snares", label: "Snares", href: "./snares.html" },
  { id: "map", label: "Map", href: "./map.html" },
  { id: "sim", label: "Turret sim ↗", href: "https://mcsim.starorg.tools/" },
] as const;
export type PageId = (typeof PAGES)[number]["id"];
