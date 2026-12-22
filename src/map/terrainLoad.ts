// Loads the baked relief (public/terrain): the index once, a body's PNG when its surface is opened. A body with
// a big map (Nyx I: 8 MB) is shown from its small copy; the full one is fetched only once the view closes in.
import { useEffect, useState } from "react";
import { decodeTerrain, parseTerrainIndex, type Terrain, type TerrainIndex, type TerrainMeta } from "./terrain.ts";

const BASE = `${import.meta.env.BASE_URL}terrain/`;
const cache = new Map<string, { t: Terrain; full: boolean }>();

/** the index of bodies that have relief (null while loading; empty when there is none to load) */
export function useTerrainIndex(): TerrainIndex | null {
  const [ix, setIx] = useState<TerrainIndex | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    fetch(`${BASE}index.json`, { signal: ctl.signal })
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((raw: unknown) => setIx(parseTerrainIndex(raw)))
      .catch((e: Error) => { if (e.name !== "AbortError") setIx({ bodies: {} }); });
    return () => ctl.abort();
  }, []);
  return ix;
}

async function load(m: TerrainMeta, build: string | undefined, radius: number, signal: AbortSignal): Promise<Terrain> {
  const r = await fetch(`${BASE}${m.file}?v=${encodeURIComponent(build ?? "")}`, { signal });
  if (!r.ok) throw new Error(`${m.file}: HTTP ${r.status}`);
  // the two colour channels are the two bytes of a number: no colour management, no premultiplying
  const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  if (bmp.width !== m.w || bmp.height !== m.h) throw new Error(`${m.file}: ${bmp.width}×${bmp.height}, index says ${m.w}×${m.h}`);
  const cv = document.createElement("canvas");
  cv.width = m.w; cv.height = m.h;
  const ctx = cv.getContext("2d", { willReadFrequently: true, colorSpace: "srgb" });
  if (!ctx) throw new Error("no 2d canvas");
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return decodeTerrain(ctx.getImageData(0, 0, m.w, m.h).data, m, radius);
}

/** relief of one body: undefined = none baked for it, null = loading (or failed, see `err`).
 * `full`: the view is close enough to want the full map; until then only the small copy is fetched. */
export function useTerrain(ix: TerrainIndex | null, id: string, radius: number, full = true): { terrain: Terrain | null | undefined; err: string; loadingFull: boolean } {
  const has = !!ix && !!id && !!ix.bodies[id];
  const [got, setGot] = useState<{ id: string; t: Terrain } | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  useEffect(() => {
    if (!has || !ix) return;
    const m = ix.bodies[id], hit = cache.get(id);
    setErr("");
    if (hit) setGot({ id, t: hit.t });
    const needFull = !!m.hi && full && !hit?.full;
    if (hit && !needFull) return;
    const ctl = new AbortController();
    const put = (t: Terrain, isFull: boolean) => { cache.set(id, { t, full: isFull }); if (!ctl.signal.aborted) setGot({ id, t }); };
    (async () => {
      if (!hit) put(await load(m, ix.build, radius, ctl.signal), !m.hi);
      if (!needFull || !m.hi) return;
      // the full map is a refinement: if it fails the small one stays
      setBusy(id);
      await load({ ...m, ...m.hi, hi: undefined }, ix.build, radius, ctl.signal).then((t) => put(t, true), () => undefined);
      if (!ctl.signal.aborted) setBusy("");
    })().catch((e: Error) => { if (e.name !== "AbortError") setErr(String(e.message || e)); });
    return () => { ctl.abort(); setBusy(""); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [has, id, radius, full]);
  return { terrain: !has ? undefined : got?.id === id ? got.t : null, err, loadingFull: busy === id };
}
