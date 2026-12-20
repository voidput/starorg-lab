// Theme colours for the canvases, read from the CSS variables in src/ui/theme.css (no hex in components).
const cache = new Map<string, string>();

/** resolved value of a `--color-*` variable; falls back to the muted grey's variable name chain */
export function cssColor(name: string): string {
  let v = cache.get(name);
  if (v === undefined) {
    v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    if (!v || v.startsWith("color-mix")) {
      // canvas can't parse color-mix everywhere: resolve through a probe element
      const el = document.createElement("span");
      el.style.color = `var(${name})`;
      el.style.display = "none";
      document.body.appendChild(el);
      v = getComputedStyle(el).color || "gray";
      el.remove();
    }
    cache.set(name, v);
  }
  return v;
}

const rgbCache = new Map<string, [number, number, number]>();
/** a `--color-*` variable as 0..255 red, green, blue (for per-pixel drawing) */
export function cssRgb(name: string): [number, number, number] {
  let v = rgbCache.get(name);
  if (!v) {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    v = [128, 128, 128];
    if (ctx) { ctx.fillStyle = cssColor(name); ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; v = [d[0], d[1], d[2]]; }
    rgbCache.set(name, v);
  }
  return v;
}
