// localStorage helpers. Every access is try/catch'd: private mode or blocked storage just means
// settings don't persist. Keys and saved shapes stay the pages' own (mcsim:ttk:v2, mcsim:fire:v1, mcsim:ordnance:v1).

/** parsed object under `key`, or {} when missing / broken / not an object */
export function loadJson<T extends object = Record<string, unknown>>(key: string): Partial<T> {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}

export function saveJson(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ }
}

export function removeJson(key: string) {
  try { localStorage.removeItem(key); } catch { /* storage blocked */ }
}

const timers = new Map<string, number>();
const pending = new Map<string, unknown>();
let flushHooked = false;
/** write after `ms` of quiet; a pending write is flushed when the page is hidden or unloaded */
export function saveJsonDebounced(key: string, value: unknown, ms = 150) {
  clearTimeout(timers.get(key));
  pending.set(key, value);
  timers.set(key, window.setTimeout(() => { pending.delete(key); timers.delete(key); saveJson(key, value); }, ms));
  if (!flushHooked) {
    flushHooked = true;
    const flush = () => { for (const [kk, v] of pending) { clearTimeout(timers.get(kk)); saveJson(kk, v); } pending.clear(); timers.clear(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });
  }
}

/** drop a pending debounced write (e.g. before a reset reloads the page) */
export function cancelSave(key: string) {
  clearTimeout(timers.get(key));
  timers.delete(key);
  pending.delete(key);
}
