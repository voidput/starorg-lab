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
