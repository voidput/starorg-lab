// Detail panel shell: the selected thing's details beside the list at wide widths (an <aside> the page places in its
// own grid column, sticky under the app bar), a Sheet from the right below (Radix Dialog: focus trap, scroll lock).
// Both have a title and a Close button; Escape closes (the inline panel: unless a field, popover or dialog has the
// key). Focus goes into the panel when it opens and back to the opener (`returnFocus`, else whatever had focus when
// it opened) when it closes. Guide: docs/ui-kit.md.
import { X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { SectionHeading } from "./SectionHeading.tsx";
import { Sheet } from "./Sheet.tsx";
import { cn } from "./tokens.ts";
import { isTypingTarget } from "./useSearchKeys.ts";
import { useMediaQuery } from "./useMediaQuery.ts";

export interface DetailPanelProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** under the title (kind, maker …) */
  subtitle?: ReactNode;
  /** buttons beside Close (Owned toggle, Copy link …) */
  actions?: ReactNode;
  children: ReactNode;
  /** side panel from this width up, Sheet below (default "(min-width: 80rem)" = 1280px) */
  wideQuery?: string;
  /** where focus goes when it closes; default the element that had focus when it opened */
  returnFocus?: RefObject<HTMLElement | null>;
  /** move focus into the panel when it opens (default true; the Sheet always does) */
  focusOnOpen?: boolean;
  /** the inline panel's title wraps instead of being cut to one line (long names; the Sheet's title always wraps) */
  wrapTitle?: boolean;
  /** inline panel classes (width, sticky top …); default sticky, full height under the app bar */
  className?: string;
  id?: string;
}

/** is the side panel layout in effect (pages size their grid with it) */
export const useDetailWide = (query = "(min-width: 80rem)") => useMediaQuery(query);

export function DetailPanel({ open, onClose, title, subtitle, actions, children, wideQuery = "(min-width: 80rem)", returnFocus, focusOnOpen = true, wrapTitle = false, className, id }: DetailPanelProps) {
  const wide = useMediaQuery(wideQuery);
  const panel = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);

  // remember the opener when it opens; give focus back when it closes
  useLayoutEffect(() => {
    if (open && !wasOpen.current) {
      opener.current = returnFocus?.current ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
      if (wide && focusOnOpen) panel.current?.focus({ preventScroll: true });
    } else if (!open && wasOpen.current && wide) {
      const el = returnFocus?.current ?? opener.current;
      // only when focus was inside the panel (or lost to the body) — never steal it from elsewhere
      if (el && el.isConnected && (document.activeElement === document.body || !document.activeElement)) el.focus({ preventScroll: true });
    }
    wasOpen.current = open;
  }, [open, wide, focusOnOpen, returnFocus]);

  // inline panel: Escape closes unless a field, dialog or popover owns the key
  useEffect(() => {
    if (!open || !wide) return;
    const on = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (isTypingTarget(document.activeElement)) return;
      if (document.querySelector("[role=dialog][data-state=open], [data-radix-popper-content-wrapper]")) return;
      const back = panel.current?.contains(document.activeElement);
      onClose();
      if (back) {
        const el = returnFocus?.current ?? opener.current;
        if (el?.isConnected) el.focus({ preventScroll: true });
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [open, wide, onClose, returnFocus]);

  if (!wide) {
    return (
      <Sheet open={open} onOpenChange={(v) => { if (!v) onClose(); }} title={title} side="right" returnFocus={returnFocus ?? opener}>
        {(subtitle || actions) && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            {subtitle && <div className="min-w-0 text-xs text-muted">{subtitle}</div>}
            {actions && <div className="flex items-center gap-1">{actions}</div>}
          </div>
        )}
        {children}
      </Sheet>
    );
  }
  if (!open) return null;
  const close = () => {
    const el = returnFocus?.current ?? opener.current;
    onClose();
    if (el?.isConnected) el.focus({ preventScroll: true });
  };
  return (
    <aside ref={panel} id={id} tabIndex={-1} aria-label={title}
      className={cn("sticky top-[calc(var(--hdr,3.5rem)+0.75rem)] flex max-h-[calc(100dvh-var(--hdr,3.5rem)-1.5rem)] min-w-0 flex-col overflow-hidden rounded-lg border border-line bg-card outline-none", className)}>
      <div className="flex shrink-0 items-start justify-between gap-2 border-b border-line-soft py-1 pr-1 pl-4">
        <div className="min-w-0 py-1.5">
          <SectionHeading as="h2" className={wrapTitle ? "mb-0 [overflow-wrap:anywhere]" : "mb-0 truncate"}>{title}</SectionHeading>
          {subtitle && <div className="mt-0.5 min-w-0 text-xs text-muted">{subtitle}</div>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {actions}
          <button type="button" aria-label="Close" title="Close (Esc)" onClick={close}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted hover:bg-elevated/60 hover:text-fg pointer-coarse:h-11 pointer-coarse:w-11">
            <X aria-hidden className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">{children}</div>
    </aside>
  );
}
