// Page body: content capped at 1680px; optional settings rail, sticky beside the content from the
// rail breakpoint (900px) and in a left Sheet below it. The rail content is rendered once, in one place.
// Below the breakpoint the Sheet's opener sits in the top bar (AppBar slot), so it never covers content.
import { SlidersHorizontal } from "lucide-react";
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
  const slot = useAppBarSlot();
  const opener = useRef<HTMLButtonElement>(null);
  const hasRail = rail !== undefined && rail !== null && rail !== false;
  return (
    <main className={hasRail ? "mx-auto grid max-w-[1680px] gap-4 px-4 py-4 rail:grid-cols-[22rem_minmax(0,1fr)]" : "mx-auto grid max-w-[1680px] gap-4 px-4 py-4"}>
      {banner && <div className="min-w-0 rail:col-span-2">{banner}</div>}
      {hasRail && (wide ? (
        <aside aria-label={railTitle} className="card min-w-0 self-start p-3 rail:sticky rail:top-[calc(var(--hdr,4rem)+1rem)] rail:max-h-[calc(100vh-var(--hdr,4rem)-2rem)] rail:overflow-y-auto">
          {rail}
        </aside>
      ) : (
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
      ))}
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </main>
  );
}
