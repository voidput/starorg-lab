// Builds card: fire mode + accuracy, the build grid, add build, verdict tiles.
import { Plus } from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { DamageChart, seriesOf } from "./DamageChart.tsx";
import { k, secs } from "../shared/format.ts";
import type { Channel } from "../shared/channels.ts";
import { Button } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { FilterBar } from "../ui/FilterBar.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { SliderRow } from "../ui/Slider.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";
import { cn } from "../ui/tokens.ts";
import type { BuildAct } from "./actions.ts";
import { IntField, Ink, Tile, uniq } from "./bits.tsx";
import { BuildCard } from "./BuildCard.tsx";
import { rankTime, type Results } from "./calc.ts";
import { aiMult, BUILD_COLORS, chLabel, headsOf, hitsText, hullOf, MAXB, NAMES, type DataSets, type Fire, type St } from "./state.ts";

const FIRE_TIP = "Burst: the gun's listed fire rate, never stopping. Sustained: rate scaled down evenly to sustained DPS. Cycle: what the gun really does: a full-rate burst until the capacitor, heat or magazine stops it, then a pause to recover, and again.";
const FIRE_OPTS: { value: Fire; label: string; tip: string }[] = [
  { value: "burst", label: "Burst", tip: "Burst (listed DPS, never stops): the gun's listed fire rate, never stopping." },
  { value: "cycle", label: "Cycle", tip: "Cycle (burst, then recover): a full-rate burst until the capacitor, heat or magazine stops it, then a pause to recover, and again." },
  { value: "sustained", label: "Sustained", tip: "Sustained (even average): rate scaled down evenly to sustained DPS." },
];

const Col = ({ i, children }: { i: number; children: ReactNode }) => <span style={{ color: BUILD_COLORS[i] }}>{children}</span>;

function Verdict({ st, chans, results }: { st: St; chans: Channel[]; results: Results }) {
  const { wantHull, res } = results;
  const what = wantHull ? "kill" : "strip shield + armour";
  const ranked = res.map((r, i) => ({ i, t: rankTime(r, wantHull) })).filter((x) => x.t != null).sort((a, b) => a.t! - b.t!);
  const best = ranked[0];
  const tag = (i: number) => `${st.builds[i].stock} · ${chLabel(chans, st.builds[i].ch)}`;
  const out: ReactNode[] = [];
  if (st.builds.length > 1 && best) {
    out.push(<Tile key="f" title={`Fastest to ${what}`} big value={<Col i={best.i}>Build {NAMES[best.i]}</Col>} sub={`${tag(best.i)} · ${secs(best.t)}`} />);
    out.push(<Tile key="r" title="Ranking" big
      value={ranked.map((x, j) => <span key={x.i}>{j > 0 && <span className="text-muted"> › </span>}<Col i={x.i}>{NAMES[x.i]}</Col></span>)}
      sub={<>{ranked.map((x) => `${NAMES[x.i]} ${secs(x.t)}${x === best ? "" : ` (×${(x.t! / Math.max(1e-9, best.t!)).toFixed(2)})`} · ${headsOf(st.builds[x.i])} crew`).join(" · ")}
        {ranked.length < st.builds.length && <> · <Ink t="r">{st.builds.length - ranked.length} never</Ink></>}</>} />);
    // crew-seconds: time x people, so a small crew that is a little slower can still be the better use of players
    const eff = ranked.map((x) => ({ ...x, cs: x.t! * headsOf(st.builds[x.i]) })).sort((a, b) => a.cs - b.cs);
    if (new Set(st.builds.map(headsOf)).size > 1) out.push(<Tile key="h" title="Best per head" big value={<Col i={eff[0].i}>Build {NAMES[eff[0].i]}</Col>}
      sub={eff.map((x) => `${NAMES[x.i]} ${headsOf(st.builds[x.i])} crew × ${secs(x.t)} = ${k(x.cs)} crew-s`).join(" · ")} />);
  } else if (!best) out.push(<Tile key="n" title={`Time to ${what}`} big value="—" tone="muted" sub="no build gets there" />);
  if (!out.length) return null;
  return <div className="mt-3 grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(13rem,1fr))]">{out}</div>;
}

/** Compare builds: up to three of them on one graph (colour = shield / armour / hull, line pattern = build). */
const CMP_MAX = 3;
function CompareChart({ DS, chans, st, results }: { DS: DataSets; chans: Channel[]; st: St; results: Results }) {
  const n = st.builds.length;
  const [picked, setPicked] = useState<number[]>([0, 1, 2]);
  const sel = picked.filter((i) => i < n).slice(0, CMP_MAX);
  const series = useMemo(
    () => sel.map((i) => seriesOf(DS, chans, st, results.o, results.res[i], i)).filter((x): x is NonNullable<typeof x> => !!x),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [DS, chans, st.builds, st.ship, st.hull, results, sel.join(",")],
  );
  if (n < 2) return null;
  const toggle = (i: number) => setPicked((p) => {
    const cur = p.filter((x) => x < n);
    return cur.includes(i) ? cur.filter((x) => x !== i) : cur.length >= CMP_MAX ? [...cur.slice(1), i] : [...cur, i].sort((a, b) => a - b);
  });
  return (
    <div className="mt-4">
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="m-0 font-orbitron text-xs font-bold uppercase tracking-[0.12em] text-fg">Compare builds</h3>
        <span className="text-xs text-muted">up to {CMP_MAX} on one graph · each build has its own graph on its card</span>
        <span className="ml-auto inline-flex flex-wrap gap-1" role="group" aria-label="Builds on the graph">
          {st.builds.map((_, i) => (
            <Button key={i} size="xs" variant={sel.includes(i) ? "primary" : "ghost"} aria-pressed={sel.includes(i)} onClick={() => toggle(i)}
              aria-label={`Build ${NAMES[i]} on the graph`}>
              <span aria-hidden className="mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: BUILD_COLORS[i] }} />{NAMES[i]}
            </Button>
          ))}
        </span>
      </div>
      {series.length ? <DamageChart id="dmgChart" series={series} wantHull={results.wantHull} /> : <p className="m-0 text-xs text-muted">Pick a build to draw.</p>}
    </div>
  );
}

