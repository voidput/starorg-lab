// One ship's page: who it is, links into the Lab's tools, then its figures in tabs.
import { lazy, Suspense, useMemo, useState, type ReactNode } from "react";
import { itemOf } from "../build/resolve.ts";
import { baysOf, countsText, duration, largestBox, onlySize, pack, padOf, planOf, scu } from "../cargo/model.ts";
import { Hardpoints } from "../loadout/Hardpoints.tsx";
import { k, pct } from "../shared/format.ts";
import { offersOf, useShops } from "../shared/shops.ts";
import { dmgTotal } from "../ttkmodel.ts";
import { Card, Note } from "../ui/Card.tsx";
import { Combobox } from "../ui/Combobox.tsx";
import { DataTable, type Column } from "../ui/DataTable.tsx";
import { ShopList } from "../ui/ShopList.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import type { SortState } from "../ui/DataTable.tsx";
import { TabList, TabPanel, type TabDef } from "../ui/Tabs.tsx";
import { Tag } from "../ui/Tag.tsx";
import { Button } from "../ui/Button.tsx";
import { PaintedHull, Stage, Swatch, Thumb, type Art } from "./Art.tsx";
import { factoryLook, hullOf, paintsOf, type Hull, type HullFile, type Paint } from "./art.ts";
import { Shape } from "./Shape.tsx";
import { Facts, figure, FigureRow, LINK, Model, ordinal, ShipLink } from "./bits.tsx";
import {
  family, MAX_ADD, METRICS, metric, peersOf, placeOf, rivals, standouts, toolLinks, valueOf,
  type Files, type Group, type Peers, type ShipRow, type ShipState, type Standout, type Tab,
} from "./model.ts";

/** three.js, loaded when the Cargo tab opens */
const Scene = lazy(() => import("../cargo/Scene.tsx").then((m) => ({ default: m.Scene })));

interface Props { r: ShipRow; rows: ShipRow[]; files: Files; art: Art; st: ShipState; set: (p: Partial<ShipState>) => void; onOpen: (id: string) => void }
const n0 = (v: number) => Math.round(v).toLocaleString("en-US");
const GROUPS: [Group, string][] = [["offence", "Firepower"], ["defence", "Defence"], ["flight", "Flight"], ["travel", "Hold and quantum"], ["signature", "Signature"], ["upkeep", "Upkeep"]];

const HEAD = ["crewed", "shield", "scm", "cargo"].map(metric);
const HEAD_LABEL: Record<string, string> = { crewed: "Crew DPS", shield: "Shield", scm: "SCM speed", cargo: "Cargo" };

