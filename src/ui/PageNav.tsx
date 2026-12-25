// Page navigation of the top bar: one menu per section (NAV_SECTIONS in pages.ts) from sm, one "Menu" sheet on a phone.
// Menus are plain lists of links in a popover: a click, Enter or Space opens one, Escape closes it; with one open, the
// mouse moves on to the next by pointing at it.
import * as Popover from "@radix-ui/react-popover";
import { ChevronDown, House, Menu } from "lucide-react";
import { useRef, useState } from "react";
import { ICONS } from "../home/marks.tsx";
import { NAV_SECTIONS, type NavPage, type PageId } from "./pages.ts";
import { Sheet } from "./Sheet.tsx";
import { cn } from "./tokens.ts";

function PageLink({ p, page }: { p: NavPage; page: PageId }) {
  const Icon = p.icon ? ICONS[p.icon] : undefined, here = p.id === page;
  const external = p.label.endsWith("↗");
  return (
    <a href={p.href} aria-current={here ? "page" : undefined}
      className={cn("flex min-h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium whitespace-nowrap no-underline hover:bg-elevated hover:text-fg focus-visible:bg-elevated pointer-coarse:min-h-11",
        here ? "bg-primary/25 text-fg" : "text-fg/80")}>
      {Icon && <Icon aria-hidden className={cn("h-4 w-4 shrink-0", here ? "text-accent-300" : "text-muted")} />}
      {p.label.replace(/\s*↗$/, "")}
      {external && <><span aria-hidden className="ml-auto pl-3 text-muted">↗</span><span className="sr-only"> (separate site)</span></>}
    </a>
  );
}

/** the menus, from sm */
export function PageMenus({ page, className }: { page: PageId; className?: string }) {
  const [open, setOpen] = useState("");
  /** the menu open now, for the close handler of the one before it */
  const now = useRef("");
  now.current = open;
  return (
    <nav aria-label="Pages" className={cn("items-center", className)}>
      {NAV_SECTIONS.map((s) => {
        const here = s.pages.some((p) => p.id === page), on = open === s.label;
        return (
          // a menu that closes only clears itself: the next one may be open already
          <Popover.Root key={s.label} open={on} onOpenChange={(v) => setOpen((o) => (v ? s.label : o === s.label ? "" : o))}>
            <Popover.Trigger
              onPointerEnter={(e) => { if (e.pointerType === "mouse" && open && !on) setOpen(s.label); }}
              className={cn("inline-flex shrink-0 items-center gap-1 px-2 py-1.5 text-[13px] font-medium whitespace-nowrap hover:text-fg pointer-coarse:py-3 lg:px-2.5",
                here ? "text-fg shadow-[inset_0_-2px_0_var(--color-accent)]" : on ? "text-fg" : "text-muted")}>
              {s.label}
              {here && <span className="sr-only"> (this page is in here)</span>}
              <ChevronDown aria-hidden className={cn("h-3.5 w-3.5 opacity-70 transition-transform motion-reduce:transition-none", on && "rotate-180")} />
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content align="start" sideOffset={6} collisionPadding={8} aria-label={`${s.label} pages`}
                // Radix skips links when it picks the first focus, so do it here
                onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).querySelector("a")?.focus({ preventScroll: true }); }}
                // moving on to the next menu: focus going back to this button would close that one
                onCloseAutoFocus={(e) => { if (now.current) e.preventDefault(); }}
                className="z-(--layer-popover) max-h-[var(--radix-popover-content-available-height)] min-w-52 overflow-y-auto rounded-lg border border-line bg-card p-1.5 shadow-xl outline-none">
                <ul className="m-0 list-none p-0">{s.pages.map((p) => <li key={p.id}><PageLink p={p} page={page} /></li>)}</ul>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        );
      })}
    </nav>
  );
}

/** the phone's menu button and its sheet */
export function PageMenuButton({ page, className }: { page: PageId; className?: string }) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={opener} type="button" aria-label="Pages" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}
        className={cn("inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-elevated/70 text-fg pointer-coarse:h-11 pointer-coarse:w-11", className)}>
        <Menu aria-hidden className="h-5 w-5" />
      </button>
      <Sheet open={open} onOpenChange={setOpen} title="StarOrg Lab" returnFocus={opener}>
        <nav aria-label="Pages" className="flex flex-col gap-4">
          <a href="./" aria-current={page === "home" ? "page" : undefined} className="flex min-h-11 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium text-fg no-underline hover:bg-elevated"><House aria-hidden className="h-4 w-4 text-muted" />Lab home</a>
          {NAV_SECTIONS.map((s) => (
            <section key={s.label} aria-label={s.label}>
              <h3 className="m-0 mb-1 px-2.5 text-xs font-bold tracking-wider text-muted uppercase">{s.label}</h3>
              <ul className="m-0 grid list-none grid-cols-2 gap-x-1 p-0">{s.pages.map((p) => <li key={p.id} className="min-w-0"><PageLink p={p} page={page} /></li>)}</ul>
            </section>
          ))}
        </nav>
      </Sheet>
    </>
  );
}
