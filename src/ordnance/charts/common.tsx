import { useLayoutEffect, useRef, useState } from "react";

/** container content width via ResizeObserver, so charts draw at real pixels (text stays 11px) */
export function useWidth<T extends HTMLElement>(fallback = 760, min = 280) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(Math.floor(el.clientWidth));
    let raf = 0;
    const ro = new ResizeObserver(([e]) => {
      cancelAnimationFrame(raf);
      const next = Math.floor(e.contentRect.width);
      raf = requestAnimationFrame(() => setW(next));
    });
    ro.observe(el);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);
  return [ref, Math.max(min, w || fallback)] as const;
}

export const SERIES = { decoy: "var(--color-chart-6)", noise: "var(--color-chart-8)", you: "var(--color-chart-1)" } as const;

/** legend swatch: solid bar, dashed line or thick bar */
export function Swatch({ color, kind = "line" }: { color: string; kind?: "line" | "dash" | "bar" }) {
  return (
    <i
      aria-hidden
      className="mr-1.5 inline-block w-3.5 rounded-sm align-middle"
      style={kind === "dash" ? { height: 0, borderTop: `2px dashed ${color}` } : { height: kind === "bar" ? 4 : 3, background: color }}
    />
  );
}
