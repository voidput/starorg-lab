import { defineConfig } from "vite";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Served at the root of the custom domain lab.starorg.tools (GitHub Pages).
// Pages: home (index.html), time to kill (ttk.html), fire targets (fire.html), missiles & countermeasures
// (ordnance.html), loadout workbench (loadout.html), ship ranking (ranking.html), FPS kit (kit.html), snare planner
// (snares.html), game map (map.html),
// missions (missions.html), blueprints (blueprints.html): React 19 + Tailwind v4 on the shared shell in src/ui.
export default defineConfig({
  base: "/",
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      input: {
        home: resolve(import.meta.dirname, "index.html"),
        ordnance: resolve(import.meta.dirname, "ordnance.html"),
        fire: resolve(import.meta.dirname, "fire.html"),
        ttk: resolve(import.meta.dirname, "ttk.html"),
        ranking: resolve(import.meta.dirname, "ranking.html"),
        kit: resolve(import.meta.dirname, "kit.html"),
        snares: resolve(import.meta.dirname, "snares.html"),
        map: resolve(import.meta.dirname, "map.html"),
        loadout: resolve(import.meta.dirname, "loadout.html"),
        missions: resolve(import.meta.dirname, "missions.html"),
        blueprints: resolve(import.meta.dirname, "blueprints.html"),
      },
    },
  },
});
