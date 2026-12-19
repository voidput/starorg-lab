// Search box keys, page-agnostic: "/" anywhere on the page focuses the box (not while typing in another field, not
// while a dialog is open, not with Ctrl / Meta / Alt), Escape clears it (and blurs when already empty: `blurOnEmpty`),
// ArrowDown hands over to the list (`onDown`). <SearchBox> uses it; a page with its own input can too.
// Guide: docs/ui-kit.md.
import { useCallback, useEffect, type KeyboardEvent, type RefObject } from "react";

export interface SearchKeysOptions {
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (v: string) => void;
  /** ArrowDown in the box: move focus to the results (e.g. a list handle's focusIndex(0)) */
  onDown?: () => void;
  /** listen for "/" on the page (default true) */
  slash?: boolean;
  /** Escape in an empty box leaves it (default false) */
  blurOnEmpty?: boolean;
}

/** is the user typing in a field (the "/" key belongs to it) */
export const isTypingTarget = (el: Element | null): boolean =>
  !!el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable);

/** wires "/" on the page; returns the input's onKeyDown (Escape, ArrowDown) */
export function useSearchKeys({ inputRef, value, onChange, onDown, slash = true, blurOnEmpty = false }: SearchKeysOptions) {
  useEffect(() => {
    if (!slash) return;
    const on = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || isTypingTarget(document.activeElement)) return;
      // a dialog is open: its content owns the keys
      if (document.querySelector("[role=dialog][data-state=open], [role=alertdialog][data-state=open]")) return;
      e.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [slash, inputRef]);

  return useCallback((e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      if (value) { e.preventDefault(); e.stopPropagation(); onChange(""); }
      else if (blurOnEmpty) { e.preventDefault(); e.stopPropagation(); inputRef.current?.blur(); }
    } else if (e.key === "ArrowDown" && onDown && !e.altKey) { e.preventDefault(); onDown(); }
  }, [value, onChange, onDown, blurOnEmpty, inputRef]);
}