export function Detail({ r, rows, files, art, st, set, onOpen }: Props) {
  const ch = st.channel;
  const peers = useMemo(() => peersOf(rows, r, st.peers), [rows, r, st.peers]);
  const hull = hullOf(art.hulls, r.id), looks = useMemo(() => paintsOf(art.paints, r.id), [art.paints, r.id]);
  const canPaint = !!hull && !!art.paints?.drawn.includes(hull.dir);
  const look = looks.find((p) => p.name === st.paint) ?? looks[0], shown = canPaint ? look ?? factoryLook(art.paints, r.id, hull.dir) : undefined;
  const wear = (p: Paint) => { set({ paint: p === looks[0] ? "" : p.name }); };
  const tabs: TabDef<Tab>[] = [
    { id: "overview", label: "Overview" }, { id: "combat", label: "Combat", disabled: !r.ttk }, { id: "loadout", label: "Loadout" },
    { id: "cargo", label: "Cargo", disabled: !r.cargo }, { id: "upkeep", label: "Upkeep", disabled: !r.repair && !r.rrr }, { id: "paints", label: "Paints", disabled: looks.length < 2 }, { id: "compare", label: "Compare" },
  ];
  const tab = tabs.find((t) => t.id === st.tab && !t.disabled)?.id ?? "overview";
  const among = st.peers === "size" && r.size !== null ? `size ${r.size} ships` : "all ships";
  return (
    <>
      <Card id="s-ship">
        <div className="grid min-w-0 gap-x-6 gap-y-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="flex min-w-0 flex-col gap-4">
            <div>
              <h2 className="m-0 text-balance font-orbitron text-2xl font-bold leading-tight text-fg sm:text-3xl xl:text-4xl">{r.name}</h2>
              <p className="m-0 mt-2 text-sm text-muted">{[r.maker, r.role, r.size !== null && `size ${r.size}`, r.crew && `crew ${r.crew}`, r.dim && `${r.dim.join("\u00a0×\u00a0")}\u00a0m`].filter(Boolean).join(" · ")}</p>
            </div>
            <dl className="m-0 grid grid-cols-2 gap-x-6 gap-y-3">
              {HEAD.map((m) => { const p = placeOf(m, r, peers); return (
                <div key={m.key} className="min-w-0 border-t border-line pt-2">
                  <dt className="text-xs text-muted">{HEAD_LABEL[m.key]}</dt>
                  <dd className="m-0 font-mono text-xl font-semibold tabular-nums leading-tight text-fg sm:text-2xl">{p ? figure(m, p.value) : "none"}</dd>
                  {p && <dd className="m-0 text-xs tabular-nums text-muted">{ordinal(p.place)} of {p.of} {among}</dd>}
                </div>); })}
            </dl>
            <nav aria-label={`${r.name} in the Lab's tools`} className="flex flex-wrap gap-1.5">
              {toolLinks(r, ch).map((l) => (
                <a key={l.id} href={l.href} title={l.hint} className="inline-flex min-h-8 items-center rounded-md border border-line bg-elevated/70 px-2.5 text-xs font-semibold text-fg no-underline transition-colors hover:border-accent/60 hover:bg-elevated pointer-coarse:min-h-11">{l.label}</a>
              ))}
            </nav>
            <Combobox aria-label="Open another ship" className="w-full lg:mt-auto" value={r.id} onValueChange={onOpen} options={rows.map((x) => ({ value: x.id, label: x.name }))} />
          </div>
          <div className="order-first h-72 min-w-0 sm:h-96 lg:order-none lg:h-auto lg:min-h-[26rem]"><Stage name={r.name} hull={hull} own={hull?.dir === r.id} paint={shown} swatch={!!look} /></div>
        </div>
        <TabList name="ship" label="Ship details" tabs={tabs} value={tab} onChange={(t) => set({ tab: t })} className="-mb-3 mt-4 flex gap-4 overflow-x-auto whitespace-nowrap border-t border-line-soft sm:-mb-4" />
      </Card>
      <TabPanel name="ship" id={tab} className="flex min-w-0 flex-col gap-4">
        {tab === "overview" && <Overview r={r} rows={rows} peers={peers} among={among} value={st.peers} onPeers={(p) => set({ peers: p })} />}
        {tab === "combat" && <Combat r={r} files={files} />}
        {tab === "loadout" && r.stats && <Loadout r={r} files={files} ch={ch} />}
        {tab === "cargo" && r.cargo && <Cargo r={r} files={files} ch={ch} />}
        {tab === "upkeep" && <Upkeep r={r} ch={ch} />}
        {tab === "paints" && look && <Paints looks={looks} look={look} hull={canPaint ? hull : undefined} name={r.name} channel={ch} onWear={wear} />}
        {tab === "compare" && <Compare r={r} rows={rows} hulls={art.hulls} st={st} set={set} onOpen={onOpen} />}
      </TabPanel>
    </>
  );
}

const Grid = ({ children }: { children: ReactNode }) => <div className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-3">{children}</div>;

