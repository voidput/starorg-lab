// The shared position control (src/shared/position) wired to the planner: Scout and Verify show it inline, the
// top bar behind a button. One position for the whole site, so a paste on the map shows up here too.
import { PositionButton, PositionPanel, type PositionProps } from "../../shared/position/PositionControl.tsx";
import { guessSystem } from "../../shared/position/locate.ts";
import type { Planner } from "../usePlanner";

function propsOf(p: Planner): PositionProps {
  const near = p.located?.nearest[0];
  return {
    sys: p.system?.name ?? p.state.system,
    systems: (Array.isArray(p.universe?.systems) ? p.universe.systems : []).map((s) => s.name),
    channel: p.state.channel,
    near: near ? { name: near.place.name, d: near.d } : undefined,
    farOut: p.located?.farOut,
    onShowSystem: p.pickSystem,
    guessSys: (pos) => guessSystem(pos, Object.fromEntries((Array.isArray(p.universe?.systems) ? p.universe.systems : []).map((s) =>
      [s.name, (Array.isArray(s.bodies) ? s.bodies : []).map((b) => ({ id: b.id, name: b.name, kind: "", pos: [b.pos[0], b.pos[1], b.pos[2]] as [number, number, number] }))]))),
  };
}

export const PositionHere = ({ p, className }: { p: Planner; className?: string }) => <PositionPanel {...propsOf(p)} className={className} />;
export const PositionTop = ({ p }: { p: Planner }) => <PositionButton {...propsOf(p)} />;
