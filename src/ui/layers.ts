// Stacking layers. Same values as the --layer-* variables in theme.css: in class names use
// z-(--layer-appbar) etc., in inline styles LAYER.appbar. No other z-index values on the pages.
export const LAYER = { hud: 3, appbar: 30, sheet: 200, popover: 9999 } as const;
export type Layer = keyof typeof LAYER;
