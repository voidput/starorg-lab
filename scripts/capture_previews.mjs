// Home page card previews: one screenshot per tool, in a state with data loaded and something selected,
// written as public/previews/<id>.webp (800x500, WebP). Rerun after UI changes: `npm run previews`.
//
// Needs: a running dev server (default http://localhost:5199, override with PREVIEW_BASE), playwright-core
// (devDependency) and a Chromium (CHROMIUM, default /usr/bin/chromium), and ImageMagick (`magick`) for the WebP
// encode. External tools (hullprint, sim, binds) are shot from their live sites; if one does not load, its old
// preview is kept and the script says so. Only ids passed on the command line are shot, else all of them.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const BASE = (process.env.PREVIEW_BASE ?? "http://localhost:5199").replace(/\/$/, "");
const OUT = new URL("../public/previews/", import.meta.url).pathname;
const W = 1280, H = 800; // shot size (16:10) before the resize to 800x500

/** click the first element matching text or role, if it is there; pages change, so a miss is not fatal */
async function tap(page, locator, wait = 800) {
  try { await locator.first().click({ timeout: 4000 }); await page.waitForTimeout(wait); return true; }
  catch { console.warn(`  (no ${locator})`); return false; }
}

/** id -> url (relative = this site) + what to do once it is loaded */
const SHOTS = {
  ttk: { url: "/ttk.html", act: async (p) => { await tap(p, p.getByRole("button", { name: /add build/i }), 1500); } },
  fire: { url: "/fire.html" },
  ordnance: { url: "/ordnance.html?ship=RSI_Perseus&attacker=RSI_Polaris&missile=misl_s10_ir_behr_torpedo&channel=live" },
  loadout: { url: "/loadout.html?ship=AEGS_Gladius" },
  ship: { url: "/ship.html?ship=DRAK_Cutlass_Black" },
  ranking: { url: "/ranking.html" },
  components: { url: "/components.html" },
  repair: { url: "/repair.html" },
  rrr: { url: "/rrr.html?carrier=RSI_Polaris&fleet=AEGS_Gladius:4,ANVL_Hornet_F7A_Mk2:2&dmg=75&n=2" },
  shops: { url: "/shops.html?tab=list&aim=price&list=i77:4,i215,i517:6,i558:2,i1" },
  trade: { url: "/trade.html?ship=MISC_Hull_C&scu=4608&sys=Stanton" },
  cargo: { url: "/cargo.html?v=DRAK_Caterpillar,MISC_Freelancer_MAX", act: async (p) => { await p.waitForTimeout(800); } },
  kit: { url: "/kit.html", act: async (p) => { await tap(p, p.getByRole("button", { name: /load example kit/i }), 1500); } },
  missions: { url: "/missions.html?has=bp", act: async (p) => { await tap(p, p.locator("table tbody tr").nth(2), 1200); } },
  blueprints: { url: "/blueprints.html?kind=ship-weapon", act: async (p) => { await tap(p, p.locator("table tbody tr").nth(1), 1200); } },
  resources: { url: "/resources.html?m=Raw_Quantainium" },
  snares: { url: "/snares.html#s=Stanton&o=Stanton1%2CRR_HUR_L1%2CRR_HUR_L2&d=RR_ARC_L1" },
  daylight: { url: "/daylight.html?body=Nyx1&tab=regions" },
  cz: { url: "/cz.html" },
  hauling: { url: "/hauling.html", act: async (p) => {
    // a few contracts in this browser's storage (the page keeps none in the URL), then the route card in view
    const c = (id, reward, ds) => ({ id, reward, deliveries: ds.map(([pickup, dropoff, resource, scu], i) => ({ id: `${id}d${i}`, pickup, dropoff, resource, scu })) });
    const st = { ship: "DRAK_Caterpillar", capacity: 576, start: "Everus Harbor", dock: false, done: ["c1/c1d0/pickup"], contracts: [
      c("c1", 48500, [["Everus Harbor", "Seraphim Station", "Agricium", 24], ["Everus Harbor", "Port Tressler", "Agricium", 16]]),
      c("c2", 52000, [["HDMS-Edmond", "Lorville", "Hephaestanite", 30], ["HDMS-Oparei", "Lorville", "Hephaestanite", 12]]),
      c("c3", 64250, [["Baijini Point", "Everus Harbor", "Scrap", 32], ["Baijini Point", "Port Tressler", "Scrap", 18]])] };
    await p.evaluate((v) => localStorage.setItem("lab:hauling:v1", v), JSON.stringify(st));
    await p.reload({ waitUntil: "networkidle" });
    await p.waitForTimeout(1000);
    await p.evaluate(() => { const h = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0; const r = document.getElementById("s-route"); if (r) window.scrollTo(0, r.getBoundingClientRect().top + scrollY - h - 12); });
    await p.waitForTimeout(500);
  } },
  map: { url: "/map.html?channel=live&sys=Stanton", act: async (p) => { await tap(p, p.getByRole("button", { name: /^refinery/i }), 1500); } },
  wheel: { url: "/wheel.html#p=Cutlass+Black&n=Aria&n=Bishop&n=Corsair&n=Dax&n=Ember&n=Flint&n=Gale&n=Halo&n=Ion&n=Juno",
    act: async (p) => { await p.emulateMedia({ reducedMotion: "reduce" }); await tap(p, p.getByRole("button", { name: /^spin$/i }), 800); } },
  hullprint: { url: "https://hullprint.starorg.tools/", act: async (p) => { await tap(p, p.getByText(/^Endless$/), 2500); } },
  sim: { url: "https://mcsim.starorg.tools/", act: async (p) => { await p.waitForTimeout(9000); } },
  binds: { url: "https://bindscape.starorg.tools/", act: async (p) => { await tap(p, p.getByRole("button", { name: /try the sample/i }), 2500); } },
};

