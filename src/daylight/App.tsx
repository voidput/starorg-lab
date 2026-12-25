// Daylight page (daylight.html): pick a planet or moon, see which places are in light now, how long, and when it turns.
// Sun maths: ../map/sky.ts; rows: model.ts. Places: the map's own files.
import { ChevronDown, ChevronRight, Moon, Sun as SunIcon } from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import { CHECKED, rowOf, sortRows, ticks, type Row, type Spot } from "./model.ts";
import { indexMap, SYSTEMS, type Index, type Loc, type Vec3 } from "../map/data.ts";
import { surfaceSites } from "../map/scene.ts";
import { catOf, DEFAULT_SITE_CATS, siteBody, withSites } from "../map/sites.ts";
import { fmtClock, fmtHours, sunOver, type Sun } from "../map/sky.ts";
import { latLon } from "../map/geo.ts";
import { CODEX_NEEDS, type CodexPlace } from "../shared/codexLink.ts";
import { loadJson, saveJson } from "../shared/persist.ts";
import { turnAt } from "../shared/position/locate.ts";
import { useNow, usePosition } from "../shared/position/usePosition.ts";
import { clockTurn } from "../snares/lib/spin.ts";
import { Alert } from "../ui/Alert.tsx";
import { AppBar } from "../ui/AppBar.tsx";
import { Button } from "../ui/Button.tsx";
import { Card, Note } from "../ui/Card.tsx";
import { CodexLink } from "../ui/CodexLink.tsx";
import { PageShell } from "../ui/PageShell.tsx";
import { SearchBox } from "../ui/SearchBox.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { cn } from "../ui/tokens.ts";
import { TooltipProvider } from "../ui/Tooltip.tsx";

const SKEY = "lab:daylight:v1";
const PAGE = 60;
const KIND: Partial<Record<Loc["k"], string>> = { lz: "Landing zone", outpost: "Outpost", poi: "Point of interest" };
const TABS = { regions: "Regions", halls: "Guild halls", towns: "Landing zones", outposts: "Outposts", caves: "Caves", all: "All" } as const;
type Tab = keyof typeof TABS;
interface SiteSpot extends Spot { loc: Vec3; l?: Loc; reg?: number }

const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const CATS = new Set(DEFAULT_SITE_CATS);

/** ground places of a body by tab; markers with no name worth reading (probes, campsites) are left out */
function spotsOf(ix: Index, body: Loc): Record<Tab, SiteSpot[]> {
  const R = body.body?.radius ?? body.r;
  const all = surfaceSites(ix, body.id).filter((s) => !s.orbit && (!s.l.site || CATS.has(s.l.site.c)))
    .map((s): SiteSpot => ({ id: s.l.id, loc: s.l.loc!, name: s.l.n, lat: s.ll.lat, lon: s.ll.lon, kind: s.l.site ? catOf(s.l.site.c).one : KIND[s.l.k], l: s.l, reg: s.l.site?.reg }));
  const regions = (siteBody(ix, body.id)?.regions ?? []).map((r, i): SiteSpot => { const ll = latLon(r.loc, R); return { id: `r${i}`, loc: r.loc, name: r.n, lat: ll.lat, lon: ll.lon, kind: r.b, reg: i }; });
  const cave = (s: SiteSpot) => s.l?.site?.c === "cave";
  return { regions, halls: all.filter((s) => s.l?.site?.gh), towns: all.filter((s) => s.l?.k === "lz"), outposts: all.filter((s) => s.l?.k === "outpost"), caves: all.filter(cave), all };
}

function Bar({ row, marks }: { row: Row; marks: { at: number; t: number }[] }) {
  return (
    <div aria-hidden className="relative h-4 border-b border-line">
      {marks.map((m) => <i key={m.t} className="absolute inset-y-0 w-px bg-line" style={{ left: `${m.at * 100}%` }} />)}
      {row.lit.map(([a, b]) => <i key={a} className="absolute top-0.5 bottom-0 rounded-sm bg-warning/75" style={{ left: `${a * 100}%`, width: `${Math.max(0, b - a) * 100}%` }} />)}
      <i className="absolute -inset-y-0.5 left-0 w-0.5 bg-fg" />
    </div>
  );
}

