// Home page card marks: each page's lucide icon on a tile tinted with its chart colour (src/ui/pages.ts icon + tint),
// or the app's own logo for the installable apps. Decorative: the card title names the page.
import { ArrowLeftRight, BookOpenText, Bot, Boxes, Cpu, Crosshair, Flame, Gamepad2, Hammer, KeyRound, ListOrdered, LoaderPinwheel, Map as MapIcon, Pickaxe, Plane, Puzzle, Radar, Rocket, ScanEye, ScrollText, Store, Shield, SunMoon, Timer, Wrench, type LucideIcon } from "lucide-react";
import type { MarkIcon, Tint } from "../ui/pages.ts";
import { cn } from "../ui/tokens.ts";

export const ICONS: Record<MarkIcon, LucideIcon> = {
  ArrowLeftRight, Plane, Timer, Flame, Rocket, Wrench, ListOrdered, Shield, ScrollText, Store, Hammer, Radar, Map: MapIcon, ScanEye, Crosshair, Gamepad2, BookOpenText, Puzzle, Bot, Pickaxe, LoaderPinwheel, SunMoon, KeyRound, Boxes, Cpu,
};

// full class names so Tailwind sees them
const TINT: Record<Tint, string> = {
  1: "border-chart-1/40 bg-chart-1/15 text-chart-1",
  2: "border-chart-2/40 bg-chart-2/15 text-chart-2",
  3: "border-chart-3/40 bg-chart-3/15 text-chart-3",
  4: "border-chart-4/40 bg-chart-4/15 text-chart-4",
  5: "border-chart-5/50 bg-chart-5/20 text-chart-8",
  6: "border-chart-6/40 bg-chart-6/15 text-chart-6",
  7: "border-chart-7/40 bg-chart-7/15 text-chart-7",
  8: "border-chart-8/40 bg-chart-8/15 text-chart-8",
  9: "border-chart-9/40 bg-chart-9/15 text-chart-9",
  10: "border-chart-10/40 bg-chart-10/15 text-chart-10",
};

const SIZE = {
  sm: { box: "h-10 w-10 rounded-lg", icon: "h-5 w-5", img: 28 },
  md: { box: "h-11 w-11 rounded-lg", icon: "h-5 w-5", img: 32 },
  lg: { box: "h-14 w-14 rounded-xl", icon: "h-7 w-7", img: 44 },
} as const;

export function Mark({ icon, tint, logo, size = "sm", className }: { icon: MarkIcon; tint: Tint; logo?: string; size?: keyof typeof SIZE; className?: string }) {
  const s = SIZE[size];
  if (logo) {
    return (
      <span aria-hidden className={cn("grid shrink-0 place-items-center border border-line bg-void", s.box, className)}>
        <img src={logo} alt="" width={s.img} height={s.img} decoding="async" className="object-contain" style={{ width: s.img, height: s.img }} />
      </span>
    );
  }
  const Icon = ICONS[icon];
  return (
    <span aria-hidden className={cn("grid shrink-0 place-items-center border", s.box, TINT[tint], className)}>
      <Icon className={s.icon} />
    </span>
  );
}
