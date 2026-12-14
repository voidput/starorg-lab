// The shared position control (src/shared/position) wired to the planner: Scout and Verify show it inline, the
// top bar behind a button. One position for the whole site, so a paste on the map shows up here too.
import { PositionButton, PositionPanel, type PositionProps } from "../../shared/position/PositionControl.tsx";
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
  };
}

export const PositionHere = ({ p, className }: { p: Planner; className?: string }) => <PositionPanel {...propsOf(p)} className={className} />;
export const PositionTop = ({ p }: { p: Planner }) => <PositionButton {...propsOf(p)} />;
