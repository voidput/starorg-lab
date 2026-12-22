// Page body: content capped at 1680px; optional settings rail, sticky beside the content from the
// rail breakpoint (900px) and in a left Sheet below it. The rail content is rendered once, in one place.
// Below the breakpoint the Sheet's opener sits in the top bar (AppBar slot), so it never covers content.
import { PanelLeftClose, SlidersHorizontal } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useAppBarSlot } from "./appBarSlot.ts";
import { Button } from "./Button.tsx";
import { Sheet } from "./Sheet.tsx";
import { RAIL_QUERY, useMediaQuery } from "./useMediaQuery.ts";

export interface PageShellProps {
  /** settings rail content (aside aria-label="Settings" / Sheet) */
  rail?: ReactNode;
  /** Sheet title and opener label; default "Settings" */
  railTitle?: string;
  /** full-width notice above the columns (a failed game-version switch, …) */
  banner?: ReactNode;
  children: ReactNode;
}

export function PageShell({ rail, railTitle = "Settings", banner, children }: PageShellProps) {
  const wide = useMediaQuery(RAIL_QUERY);
  const [open, setOpen] = useState(false);
  // beside the content the rail can be put away to give the content the whole width
  const [shown, setShown] = useState(true);
  const slot = useAppBarSlot();
  const opener = useRef<HTMLButtonElement>(null);
  const hasRail = rail !== undefined && rail !== null && rail !== false;
  return (
    <main className={hasRail && (shown || !wide) ? "mx-auto grid max-w-[1680px] gap-4 px-4 py-4 rail:grid-cols-[22rem_minmax(0,1fr)]" : "mx-auto grid max-w-[1680px] gap-4 px-4 py-4"}>
      {banner && <div className="min-w-0 rail:col-span-2">{banner}</div>}
      {hasRail && wide && shown && (
        <aside aria-label={railTitle} className="card min-w-0 self-start p-3 rail:sticky rail:top-[calc(var(--hdr,4rem)+1rem)] rail:max-h-[calc(100vh-var(--hdr,4rem)-2rem)] rail:overflow-y-auto">
          <Button size="icon" variant="ghost" className="float-right -mt-1 -mr-1" aria-label={`Hide ${railTitle.toLowerCase()}`} title={`Hide ${railTitle.toLowerCase()} (more room for the page)`} onClick={() => setShown(false)}>
            <PanelLeftClose aria-hidden className="h-4 w-4" />
          </Button>
          {rail}
        </aside>
      )}
      {hasRail && wide && !shown && (() => {
        const btn = <Button variant="secondary" onClick={() => setShown(true)} icon={<SlidersHorizontal aria-hidden className="h-3.5 w-3.5" />} aria-expanded={false}>{railTitle}</Button>;
        return slot ? createPortal(btn, slot) : <div className="w-max">{btn}</div>;
      })()}
      {hasRail && !wide && (
        <>
          {(() => {
            const btn = (
              <Button ref={opener} variant="secondary" onClick={() => setOpen(true)} icon={<SlidersHorizontal aria-hidden className="h-3.5 w-3.5" />} aria-haspopup="dialog" aria-expanded={open}
                aria-label={railTitle} title={railTitle}>
                {/* icon only on a phone (the top bar row is short); the name stays in aria-label */}
                <span className="max-sm:sr-only">{railTitle}</span>
              </Button>
            );
            // no top bar on the page: the opener takes its own row
            return slot ? createPortal(btn, slot) : <div className="w-max">{btn}</div>;
          })()}
          <Sheet open={open} onOpenChange={setOpen} title={railTitle} returnFocus={opener}>{rail}</Sheet>
        </>
      )}
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </main>
  );
}
