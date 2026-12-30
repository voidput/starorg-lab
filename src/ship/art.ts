// Pictures and paints of the ship pages: public/hulls.json (scripts/build_hulls.py), public/paints.json
// (scripts/build_paints.py), and the mixing of a paint's colours into a hull's two pictures. No React, no DOM.
export interface Hull { /** folder in public/hulls */ dir: string; /** width / height of the side view */ ratio: number }
export type HullFile = Record<string, [string, number]>;
export interface Paint { name: string; colours: [string, string, string]; /** also brings a pattern or decal, which is not drawn */ patterned: boolean }
export interface PaintFile { build: string; paints: [string, string, string, string, 0 | 1][]; ships: Record<string, number[]>; drawn: string[] }

export function hullOf(f: HullFile | null, id: string): Hull | undefined {
  const h = f?.[id];
  return Array.isArray(h) ? { dir: h[0], ratio: h[1] } : undefined;
}
/** the ship's looks, the factory one first; [] = none known */
export function paintsOf(f: PaintFile | null, id: string): Paint[] {
  const list = f?.ships?.[id];
  return (Array.isArray(list) ? list : []).flatMap((i) => { const p = f!.paints[i]; return p ? [{ name: p[0], colours: [p[1], p[2], p[3]] as [string, string, string], patterned: p[4] === 1 }] : []; });
}
export const picture = (dir: string, view: string) => `${import.meta.env.BASE_URL}hulls/${dir}/${view}.webp`;

/** length and height lines go on the side view only when the game's box matches the picture: some boxes are measured with
 *  wings or legs folded the other way, or have their axes swapped */
export const boxFits = (h: Hull, dim: [number, number, number] | null) => !!dim && Math.abs(h.ratio / (dim[1] / dim[2]) - 1) < 0.2;

export const rgb = (hex: string): [number, number, number] => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];

/** Paints a hull: `lit` (RGBA, the ship in white light) times the colour each panel takes. `zones` holds a panel's share of
 *  the primary, secondary and tertiary colour in R, G and B. Dark paints are lifted so the hull stays readable on the dark
 *  page, and the brightest light keeps a little white. Returns new RGBA pixels of the same size. */
export function paintPixels(lit: Uint8ClampedArray, zones: Uint8ClampedArray, colours: [string, string, string]): Uint8ClampedArray<ArrayBuffer> {
  const [a, b, c] = colours.map(rgb), out = new Uint8ClampedArray(lit.length);
  for (let i = 0; i < lit.length; i += 4) {
    const alpha = lit[i + 3];
    if (!alpha) continue;
    const za = zones[i] / 255, zb = zones[i + 1] / 255, zc = zones[i + 2] / 255, bare = Math.max(0, 1 - za - zb - zc);
    const shine = Math.max(0, lit[i + 1] / 255 - 0.7) * 0.35;
    for (let k = 0; k < 3; k++) {
      const v = (lit[i + k] / 255) * (za * a[k] + zb * b[k] + zc * c[k] + bare);
      out[i + k] = 255 * (Math.pow(v, 0.74) * 1.1 + shine);
    }
    out[i + 3] = alpha;
  }
  return out;
}
