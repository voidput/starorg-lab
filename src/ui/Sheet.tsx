// Side sheet on Radix Dialog (focus trap, Escape, body scroll lock). Same pattern as RSI+ ui/sheet
// and SC-ORG-BOT SlideOverDrawer.
import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { SectionHeading } from "./SectionHeading.tsx";
import { cn } from "./tokens.ts";

export interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  side?: "left" | "right";
  children: ReactNode;
  /** element that gets focus back when the sheet closes (its opener, when that is not a Dialog.Trigger) */
  returnFocus?: RefObject<HTMLElement | null>;
}

export function Sheet({ open, onOpenChange, title, side = "left", children, returnFocus }: SheetProps) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-(--layer-sheet) bg-void/80 backdrop-blur-[8px]" />
        <D.Content
          aria-describedby={undefined}
          onCloseAutoFocus={(e) => { const el = returnFocus?.current; if (el) { e.preventDefault(); el.focus(); } }}
          className={cn(
            "fixed top-0 z-(--layer-sheet) flex h-dvh w-[min(24rem,100vw)] flex-col bg-card shadow-xl outline-none",
            side === "left" ? "left-0 border-r border-line" : "right-0 border-l border-line",
          )}
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line-soft py-1 pr-1 pl-4">
            <D.Title asChild>
              <div><SectionHeading as="h2" className="mb-0">{title}</SectionHeading></div>
            </D.Title>
            <D.Close aria-label="Close" className="inline-flex h-11 w-11 items-center justify-center rounded-md text-muted hover:bg-elevated/60 hover:text-fg">
              <X aria-hidden className="h-4 w-4" />
            </D.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">{children}</div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
