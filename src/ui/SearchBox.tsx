// Page search box: "/" anywhere on the page focuses it, Escape clears it, ArrowDown hands over to the list (`onDown`)
// (keys in useSearchKeys.ts). A clear button while it holds text, a "/" hint while empty. Guide: docs/ui-kit.md.
import { Search, X } from "lucide-react";
import { forwardRef, useImperativeHandle, useRef } from "react";
import { cn } from "./tokens.ts";
import { useSearchKeys } from "./useSearchKeys.ts";

export interface SearchBoxProps {
  value: string;
  onChange: (v: string) => void;
  /** ArrowDown in the box: move focus to the results */
  onDown?: () => void;
  placeholder?: string;
  /** accessible name */
  label: string;
  /** listen for "/" on the page (default true) */
  slash?: boolean;
  /** Escape in an empty box leaves it (default false) */
  blurOnEmpty?: boolean;
  /** id of the list the box filters (aria-controls) */
  controls?: string;
  className?: string;
  id?: string;
}

export const SearchBox = forwardRef<HTMLInputElement, SearchBoxProps>(({ value, onChange, onDown, placeholder, label, slash = true, blurOnEmpty, controls, className, id }, ref) => {
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => input.current as HTMLInputElement);
  const onKeyDown = useSearchKeys({ inputRef: input, value, onChange, onDown, slash, blurOnEmpty });
  return (
    <div role="search" className={cn(
      "flex h-8 min-w-0 items-center gap-2 rounded-lg border border-line bg-card/60 px-2.5 transition-colors focus-within:border-accent focus-within:shadow-glow-sm hover:border-accent/50 pointer-coarse:h-11",
      className,
    )}>
      <Search aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted" />
      <input ref={input} id={id} type="search" value={value} placeholder={placeholder} aria-label={label} aria-keyshortcuts={slash ? "/" : undefined}
        aria-controls={controls} autoComplete="off" spellCheck={false}
        onChange={(e) => onChange(e.target.value)} onKeyDown={onKeyDown}
        className="h-full min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-muted/70 focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden" />
      {value ? (
        <button type="button" aria-label="Clear search" title="Clear search (Esc)" onClick={() => { onChange(""); input.current?.focus(); }}
          className="touch-target inline-flex shrink-0 rounded-sm text-muted hover:text-fg">
          <X aria-hidden className="h-3.5 w-3.5" />
        </button>
      ) : slash ? <kbd aria-hidden className="shrink-0 rounded border border-line bg-elevated px-1.5 font-mono text-[11px] text-muted max-sm:hidden">/</kbd> : null}
    </div>
  );
});
SearchBox.displayName = "SearchBox";