function Paints({ looks, look, hull, name, channel, onWear }: { looks: Paint[]; look: Paint; hull: Hull | undefined; name: string; channel: string; onWear: (p: Paint) => void }) {
  return (
    <Card id="s-paints" title={`${looks.length - 1} paints`} description={hull ? "Pick one to see it on the ship above." : "Each paint's three colours. This ship is not drawn in them yet."}>
      <ul className="m-0 grid list-none gap-2 p-0 [grid-template-columns:repeat(auto-fill,minmax(min(100%,9.5rem),1fr))]">
        {looks.map((p, i) => (
          <li key={i} className="min-w-0">
            <button type="button" aria-pressed={p === look} onClick={() => onWear(p)} className="inset-panel block h-full w-full cursor-pointer text-left transition-colors hover:border-accent/60 aria-pressed:border-accent aria-pressed:bg-accent/10">
              {hull && <span className="ship-glow mb-2 flex h-20 items-center justify-center sm:h-24"><PaintedHull dir={hull.dir} paint={p} width={280} label="" className="max-h-full max-w-full object-contain" /></span>}
              <span className="block text-[13px] font-semibold leading-snug text-fg">{p.name}</span>
              <span className="mt-1.5 flex items-center gap-2 text-xs text-muted"><Swatch paint={p} />{p.patterned && "with a pattern"}</span>
            </button>
          </li>
        ))}
      </ul>
      <Note>Panels and colours are the game's own; the light is ours. “With a pattern” means the paint also adds a camouflage, stripes or decals, or moves its colours to other panels, which the picture does not show.{channel !== "live" && " Paints are read from the LIVE version."} Which paints fit <span className="text-fg/85">{name}</span> comes from the game files, not from the store: some can no longer be bought.</Note>
    </Card>
  );
}

/** shops that sell and rent the ship (UEX reports) */
function WhereToBuy({ r }: { r: ShipRow }) {
  const shops = useShops(), x = shops?.ships[r.id];
  if (!shops) return null;
  const buy = offersOf(shops, x?.buy), rent = offersOf(shops, x?.rent);
  return (
    <Card id="s-buy" title="Where to buy" description={`In-game prices players reported to UEX for LIVE, as of ${shops.fetched}. Not game data.`}>
      <div className="grid min-w-0 gap-x-8 gap-y-4 md:grid-cols-2">
        <div className="min-w-0"><h3 className="m-0 mb-1 text-sm font-semibold text-fg">Buy</h3>
          {buy.length ? <ShopList key={r.id} offers={buy} fetched={shops.fetched} label={`Shops selling the ${r.name}`} /> : <p className="m-0 text-sm text-muted">No shop is known to sell it.</p>}</div>
        <div className="min-w-0"><h3 className="m-0 mb-1 text-sm font-semibold text-fg">Rent</h3>
          {rent.length ? <ShopList key={r.id} offers={rent} fetched={shops.fetched} label={`Shops renting out the ${r.name}`} /> : <p className="m-0 text-sm text-muted">No shop is known to rent it out.</p>}</div>
      </div>
    </Card>
  );
}

