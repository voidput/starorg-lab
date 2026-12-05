// Select for short fixed lists (up to ~12 options). From 21st.dev jshguo "Select" (id 11884) on
// @radix-ui/react-select, re-tokened and wrapped in a one-call API. Long or searchable lists: Combobox.
import * as S from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { Fragment, useMemo, type ReactNode } from "react";
import { cn, field } from "./tokens.ts";

export interface SelectOption {
  value: string;
  label: ReactNode;
  /** shorter text for the closed trigger (the list shows `label`), for narrow pickers */
  short?: ReactNode;
  /** group heading; options keep the order given, grouped by first appearance */
  group?: string;
  disabled?: boolean;
}

export interface SelectProps {
  value: string;
  onValueChange: (v: string) => void;
  options: SelectOption[];
  "aria-label"?: string;
  "aria-labelledby"?: string;
  id?: string;
  /** sm: 32px trigger, 12px text (dense rows / filter bars); md: 32px trigger, 14px text */
  size?: "sm" | "md";
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/** Radix treats "" as "no value", so "" options get a sentinel inside the primitive */
const NONE = "__none__";
const enc = (v: string) => (v === "" ? NONE : v);
const dec = (v: string) => (v === NONE ? "" : v);

export function Select({ value, onValueChange, options, id, size = "md", placeholder, disabled, className, ...aria }: SelectProps) {
  const opts = Array.isArray(options) ? options : [];
  const groups = useMemo(() => {
    const m = new Map<string, SelectOption[]>();
    for (const o of opts) { const g = o.group ?? ""; if (!m.has(g)) m.set(g, []); m.get(g)!.push(o); }
    return [...m.entries()];
  }, [opts]);
  const short = opts.find((o) => o.value === value)?.short;

  return (
    <S.Root value={enc(value)} onValueChange={(v) => { const x = dec(v); if (x !== value) onValueChange(x); }} disabled={disabled}>
      <S.Trigger
        id={id}
        {...aria}
        className={cn(
          field,
          "flex h-8 w-full cursor-pointer items-center justify-between gap-2 whitespace-nowrap px-2.5 text-left pointer-coarse:h-11",
          "disabled:cursor-default disabled:opacity-35 data-[placeholder]:text-muted",
          size === "sm" ? "text-xs" : "text-sm",
          className,
        )}
      >
        <span className="min-w-0 truncate"><S.Value placeholder={placeholder}>{short}</S.Value></span>
        <S.Icon asChild>
          <ChevronDown aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted" />
        </S.Icon>
      </S.Trigger>
      <S.Portal>
        <S.Content
          position="popper"
          sideOffset={4}
          collisionPadding={8}
          className="relative z-(--layer-popover) max-h-[min(24rem,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-16px)] overflow-hidden rounded-lg border border-line bg-elevated text-fg shadow-xl"
        >
          <S.ScrollUpButton className="flex cursor-default items-center justify-center py-1 text-muted">
            <ChevronUp aria-hidden className="h-3.5 w-3.5" />
          </S.ScrollUpButton>
          <S.Viewport className="p-1">
            {groups.map(([g, items], gi) => (
              <Fragment key={g || "_"}>
                {gi > 0 && <S.Separator className="-mx-1 my-1 h-px bg-line" />}
                <S.Group>
                  {g && <S.Label className="px-2 pt-1.5 pb-1 text-xs text-muted">{g}</S.Label>}
                  {items.map((o) => (
                    <S.Item
                      key={o.value}
                      value={enc(o.value)}
                      disabled={o.disabled}
                      className={cn(
                        "relative flex min-h-8 w-full cursor-pointer select-none items-center rounded-md py-1 pr-8 pl-2 outline-none pointer-coarse:min-h-11",
                        "data-[highlighted]:bg-primary/35 data-[highlighted]:text-fg data-[disabled]:cursor-default data-[disabled]:opacity-35",
                        size === "sm" ? "text-xs" : "text-sm",
                      )}
                    >
                      <S.ItemText>{o.label}</S.ItemText>
                      <span className="absolute right-2 flex h-3.5 w-3.5 items-center justify-center">
                        <S.ItemIndicator><Check aria-hidden className="h-3.5 w-3.5 text-accent-300" /></S.ItemIndicator>
                      </span>
                    </S.Item>
                  ))}
                </S.Group>
              </Fragment>
            ))}
          </S.Viewport>
          <S.ScrollDownButton className="flex cursor-default items-center justify-center py-1 text-muted">
            <ChevronDown aria-hidden className="h-3.5 w-3.5" />
          </S.ScrollDownButton>
        </S.Content>
      </S.Portal>
    </S.Root>
  );
}
