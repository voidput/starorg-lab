// Quick wheel browser checks (wheel.html) on the built site: what the pure tests in tests/wheel.test.ts cannot see.
// Serves dist/ on a local port and logs every request line and Referer the host receives, then drives Chromium:
//   - typed names and the prize never reach the host (state in the #fragment: reload, nav click, asset requests)
//   - an old ?n= link still opens and is rewritten to the fragment
//   - a long comma list (typed or pasted on one line) keeps every name
//   - keyboard: Spin keeps focus after a spin (Enter again spins again), Remove moves focus to the next Remove,
//     Clear list to the add box; Spin's accessible name while spinning
//   - elimination holds Spin and Remove until the eliminated name has left the wheel; the last one standing is said
//   - round robin: the end-of-round reason shows under the result
//   - no sideways scroll at 390 px with a 40-character name and a 60-character prize
//   - a prize edit alone does not write a link's names over the saved list
//   - Copy link says so when the names are left out (list too long)
// Run: npm run build && npm run check:wheel   (Chromium: CHROMIUM, default /usr/bin/chromium)
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright-core";

const DIST = new URL("../dist/", import.meta.url).pathname;
if (!existsSync(join(DIST, "wheel.html"))) { console.error("dist/wheel.html missing: run npm run build first"); process.exit(2); }
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2", ".woff": "font/woff" };
const hits = [];
const server = createServer((req, res) => {
  hits.push(`${req.url} | ${req.headers.referer ?? ""}`);
  const path = normalize(decodeURIComponent((req.url ?? "/").split("?")[0])).replace(/^(\.\.[/\\])+/, "");
  let file = join(DIST, path.endsWith("/") ? `${path}index.html` : path);
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) file = join(DIST, "index.html");
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${server.address().port}`;

let failed = 0;
const ok = (c, msg) => { console.log(`${c ? "ok  " : "FAIL"} ${msg}`); if (!c) failed++; };
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium" });

async function open({ url = "/wheel.html", width = 1280, reduced = true, storage } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: reduced ? "reduce" : "no-preference" });
  if (storage !== undefined) await ctx.addInitScript((v) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("lab:wheel:v1", v); sessionStorage.setItem("seeded", "1"); } }, JSON.stringify(storage));
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  await page.goto(BASE + url, { waitUntil: "networkidle" });
  return { ctx, page };
}
const listNames = (page) => page.locator('ul[aria-label="Names"] li span[title]').allTextContents();
const spinBtn = (page) => page.locator("svg[role=img] + button");
const logCount = (page) => page.locator('ol[aria-label="Winners, newest first"] li').count();
const active = (page) => page.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName}|${a.getAttribute("aria-label") ?? a.textContent ?? ""}` : ""; });
async function setNames(page, names) {
  await page.getByRole("button", { name: /^clear list/i }).click();
  await page.getByLabel("Name to add").fill(names.join(", "));
  await page.getByLabel("Name to add").press("Enter");
}