function Overview({ r, rows, peers, among, value, onPeers }: { r: ShipRow; rows: ShipRow[]; peers: ShipRow[]; among: string; value: Peers; onPeers: (p: Peers) => void }) {
  const { best, worst } = useMemo(() => standouts(r, peers), [r, peers]);
  const say = (x: Standout) => <li key={x.m.key} className="grid grid-cols-[minmax(0,1fr)_auto_5.5rem] items-baseline gap-x-3 border-b border-line-soft py-1.5 text-sm last:border-b-0"><span className="text-fg">{x.m.label}</span> <span className="font-mono font-semibold tabular-nums text-fg">{figure(x.m, x.p.value)}</span> <span className="text-right font-mono text-xs tabular-nums text-muted">{ordinal(x.p.place)} of {x.p.of}</span></li>;
  return (
    <>
      <Card id="s-stand">
        <div className="grid min-w-0 items-center gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Shape r={r} rows={rows} peers={peers} among={among} />
          <div className="flex min-w-0 flex-col gap-5">
            <div><span className="mb-1 block text-xs font-semibold text-muted">Placed among</span>
              <SegmentedControl aria-label="Placed among" size="xs" value={value} onValueChange={(v) => onPeers(v as Peers)} options={[{ value: "size", label: r.size !== null ? `size ${r.size}` : "same size" }, { value: "all", label: "all ships" }]} /></div>
            <div className="min-w-0"><h3 className="m-0 mb-1 text-sm font-semibold text-nominal-ink">Strong points</h3>
              {best.length ? <ul className="m-0 list-none p-0">{best.map(say)}</ul> : <p className="m-0 text-sm text-muted">In no top quarter among {among}.</p>}</div>
            <div className="min-w-0"><h3 className="m-0 mb-1 text-sm font-semibold text-warning-ink">Weak points</h3>
              {worst.length ? <ul className="m-0 list-none p-0">{worst.map(say)}</ul> : <p className="m-0 text-sm text-muted">In no bottom quarter among {among}.</p>}</div>
          </div>
        </div>
      </Card>
      <WhereToBuy r={r} />
      <Grid>
        {GROUPS.map(([g, title]) => (
          <Card key={g} id={`s-${g}`} title={title}>
            <ul className="m-0 list-none p-0">{METRICS.filter((m) => m.group === g).map((m) => <FigureRow key={m.key} m={m} r={r} peers={peers} />)}</ul>
          </Card>
        ))}
      </Grid>
      <Note>Stock loadout. A full bar beats every other ship; for signature and upkeep, less is better. Ships without a figure are not counted, nor are special editions. <Model /> marks the Lab's own sums; the rest is game data.</Note>
    </>
  );
}

