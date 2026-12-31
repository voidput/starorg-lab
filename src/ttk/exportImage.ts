// PNG summary card: target, settings, each build's guns and times, ranking. Drawn on a canvas, no libraries.
// Same layout and content as before the UI pass; colours are the theme tokens as hex.
import { shieldMax } from "../ttkmodel.ts";
import { k, secs } from "../shared/format.ts";
import type { Channel } from "../shared/channels.ts";
import { buildResults, totalOf } from "./calc.ts";
import { accText, gensText,
  BUILD_HEX, chLabel, DEFLECT_LABEL, gunnersOf, headsOf, hullHp, NAMES, seatsOf, shipsOf, target, volleys, type DataSets, type St, hitsText
} from "./state.ts";

/** theme.css tokens as hex (void, card, fg, muted, line on void, critical-ink, accent-300) */
const C = { bg: "#020617", panel: "#0f172a", fg: "#f8fafc", dim: "#94a3b8", line: "#242837", red: "#f58f8f", acc: "#89b4fa" };

export function exportImage(DS: DataSets, chans: Channel[], st: St, done: () => void) {
  const tgt = target(DS, st), { o, wantHull, res } = buildResults(DS, st);
  const label = (ch: string) => chLabel(chans, ch);
  const col = (i: number) => BUILD_HEX[i];
  const blocks = st.builds.map((b, i) => {
    const vs = volleys(DS, b), r = res[i];
    const guns = new Map<string, number>();
    for (const v of vs) guns.set(v.gun.name, (guns.get(v.gun.name) ?? 0) + v.count);
    const crew = [`${headsOf(b)} crew`, shipsOf(b) > 1 ? `${shipsOf(b)} ships` : "", seatsOf(b) ? `${gunnersOf(b)}/${seatsOf(b)} gunners` : "", b.pilot === false ? "pilot guns off" : ""].filter(Boolean).join(" · ");
    return { i, b, r, tot: totalOf(r, wantHull), crew, guns: [...guns].map(([n, c]) => `${c}× ${n}`), dps: r?.dps ?? 0 };
  });
  const W = 1200, pad = 28, cols = Math.min(blocks.length, blocks.length > 4 ? 4 : blocks.length > 1 ? 2 : 1), gap = 14;
  const bw = (W - pad * 2 - gap * (cols - 1)) / cols;
  const mono = (px: number, bold = false) => `${bold ? "600 " : ""}${px}px "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace`;
  const cv = document.createElement("canvas"), g = cv.getContext("2d")!;
  const wrap = (text: string, width: number, font: string) => {
    g.font = font;
    const out: string[] = []; let line = "";
    for (const w of text.split(" ")) { const t = line ? `${line} ${w}` : w; if (g.measureText(t).width > width && line) { out.push(line); line = w; } else line = t; }
    if (line) out.push(line);
    return out;
  };
  const gunLines = blocks.map((x) => x.guns.flatMap((t) => wrap(t, bw - 24, mono(13))));
  const rowsOf = (from: number) => Math.max(...gunLines.slice(from, from + cols).map((l) => l.length), 1);
  const bh = (from: number) => 58 + rowsOf(from) * 18 + 132;
  const head = 118;
  let H = head + pad;
  for (let i = 0; i < blocks.length; i += cols) H += bh(i) + gap;
  H += 54;
  const sc = 2; cv.width = W * sc; cv.height = H * sc; g.scale(sc, sc);
  g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
  const text = (t: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = "left") => { g.font = font; g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); };
  const { fg, dim, line, red, acc } = C;
  text("TIME TO KILL", pad, 40, mono(20, true), fg);
  text(`vs ${tgt.name}`, pad + 170, 40, mono(20, true), acc);
  text(`shield ${k(shieldMax(tgt, o))}${o.oneFace && tgt.shield.faces > 1 ? " (one face)" : ""}${gensText(tgt, o)} · armour ${k(tgt.armor.hp)} · hull ${wantHull ? k(hullHp(DS, st)) : "not counted"} · deflects ≤ ${tgt.armor.deflection.physical ?? 0} phys / ${tgt.armor.deflection.energy ?? 0} energy`, pad, 66, mono(13), fg);
  text(`${st.fire} fire · ${accText(st)} · shield absorb ${st.absorb}${st.regen ? "" : " · no regen"} · deflection ${DEFLECT_LABEL[st.deflect]}${st.bleed === "on" ? " · bleed-through resisted" : ""}${st.pool === "mult" ? " · armour × multiplier" : ""}${st.hullBare === "off" ? " · hull × armour multiplier" : ""}`, pad, 88, mono(12), dim);
  text(`${hitsText(st, st.builds.flatMap((b) => b.rows.map((r) => r.gun)))}, all crewed guns bearing · model notes on the page`, pad, 106, mono(12), dim);
  let y = head;
  for (let from = 0; from < blocks.length; from += cols) {
    const h = bh(from), n = rowsOf(from);
    blocks.slice(from, from + cols).forEach((x, c) => {
      const bx = pad + c * (bw + gap);
      g.fillStyle = C.panel; g.strokeStyle = line; g.lineWidth = 1;
      g.beginPath(); g.roundRect(bx + 0.5, y + 0.5, bw, h, 8); g.fill(); g.stroke();
      g.fillStyle = col(x.i); g.fillRect(bx + 12, y + 14, 12, 12);
      text(`Build ${NAMES[x.i]}`, bx + 32, y + 25, mono(15, true), col(x.i));
      text(wrap(`${x.b.stock} · ${label(x.b.ch)} ${DS[x.b.ch].build}`, bw - 130, mono(12))[0] ?? "", bx + 118, y + 25, mono(12), dim);
      text(x.crew || " ", bx + 12, y + 46, mono(12), acc);
      gunLines[x.i].forEach((t, j) => text(t, bx + 12, y + 68 + j * 18, mono(13), fg));
      if (!x.guns.length) text("no guns firing", bx + 12, y + 68, mono(13), red);
      const sy = y + 58 + n * 18 + 16, cw = (bw - 24) / 3;
      const cell = (lab: string, v: string, j: number, bad: boolean) => { text(lab, bx + 12 + j * cw, sy, mono(10), dim); text(v, bx + 12 + j * cw, sy + 22, mono(17), bad ? red : fg); };
      const tm = (t: number | null | undefined, up = false) => (t != null ? secs(t) : up && x.r && !x.r.never ? "up" : "never");
      cell("SHIELDS DOWN", x.r ? tm(x.r.time.shield, true) : "—", 0, !!x.r && x.r.time.shield == null && x.r.never);
      cell("ARMOUR GONE", x.r ? tm(x.r.time.armor) : "—", 1, !!x.r && x.r.time.armor == null);
      cell("HULL DEAD", !wantHull ? "—" : x.r ? tm(x.r.time.hull) : "—", 2, wantHull && !!x.r && x.r.time.hull == null);
      text(`TOTAL ${wantHull ? "TO KILL" : "SHIELD + ARMOUR"}`, bx + 12, sy + 52, mono(10), dim);
      text(x.tot ? secs(x.tot.t) : x.r ? "never" : "target not in this data", bx + 12, sy + 82, mono(x.tot ? 26 : 16, true), x.tot ? col(x.i) : red);
      if (x.tot) text(`${x.tot.hits.toLocaleString("en-US")} hits · ${k(x.dps)} DPS raw`, bx + bw - 12, sy + 82, mono(12), dim, "right");
    });
    y += h + gap;
  }
  const ranked = blocks.filter((x) => x.tot).sort((a, b) => a.tot!.t - b.tot!.t);
  let x = pad;
  if (ranked.length > 1) {
    text("RANKING", x, y + 20, mono(11), dim); x += 78;
    ranked.forEach((r, j) => {
      const t = `${NAMES[r.i]} ${secs(r.tot!.t)}${j ? ` (×${(r.tot!.t / Math.max(1e-9, ranked[0].tot!.t)).toFixed(2)})` : ""}`;
      text(t, x, y + 20, mono(14, true), col(r.i)); x += g.measureText(t).width + 10;
      if (j < ranked.length - 1) { text("›", x, y + 20, mono(14), dim); x += 20; }
    });
  }
  text(`lab.starorg.tools/ttk.html · ${new Date().toISOString().slice(0, 10)}`, W - pad, y + 20, mono(11), dim, "right");
  cv.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `ttk-${tgt.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    done();
  }, "image/png");
}