/** Accuracy of each gun in the builds. A gun left alone follows the slider. */
function GunAccuracy({ st, set }: { st: St; set: (p: Partial<St>) => void }) {
  const own = Object.keys(st.gunAcc);
  // a gun no build uses any more still counts in the tables, so it stays in the list
  const guns = uniq([...st.builds.flatMap((b) => b.rows.map((r) => r.gun)), ...own]).filter(Boolean).sort();
  const put = (n: string, v: number | null) => {
    const next = { ...st.gunAcc };
    if (v == null) delete next[n]; else next[n] = v;
    set({ gunAcc: next });
  };
  return (
    <details className="mb-3 rounded-md border border-line px-3 py-2 text-xs">
      <summary className="cursor-pointer text-muted">Accuracy per gun{own.length ? <span className="text-accent-300"> · {own.length} set</span> : null}</summary>
      <p className="my-2 text-muted">Guns you leave alone follow the slider.</p>
      <div className="grid gap-x-6 gap-y-1 [grid-template-columns:repeat(auto-fill,minmax(min(100%,18rem),1fr))]">
        {guns.map((n) => (
          <div key={n} className="flex items-center gap-2">
            <span className={cn("min-w-0 flex-1 truncate", n in st.gunAcc ? "text-fg" : "text-muted")} title={n}>{n}</span>
            <IntField aria-label={`${n} accuracy in percent`} value={st.gunAcc[n] ?? +st.acc} min={1} max={100} fallback={+st.acc} onChange={(v) => put(n, v)} className="w-16" />
            <span className="text-muted">%</span>
            <Button size="xs" variant="ghost" aria-label={`${n}: follow the slider`} disabled={!(n in st.gunAcc)} onClick={() => put(n, null)}>Reset</Button>
          </div>
        ))}
      </div>
    </details>
  );
}

export function BuildsSection({ DS, chans, st, results, set, act, addBuild }: {
  DS: DataSets; chans: Channel[]; st: St; results: Results;
  set: (p: Partial<St>) => void; act: (i: number, a: BuildAct) => void; addBuild: () => void;
}) {
  const acc = +st.acc;
  // each card counts with its own build's game version (the AI bonus is per version), as its result does;
  // one object per version, kept stable so a card only redraws when its inputs change
  const chKey = st.builds.map((b) => b.ch).join(",");
  const cardOpts = useMemo(() => {
    const by = new Map<string, Results["o"]>();
    return st.builds.map((b) => { if (!by.has(b.ch)) by.set(b.ch, { ...results.o, dmgMult: aiMult(st, b.ch) }); return by.get(b.ch)!; });
  }, [results.o, chKey, st.aiTarget]); // eslint-disable-line react-hooks/exhaustive-deps
  const grid = useRef<HTMLDivElement>(null);
  // a new build lands at the end of the grid: bring it into view, as the old page did
  const add = () => { addBuild(); requestAnimationFrame(() => grid.current?.lastElementChild?.scrollIntoView({ block: "nearest", behavior: "smooth" })); };
  return (
    <Card
      id="s-guns" title="Builds"
      description="Up to 8 · a build and its target share one game version · raw time on target, no dodging"
    >
      <FilterBar className="mb-3">
        <div className="flex items-center gap-2">
          <Tooltip content={FIRE_TIP}><span tabIndex={0} className="cursor-help text-xs text-muted underline decoration-dotted underline-offset-2">Fire</span></Tooltip>
          <SegmentedControl aria-label="Fire" value={st.fire} onValueChange={(v) => set({ fire: v })} options={FIRE_OPTS} />
        </div>
        <div className="w-full max-w-[22rem] min-w-[16rem] flex-1">
          <SliderRow label="Accuracy" help="Share of shots that hit. Spaces the hits out; damage per hit is unchanged, so deflection still applies per hit."
            value={acc} min={10} max={100} step={5} fmt={(v) => `${v}%`} onChange={(v) => set({ acc: String(v) })} base={100} onReset={() => set({ acc: "100" })} resetHint="every shot" />
        </div>
        <Tooltip content={st.builds.length >= MAXB ? `${MAXB} builds is the most` : "Add a build: the target's stock guns on the page's game version"}>
          <span className="ml-auto inline-flex">
            <Button icon={<Plus aria-hidden className="h-3.5 w-3.5" />} onClick={add} disabled={st.builds.length >= MAXB}>Add build</Button>
          </span>
        </Tooltip>
      </FilterBar>
      <GunAccuracy st={st} set={set} />
      <div ref={grid} className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,22rem),1fr))]">
        {st.builds.map((b, i) => {
          const d = DS[b.ch];
          return (
            <BuildCard key={i} DS={DS} chans={chans} b={b} i={i} count={st.builds.length} channel={st.channel} ship={st.ship}
              hull={hullOf(st, d, st.ship)} o={cardOpts[i] ?? results.o} wantHull={results.wantHull} hits={hitsText(st, b.rows.map((r) => r.gun))} r={results.res[i]} base={results.res[0]} act={act} />
          );
        })}
      </div>
      <Verdict st={st} chans={chans} results={results} />
      <CompareChart DS={DS} chans={chans} st={st} results={results} />
    </Card>
  );
}