const CONTROL: Record<string, string> = { pilot: "Pilot", manned: "Turret gunner", remote: "Remote turret", ai: "Automatic", pdc: "Point defence" };
const DMG = ["physical", "energy", "distortion"] as const;
function Combat({ r, files }: { r: ShipRow; files: Files }) {
  const T = files.cd.T, s = r.ttk;
  const guns = useMemo(() => {
    const by = new Map<string, Map<string, number>>();
    for (const x of s?.stations ?? []) { const m = by.get(x.control) ?? new Map<string, number>(); for (const g of x.guns) m.set(g.id, (m.get(g.id) ?? 0) + g.count); by.set(x.control, m); }
    return Object.keys(CONTROL).filter((c) => by.has(c)).map((c) => ({ c, list: [...by.get(c)!].flatMap(([id, n]) => { const g = T?.guns.find((y) => y.id === id); return g ? [{ g, n }] : []; }) }));
  }, [s, T]);
  if (!s || !T) return null;
  const mis = s.missiles.flatMap((m) => { const x = T.missiles.find((y) => y.id === m.id); return x ? [{ x, n: m.count }] : []; });
  const dps = (label: string, v: number | null | undefined) => [label, v ? n0(v) : "none"] as [ReactNode, ReactNode];
  return (
    <Grid>
      <Card id="s-guns" title="Guns">
        {!guns.length && <p className="m-0 text-sm text-muted">No guns.</p>}
        {guns.map(({ c, list }) => (
          <section key={c} className="mb-3 last:mb-0"><h3 className="m-0 text-xs font-semibold text-accent-300">{CONTROL[c]}</h3>
            <Facts items={list.map(({ g, n }) => [<span key={g.id} className="text-fg">{n}× {g.name} <span className="text-muted">S{g.size}</span></span>, <>{n0((g.dps ?? 0) * n)} DPS{g.range ? <span className="text-muted"> · {k(g.range)} m</span> : null}</>])} /></section>
        ))}
        <Note>DPS here is each gun's listed rate, before the ship's weapon power limits it.</Note>
      </Card>
      <Card id="s-dps" title="Damage a second">
        <Facts items={[dps("Pilot, sustained", r.pilot?.sus), dps("Pilot, burst", r.pilot?.burst), dps("Full crew, sustained", r.crewed?.sus), dps("Full crew, burst", r.crewed?.burst), r.all?.guns !== r.crewed?.guns && dps("With automatic turrets", r.all?.sus)]} />
        <Note><Model /> Every gun hitting. Sustained counts capacitor, heat and magazines on this ship's weapon power, as on the Ranking page.</Note>
      </Card>
      <Card id="s-missiles" title="Missiles">
        {mis.length ? <Facts items={[...mis.map(({ x, n }): [ReactNode, ReactNode] => [<span key={x.id} className="text-fg">{n}× {x.name} <span className="text-muted">S{x.size}{x.signal ? ` · ${x.signal}` : ""}</span></span>, n0(dmgTotal(x.dmg) * n)]), ["All of them", n0(r.stats?.off.missileDmg ?? 0)]]} /> : <p className="m-0 text-sm text-muted">No missiles.</p>}
      </Card>
      <Card id="s-shield" title="Shield">
        <Facts items={[["Pool", n0(s.shield.hp)], ["Generators", s.shield.gens], ["Faces", s.shield.faces > 1 ? `${s.shield.faces}, ${n0(s.shield.hp / s.shield.faces)} each` : "one bubble"], ["Regen", `${n0(s.shield.regen)}/s`],
          ["Regen waits after a hit", `${s.shield.damagedDelay} s`], ["Regen waits once down", `${s.shield.downedDelay} s`]]} />
      </Card>
      <Card id="s-armour" title="Armour and hull">
        <Facts items={[["Armour pool", n0(s.armor.hp)], [r.ttk?.hullPart ? `Hull (${r.ttk.hullPart})` : "Hull", r.ship.hull.health ? n0(r.ship.hull.health) : "unknown"],
          s.hullMin && s.hullMin < (s.hull ?? Infinity) ? [`Weakest vital part (${s.hullMinPart ?? "?"})`, n0(s.hullMin)] : null,
          ...DMG.filter((t) => s.armor.deflection[t]).map((t): [ReactNode, ReactNode] => [`Bounces ${t} hits under`, s.armor.deflection[t]]),
          ...DMG.filter((t) => s.armor.mult[t] !== undefined).map((t): [ReactNode, ReactNode] => [`${t[0].toUpperCase()}${t.slice(1)} damage taken`, pct(s.armor.mult[t]!)])]} />
      </Card>
    </Grid>
  );
}

function Loadout({ r, files, ch }: { r: ShipRow; files: Files; ch: string }) {
  const s = r.stats!, qd = s.qd;
  return (
    <>
      <Grid>
        <Card id="s-power" title="Power and cooling">
          <Facts items={[["Power supply", `${k(s.pow.supply)} segments`], [<>Asked at full power <Model /></>, `${k(s.pow.total)} segments`], ["Weapon pips", s.off.pips ?? "none"], ["Coolant supply", k(s.cool.supply)]]} />
        </Card>
        <Card id="s-quantum" title="Quantum drive">
          {qd ? <Facts items={[["Drive", itemOf(files.cd.L, qd.drive)?.name ?? qd.drive], ["Speed", `${n0(qd.speed / 1000)} km/s`], ["Spool", `${qd.spool} s`], ["Cooldown", `${qd.cooldown} s`], ["Quantum tank", qd.tank ?? "unknown"]]} />
            : <p className="m-0 text-sm text-muted">No quantum drive.</p>}
        </Card>
        <Card id="s-workbench" title="Loadout workbench"><p className="m-0 text-sm text-fg/85">The full sums, trip times and signature item by item are in the <a className={LINK} href={toolLinks(r, ch).find((l) => l.id === "loadout")!.href}>Loadout workbench</a>.</p></Card>
      </Grid>
      <Hardpoints cd={files.cd} r={s.r} />
    </>
  );
}

