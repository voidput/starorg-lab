// "More filters": one button that opens the rarer filters. A popover at desktop widths (Radix Popover: focus moves
// in, Escape and an outside click close it, no scroll lock: it does not block the page); a Sheet below (Radix
// Dialog: focus trap, scroll lock, focus back on the button). The button shows how many of its filters are set;
// "Clear filters" at the foot clears them (`onClear`). Guide: docs/ui-kit.md.
import * as Popover from "@radix-ui/react-popover";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { forwardRef, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Button } from "./Button.tsx";
import { Sheet } from "./Sheet.tsx";
import { cn } from "./tokens.ts";
import { useMediaQuery } from "./useMediaQuery.ts";

export interface MoreFiltersProps {
  /** button text and panel title (default "More filters") */
  label?: string;
  /** filters set inside: the badge on the button (0 = none) */
  active?: number;
  /** clears the filters inside; the foot button shows when given, disabled while `active` is 0 */
  onClear?: () => void;
  /** clear button text (default "Clear filters") */
  clearLabel?: string;
  children: ReactNode;
  /** popover from this width up, Sheet below (default "(min-width: 48rem)") */
  desktopQuery?: string;
  /** controlled open state (optional) */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
}

const Trigger = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active: number }>(
  ({ label, active, className, ...props }, ref) => (
    <button ref={ref} type="button" {...props}
      aria-label={active > 0 ? `${label}, ${active} set` : label}
      className={cn(
        "inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition-colors pointer-coarse:min-h-11",
        active ? "border-accent bg-primary/30 text-fg" : "border-line bg-elevated/70 text-fg hover:border-accent/60 hover:bg-elevated",
        className,
      )}>
      <SlidersHorizontal aria-hidden className="h-3.5 w-3.5" />
      <span aria-hidden>{label}</span>
      {active > 0 && <span aria-hidden className="rounded-full bg-primary px-1.5 font-mono text-[10px] leading-4 text-on-accent">{active}</span>}
      <ChevronDown aria-hidden className="h-3 w-3 text-muted" />
    </button>
  ));
Trigger.displayName = "MoreFiltersTrigger";

export function MoreFilters({ label = "More filters", active = 0, onClear, clearLabel = "Clear filters", children, desktopQuery = "(min-width: 48rem)", open: openProp, onOpenChange, className }: MoreFiltersProps) {
  const wide = useMediaQuery(desktopQuery);
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (v: boolean) => { if (openProp === undefined) setOpenState(v); onOpenChange?.(v); };
  const btn = useRef<HTMLButtonElement>(null);
  const foot = onClear && (
    <div className="mt-3 flex items-center justify-end gap-2 border-t border-line-soft pt-2">
      <Button size="xs" variant="ghost" disabled={!active} onClick={onClear}>{clearLabel}</Button>
    </div>
  );

  if (wide) {
    return (
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <Trigger ref={btn} label={label} active={active} className={className} />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content align="start" sideOffset={6} collisionPadding={8} aria-label={label}
            className="z-(--layer-popover) max-h-[min(36rem,var(--radix-popover-content-available-height))] w-[min(30rem,calc(100vw-16px))] overflow-y-auto rounded-lg border border-accent/40 bg-elevated/95 p-3 shadow-2xl backdrop-blur-md">
            {children}
            {foot}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    );
  }
  return (
    <>
      <Trigger ref={btn} label={label} active={active} className={className} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} />
      <Sheet open={open} onOpenChange={setOpen} title={label} side="right" returnFocus={btn}>
        {children}
        {foot}
      </Sheet>
    </>
  );
}
