import { forwardRef, type InputHTMLAttributes, type ReactNode } from "react";
import { cn, field } from "./tokens.ts";

export interface TextInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  /** sm: 12px text (filter bars); md: 14px. Both 32px tall, 44px on touch. */
  size?: "sm" | "md";
  /** icon at the left (filter boxes: <Search />) */
  icon?: ReactNode;
}

/** Text / search input on the field recipe. */
export const TextInput = forwardRef<HTMLInputElement, TextInputProps>(({ size = "md", icon, className, type = "text", ...props }, ref) => (
  <span className={cn("relative inline-flex min-w-0 items-center", className)}>
    {icon && <span aria-hidden className="pointer-events-none absolute left-2 flex text-muted [&_svg]:h-3.5 [&_svg]:w-3.5">{icon}</span>}
    <input
      ref={ref}
      type={type}
      className={cn(field, "h-8 px-2.5 placeholder:text-muted/70 pointer-coarse:h-11", size === "sm" ? "text-xs" : "text-sm", icon && "pl-7")}
      {...props}
    />
  </span>
));
TextInput.displayName = "TextInput";
