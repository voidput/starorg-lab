// Share-link codec: JSON as base64url (no padding). Same bytes as the TTK page's ?s= link (src/ttk/persist.ts
// keeps its own copy until the loadout workbench moves it here, see docs/plans/specs/fps-kit-lab.md, Reuse).

export const b64u = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** decoded object, or null when the text is missing, broken or not an object */
export function unb64u<T extends object = Record<string, unknown>>(v: string | null | undefined): T | null {
  if (!v) return null;
  try {
    const bin = atob(v.replace(/-/g, "+").replace(/_/g, "/"));
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    return o && typeof o === "object" && !Array.isArray(o) ? (o as T) : null;
  } catch { return null; }
}