function Cargo({ r, files, ch }: { r: ShipRow; files: Files; ch: string }) {
  const c = r.cargo!, full = useMemo(() => pack(c), [c]);
  const scene = useMemo(() => { const bays = baysOf(c); return [{ key: c.id, name: c.name, scu: c.scu, bays, plan: planOf(bays), boxes: full.boxes }]; }, [c, full]);
  const box = "h-[clamp(18rem,50vh,34rem)] w-full overflow-hidden rounded-lg border border-line-soft";
  const big = largestBox(c), only = onlySize(c), pad = padOf(c, files.cargo?.pads), links = toolLinks(r, ch);
  return (
    <>
    <Card id="s-hold3d" title="Full load in 3D" action={<a className={`${LINK} text-xs`} href={links.find((l) => l.id === "cargo")!.href}>Load it your way</a>}>
      <Suspense fallback={<div className={`${box} grid place-items-center text-sm text-muted`}>Loading the 3D view…</div>}>
        <Scene ships={scene} className={box} label={`3D view: ${r.name} with ${countsText(full.placed) || "no boxes"}`} />
      </Suspense>
      <Note>Drag to turn, right-drag or two fingers to move, wheel or pinch to zoom.</Note>
    </Card>
    <Grid>
      <Card id="s-hold" title="Hold">
        <Facts items={[["Cargo", `${scu(c.scu)} SCU`], ["Largest box", big ? `${big} SCU` : "none fits"], !!only && ["Takes only", `${only} SCU boxes`], [<>Full load <Model /></>, countsText(full.placed) || "none"],
          pad !== undefined && ["Smallest pad it fits", pad ? pad.n : "larger than any pad"]]} />
        <Note>Full load: largest boxes first, by the shape of the grids.</Note>
      </Card>
      <Card id="s-grids" title="Grids"><Facts items={c.grids.map((g) => [`${g.c > 1 ? `${g.c}× ` : ""}${g.n}`, `${g.d.join(" × ")} cells · ${scu(g.d[0] * g.d[1] * g.d[2] * g.c)} SCU`])} />
        <Note>One cell is 1.25 m, a 1 SCU box.</Note></Card>
      {Array.isArray(c.mods) && c.mods.length > 0 && <Card id="s-mods" title="Cargo modules"><Facts items={c.mods.map((m) => [`${m.n} (${m.p})`, `+${scu(m.scu)} SCU`])} /></Card>}
      <Card id="s-trade" title="Trade"><p className="m-0 text-sm text-fg/85"><a className={LINK} href={links.find((l) => l.id === "trade")!.href}>Best trade routes for {scu(c.scu)} SCU</a>, with what they cost to fill and what they pay.</p></Card>
    </Grid>
    </>
  );
}

function Upkeep({ r, ch }: { r: ShipRow; ch: string }) {
  const p = r.repair, x = r.rrr, links = toolLinks(r, ch), href = (id: string) => links.find((l) => l.id === id)?.href;
  return (
    <Grid>
      {p && <Card id="s-repair" title="Full hand repair">
        <Facts items={[["Hull, all parts", p.hullAll !== null ? n0(p.hullAll) : "unknown"], ["Components", n0(p.comps)], [<>Canisters <Model /></>, p.carry], [<>Cost <Model /></>, p.cost !== null ? `${n0(p.cost)} aUEC` : "no price"], [<>Time on the beam <Model /></>, duration(p.secs)]]} />
        <Note>From nothing to full, hull and components, armour left out. <a className={LINK} href={href("repair")}>Repair page</a></Note>
      </Card>}
      {x && <Card id="s-refill" title="Tanks and ammunition">
        <Facts items={[["Hydrogen fuel", `${scu(x.fuel)} SCU`], ["Quantum fuel", `${scu(x.qt)} SCU`], ["Decoys", x.decoys], ["Noise", x.noise], x.rounds > 0 && ["Ballistic rounds", n0(x.rounds)], ...x.missiles.map(([z, n]): [ReactNode, ReactNode] => [`Size ${z} missiles`, n])]} />
        <Note>What a carrier needs aboard to service it: <a className={LINK} href={href("rrr")}>RRR calculator</a></Note>
      </Card>}
    </Grid>
  );
}

