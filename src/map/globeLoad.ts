// Loads public/globe (scripts/build_globe.py): the index once, a body's picture and cloud map when they are shown.
import { useEffect, useState } from "react";
import { parseGlobeIndex, type GlobeIndex } from "./sky.ts";

const BASE = `${import.meta.env.BASE_URL}globe/`;
const cache = new Map<string, ImageBitmap>();

/** null while loading; no bodies when it can't be loaded (the globe then keeps its altitude colours) */
export function useGlobeIndex(): GlobeIndex | null {
  const [ix, setIx] = useState<GlobeIndex | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    fetch(`${BASE}index.json`, { signal: ctl.signal })
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((raw: unknown) => setIx(parseGlobeIndex(raw)))
      .catch((e: Error) => { if (e.name !== "AbortError") { console.warn("globe/index.json", e); setIx({ bodies: {} }); } });
    return () => ctl.abort();
  }, []);
  return ix;
}

/** one picture of public/globe ("" = none wanted); undefined until it is there */
export function useGlobeImage(file: string, build = ""): ImageBitmap | undefined {
  const [, loaded] = useState("");
  useEffect(() => {
    if (!file || cache.has(file)) return;
    const ctl = new AbortController();
    fetch(`${BASE}${file}?v=${encodeURIComponent(build)}`, { signal: ctl.signal })
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.blob(); })
      .then((b) => createImageBitmap(b))
      .then((b) => { cache.set(file, b); if (!ctl.signal.aborted) loaded(file); })
      .catch((e: Error) => { if (e.name !== "AbortError") console.warn(file, e); });
    return () => ctl.abort();
  }, [file, build]);
  return cache.get(file);
}
