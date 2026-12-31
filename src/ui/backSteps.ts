// The browser's Back closes an open detail before it leaves the page: the pure part (useBackCloses.ts is the hook).
// Each history entry of the page keeps the depths of the entries it was opened over, e.g. [0, 1, 2] = the list, a
// contract opened over it, a blueprint opened over that. Depth = how many things are open over the page.

const KEY = "labDepths";

/** the depths kept in a history entry's state; [] for an entry this page has not marked */
export function stepsOf(state: unknown): number[] {
  const v = state && typeof state === "object" ? (state as Record<string, unknown>)[KEY] : undefined;
  return Array.isArray(v) && v.length > 0 && v.every((x) => Number.isInteger(x) && x >= 0) ? v as number[] : [];
}

/** a history state that carries the depths, with whatever else was in it */
export const withSteps = (state: unknown, steps: number[]): Record<string, unknown> =>
  ({ ...(state && typeof state === "object" ? state : {}), [KEY]: steps });

export type Step =
  /** same entry, address and depths rewritten */
  | { do: "replace"; steps: number[] }
  /** something was opened: a new entry over this one */
  | { do: "push"; steps: number[] }
  /** something was closed: go back over the entries that had it open */
  | { do: "back"; by: number };

/** what the history has to do for the page to stand at `depth`, from the entry with `steps` */
export function stepTo(steps: number[], depth: number): Step {
  if (!steps.length) return { do: "replace", steps: [depth] };
  const top = steps[steps.length - 1];
  if (depth > top) return { do: "push", steps: [...steps, depth] };
  // only over entries that were at least this deep underneath: opened by a link, there is nothing to go back to
  let by = 0;
  while (steps.length - 2 - by >= 0 && steps[steps.length - 1 - by] > depth && steps[steps.length - 2 - by] >= depth) by++;
  return by ? { do: "back", by } : { do: "replace", steps: [...steps.slice(0, -1), depth] };
}
