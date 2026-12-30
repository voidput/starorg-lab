// The ship on screen: hologram views, the hull in a paint's colours, and small pictures for lists.
import { useEffect, useRef, useState } from "react";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { cn } from "../ui/tokens.ts";
import { boxFits, paintPixels, picture, SHEET, sheetCell, type Hull, type HullFile, type Paint, type PaintFile } from "./art.ts";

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
    Promise.all([load(picture(dir, "lit"), width), load(picture(dir, "zones"), width)]).then(([lit, zones]) => {
      const cv = ref.current;
      if (!live || !cv) return;
      cv.width = lit.width; cv.height = lit.height;
      cv.getContext("2d")?.putImageData(new ImageData(paintPixels(lit.data, zones.data, key.split("-") as Paint["colours"]), lit.width, lit.height), 0, 0);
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

export type View = "hero" | "side" | "top" | "front" | "paint";
const VIEWS: { value: View; label: string }[] = [{ value: "hero", label: "Hologram" }, { value: "side", label: "Side" }, { value: "top", label: "Top" }, { value: "front", label: "Front" }];

interface StageProps { name: string; hull: Hull | undefined; own: boolean; dim: [number, number, number] | null; paint: Paint | undefined; view: View; onView: (v: View) => void }
export function Stage({ name, hull, own, dim, paint, view, onView }: StageProps) {
  if (!hull) return <div className="grid h-full min-h-40 place-items-center rounded-lg border border-line-soft bg-tactical-grid text-sm text-muted">No picture of this ship yet.</div>;
  const v = view === "paint" && !paint ? "hero" : view, lines = v === "side" && boxFits(hull, dim) ? dim : null;
  const fit = "max-h-full max-w-full object-contain", fill = "h-full w-full object-contain";
  return (
    <figure className="m-0 flex h-full min-w-0 flex-col">
      <div className="hud-reticle-brackets ship-stage min-h-0 flex-1 overflow-hidden rounded-lg">
        <div key={`${hull.dir}-${v}`} className="ship-reveal absolute inset-0 flex items-center justify-center p-4 sm:p-6">
          {v === "paint" && paint ? <PaintedHull dir={hull.dir} paint={paint} width={720} label={`${name} in ${paint.name}`} className={fill} />
            : lines ? (
              <span className="relative flex max-h-full max-w-[88%] items-center">
                <img src={picture(hull.dir, v)} alt={`${name} from the side`} className={cn(fit, "ship-holo")} />
                <span className="absolute inset-x-0 -bottom-6 flex items-center gap-2 font-mono text-xs tabular-nums text-accent-300"><i className="h-px flex-1 bg-accent/60" />{lines[1]} m<i className="h-px flex-1 bg-accent/60" /></span>
                <span className="absolute inset-y-0 -right-7 flex flex-col items-center gap-1 font-mono text-xs tabular-nums text-accent-300"><i className="w-px flex-1 bg-accent/60" /><span className="[writing-mode:vertical-rl]">{lines[2]} m</span><i className="w-px flex-1 bg-accent/60" /></span>
              </span>
            ) : <img src={picture(hull.dir, v)} alt={`${name}, ${v === "hero" ? "from ahead and below" : `from the ${v}`}`} className={cn(fill, "ship-holo")} />}
        </div>
      </div>
      <figcaption className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <SegmentedControl aria-label="View of the ship" size="xs" value={v} onValueChange={(x) => onView(x as View)} options={paint ? [...VIEWS, { value: "paint", label: "Painted" }] : VIEWS} />
        {v === "paint" && paint ? <span className="inline-flex items-center gap-2"><Swatch paint={paint} />{paint.name}</span> : !own && <span>Shown on the standard hull</span>}
      </figcaption>
    </figure>
  );
}
