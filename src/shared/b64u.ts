// base64url JSON for share links: TTK's ?s= and the build's ?b= (src/build/codec.ts). Moved out of src/ttk/persist.ts
// with the same encoding, so every ?s= link made so far decodes as before (now also refused: invalid UTF-8, arrays).

/** UTF-8 text -> base64url without padding */
export const b64u = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** base64url -> UTF-8 text; null when it is not base64 or not UTF-8 */
export function unb64u(v: string): string | null {
  try {
    const bin = atob(v.replace(/-/g, "+").replace(/_/g, "/"));
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch { return null; }
}

/** base64url JSON -> a plain object, or null (empty, garbage, not an object) */
export function readB64uJson(v: string | null | undefined): Record<string, unknown> | null {
  if (!v) return null;
  const s = unb64u(v);
  if (s == null) return null;
  try {
    const o = JSON.parse(s);
    return o && typeof o === "object" && !Array.isArray(o) ? o : null;
  } catch { return null; }
}
