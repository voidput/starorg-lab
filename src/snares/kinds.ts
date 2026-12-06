// What kind of place a body is: its colour (map marks and list dots alike) and its name in lists.
import type { BodyKind } from "./lib/types";

/** Map palette, one colour per kind of place. The map draws with these; the dots beside names match. */
export const KIND_COLOR: Record<BodyKind, string> = {
  star: "#ffd27a",
  planet: "#7fb4ff",
  city: "#ffe08a",
  surface: "#c9a27a",
  moon: "#a9b6cc",
  lagrange: "#8f7bff",
  station: "#5fe0c0",
  jump: "#ff7ad9",
  asteroid: "#77828f",
  marker: "#8ea2b8",
  other: "#77828f",
};

export const KIND_LABEL: Record<BodyKind, string> = {
  star: "Star",
  planet: "Planet",
  city: "City",
  surface: "Surface",
  moon: "Moon",
  lagrange: "Lagrange",
  station: "Station",
  jump: "Jump point",
  asteroid: "Asteroid",
  marker: "Orbital marker",
  other: "Other",
};
