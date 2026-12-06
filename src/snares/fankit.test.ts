// Star Citizen Fankit compliance for the Snares page (docs/snares/decisions/star-citizen-fankit-compliance.md).
// Snares carries the lab footer (src/footer.ts), so this guards that footer: the Made By The Community
// mark byte for byte, CIG's disclaimer verbatim, the size floors, the mark and notice in the always-visible
// bar with no effect on the mark, and the footer mounted on this page.
import crypto from "node:crypto";
import fs from "node:fs";

import { describe, expect, it } from "vitest";

const read = (relative: string) => fs.readFileSync(new URL(relative, import.meta.url), "utf-8");
const footer = read("../footer.ts");
/** A `const NAME = "...";` string literal in footer.ts. */
const constant = (name: string) => {
  const m = footer.match(new RegExp(`const ${name} = "((?:[^"\\\\]|\\\\.)*)";`));
  if (!m) throw new Error(`footer.ts has no ${name}`);
  return m[1];
};
/** The body of a CSS rule in footer.ts, by its exact selector. */
const rule = (selector: string) => {
  const at = footer.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`footer.ts has no rule ${selector}`);
  return footer.slice(at + selector.length + 2, footer.indexOf("}", at));
};
const px = (body: string, prop: string) => Number(body.match(new RegExp(`(?:^|[;\\s])${prop}:\\s*(\\d+(?:\\.\\d+)?)px`))?.[1]);

describe("fankit compliance (lab footer on the Snares page)", () => {
  it("ships the Made By The Community mark byte for byte", () => {
    expect(footer).toContain('import mark from "./brand/MadeByTheCommunity_White.png"');
    const png = fs.readFileSync(new URL("../brand/MadeByTheCommunity_White.png", import.meta.url));
    expect(crypto.createHash("sha256").update(png).digest("hex")).toBe(
      "1a146fa257b648baa58840fe17149b7cce06c446d8861586a4749d813372a50b",
    );
  });

  it("keeps CIG's disclaimer verbatim", () => {
    expect(constant("DISCLAIMER")).toBe(
      "This site is not endorsed by or affiliated with the Cloud Imperium or Roberts Space Industries group of companies. All game content and materials are copyright Cloud Imperium Rights LLC and Cloud Imperium Rights Ltd.. Star Citizen®, Squadron 42®, Roberts Space Industries®, and Cloud Imperium® are registered trademarks of Cloud Imperium Rights LLC. All rights reserved.",
    );
    expect(constant("SHORT_NOTICE")).toContain("Star Citizen® is a trademark of Cloud Imperium Rights LLC");
    expect(constant("MARK_ALT")).toBe("Star Citizen - Made By The Community");
  });

  it("stays above the size floors", () => {
    // 10pt is 13.33 CSS px.
    expect(px(rule(".sof .sof-line"), "font-size")).toBeGreaterThanOrEqual(14);
    expect(px(rule(".sof-panel p"), "font-size")).toBeGreaterThanOrEqual(14);
    const mark = rule(".sof .sof-mark");
    expect(px(mark, "width")).toBeGreaterThanOrEqual(40);
    expect(px(mark, "height")).toBeGreaterThanOrEqual(40);
    expect(footer).toMatch(/class="sof-mark"[^>]*width="40" height="40"/);
  });

  it("renders the mark and the notice in the always-visible bar, outside the panel", () => {
    const panel = footer.slice(footer.indexOf('class="sof-in sof-panel"'), footer.indexOf('class="sof-in sof-bar"'));
    const bar = footer.slice(footer.indexOf('class="sof-in sof-bar"'));
    expect(panel).toContain("hidden");
    expect(panel).not.toContain("sof-mark");
    expect(bar).toContain('class="sof-mark"');
    expect(bar).toContain("SHORT_NOTICE");
    expect(panel).toContain("DISCLAIMER");
  });

  it("applies no effect to the mark", () => {
    const body = rule(".sof .sof-mark");
    expect(body).not.toMatch(/box-shadow|transform|mix-blend|border|outline/);
    // only the explicit "none" filter and full opacity
    for (const m of body.matchAll(/filter:\s*([^;]+)/g)) expect(m[1].trim()).toBe("none");
    for (const m of body.matchAll(/opacity:\s*([^;]+)/g)) expect(Number(m[1])).toBe(1);
    // no other rule reaches the mark
    expect(footer.split(".sof-mark").length - 1).toBe(1);
  });

  it("is wired into the Snares page", () => {
    const main = read("./main.tsx");
    expect(main).toContain('import { mountFooter } from "../footer.ts"');
    expect(main).toMatch(/mountFooter\(/);
  });
});
