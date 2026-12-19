// Progress figures, pure (tests/listing.test.ts). The bar is Progress.tsx.

/** whole percent of n in total, 0 for an empty total, clamped to 0..100 */
export const pctOf = (n: number, total: number): number =>
  total > 0 && Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round((n / total) * 100))) : 0;

/** "3 of 9" */
export const ofText = (n: number, total: number): string => `${n.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}`;
