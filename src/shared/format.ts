// Number formatting shared by the pages. Output is identical to each page's old helper; where two
// pages formatted differently, both are kept under different names so no displayed number changes.

/** TTK / Fire: 1.25M, 12.5k, 125k, 7.5, 12 (∞ for non-finite) */
export const k = (v: number) => (!isFinite(v) ? "∞" : Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(Math.abs(v) >= 1e5 ? 0 : 1)}k` : v.toFixed(v < 10 && v % 1 ? 1 : 0));
/** Ordnance: like k but no M step (1250k) */
export const kNoM = (v: number) =>
  !isFinite(v) ? "∞" : Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(Math.abs(v) >= 1e5 ? 0 : 1)}k` : v.toFixed(v < 10 && v % 1 ? 1 : 0);
/** 0.123 → "12%" (all pages) */
export const pct = (p: number) => `${Math.round(p * 100)}%`;
/** TTK times: 2 decimals under 10 s, 1 under 100 s, whole seconds above; null → — */
export const secs = (t: number | null) => (t == null ? "—" : t < 10 ? `${t.toFixed(2)} s` : t < 100 ? `${t.toFixed(1)} s` : `${Math.round(t)} s`);
/** Fire times: whole seconds, under 1 s → "0 s"; null / non-finite → — */
export const secsWhole = (t: number | null | undefined) => (t == null || !isFinite(t) ? "—" : t < 1 ? "0 s" : `${Math.round(t)} s`);
