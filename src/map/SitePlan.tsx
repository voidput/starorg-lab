// Plan of one surface site: its tiles as squares of their nominal size about their anchors, north up. The files
// give no outlines, so a square is the honest footprint. Hover a tile for what it is.
import { useMemo } from "react";
import { fmtDist } from "./geo.ts";
import { MINOR_TILES, siteExtent, tileColor, tileLabel, type Tile } from "./sites.ts";

export function SitePlan({ tiles, name }: { tiles: Tile[]; name: string }) {
  const ext = useMemo(() => Math.max(30, siteExtent(tiles)) * 1.08, [tiles]);
  // biggest first, so small tiles stay hoverable on top
  const order = useMemo(() => [...tiles].sort((a, b) => b.size - a.size), [tiles]);
  if (!tiles.length) return null;
  const pow = 10 ** Math.floor(Math.log10(ext * 0.6)), bar = [5, 2, 1].map((k) => k * pow).find((m) => m <= ext * 0.6) ?? pow;
  const sw = ext / 110;
  return (
    <svg role="img" aria-label={`Plan of ${name}: ${tiles.length} tiles, north up`} viewBox={`${-ext} ${-ext} ${ext * 2} ${ext * 2}`} className="block aspect-square w-full rounded-md border border-line bg-void">
      <g stroke="var(--color-fg)" strokeOpacity="0.12" strokeWidth={sw * 0.6}>
        <line x1={-ext} y1={0} x2={ext} y2={0} /><line x1={0} y1={-ext} x2={0} y2={ext} />
      </g>
      {order.map((t, i) => {
        const minor = MINOR_TILES.has(t.kind), c = `var(${minor ? "--color-muted" : tileColor(t.kind)})`, h = t.size / 2;
        return (
          <rect key={i} x={-h} y={-h} width={t.size} height={t.size} transform={`translate(${t.e} ${-t.n}) rotate(${-t.yaw})`}
            fill={c} fillOpacity={minor ? 0 : t.kind === "guildhall" ? 0.5 : 0.22} stroke={c} strokeOpacity={minor ? 0.5 : 0.95} strokeWidth={t.kind === "guildhall" ? sw * 2 : sw}>
            <title>{tileLabel(t.kind)} · {t.size} m</title>
          </rect>
        );
      })}
      <g fill="var(--color-fg)" fillOpacity="0.8" fontSize={ext / 11} fontFamily="Inter, system-ui, sans-serif">
        <text x={ext * 0.96} y={-ext * 0.88} textAnchor="end">N ↑</text>
        <line x1={-ext * 0.94} y1={ext * 0.92} x2={-ext * 0.94 + bar} y2={ext * 0.92} stroke="var(--color-fg)" strokeOpacity="0.8" strokeWidth={sw * 1.5} />
        <text x={-ext * 0.94} y={ext * 0.87}>{fmtDist(bar)}</text>
      </g>
    </svg>
  );
}