function Line({ row, now, marks, href, codex, children, sub }: { codex: CodexPlace; row: Row; now: number; marks: { at: number; t: number }[]; href?: string; children?: React.ReactNode; sub?: boolean }) {
  const Icon = row.light ? SunIcon : Moon;
  return (
    <li className={cn("grid items-center gap-x-6 gap-y-1 border-b border-line-soft py-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]")}>
      <div className={cn("flex min-w-0 items-start gap-2.5", sub && "pl-7")}>
        <Icon aria-hidden className={cn("mt-0.5 h-5 w-5 shrink-0", row.light ? "text-warning" : "text-muted")} />
        <div className="min-w-0 flex-1">
          <p className={cn("m-0 truncate font-semibold", sub ? "text-sm" : "text-base")}>{href ? <a href={href} className="hover:text-accent-300 hover:underline" title="Show on the map">{row.name}</a> : row.name}</p>
          <div className="flex flex-wrap items-center gap-x-3 text-xs text-muted">{row.kind && <span className="first-letter:uppercase">{row.kind}</span>}<span>local <b className="font-mono font-medium text-fg tabular-nums">{fmtClock(row.hour)}</b></span>{children}</div>
        </div>
        <CodexLink compact {...codex} />
      </div>
      <div className="min-w-0">
        <p className="m-0 flex items-baseline justify-between gap-3 text-sm">
          {row.left === undefined ? <span>{row.light ? "Always light" : "Always dark"}</span> : <>
            <span>{row.light ? "Light, " : "Dark, light in "}<b className="font-semibold tabular-nums">{fmtHours(row.left)}</b>{row.light && " left"}</span>
            <span className="text-xs text-muted">{row.light ? "sunset" : "sunrise"} {clock(now + row.left * 3_600_000)}</span></>}
        </p>
        <Bar row={row} marks={marks} />
      </div>
    </li>
  );
}

interface Saved { body: string; tab: Tab }
function initial(): Saved {
  const q = new URLSearchParams(location.search), sv = loadJson<Saved>(SKEY), tab = q.get("tab") ?? sv.tab;
  return { body: q.get("body") ?? (typeof sv.body === "string" ? sv.body : "Nyx1"), tab: tab && tab in TABS ? (tab as Tab) : "all" };
}

