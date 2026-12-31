// Pictures and paints of the ship pages: public/hulls.json (scripts/build_hulls.py), public/paints.json
// (scripts/build_paints.py), and the mixing of a paint's colours into a hull's two pictures. No React, no DOM.
export interface Hull { /** folder in public/hulls */ dir: string }
export type HullFile = Record<string, string>;
export interface Paint { name: string; colours: [string, string, string]; /** also brings a pattern or decal, which is not drawn */ patterned: boolean }
export interface PaintFile { build: string; paints: [string, string, string, string, 0 | 1][]; ships: Record<string, number[]>; drawn: string[]; /** drawn hulls without panels a paint could colour */ fixed?: string[] }

export function hullOf(f: HullFile | null, id: string): Hull | undefined {
  const h = f?.[id];
  return typeof h === "string" ? { dir: h } : undefined;
}
/** the ship's looks, the factory one first; [] = none known */
export function paintsOf(f: PaintFile | null, id: string): Paint[] {
  const list = f?.ships?.[id];
  return (Array.isArray(list) ? list : []).flatMap((i) => { const p = f!.paints[i]; return p ? [{ name: p[0], colours: [p[1], p[2], p[3]] as [string, string, string], patterned: p[4] === 1 }] : []; });
}
const NEUTRAL = "a0a0a0";
/** the look a ship's page opens with: the factory paint, the picture's own colours on a hull no paint can colour, or a
 *  neutral grey when the factory colours are not known; undefined = not drawn */
export function factoryLook(f: PaintFile | null, id: string, dir: string | undefined): Paint | undefined {
  if (!f || !dir || !f.drawn.includes(dir)) return undefined;
  return paintsOf(f, id)[0] ?? { name: f.fixed?.includes(dir) ? "Factory look" : "In grey: factory colours not known", colours: [NEUTRAL, NEUTRAL, NEUTRAL], patterned: false };
}
export const picture = (dir: string, view: string) => `${import.meta.env.BASE_URL}hulls/${dir}/${view}.webp`;

/** hull-sheet.webp holds the small picture of every hull (scripts/build_hulls.py): cells of w x h px, `cols` a row, by
 *  folder name. One file for all, so asking for it does not tell the server which ships are looked at. */
export const SHEET = { w: 160, h: 96, cols: 14 };
export const sheetOrder = (f: HullFile | null): string[] => [...new Set(Object.values(f ?? {}))].sort();
/** background-size and background-position of a hull's cell, in percent so that any width works */
export function sheetCell(order: string[], dir: string): { size: string; position: string } | undefined {
  const i = order.indexOf(dir), rows = Math.ceil(order.length / SHEET.cols);
  if (i < 0) return undefined;
  const at = (n: number, of: number) => (of > 1 ? (n / (of - 1)) * 100 : 0);
  return { size: `${SHEET.cols * 100}% ${rows * 100}%`, position: `${at(i % SHEET.cols, SHEET.cols)}% ${at(Math.floor(i / SHEET.cols), rows)}%` };
}

export const rgb = (hex: string): [number, number, number] => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];

const EXPOSURE = 1.35, STEPS = 4096;
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => { const s = i / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
/** linear light 0..4 to a screen value: bright light rolls off instead of clipping */
const SCREEN = Uint8ClampedArray.from({ length: STEPS + 1 }, (_, i) => {
  const x = (i / STEPS) ** 2 * 4 * EXPOSURE, v = (1.25 * x * (1 + x / 6)) / (1 + x);
  return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
});
const screen = (v: number) => SCREEN[Math.min(STEPS, Math.round(Math.sqrt(v / 4) * STEPS))];

/** Paints a hull out of its two pictures (scripts/render_paint.py). `paint` holds the light off the painted panels: R what the
 *  primary colour gets, G the secondary, B the tertiary. `bare` (RGBA) holds all other light: unpainted parts, glass, and
 *  the reflections on the paint, so a black ship still shows its shape. Both add up in linear light. `thumbs` in
 *  scripts/build_paints.py does the same. Returns new RGBA pixels of the same size. */
export function paintPixels(bare: Uint8ClampedArray, paint: Uint8ClampedArray, colours: [string, string, string]): Uint8ClampedArray<ArrayBuffer> {
  const [a, b, c] = colours.map((x) => rgb(x).map((v) => LINEAR[Math.round(v * 255)])), out = new Uint8ClampedArray(bare.length);
  for (let i = 0; i < bare.length; i += 4) {
    const alpha = bare[i + 3];
    if (!alpha) continue;
    const la = LINEAR[paint[i]], lb = LINEAR[paint[i + 1]], lc = LINEAR[paint[i + 2]];
    for (let k = 0; k < 3; k++) out[i + k] = screen(la * a[k] + lb * b[k] + lc * c[k] + LINEAR[bare[i + k]]);
    out[i + 3] = alpha;
  }
  return out;
}
