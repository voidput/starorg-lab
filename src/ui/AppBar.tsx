// Sticky top bar for every page: product name, page title (h1), page nav, game-version switch,
// summary (aria-live) and page actions; section nav as a second row from sm.
import { useRef, type ReactNode } from "react";
import logo from "../brand/starorg-logo.webp";
import { setAppBarSlot } from "./appBarSlot.ts";
import { NAV_PAGES, type PageId } from "./pages.ts";
import { SectionNav, type Sections } from "./SectionNav.tsx";
import { SegmentedControl } from "./SegmentedControl.tsx";
import { cn } from "./tokens.ts";
import { Tooltip } from "./Tooltip.tsx";
import { useHeaderHeight } from "./useHeaderHeight.ts";

export interface VersionOption {
  id: string;
  label: string;
  /** builds are on different game versions: a warning dot after the label */
  mixed?: boolean;
  disabled?: boolean;
  /** native hover title for this segment */
  title?: string;
}

export interface AppBarProps {
  page: PageId;
  title: string;
  version?: {
    options: VersionOption[];
    value: string;
    onChange(id: string): void;
    /** a click on the version that is already on (e.g. put builds on mixed versions back on it) */
    onReselect?(): void;
    /** tooltip on the switch (today's wording) */
    hint?: ReactNode;
    /** small mono text after the switch (game data build, "loading PTU…") */
    note?: ReactNode;
  };
  sections?: Sections;
  /** aria-live="polite" region; copy / save confirmations announce through it too */
  summary?: ReactNode;
  /** Buttons (ActionButton); AppBar adds none of its own. Reset all goes last. */
  actions?: ReactNode;
}

export function AppBar({ page, title, version, sections, summary, actions }: AppBarProps) {
  const ref = useRef<HTMLElement>(null);
  useHeaderHeight(ref);
  const vopts = version && Array.isArray(version.options) ? version.options : [];
  const sw = version && vopts.length > 1 && (
    <div className="flex min-w-0 items-center gap-2">
      <span className="hidden text-xs text-muted xl:inline" aria-hidden>Game version</span>
      <SegmentedControl
        aria-label="Game version"
        size="xs"
        value={version.value}
        onValueChange={(id) => version.onChange(id)}
        onReselect={version.onReselect}
        options={vopts.map((o) => ({
          value: o.id,
          disabled: o.disabled,
          title: o.title,
          label: <>{o.label}{o.mixed && <><span aria-hidden className="inline-block h-1.5 w-1.5 rounded-full bg-warning" /><span className="sr-only"> (builds on different game versions)</span></>}</>,
        }))}
      />
      {version.note && <span className="hidden font-mono text-xs tabular-nums text-muted sm:inline">{version.note}</span>}
    </div>
  );
  return (
    <header ref={ref} className="sticky top-0 z-(--layer-appbar) border-b border-line bg-void/90 backdrop-blur-md">
      <div className="mx-auto max-w-[1680px] px-4">
        <div className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1.5 py-2 sm:gap-x-5">
          {/* under sm the title shrinks (truncates) so the page actions stay on its row */}
          <div className="flex min-w-0 items-center gap-3 font-orbitron text-sm leading-tight font-bold uppercase max-sm:min-w-[5.5rem] max-sm:flex-1 max-sm:basis-0 sm:text-base">
            {/* under sm the page nav below carries the home link, so the row keeps room for the page title */}
            <a href="./" className="group flex shrink-0 items-center gap-2 self-center tracking-[0.14em] text-muted hover:text-accent-300 max-sm:hidden">
              <img src={logo} alt="" width={28} height={28} className="h-7 w-7 transition-[filter] group-hover:drop-shadow-[0_0_6px_var(--color-accent)]" />
              <span>StarOrg <span className="text-accent-400">Lab</span></span>
            </a>
            <h1 className="m-0 min-w-0 truncate border-line text-[length:inherit] tracking-[0.12em] text-fg sm:border-l sm:pl-3">{title}</h1>
          </div>
          <nav aria-label="Pages" className="no-scrollbar order-last -mx-2 flex w-[calc(100%+1rem)] overflow-x-auto sm:order-none sm:mx-0 sm:w-auto">
            {NAV_PAGES.map((p) => (
              <a key={p.id} href={p.href} aria-current={p.id === page ? "page" : undefined}
                className={cn("shrink-0 whitespace-nowrap px-2 py-1.5 text-[13px] font-medium hover:text-fg pointer-coarse:py-3",
                  p.id === page ? "text-fg shadow-[inset_0_-2px_0_var(--color-accent)]" : "text-muted")}>
                {p.label}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-x-4 gap-y-1 max-sm:contents">
            {/* page slot (PageShell's Settings opener below the rail breakpoint) */}
            <div ref={setAppBarSlot} className="contents" />
            {sw && (version?.hint ? <Tooltip content={version.hint}><div>{sw}</div></Tooltip> : sw)}
            <div aria-live="polite" className="min-w-0 font-mono text-[13px] tabular-nums max-sm:order-[9998] max-sm:basis-full max-sm:empty:hidden">{summary}</div>
            {actions && <div className="flex items-center gap-1">{actions}</div>}
          </div>
        </div>
        {sections && <SectionNav sections={sections} className="hidden sm:flex" />}
      </div>
    </header>
  );
}

export { ActionButton } from "./ActionButton.tsx";