export function App() {
  const now = useNow(true, 10_000);
  const { turns } = usePosition();
  const [base, setBase] = useState<Index | null>(null);
  const [sites, setSites] = useState<unknown>(null);
  const [err, setErr] = useState("");
  const [siteErr, setSiteErr] = useState(false);
  const [st, setSt] = useState(initial);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(-1);
  const [max, setMax] = useState(PAGE);
  useEffect(() => {
    const ctl = new AbortController();
    const get = (f: string) => fetch(`${import.meta.env.BASE_URL}${f}`, { signal: ctl.signal }).then((r) => { if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`); return r.json() as Promise<unknown>; });
    get("map.json").then((j) => setBase(indexMap(j))).catch((e: Error) => { if (e.name !== "AbortError") setErr(String(e.message || e)); });
    get("map-sites.json").then(setSites).catch((e: Error) => { if (e.name !== "AbortError") { console.warn(e); setSiteErr(true); } });
    return () => ctl.abort();
  }, []);
  const ix = useMemo(() => (base && sites ? withSites(base, sites) : base), [base, sites]);

  /** planets with their moons, in orbit order */
  const bodies = useMemo(() => {
    if (!ix) return [];
    const num = (a: Loc, b: Loc) => a.id.localeCompare(b.id, "en", { numeric: true });
    return SYSTEMS.map((sys) => ({ sys, list: (ix.bySystem.get(sys) ?? []).filter((l) => (l.k === "planet" || l.k === "moon") && ix.world.has(l.id)).sort(num) }));
  }, [ix]);
  /** the sun over a body now; undefined when its turn is not known */
  const sunFor = useMemo(() => {
    const memo = new Map<string, Sun | undefined>();
    return (b: Loc): Sun | undefined => {
      if (memo.has(b.id)) return memo.get(b.id);
      const pos = ix?.world.get(b.id), star = ix?.bySystem.get(b.s)?.find((l) => l.k === "star"), at = star && ix?.world.get(star.id), rot = b.body?.rot;
      const turn = rot ? turnAt(turns, { id: b.id, name: b.n, kind: b.k, spin: rot }, now) ?? clockTurn({ id: b.id, spin: rot }, now) : undefined;
      const sun = pos && at && turn !== undefined ? sunOver(pos, at, turn) : undefined;
      memo.set(b.id, sun);
      return sun;
    };
  }, [ix, turns, now]);
  const turning = (b: Loc) => !!b.body?.rot && !!sunFor(b);

  const picked = ix?.byId.get(st.body), body = picked && turning(picked) ? picked : ix?.byId.get("Nyx1");
  const spots = useMemo(() => (ix && body ? spotsOf(ix, body) : undefined), [ix, body]);
  const tabs = (Object.keys(TABS) as Tab[]).filter((t) => !!spots?.[t].length);
  const tab = tabs.includes(st.tab) ? st.tab : tabs[0];
  const bodyId = body?.id ?? "";
  useEffect(() => { setOpen(-1); setMax(PAGE); }, [bodyId, tab, q]);
  useEffect(() => {
    if (!bodyId || !tab || !sites) return;
    saveJson(SKEY, { body: bodyId, tab });
    history.replaceState(null, "", `${location.pathname}?body=${bodyId}&tab=${tab}${location.hash}`);
  }, [bodyId, tab, sites]);

  // search: every named ground place of every body that turns
  const everything = useMemo(() => {
    if (!ix) return [];
    return bodies.flatMap(({ list }) => list.filter((b) => b.body?.rot).flatMap((b) => { const s = spotsOf(ix, b); return [...s.regions, ...s.all].filter((x) => !x.l?.site?.g).map((x) => ({ b, x })); }));
  }, [ix, bodies]);
  const find = q.trim().toLowerCase();
  const hits = useMemo(() => (find ? everything.filter(({ x }) => x.name.toLowerCase().includes(find)) : []), [everything, find]);

  const link = (b: Loc, s: SiteSpot) => `./map.html?sys=${b.s}&surf=${b.id}${s.l ? `&sel=${encodeURIComponent(s.id)}` : ""}&day=1`;
  const codexOf = (b: Loc, s: SiteSpot): CodexPlace => ({ body: b.id, loc: s.loc, name: s.name, ch: ix?.D.channel, sel: s.l?.id });
  const sun = body && sunFor(body), rot = body?.body?.rot ?? 0;
  const rows = sun && spots && tab ? spots[tab].map((s) => ({ ...s, ...rowOf(s, sun, rot) })) : [];
  const { light, dark } = sortRows(rows), marks = rot ? ticks(now, rot) : [];
  const own = !!body && !!turns[body.id];
  const list = (part: Row[], room: number) => part.slice(0, Math.max(0, room)).map((r) => {
    const s = r as Row & SiteSpot, inside = tab === "regions" && spots ? spots.all.filter((x) => x.reg === s.reg) : [];
    const isOpen = inside.length > 0 && open === s.reg;
    return (
      <Fragment key={r.id}>
      <Line row={r} now={now} marks={marks} href={link(body!, s)} codex={codexOf(body!, s)}>
        {inside.length > 0 && <button type="button" aria-expanded={open === s.reg} onClick={() => setOpen(open === s.reg ? -1 : s.reg!)} className="inline-flex items-center gap-0.5 rounded text-accent-300 hover:underline focus-visible:outline-2 focus-visible:outline-accent-400">{inside.length} places{open === s.reg ? <ChevronDown aria-hidden className="h-3 w-3" /> : <ChevronRight aria-hidden className="h-3 w-3" />}</button>}
      </Line>
      {isOpen && sun && (
        <li className="border-b border-line-soft">
          <ul aria-label={`Places in ${r.name}`} tabIndex={0} className="m-0 max-h-[28rem] list-none overflow-y-auto p-0">{(({ light: a, dark: b }) => [...a, ...b])(sortRows(inside.map((x) => ({ ...x, ...rowOf(x, sun, rot) })))).map((x) => <Line key={x.id} row={x} now={now} marks={marks} href={link(body!, x)} codex={codexOf(body!, x)} sub />)}</ul>
        </li>
      )}
      </Fragment>
    );
  });
  const group = (name: string, what: string, part: Row[], room: number) => part.length > 0 && (
    <section aria-label={name}>
      <h3 className="mt-4 mb-0 border-b border-line pb-1 text-xs font-bold tracking-wider uppercase">{name} <span className="font-normal tracking-normal text-muted normal-case">{part.length}, {what}</span></h3>
      <ul className="m-0 list-none p-0">{list(part, room)}</ul>
    </section>
  );
  const still = bodies.flatMap(({ list: l }) => l).filter((b) => !turning(b));

  return (
    <TooltipProvider>
      <AppBar page="daylight" title="Daylight" summary={body && <span>{body.n}</span>} />
      <PageShell banner={err ? <Alert tone="critical" title="Couldn't load the places">{err}</Alert> : siteErr ? <Alert tone="warning" title="Surface sites not loaded">Only places from the star map are listed.</Alert> : undefined}>
        <Card id="pick">
          <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
            <div className="flex min-w-0 flex-1 basis-96 flex-col gap-1">
              {bodies.map(({ sys, list: l }) => (
                <div key={sys} role="group" aria-label={sys} className="flex flex-wrap items-baseline gap-x-1">
                  <span className="w-20 shrink-0 text-xs font-bold tracking-wider text-muted uppercase">{sys}</span>
                  <div className="flex min-w-0 flex-1 flex-wrap gap-x-1">{l.filter(turning).map((b) => <Button key={b.id} size="sm" variant="ghost" active={b.id === bodyId && !find} aria-pressed={b.id === bodyId} onClick={() => { setQ(""); setSt({ ...st, body: b.id }); }} className={b.k === "planet" ? "font-bold text-fg" : undefined}>{b.n}</Button>)}</div>
                </div>
              ))}
            </div>
            <SearchBox value={q} onChange={setQ} label="Find a place on any planet or moon" placeholder="A place or town, anywhere" className="w-72 max-w-full" />
          </div>
          {still.length > 0 && <Note>No day and night here: {still.map((b) => b.n).join(", ")}. The game files give no turn for {still.length > 1 ? "them" : "it"}. Levski sits inside an asteroid.</Note>}
        </Card>

        {find ? (
          <Card id="found" title={`${hits.length} ${hits.length === 1 ? "place" : "places"} found`}>
            <ul className="m-0 list-none p-0">
              {hits.slice(0, max).map(({ b, x }) => { const s = sunFor(b); return s && <Line key={b.id + x.id} row={{ ...rowOf(x, s, b.body!.rot!), kind: `${b.n}${x.kind ? ` · ${x.kind}` : ""}` }} now={now} marks={ticks(now, b.body!.rot!)} href={link(b, x)} codex={codexOf(b, x)} />; })}
            </ul>
            <Note>The two buttons on a row open the place in StarOrg Codex or copy its link. {CODEX_NEEDS}</Note>
            {hits.length > max && <Button className="mt-3" onClick={() => setMax(max + PAGE)}>Show more</Button>}
          </Card>
        ) : body && sun && tab ? (
          <Card id="body" title={body.n} description={`A day here is ${fmtHours(rot)} of real time. Local time goes by the sun, highest at 12:00.`}
            action={<span className="text-xs text-muted">{own ? "From the turn you set" : CHECKED.has(body.id) ? "Turn checked in game" : "Worked out, not checked in game"}</span>}>
            <SegmentedControl<Tab> aria-label="Places" value={tab} onValueChange={(t) => setSt({ body: body.id, tab: t })} className="max-w-full flex-wrap" options={tabs.map((t) => ({ value: t, label: <>{TABS[t]} <span className="font-mono font-normal opacity-75">{spots![t].length}</span></> }))} />
            <div aria-hidden className="mt-3 hidden gap-x-6 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]"><span /><div className="relative h-4 text-[11px] text-muted"><span className="absolute left-0">now</span>{marks.filter((m) => m.at > 0.1 && m.at < 0.95).map((m) => <span key={m.t} className="absolute -translate-x-1/2 font-mono whitespace-nowrap" style={{ left: `${m.at * 100}%` }}>{clock(m.t)}</span>)}</div></div>
            {group("In light", "the most light left first", light, max)}
            {group("Dark", "the first to get light first", dark, max - light.length)}
            {rows.length > max && <Button className="mt-3" onClick={() => setMax(max + PAGE)}>Show more ({rows.length - max} left)</Button>}
            <Note>The two buttons on a row open the place in StarOrg Codex, or copy its link to paste on its Navigation page. {CODEX_NEEDS}</Note>
            <Note>
              The game files give how fast a body turns; where it is in its turn comes from a clock fitted from outside the files. Only Hurston, Crusader, Arial and Aberdeen were checked against logged jumps, and no sunset has been timed yet.
              Sunrise and sunset are for a level horizon: height and mountains shift them by minutes{tab === "regions" ? ", and a region's times are for its middle" : ""}.
            </Note>
          </Card>
        ) : body && spots && (sites || siteErr) ? (
          <Card id="body" title={body.n} description={rot ? `A day here is ${fmtHours(rot)} of real time.` : undefined}><p className="m-0 text-sm text-muted">No known places on the ground here.</p></Card>
        ) : <Card>{!err && <p className="m-0 text-sm text-muted">Loading places…</p>}</Card>}
      </PageShell>
    </TooltipProvider>
  );
}