const COLS = ["pilot", "crewed", "missiles", "shield", "armor", "hull", "scm", "nav", "pitch", "cargo", "qspeed"].map(metric);
const SHORT: Record<string, string> = { crewed: "Crew DPS", missiles: "Missiles", scm: "SCM", nav: "NAV", qspeed: "Quantum" };
type Line = { r: ShipRow; why: string };
function Compare({ r, rows, hulls, st, set, onOpen }: Omit<Props, "files" | "art"> & { hulls: HullFile | null }) {
  const [sort, setSort] = useState<SortState>({ key: "", dir: -1 });
  const list = useMemo(() => {
    const out: Line[] = [{ r, why: "this ship" }], has = new Set([r.id]);
    const put = (xs: ShipRow[], why: string) => { for (const x of xs) if (!has.has(x.id)) { has.add(x.id); out.push({ r: x, why }); } };
    put(st.add.flatMap((id) => rows.find((x) => x.id === id) ?? []), "added");
    put(family(rows, r).filter((x) => !x.special), "same line");
    put(rivals(rows, r), "same size and role");
    return out;
  }, [r, rows, st.add]);
  const cols: Column<Line>[] = [
    { key: "name", header: "Ship", sticky: true, sortValue: (x) => x.r.name, cell: (x) => <span className="inline-flex items-center gap-2"><Thumb hull={hullOf(hulls, x.r.id)} className="hidden h-8 w-12 sm:block" />{x.r.id === r.id ? <b className="font-semibold">{x.r.name}</b> : <ShipLink r={x.r} channel={st.channel} onOpen={onOpen} />}</span>, cellTitle: (x) => x.r.name },
    { key: "why", header: "Listed as", align: "left", cell: (x) => (x.why === "added" ? <Button size="xs" variant="ghost" aria-label={`Remove ${x.r.name}`} onClick={() => set({ add: st.add.filter((y) => y !== x.r.id) })}>added, remove</Button> : x.why), cellClass: () => "text-muted" },
    ...COLS.map((m): Column<Line> => ({
      key: m.key, header: SHORT[m.key] ?? m.label, help: `${m.help}${m.model ? " The Lab's own sum." : ""}`, firstDir: -1, sortValue: (x) => valueOf(m, x.r),
      cell: (x) => { const v = valueOf(m, x.r); return v === null ? "–" : figure(m, v); },
      cellClass: (x) => { const v = valueOf(m, x.r), mine = valueOf(m, r); return x.r.id === r.id || v === null || mine === null || Math.abs(v - mine) < 1e-9 ? undefined : (v - mine) * m.better > 0 ? "text-nominal-ink" : "text-warning-ink"; },
    })),
  ];
  const free = rows.filter((x) => !list.some((y) => y.r.id === x.id));
  return (
    <Card id="s-compare" title="Compare" description={`Other versions of this ship and the closest ones of its size and role. Green beats the ${r.name}, yellow is behind it.`}
      action={st.add.length < MAX_ADD ? <Combobox aria-label="Add a ship to compare" size="sm" className="w-56" value="" placeholder="Add a ship" onValueChange={(id) => id && set({ add: [...st.add, id] })} options={free.map((x) => ({ value: x.id, label: x.name }))} /> : <Tag>{MAX_ADD} ships added</Tag>}>
      <DataTable caption={`${r.name} and ships to compare it with`} columns={cols} rows={list} rowKey={(x) => x.r.id} presorted={!sort.key} sort={sort} onSortChange={setSort} rowState={(x) => (x.r.id === r.id ? "selected" : undefined)} />
    </Card>
  );
}
