// The part of a screenshot to read (the contract panel), as shares of the picture's width and height, and cutting it
// out. The portal used react-image-crop; this page draws its own rectangle (Reader.tsx) and needs only this.
import { loadJson, saveJson } from "../shared/persist.ts";

export interface Rect { x: number; y: number; w: number; h: number }
export const CROP_KEY = "lab:hauling:crop:v1";
/** smaller than this share on a side is a click, not a selection */
export const MIN_SIDE = 0.03;

const unit = (v: unknown) => (typeof v === "number" && isFinite(v) ? Math.min(1, Math.max(0, v)) : NaN);

/** a rectangle inside the picture, or null when it is not one (junk in storage, too small) */
export function cleanRect(v: unknown): Rect | null {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const x = unit(o.x), y = unit(o.y), w = unit(o.w), h = unit(o.h);
  if ([x, y, w, h].some(isNaN) || w < MIN_SIDE || h < MIN_SIDE) return null;
  return { x, y, w: Math.min(w, 1 - x), h: Math.min(h, 1 - y) };
}

/** the rectangle between two points (shares of the picture), either corner first */
export function rectFrom(ax: number, ay: number, bx: number, by: number): Rect {
  const c = (v: number) => Math.min(1, Math.max(0, v));
  const x0 = c(Math.min(ax, bx)), y0 = c(Math.min(ay, by));
  return { x: x0, y: y0, w: c(Math.max(ax, bx)) - x0, h: c(Math.max(ay, by)) - y0 };
}

export const loadCrop = () => cleanRect(loadJson(CROP_KEY));
export const saveCrop = (r: Rect | null) => saveJson(CROP_KEY, r ?? {});

/** the part of a picture inside `r`, as a PNG blob (lossless: the reader needs sharp edges) */
export async function cropBlob(file: Blob, r: Rect): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  try {
    const sx = Math.round(r.x * bmp.width), sy = Math.round(r.y * bmp.height);
    const sw = Math.max(1, Math.min(bmp.width - sx, Math.round(r.w * bmp.width))), sh = Math.max(1, Math.min(bmp.height - sy, Math.round(r.h * bmp.height)));
    const c = document.createElement("canvas");
    c.width = sw; c.height = sh;
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("This browser cannot draw the picture (no 2D canvas).");
    ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, sw, sh);
    return await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("could not cut out the selection"))), "image/png"));
  } finally {
    bmp.close();
  }
}

/**
 * Text pixels by local contrast: black where a pixel stands out from the mean of the square around it (brighter on a
 * mostly dark picture, the HUD's light text; darker on a light one), white elsewhere. The shared clean-up stretches
 * contrast over the whole picture, which on a flat dark panel over a flat darker ground can leave the panel's text as
 * dark as the panel; this does not depend on the shades around. `grey` is row-major, w x h, 0..255.
 */
export function localInk(grey: ArrayLike<number>, w: number, h: number, radius = Math.max(8, Math.round(Math.min(w, h) / 60)), delta = 24): Uint8ClampedArray {
  const W = w + 1, sum = new Float64Array(W * (h + 1));
  let total = 0;
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) { const v = grey[y * w + x]; row += v; total += v; sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row; }
  }
  const light = total / Math.max(1, w * h) < 128;
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius), y1 = Math.min(h, y + radius + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius), x1 = Math.min(w, x + radius + 1);
      const mean = (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((y1 - y0) * (x1 - x0));
      const d = grey[y * w + x] - mean;
      out[y * w + x] = (light ? d > delta : d < -delta) ? 0 : 255;
    }
  }
  return out;
}

/** the picture as black text on white by local contrast (localInk), as a PNG blob: a second try for a picture whose
 *  plain read found no contract */
export async function inkBlob(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  try {
    const w = bmp.width, h = bmp.height;
    if (w * h > 40e6) throw new Error("The picture is too large to read here (over 40 megapixels). Box the contract panel.");
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("This browser cannot draw the picture (no 2D canvas).");
    ctx.drawImage(bmp, 0, 0);
    const img = ctx.getImageData(0, 0, w, h), px = img.data, grey = new Uint8ClampedArray(w * h);
    for (let i = 0; i < w * h; i++) grey[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
    const ink = localInk(grey, w, h);
    for (let i = 0; i < w * h; i++) { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = ink[i]; px[i * 4 + 3] = 255; }
    ctx.putImageData(img, 0, 0);
    return await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("could not redraw the picture"))), "image/png"));
  } finally {
    bmp.close();
  }
}
