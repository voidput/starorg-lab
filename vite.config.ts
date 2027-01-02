import { defineConfig, type Plugin } from "vite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The rock calculator's screenshot reader (src/resources/ocr.ts) runs tesseract.js in a web worker. Its worker script
// and LSTM engines (wasm inside .wasm.js; the browser fetches one of the three) are served from this site, copied
// out of node_modules into ocr/<version>/ at build time and served from there by the dev server: no CDN for code.
// Only the English model is fetched from the library's documented CDN (see ocr.ts). Nothing here is in the page's
// first load: ocr.ts imports tesseract.js only when a player reads a screenshot.
const nm = resolve(import.meta.dirname, "node_modules");
const OCR_VERSION = (JSON.parse(readFileSync(resolve(nm, "tesseract.js/package.json"), "utf8")) as { version: string }).version;
const OCR_FILES: Record<string, string> = {
  "worker.min.js": "tesseract.js/dist/worker.min.js",
  "worker.min.js.LICENSE.txt": "tesseract.js/dist/worker.min.js.LICENSE.txt",
  "LICENSE.md": "tesseract.js/LICENSE.md",
  "tesseract-core-lstm.wasm.js": "tesseract.js-core/tesseract-core-lstm.wasm.js",
  "tesseract-core-simd-lstm.wasm.js": "tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
  "tesseract-core-relaxedsimd-lstm.wasm.js": "tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js",
};
function ocrAssets(): Plugin {
  const dir = `ocr/${OCR_VERSION}/`;
  return {
    name: "starorg-ocr-assets",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? "").split("?")[0];
        const name = path.startsWith(`/${dir}`) ? path.slice(dir.length + 1) : "";
        const from = name ? OCR_FILES[name] : undefined;
        if (!from) return next();
        res.setHeader("Content-Type", name.endsWith(".js") ? "text/javascript" : "text/plain");
        res.end(readFileSync(resolve(nm, from)));
      });
    },
    generateBundle() {
      for (const [name, from] of Object.entries(OCR_FILES)) this.emitFile({ type: "asset", fileName: `${dir}${name}`, source: readFileSync(resolve(nm, from)) });
    },
  };
}

// Served at the root of the custom domain lab.starorg.tools (GitHub Pages).
// Pages: home (index.html), time to kill (ttk.html), fire targets (fire.html), missiles & countermeasures
// (ordnance.html), loadout workbench (loadout.html), ship pages (ship.html), ship ranking (ranking.html), component tier list (components.html), repair costs (repair.html), RRR calculator (rrr.html), cargo grids (cargo.html), shops (shops.html), trade routes (trade.html), FPS kit (kit.html), snare planner
// (snares.html), game map (map.html), hauling route (hauling.html), daylight (daylight.html), contested zone timers (cz.html),
// missions (missions.html), blueprints (blueprints.html), mining and resources (resources.html), quick wheel
// (wheel.html): React 19 + Tailwind v4 on the shared shell in src/ui.
export default defineConfig({
  base: "/",
  plugins: [react(), tailwindcss(), ocrAssets()],
  define: { __OCR_VERSION__: JSON.stringify(OCR_VERSION) },
  build: {
    rollupOptions: {
      input: {
        home: resolve(import.meta.dirname, "index.html"),
        ordnance: resolve(import.meta.dirname, "ordnance.html"),
        fire: resolve(import.meta.dirname, "fire.html"),
        ttk: resolve(import.meta.dirname, "ttk.html"),
        ship: resolve(import.meta.dirname, "ship.html"),
        ranking: resolve(import.meta.dirname, "ranking.html"),
        components: resolve(import.meta.dirname, "components.html"),
        repair: resolve(import.meta.dirname, "repair.html"),
        rrr: resolve(import.meta.dirname, "rrr.html"),
        cargo: resolve(import.meta.dirname, "cargo.html"),
        shops: resolve(import.meta.dirname, "shops.html"),
        trade: resolve(import.meta.dirname, "trade.html"),
        kit: resolve(import.meta.dirname, "kit.html"),
        snares: resolve(import.meta.dirname, "snares.html"),
        map: resolve(import.meta.dirname, "map.html"),
        daylight: resolve(import.meta.dirname, "daylight.html"),
        cz: resolve(import.meta.dirname, "cz.html"),
        hauling: resolve(import.meta.dirname, "hauling.html"),
        loadout: resolve(import.meta.dirname, "loadout.html"),
        missions: resolve(import.meta.dirname, "missions.html"),
        blueprints: resolve(import.meta.dirname, "blueprints.html"),
        resources: resolve(import.meta.dirname, "resources.html"),
        wheel: resolve(import.meta.dirname, "wheel.html"),
      },
    },
  },
});
