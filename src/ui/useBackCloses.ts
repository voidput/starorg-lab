// Keeps the address on the page's state, and makes the browser's Back close what is open over the page (a detail, a
// planet's surface) before it leaves. Opening adds one history entry; moving from one detail to the next does not, so
// one Back closes it however many were looked at. Closing with the page's own button goes back over that entry.
// Which entry to go to is worked out in backSteps.ts. Guide: docs/ui-kit.md.
import { useEffect, useRef, useState } from "react";
import { stepsOf, stepTo, withSteps } from "./backSteps.ts";

/** how deep the entry the page was loaded on had things open (a reload keeps it) */
export const loadedDepth = (): number => stepsOf(history.state).at(-1) ?? 0;

export function useBackCloses({ query, depth, onWalk, ready = true }: {
  /** the page's state as an address query, without "?" */
  query: string;
  /** how many things are open over the page: 0 = none */
  depth: number;
  /** Back or Forward was pressed: open what this address names, close the rest */
  onWalk: (search: string, depth: number) => void;
  /** false while the state cannot be told yet (data still loading): the address is left alone */
  ready?: boolean;
}) {
  const [walked, setWalked] = useState(0);
  /** going back because the page closed something: the page's state is right already, only the address is not */
  const closing = useRef(false);
  const walk = useRef(onWalk);
  walk.current = onWalk;

  useEffect(() => {
    const on = () => {
      if (closing.current) closing.current = false;
      else walk.current(location.search, stepsOf(history.state).at(-1) ?? 0);
      setWalked((n) => n + 1);
    };
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);

  const marked = useRef(false);
  useEffect(() => {
    if (!ready || closing.current) return;
    const url = `${location.pathname}${query ? `?${query}` : ""}${location.hash}`;
    const steps = stepsOf(history.state);
    const step = stepTo(steps, depth);
    // the first time only the entry is marked: a reload must not walk away from the entry it is on
    if (!marked.current || step.do === "replace") {
      marked.current = true;
      history.replaceState(withSteps(history.state, step.do === "replace" ? step.steps : [...steps.slice(0, -1), depth]), "", url);
      if (!depth) history.scrollRestoration = "auto";
    } else if (step.do === "push") {
      // the page has not moved when a detail closes: the browser must not scroll it back to where it was opened
      history.scrollRestoration = "manual";
      history.pushState(withSteps(history.state, step.steps), "", url);
    } else {
      closing.current = true;
      history.go(-step.by);
    }
  }, [query, depth, ready, walked]);
}