const want = process.argv.slice(2);
const ids = want.length ? want : Object.keys(SHOTS);
const bad = ids.filter((id) => !SHOTS[id]);
if (bad.length) { console.error(`unknown id: ${bad.join(", ")} (known: ${Object.keys(SHOTS).join(", ")})`); process.exit(2); }

mkdirSync(OUT, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), "previews-"));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium" });
const failed = [];
try {
  for (const id of ids) {
    const { url, act } = SHOTS[id];
    const local = url.startsWith("/");
    // tall viewport, so the shot below the sticky header is still H high and the fixed footer sits under it
    const page = await browser.newPage({ viewport: { width: W, height: H + 160 }, deviceScaleFactor: 1 });
    try {
      const res = await page.goto(local ? BASE + url : url, { waitUntil: "networkidle", timeout: 45000 });
      if (!res || !res.ok()) throw new Error(`HTTP ${res?.status()}`);
      await page.addStyleTag({ content: ".sof{display:none!important}" }); // site footer: same on every page
      await page.waitForTimeout(1200);
      if (act) await act(page);
      await page.mouse.move(0, 0);
      const top = local ? await page.evaluate(() => Math.ceil(document.querySelector("header")?.getBoundingClientRect().bottom ?? 0)) : 0;
      const png = join(tmp, `${id}.png`);
      await page.screenshot({ path: png, clip: { x: 0, y: top, width: W, height: H } });
      const webp = join(OUT, `${id}.webp`);
      execFileSync("magick", [png, "-resize", "800x500", "-strip", "-quality", "72", "-define", "webp:method=6", webp]);
      console.log(`${id}: ${(statSync(webp).size / 1024).toFixed(1)} KB`);
    } catch (e) {
      failed.push(id);
      console.error(`${id}: not captured (${String(e.message).split("\n")[0]})`);
    } finally { await page.close(); }
  }
} finally {
  await browser.close();
  rmSync(tmp, { recursive: true, force: true });
}
if (failed.length) { console.error(`kept the old preview (if any) for: ${failed.join(", ")}`); process.exit(1); }
