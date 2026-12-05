import * as S from "@radix-ui/react-switch";
import { useId, type ReactNode } from "react";
import { cn } from "./tokens.ts";

/** On/off switch (Radix, role="switch"), label to the left, 44px row. Styled from aria-checked, not data-state:
 *  a Tooltip trigger wrapped around it would overwrite data-state with its own open/closed. */
export function Switch({ label, checked, onCheckedChange, disabled }: { label: ReactNode; checked: boolean; onCheckedChange: (v: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className={cn("flex min-h-11 items-center justify-between gap-4", disabled && "opacity-40")}>
      <label htmlFor={id} className={cn("text-sm text-fg/90 select-none", disabled ? "cursor-default" : "cursor-pointer")}>{label}</label>
      <S.Root
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
        className="group relative h-6 w-11 shrink-0 cursor-pointer rounded-full border border-line bg-void transition-colors disabled:cursor-default aria-checked:border-accent aria-checked:bg-primary aria-checked:shadow-glow-md"
      >
        <S.Thumb className="block h-5 w-5 translate-x-0.5 rounded-full bg-fg shadow transition-transform group-aria-checked:translate-x-[1.3rem]" />
      </S.Root>
    </div>
  );
}
