import * as T from "@radix-ui/react-tooltip";
import { useRef, useState, type MouseEvent, type PointerEvent, type ReactElement, type ReactNode } from "react";

export const TooltipProvider = ({ children }: { children: ReactNode }) => (
  <T.Provider delayDuration={200} skipDelayDuration={300}>{children}</T.Provider>
);

export interface TooltipProps {
  content: ReactNode;
  children: ReactElement;
  side?: "top" | "right" | "bottom" | "left";
  /** info buttons: a tap (touch / pen / keyboard click) toggles the tip, a mouse click keeps it open.
   *  Radix tooltips otherwise only open on hover / focus, so touch users could never read them. */
  tapToggle?: boolean;
}

/** Radix tooltip (port of StarOrg Tooltip). Empty content renders the child alone. */
export function Tooltip({ content, children, side = "top", tapToggle }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const ptr = useRef<{ type: string; wasOpen: boolean } | null>(null);
  if (content === undefined || content === null || content === "") return <>{children}</>;
  const toggle = tapToggle
    ? {
        // runs before Radix's own handlers (composeEventHandlers); preventDefault stops Radix closing on click
        onPointerDown: (e: PointerEvent) => { ptr.current = { type: e.pointerType, wasOpen: open }; },
        onClick: (e: MouseEvent) => {
          e.preventDefault();
          const p = ptr.current; ptr.current = null;
          setOpen(p?.type === "mouse" ? true : !(p ? p.wasOpen : open));
        },
      }
    : {};
  return (
    <T.Root {...(tapToggle ? { open, onOpenChange: setOpen } : {})}>
      <T.Trigger asChild {...toggle}>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          side={side}
          sideOffset={6}
          collisionPadding={8}
          className="z-(--layer-popover) max-w-xs rounded-lg border border-accent/40 bg-card/95 px-3 py-1.5 text-xs font-medium text-fg shadow-2xl backdrop-blur-md"
        >
          {content}
          <T.Arrow className="fill-card" />
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
