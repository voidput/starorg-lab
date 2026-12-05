// Damage over time, as a React wrapper around the plain-SVG chart in ../ttkchart.ts: what is left of the target's
// shield, armour and hull. Used small on every build card (that build alone) and once under the builds to put up to
// three builds on one graph.
import { useEffect, useRef } from "react";
import { shieldMax, type GunOpts, type GunResult } from "../ttkmodel.ts";
import { drawDamageChart, type ChartSeries } from "../ttkchart.ts";
import type { Channel } from "../shared/channels.ts";
import { BUILD_HEX, chLabel, hullOf, NAMES, shipIn, type DataSets, type St } from "./state.ts";
import "./chart.css";

/** one build's run as a chart series (null when it has no trace or the target is not in its game version) */
export function seriesOf(DS: DataSets, chans: Channel[], st: Pick<St, "builds" | "ship" | "hull">, o: GunOpts, r: GunResult | null, i: number): ChartSeries | null {
  const b = st.builds[i], d = b && DS[b.ch], s = d && shipIn(d, st.ship);
  if (!r?.trace || !b || !d || !s) return null;
  return {
    name: `${b.stock} · ${chLabel(chans, b.ch)}`, label: NAMES[i], color: BUILD_HEX[i], trace: r.trace,
    max: { shield: shieldMax(s, o), armor: s.armor.hp, hull: hullOf(st as St, d, st.ship) },
  };
}

export function DamageChart({ series, wantHull, height, minWidth, id }: { series: ChartSeries[]; wantHull: boolean; height?: number; minWidth?: number; id?: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const draw = () => drawDamageChart(el, series, wantHull, { height, minWidth });
    draw();
    // the chart is drawn to the width it finds: redraw when its box is resized
    const ro = new ResizeObserver(() => draw());
    ro.observe(el);
    return () => ro.disconnect();
  }, [series, wantHull, height, minWidth]);
  return <div ref={host} id={id} className="dmg" />;
}