try {
  // privacy: nothing typed reaches the host
  {
    const { ctx, page } = await open();
    await page.getByLabel("Name to add").fill("SecretHandle_42");
    await page.getByLabel("Name to add").press("Enter");
    await page.getByPlaceholder(/what the winner gets/i).fill("Private prize");
    await spinBtn(page).click();
    await page.waitForTimeout(300);
    ok(page.url().includes("#") && !page.url().split("#")[0].includes("SecretHandle"), `state in the fragment (${page.url().slice(BASE.length, BASE.length + 60)}…)`);
    hits.length = 0;
    await page.reload({ waitUntil: "networkidle" });
    ok((await listNames(page)).includes("SecretHandle_42"), "reload keeps the typed name (from the fragment / storage)");
    await page.locator('a[href*="ranking"]').first().click();
    await page.waitForLoadState("networkidle");
    const leaked = hits.filter((h) => /SecretHandle|Private/.test(h));
    ok(hits.length > 0 && leaked.length === 0, `host saw ${hits.length} requests, none with the name or prize${leaked.length ? `: ${leaked[0]}` : ""}`);
    await ctx.close();
  }
  // an old ?n= link opens and moves to the fragment
  {
    const { ctx, page } = await open({ url: "/wheel.html?n=Old1&n=Old2&p=Gold" });
    ok((await listNames(page)).join() === "Old1,Old2" && !page.url().includes("?") && page.url().includes("#") && page.url().includes("Old1"), "old ?n= link read, rewritten to #");
    await ctx.close();
  }
  // a long comma list
  {
    const { ctx, page } = await open();
    const fifty = Array.from({ length: 50 }, (_, i) => `Commander_Name_${String(i + 1).padStart(4, "0")}`);
    await setNames(page, fifty);
    const got = await listNames(page);
    ok(got.length === 50 && got[49] === "Commander_Name_0050", `typed comma list of ${fifty.join(", ").length} chars keeps all 50 (${got.length})`);
    await page.getByRole("button", { name: /^clear list/i }).click();
    await page.getByLabel("Name to add").focus();
    await page.evaluate((text) => {
      const dt = new DataTransfer(); dt.setData("text/plain", text);
      document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    }, fifty.join(", "));
    ok((await listNames(page)).length === 50, "pasted comma list on one line keeps all 50");
    await ctx.close();
  }
  // keyboard focus: Spin, Remove, Clear list; accessible name while spinning
  for (const reduced of [true, false]) {
    const { ctx, page } = await open({ reduced });
    await spinBtn(page).focus();
    await page.keyboard.press("Enter");
    if (!reduced) {
      const name = await spinBtn(page).evaluate((b) => b.innerText.trim() || b.textContent);
      const sr = await spinBtn(page).locator(".sr-only").textContent();
      ok(sr === "Spinning" && (await spinBtn(page).getAttribute("aria-disabled")) === "true", `while spinning: name "${sr}", aria-disabled (visible ${name})`);
    }
    await page.waitForFunction(() => document.querySelectorAll('ol[aria-label="Winners, newest first"] li').length === 1, null, { timeout: 8000 });
    ok((await active(page)).startsWith("BUTTON|Spin"), `${reduced ? "reduced" : "full"} motion: focus stays on Spin after a keyboard spin (${await active(page)})`);
    await page.keyboard.press("Space");
    await page.waitForFunction(() => document.querySelectorAll('ol[aria-label="Winners, newest first"] li').length === 2, null, { timeout: 8000 });
    ok((await logCount(page)) === 2, "a second Space spins again");
    await ctx.close();
  }
  {
    const { ctx, page } = await open();
    await page.getByRole("button", { name: "Remove Bravo" }).focus();
    await page.keyboard.press("Enter");
    ok((await active(page)) === "BUTTON|Remove Charlie", `Remove moves focus to the next Remove (${await active(page)})`);
    await page.getByRole("button", { name: "Remove Echo" }).focus();
    await page.keyboard.press("Enter");
    ok((await active(page)) === "BUTTON|Remove Delta", `removing the last row focuses the one above (${await active(page)})`);
    await page.getByRole("button", { name: /^clear list/i }).focus();
    await page.keyboard.press("Enter");
    ok((await active(page)) === "INPUT|Name to add", `Clear list focuses the add box (${await active(page)})`);
    await ctx.close();
  }
  // elimination: the hold, then the last one standing
  {
    const { ctx, page } = await open({ url: "/wheel.html#n=A&n=B&mode=elimination" });
    await spinBtn(page).click();
    await page.waitForFunction(() => document.querySelectorAll('ol[aria-label="Winners, newest first"] li').length === 1);
    const held = (await spinBtn(page).getAttribute("aria-disabled")) === "true" && (await page.getByRole("button", { name: /^Remove / }).first().isDisabled());
    await spinBtn(page).click({ force: true });
    ok(held && (await logCount(page)) === 1, "elimination: Spin and Remove held while the eliminated name is still on the wheel");
    await page.waitForTimeout(1700);
    const text = await page.locator("main").innerText();
    const live = await page.locator('p[role=status][aria-live=polite]').textContent();
    ok(/is the last one standing/.test(text) && /is the last one standing/.test(live ?? ""), `last one standing shown and announced (${live})`);
    await ctx.close();
  }
  // round robin end of round, removing a won entry
  {
    const { ctx, page } = await open({ url: "/wheel.html#n=A&n=B&n=C&mode=round-robin" });
    for (let k = 1; k <= 2; k++) {
      await spinBtn(page).click();
      await page.waitForFunction((k) => document.querySelectorAll('ol[aria-label="Winners, newest first"] li').length === k, k);
      await page.waitForTimeout(1700);
    }
    ok(/is the last one left this round/.test(await page.locator("main").innerText()), "round robin: the last one left is said under the result");
    const wonRow = page.locator('ul[aria-label="Names"] li', { hasText: "won" }).first();
    await wonRow.getByRole("button").click();
    const t = await page.locator("main").innerText();
    ok(/1 won · 1 left/.test(t) && !/Everyone/.test(t), "removing a winner keeps the counter and the wording right");
    await ctx.close();
  }
  // duplicate name in round robin: removing the won copy keeps the other on the wheel
  {
    const { ctx, page } = await open({ url: "/wheel.html#n=Ann&n=Ann&n=Bo&mode=round-robin" });
    let tries = 0;
    for (;;) {
      await spinBtn(page).click();
      await page.waitForTimeout(1700);
      if (/Winner\s*Ann/i.test(await page.locator("main").innerText()) || ++tries > 20) break;
      await page.getByRole("button", { name: "Next round" }).click();
    }
    await page.locator('ul[aria-label="Names"] li', { hasText: "won" }).filter({ hasText: "Ann" }).getByRole("button").click();
    const wheel = await page.locator("svg[role=img]").getAttribute("aria-label");
    // each try starts a fresh round, so Ann's win left [Ann, Bo] on the wheel; the won copy's removal keeps both
    ok(tries <= 20 && wheel === "Wheel with 2 entries", `round robin duplicate: the unspent Ann stays (${wheel})`);
    await ctx.close();
  }
  // no sideways scroll at 390 px
  for (const width of [390, 320]) {
    const long = "W".repeat(40);
    const { ctx, page } = await open({ url: `/wheel.html#n=${long}&n=${"M".repeat(40)}&p=${"P".repeat(60)}`, width });
    await spinBtn(page).click();
    await page.waitForFunction(() => document.querySelectorAll('ol[aria-label="Winners, newest first"] li').length === 1);
    const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    ok(sw <= cw, `${width} px after a win with a 40-character name and a 60-character prize: ${sw}/${cw}`);
    await ctx.close();
  }
  // link vs saved list
  {
    const { ctx, page } = await open({ url: "/wheel.html#n=X&n=Y", storage: { names: ["A", "B", "C"], prize: "MyPrize" } });
    ok((await page.getByPlaceholder(/what the winner gets/i).inputValue()) === "", "a link with names brings its own (empty) prize");
    await page.getByPlaceholder(/what the winner gets/i).fill("New");
    await page.waitForTimeout(200);
    const saved = JSON.parse(await page.evaluate(() => localStorage.getItem("lab:wheel:v1")));
    ok(saved.names.join() === "A,B,C" && saved.prize === "New", `a prize edit leaves the saved names (${JSON.stringify(saved)})`);
    await ctx.close();
    const empty = await open({ url: "/wheel.html#n=X&n=Y", storage: { names: [] } });
    ok((await empty.page.getByText("Names from a link").count()) === 0, "an empty saved list raises no banner");
    await empty.ctx.close();
  }
  // copy link without the names
  {
    const names = Array.from({ length: 60 }, (_, i) => `${"名".repeat(38)}${i}`);
    const { ctx, page } = await open({ storage: { names } });
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
    ok(/too long for a page link/.test(await page.locator("main").innerText()), "a list too long for a link: note in the Names card");
    await page.getByRole("button", { name: "Copy link" }).click();
    await page.waitForTimeout(200);
    ok(/link copied without the names/.test(await page.locator("header").innerText() + (await page.locator("header .sr-only").allTextContents()).join()), "Copy link says the names were left out");
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}
if (failed) { console.error(`check_wheel: ${failed} failed`); process.exit(1); }
console.log("check_wheel: all ok");
