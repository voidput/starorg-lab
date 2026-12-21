// The Calculator's screenshot reader, browser half: picture -> cleaned canvas -> text, with tesseract.js in a web
// worker on this device. Imported only when a player reads a screenshot (ScanReader.tsx does `import("./ocr.ts")`),
// so neither this nor tesseract.js is in the page's first load. The worker script and engine are served from this
// site (vite.config.ts copies them to ocr/<version>/); the English model is fetched once from the library's
// documented CDN (jsdelivr, @tesseract.js-data/eng, pinned) and kept in the browser's IndexedDB. The picture itself
// stays in the page and the worker: it is never uploaded. Pure parts (clean-up maths, text parsing) in scan.ts.
import type { Worker } from "tesseract.js";
import { cleanPixels, scaleFor } from "./scan.ts";

declare const __OCR_VERSION__: string;

/** where the English model comes from (shown on the page) */
export const LANG_HOST = "cdn.jsdelivr.net";
const LANG_PATH = "https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int";
const dir = () => new URL(`${import.meta.env.BASE_URL}ocr/${__OCR_VERSION__}/`, location.href).href;

export interface Progress { status: string; progress: number }

/** how long the reader may take to start (engine and model downloads included) before the card gives up */
export const LOAD_TIMEOUT_MS = 60_000;

/** the reader being made or made: its promise, and a way to stop it even before it is ready */
interface Pending { ready: Promise<Worker>; stop: (why: string) => void }
let current: Pending | null = null;
/** who hears the worker's progress (the latest read) */
let listener: ((p: Progress) => void) | null = null;

/** the one worker, made on first use. A failure to start (the model host cannot be reached, a 404, the engine fails to
 *  load) rejects within LOAD_TIMEOUT_MS at most, with the reason; tesseract.js otherwise waits for ever on a failed
 *  language download and throws it as an uncaught error. */
function getWorker(onProgress: (p: Progress) => void): Promise<Worker> {
  listener = onProgress;
  if (current) return current.ready;
  let raw: globalThis.Worker | null = null;
  let made: Worker | null = null;
  let fail: (e: Error) => void = () => undefined;
  const failed = new Promise<never>((_, reject) => { fail = reject; });
  failed.catch(() => undefined);
  const kill = () => {
    if (made) void made.terminate().catch(() => undefined);
    else raw?.terminate();
    raw = null;
  };
  const pending: Pending = {
    stop: (why) => { fail(new Error(why)); kill(); },
    ready: import("tesseract.js").then(async (T) => {
      const timer = setTimeout(() => fail(new Error(`the reader did not start within ${LOAD_TIMEOUT_MS / 1000} s (its files did not load)`)), LOAD_TIMEOUT_MS);
      try {
        // tesseract.js makes its Web Worker synchronously inside createWorker but hands it out only once ready; keep
        // the handle so Cancel, leaving the tab or a failure can stop it before then
        const Native = globalThis.Worker;
        let creating: Promise<Worker>;
        globalThis.Worker = class extends Native {
          constructor(url: string | URL, opts?: WorkerOptions) { super(url, opts); raw = this; }
        } as typeof globalThis.Worker;
        try {
          creating = T.createWorker("eng", T.OEM.LSTM_ONLY, {
            workerPath: `${dir()}worker.min.js`,
            corePath: dir(),
            langPath: LANG_PATH,
            gzip: true,
            logger: (m) => listener?.({ status: String(m.status ?? ""), progress: Number(m.progress) || 0 }),
            // a failed job (the model download among them) lands here instead of being thrown uncaught
            errorHandler: (e: unknown) => fail(new Error(String(e ?? "the reader failed"))),
          });
        } finally {
          globalThis.Worker = Native;
        }
        creating.catch(() => undefined);
        const w = await Promise.race([creating, failed]);
        made = w;
        // a set resolution: screenshots carry none, and without one the engine guesses and logs the guess as an error
        await Promise.race([w.setParameters({ tessedit_pageseg_mode: T.PSM.AUTO, preserve_interword_spaces: "1", user_defined_dpi: "300" }), failed]);
        return w;
      } catch (e) {
        kill();
        throw e;
      } finally {
        clearTimeout(timer);
      }
    }),
  };
  current = pending;
  pending.ready.catch(() => { if (current === pending) current = null; });
  return pending.ready;
}

/** stop the worker (Cancel, leaving the page), ready or still starting: the next read makes a new one */
export async function stopReader(): Promise<void> {
  const p = current;
  current = null;
  listener = null;
  if (!p) return;
  p.stop("stopped");
  await p.ready.then((w) => w.terminate()).catch(() => undefined);
}

/** a picture file -> a cleaned canvas: scaled up when small, grey, dark text on light, contrast stretched */
export async function prepare(file: Blob): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file);
  try {
    const k = scaleFor(bmp.width);
    const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    if (w * h > 40e6) throw new Error("The picture is too large to read here (over 40 megapixels after scaling). Crop it to the scan panel.");
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("This browser cannot draw the picture (no 2D canvas).");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, 0, 0, w, h);
    const img = ctx.getImageData(0, 0, w, h);
    const { grey } = cleanPixels(img.data, w * h);
    for (let i = 0; i < w * h; i++) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = grey[i]; img.data[i * 4 + 3] = 255; }
    ctx.putImageData(img, 0, 0);
    return c;
  } finally {
    bmp.close();
  }
}

/** read the text of a picture file on this device */
export async function readText(file: Blob, onProgress: (p: Progress) => void): Promise<string> {
  onProgress({ status: "preparing the picture", progress: 0 });
  const canvas = await prepare(file);
  const w = await getWorker(onProgress);
  const r = await w.recognize(canvas);
  return r.data.text ?? "";
}
