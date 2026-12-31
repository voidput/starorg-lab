// Page body: content capped at 1680px; optional settings rail, sticky beside the content from the
// rail breakpoint (900px) and in a left Sheet below it. The rail content is rendered once, in one place.
// Below the breakpoint the Sheet's opener sits in the top bar (AppBar slot), so it never covers content.
import { SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useAppBarSlot } from "./appBarSlot.ts";
import { Button } from "./Button.tsx";
import { Card } from "./Card.tsx";
import { Sheet } from "./Sheet.tsx";
import { cn } from "./tokens.ts";
import { RAIL_QUERY, useMediaQuery } from "./useMediaQuery.ts";

export interface PageShellProps {
  /** settings rail content (aside aria-label="Settings" / Sheet) */
  rail?: ReactNode;
  /** Sheet title and opener label; default "Settings" */
  railTitle?: string;
  /** below the rail breakpoint: the rail stands in the page, above the content, instead of in the Sheet (the page has
   *  nothing to show until something is picked there) */
  railInPage?: boolean;
  /** a new value shuts the Sheet (a pick in it that finishes the job) */
  shutKey?: number;
  /** full-width notice above the columns (a failed game-version switch, …) */
  banner?: ReactNode;
  children: ReactNode;
}

export function PageShell({ rail, railTitle = "Settings", railInPage = false, shutKey = 0, banner, children }: PageShellProps) {
  const wide = useMediaQuery(RAIL_QUERY);
  const [open, setOpen] = useState(false);
  const slot = useAppBarSlot();
  const opener = useRef<HTMLButtonElement>(null);
  useEffect(() => { setOpen(false); }, [shutKey]);
  const hasRail = rail !== undefined && rail !== null && rail !== false;
  return (
    <main className={hasRail ? "mx-auto grid max-w-[1680px] gap-4 px-4 py-4 rail:grid-cols-[22rem_minmax(0,1fr)]" : "mx-auto grid max-w-[1680px] gap-4 px-4 py-4"}>
      {banner && <div className="min-w-0 rail:col-span-2">{banner}</div>}
      {hasRail && (wide ? (
        <aside aria-label={railTitle} className="card min-w-0 self-start p-3 rail:sticky rail:top-[calc(var(--hdr,4rem)+1rem)] rail:max-h-[calc(100vh-var(--hdr,4rem)-2rem)] rail:overflow-y-auto">
          {rail}
        </aside>
      ) : railInPage ? (
        <section aria-label={railTitle} className="card min-w-0 p-3">{rail}</section>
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

/** The page while its data loads: as tall as the window and, with `rail`, as wide in its columns as the loaded page, so
 *  nothing on screen moves when the data arrives (the footer waits below the window). */
export function PageLoading({ children, rail = false }: { children: ReactNode; rail?: boolean }) {
  const wide = useMediaQuery(RAIL_QUERY);
  return (
    <main className={cn(LOADING_MIN, "mx-auto grid max-w-[1680px] content-start gap-4 px-4 py-4", rail && "rail:grid-cols-[22rem_minmax(0,1fr)]")}>
      {rail && wide && <div aria-hidden className="card h-[60vh] min-w-0" />}
      <Card className="self-start"><p className="m-0 text-sm text-muted" role="status">{children}</p></Card>
    </main>
  );
}
/** a page body still loading fills the window under the top bar */
export const LOADING_MIN = "min-h-[calc(100dvh-var(--hdr,4rem))]";
