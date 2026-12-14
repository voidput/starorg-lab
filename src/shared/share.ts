// Share-link codec: JSON as base64url (UTF-8 safe), as TTK's ?s= has always written it. Moved here from
// src/ttk/persist.ts so the kit (?k=) and the ship build (?b=) use the same one.

/** string -> base64url, no padding */
export const b64u = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** base64url JSON -> the parsed object, or null when missing, broken or not an object */
export function readShare<T extends object = Record<string, unknown>>(v: string | null): T | null {
  if (!v) return null;
  try {
    const bin = atob(v.replace(/-/g, "+").replace(/_/g, "/"));
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    return o && typeof o === "object" ? o as T : null;
  } catch { return null; }
}
