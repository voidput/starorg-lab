// Colours of the cargo grids page: one per box size (the theme's chart colours, src/ui/theme.css), shared by the
// 3D view and the key under it. Hex, because three.js does not read CSS variables.
import type { Size } from "./model.ts";

export const SIZE_COLOR: Record<Size, string> = {
  1: "#8ecae6", // chart-7
  2: "#ffafcc", // chart-9
  4: "#c77dff", // chart-8
  8: "#06d6a0", // chart-4
  16: "#ffd166", // chart-2
  24: "#fb8500", // chart-6
  32: "#3cc8ff", // chart-1
};
/** the floor behind the grids: a step up from --color-void so the grid lines read */
export const BACKDROP = "#070d1f";
/** grid lines, bay plates and bay frames (--color-fg) */
export const FLOOR_LINE = "#f8fafc";
export const INK = {
  /** box edges and the size on a lid: dark on the light box colours */
  edge: "#020617",
  lid: "#0b1226",
  floorText: "#f8fafc",
};
