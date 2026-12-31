// The ship on screen: the hull in a paint's colours, and small pictures for lists.
import { useEffect, useRef, useState } from "react";
import { cn } from "../ui/tokens.ts";
import { paintPixels, picture, SHEET, sheetCell, type Hull, type HullFile, type Paint, type PaintFile } from "./art.ts";

export interface Art { hulls: HullFile | null; paints: PaintFile | null }
/** both files, once a page; a missing one only leaves its pictures out */
export function useArt(): Art {
  const [art, setArt] = useState<Art>({ hulls: null, paints: null });
  useEffect(() => {
    const ctl = new AbortController();
    const get = (f: string) => fetch(`${import.meta.env.BASE_URL}${f}`, { signal: ctl.signal }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    Promise.all([get("hulls.json"), get("paints.json")]).then(([hulls, paints]) => { if (!ctl.signal.aborted) setArt({ hulls, paints }); });
    return () => ctl.abort();
  }, []);
  return art;
}

const pixels = new Map<string, Promise<ImageData>>();
/** a picture's pixels at a width, kept: every paint of a hull reads the same two */
function load(url: string, width: number): Promise<ImageData> {
  const key = `${url}@${width}`;
  let p = pixels.get(key);
  if (!p) {
    p = new Promise<ImageData>((ok, no) => {
      const img = new Image();
      img.onload = () => {
        const w = Math.min(width, img.naturalWidth), h = Math.max(1, Math.round((w * img.naturalHeight) / img.naturalWidth));
        const cv = document.createElement("canvas");
        cv.width = w; cv.height = h;
        const cx = cv.getContext("2d", { willReadFrequently: true });
        if (!cx) { no(new Error("no canvas")); return; }
        cx.imageSmoothingQuality = "high";
        cx.drawImage(img, 0, 0, w, h);
        ok(cx.getImageData(0, 0, w, h));
      };
      img.onerror = () => no(new Error(url));
      img.src = url;
    });
    p.catch(() => pixels.delete(key));
    pixels.set(key, p);
  }
  return p;
}

/** the hull with a paint's colours on the panels that take them */
export function PaintedHull({ dir, paint, width, label, className }: { dir: string; paint: Paint; width: number; label: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = paint.colours.join("-");
  useEffect(() => {
    let live = true;
    Promise.all([load(picture(dir, "bare"), width), load(picture(dir, "paint"), width)]).then(([bare, light]) => {
      const cv = ref.current;
      if (!live || !cv) return;
      cv.width = bare.width; cv.height = bare.height;
      cv.getContext("2d")?.putImageData(new ImageData(paintPixels(bare.data, light.data, key.split("-") as Paint["colours"]), bare.width, bare.height), 0, 0);
    }).catch(() => {});
    return () => { live = false; };
  }, [dir, key, width]);
  return <canvas ref={ref} role="img" aria-label={label} className={className} />;
}

export function Thumb({ hull, className }: { hull: Hull | undefined; className?: string }) {
  return hull ? <img src={picture(hull.dir, "thumb")} alt="" loading="lazy" decoding="async" className={cn("object-contain", className)} /> : null;
}

/** the same picture out of the one sheet of all hulls: for lists of the player's own ships (docs/my-ships.md) */
export function SheetThumb({ hull, order }: { hull: Hull | undefined; order: string[] }) {
  const cell = hull && sheetCell(order, hull.dir);
  return cell ? <span aria-hidden className="block w-full max-w-40" style={{ aspectRatio: `${SHEET.w} / ${SHEET.h}`, backgroundImage: `url(${import.meta.env.BASE_URL}hull-sheet.webp)`, backgroundSize: cell.size, backgroundPosition: cell.position }} /> : null;
}

export function Swatch({ paint, className }: { paint: Paint; className?: string }) {
  return <span aria-hidden className={cn("inline-flex h-3 w-9 shrink-0 overflow-hidden rounded-sm border border-line", className)}>{paint.colours.map((c, i) => <span key={i} className="flex-1" style={{ background: `#${c}` }} />)}</span>;
}

interface StageProps { name: string; hull: Hull | undefined; own: boolean; paint: Paint | undefined; /** the paint's colours are known */ swatch: boolean }
export function Stage({ name, hull, own, paint, swatch }: StageProps) {
  if (!hull || !paint) return <div className="grid h-full min-h-40 place-items-center rounded-lg border border-line-soft bg-tactical-grid text-sm text-muted">No picture of this ship yet.</div>;
  return (
    <figure className="m-0 flex h-full min-w-0 flex-col">
      <div className="hud-reticle-brackets ship-stage min-h-0 flex-1 overflow-hidden rounded-lg">
        <div key={hull.dir} className="ship-reveal absolute inset-0 flex items-center justify-center p-4 sm:p-6">
          <PaintedHull dir={hull.dir} paint={paint} width={720} label={`${name} in ${paint.name}`} className="h-full w-full object-contain" />
        </div>
      </div>
      <figcaption className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        {swatch && <Swatch paint={paint} />}<span>{paint.name}</span>{!own && <span className="ml-auto">Shown on the standard hull</span>}
      </figcaption>
    </figure>
  );
}
