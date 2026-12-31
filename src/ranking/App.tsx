// Ship ranking page (ranking.html): every ship's stock build in one sortable table, LIVE or PTU, from the TTK data
// (public/ttk(-ptu).json). Phase 1 of docs/plans/specs/ship-ranking-and-patch-diff.md: offence + defence columns,
// filters, sort, links into TTK / Fire targets, state in the URL. Rows, sort, filters and the URL: ./model.ts.
import { Link2, RotateCcw, Search } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { TtkData } from "../ttkmodel.ts";
import { k } from "../shared/format.ts";
import { useChannels } from "../shared/channels.ts";
import { loadJson, saveJsonDebounced } from "../shared/persist.ts";
import { shipPage } from "../shared/shipPage.ts";
import { Alert } from "../ui/Alert.tsx";
import { ActionButton, AppBar, type AppBarProps } from "../ui/AppBar.tsx";
import { Button } from "../ui/Button.tsx";
import { Card, Note } from "../ui/Card.tsx";
import { Checkbox } from "../ui/Checkbox.tsx";
import { Combobox } from "../ui/Combobox.tsx";
import { DataTable, type Column } from "../ui/DataTable.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { Filter, FilterBar } from "../ui/FilterBar.tsx";
import { MyShipsButton, MyShipsFilter } from "../ui/MyShips.tsx";
import { useMyIds } from "../shared/myShips.ts";
import { PageShell } from "../ui/PageShell.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { Tag } from "../ui/Tag.tsx";
import { TextInput } from "../ui/TextInput.tsx";
import { TooltipProvider } from "../ui/Tooltip.tsx";
import {
  buildRows, warmRows, DEFAULT, filterRows, GROUPS, LS_KEY, parseState, shipLinks, sortRows, toQuery, visibleCols,
  type GunSet, type RankRow, type RankState, type Saved,
} from "./model.ts";

const D_ = "text-muted";
const num = (v: number | null) => (v == null ? "—" : k(v));
/** header mark of a model-choice column (game-data columns carry none) */
const Model = () => <Tag tone="warning" dashed className="ml-1 px-1" title="model choice">model</Tag>;
const GUN_TIPS: Record<GunSet, string> = {
  pilot: "Pilot guns only: the hardpoints the pilot fires",
  crewed: "Every crewed station: pilot guns plus every manned or remote turret, as with a full crew",
  all: "Every stock gun, AI and point-defence turrets too (the TTK Ships table's count)",
};
const HOW = " Inherits every hypothesis of the TTK model; see How it's counted on the TTK page.";

/** What each column shows; the sort value and data / model kind come from COLS in model.ts. */
function columnsFor(st: RankState): Column<RankRow>[] {
  const g = st.guns === "pilot" ? "pilot guns" : st.guns === "crewed" ? "crewed guns" : "all stock guns";
  const view: Record<string, Omit<Column<RankRow>, "key" | "sortValue">> = {
    name: { header: "Ship", sticky: true, cell: (r) => <a href={shipPage(r.id, st.channel)} className="hover:text-accent-300 hover:underline" title={`Every figure of the ${r.name}`}>{r.name}</a>, cellTitle: (r) => r.name },
    size: { header: "S", help: "Ship size", cell: (r) => r.size ?? "?" },
    role: { header: "Role", align: "left", cell: (r) => r.role, cellClass: () => D_ },
    crew: { header: "Crew", help: "Listed crew size (game data)", cell: (r) => r.crew ?? "—" },
    burst: { header: <>Burst DPS<Model /></>, divider: true, help: `Model choice: raw burst DPS of the ${g}, every one firing at its listed rate (damage per shot × rate), on this ship's weapon power. Same sum as the TTK Ships table's Stock DPS.`, cell: (r) => num(r.burst), cellTitle: (r) => r.gunList || undefined },
    sus: { header: <>Sustained<Model /></>, help: `Model choice: each of the ${g}'s sustained DPS added up (capacitor recharge / overheat / magazine; its listed DPS where it has none). Same sum as the TTK Ships table.`, cell: (r) => num(r.sus), cellTitle: (r) => r.gunList || undefined },
    guns: { header: "Guns", align: "left", help: `Stock guns in the set (${g})`, cell: (r) => r.gunsTxt || "—", cellClass: () => D_, cellTitle: (r) => r.gunList || undefined },
    mis: { header: "Missiles", help: "Missiles in the stock loadout", cell: (r) => r.missiles || "—", cellClass: () => D_, cellTitle: (r) => r.missileList || undefined },
    shield: { header: "Shield", divider: true, help: "Total shield pool (÷ faces: a quadrant shield, the pool split over its faces)", cell: (r) => <>{k(r.shield)}{r.faces > 1 && <span className={D_}> ÷{r.faces}</span>}</> },
    regen: { header: "Regen /s", help: "Shield regen per second, every generator added up", cell: (r) => k(r.regen), cellClass: () => D_ },
    armor: { header: "Armour", help: "Armour pool health", cell: (r) => k(r.armor) },
    hull: { header: "Hull", help: "Health of the hull part whose death destroys the ship (vehicle XML)", cell: (r) => num(r.hull) },
    total: { header: <>Total HP<Model /></>, help: "Model choice: shield + armour + hull added up. A plain sum of the game's pools, not the damage it takes to kill.", cell: (r) => k(r.total) },
    ehpP: { header: <>Eff. HP phys<Model /></>, help: `Model choice: raw physical damage a stream of small hits must fire to take the hull to 0, through the TTK model at its default settings (one face of a quadrant shield, regen off). Deflection is left out (no hit bounces); the reference hit size is still an open question.${HOW}`, cell: (r) => num(r.ehpP) },
    ehpE: { header: <>Eff. HP energy<Model /></>, help: `Model choice: the same for energy damage (all of it absorbed by a standing shield).${HOW}`, cell: (r) => num(r.ehpE) },
  };
  const cols: Column<RankRow>[] = visibleCols(st.cols).map((c) => ({ key: c.key, sortValue: c.sort, firstDir: c.text ? 1 : -1, ...view[c.key] }));
  cols.push({
    key: "open", header: "Open", align: "left", divider: true,
    cell: (r) => { const l = shipLinks(r.id, st.channel); return <span className="inline-flex gap-2 font-sans"><a className="text-accent-300 hover:underline" href={l.ttk}>TTK</a><a className="text-accent-300 hover:underline" href={l.fire}>Fire</a></span>; },
  });
  return cols;
}

export function App() {
  const { list: chans, ready, known } = useChannels("ttk");
  const [st, setSt] = useState<RankState>(() => parseState(location.search, loadJson<Saved>(LS_KEY)));
  const set = useCallback((p: Partial<RankState>) => setSt((s) => ({ ...s, ...p })), []);
  const [data, setData] = useState<TtkData | null>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const cache = useRef(new Map<string, TtkData>());

  // a channel the index does not have (not baked): LIVE
  const chan = ready ? chans.find((c) => c.id === st.channel) : undefined;
  useEffect(() => { if (ready && !chan) set({ channel: chans.find((c) => c.id === "live")?.id ?? chans[0]?.id ?? "live" }); }, [ready, !!chan]);

  // load the chosen channel's ttk file (cached: a switch back does not fetch again)
  const file = chan?.file ?? "";
  useEffect(() => {
    if (!file) return;
    const have = cache.current.get(file);
    if (have) { setData(have); return; }
    const ctl = new AbortController();
    setErr("");
    fetch(`${import.meta.env.BASE_URL}${file}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${file}: HTTP ${r.status}`))))
      .then(async (j: TtkData) => {
        if (!j || !Array.isArray(j.ships) || !Array.isArray(j.guns) || !j.shieldRules) throw new Error(`${file}: not TTK data`);
        await warmRows(j, ctl.signal);
        if (ctl.signal.aborted) return;
        cache.current.set(file, j);
        setData(j);
      })
      .catch((e: Error) => { if (e.name !== "AbortError") setErr(String(e.message ?? e)); });
    return () => ctl.abort();
  }, [file]);

  // URL follows the state (defaults left out); column groups and gun set are remembered in this browser
  const qs = toQuery(st);
  useEffect(() => { history.replaceState(null, "", `${location.pathname}${qs ? `?${qs}` : ""}${location.hash}`); }, [qs]);
  const colsKey = st.cols.join(",");
  useEffect(() => { saveJsonDebounced(LS_KEY, { cols: colsKey.split(","), guns: st.guns } satisfies Saved, 150); }, [colsKey, st.guns]);

  // the last loaded table stays up while another channel loads
  const shown = data;
  const loading = !!chan && !!data && data.channel !== chan.id;
  const rows = useMemo(() => (shown ? buildRows(shown, st.guns) : []), [shown, st.guns]);
  const f = useDeferredValue(st);
  const ids = useMyIds(rows), [own, setOwn] = useState(false), mine = own && ids.size > 0;
  const list = useMemo(() => sortRows(filterRows(rows, f).filter((r) => !mine || ids.has(r.id)), f.sort, f.dir), [rows, f, mine, ids]);
  const roles = useMemo(() => [...new Set(rows.map((r) => r.role).filter(Boolean))].sort(), [rows]);
  const sizes = useMemo(() => [...new Set(rows.map((r) => r.size).filter((z): z is number => z != null))].sort((a, b) => a - b), [rows]);
  const cols = useMemo(() => columnsFor(st), [st.cols, st.guns, st.channel]);
  const spans = useMemo(() => {
    const vis = visibleCols(st.cols);
    const g: { label: ReactNode; span: number }[] = [{ label: "", span: vis.filter((c) => c.group === "id").length }];
    for (const x of GROUPS) { const n = vis.filter((c) => c.group === x.id).length; if (n) g.push({ label: x.label, span: n }); }
    g.push({ label: "", span: 1 });
    return g;
  }, [st.cols]);

  const filtered = st.q.trim() !== "" || st.sizes.length > 0 || st.role !== "" || st.armed || mine;
  const resetFilters = () => { set({ q: "", sizes: [], role: "", armed: false }); setOwn(false); };
  const toggleSize = (z: number) => set({ sizes: st.sizes.includes(z) ? st.sizes.filter((x) => x !== z) : [...st.sizes, z].sort((a, b) => a - b) });
  const toggleGroup = (g: string, on: boolean) => set({ cols: GROUPS.map((x) => x.id).filter((x) => (x === g ? on : st.cols.includes(x))) });
  const copyLink = () => {
    navigator.clipboard?.writeText(location.href).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1600); }).catch(() => window.prompt("Copy this link", location.href));
  };

  const version: AppBarProps["version"] = {
    value: chan?.id ?? st.channel,
    onChange: (id) => { if (id !== st.channel) set({ channel: id }); },
    hint: "Game data for the whole table. Row links open TTK and Fire targets on the same version.",
    options: [...known, ...chans.filter((c) => !known.some((x) => x.id === c.id))].map((c) => {
      const have = chans.find((x) => x.id === c.id);
      return { id: c.id, label: have?.label ?? c.label, disabled: !have, title: have ? `${have.label} game data ${have.build ?? ""}` : `${c.label}: not baked yet` };
    }),
    note: <span title="game data build">{shown?.build ?? chan?.build ?? ""}{loading ? ` · loading ${chan?.label}…` : ""}</span>,
  };
  const summary = shown ? <span className="text-fg/85">{list.length} of {rows.length} ships{copied && <span className="sr-only"> · link copied</span>}</span> : undefined;
  const appBar = (
    <AppBar page="ranking" title="Ship ranking" version={version} summary={summary}
      actions={<>
        <MyShipsButton on="On this page it adds a filter for your ships to the table." />
        <ActionButton icon={<Link2 aria-hidden className="h-3.5 w-3.5" />} label="Copy link" hint="Copy a link to this exact view: version, sort, filters, columns, gun set" onClick={copyLink} confirm={copied ? "Link copied" : undefined} />
        <ActionButton icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} label="Reset" hint="Back to the default sort, filters and columns (keeps LIVE / PTU)" onClick={() => setSt({ ...DEFAULT, channel: st.channel })} />
      </>} />
  );

  if (!shown) {
    return (
      <TooltipProvider>
        {appBar}
        <PageShell banner={err ? <Alert tone="critical" title="Failed to load">{err}</Alert> : undefined}>
          {!err && <Card><p className="m-0 text-sm text-muted">Loading game data…</p></Card>}
        </PageShell>
      </TooltipProvider>
    );
  }

  return (
    <TooltipProvider>
      {appBar}
      <PageShell banner={err ? <Alert tone="critical" title="Failed to load">{err}</Alert> : undefined}>
        <Card id="s-ranking" title="Ships" description={`Every ship with its stock loadout · ${chan?.label ?? st.channel.toUpperCase()} ${shown.build} · sort by any column, open a ship in TTK or Fire targets`}>
          <FilterBar summary={filtered ? <Button size="xs" variant="ghost" onClick={resetFilters}>Clear filters</Button> : undefined}>
            <Filter label="Name / role" htmlFor="rk-q">
              <TextInput id="rk-q" size="sm" type="search" icon={<Search />} placeholder="filter" value={st.q} onChange={(e) => set({ q: e.target.value })} className="w-40" />
            </Filter>
            <Filter label="Size">
              <span role="group" aria-label="Ship size" className="inline-flex flex-wrap gap-1">
                {sizes.map((z) => <Button key={z} size="xs" active={st.sizes.includes(z)} onClick={() => toggleSize(z)} aria-label={`Size ${z}`}>{z}</Button>)}
              </span>
            </Filter>
            <Filter label="Role">
              <Combobox aria-label="Role" size="sm" className="w-44" value={st.role} onValueChange={(v) => set({ role: v })}
                options={[{ value: "", label: "all roles" }, ...roles.map((r) => ({ value: r, label: r }))]} />
            </Filter>
            <MyShipsFilter checked={own} onChange={setOwn} />
            <Checkbox label="armed only" help="Only ships with at least one stock gun in the gun set" checked={st.armed} onCheckedChange={(v) => set({ armed: v })} />
          </FilterBar>
          <FilterBar>
            <Filter label="Guns" help="Which stock guns count for DPS. A model choice: crewed assumes a full crew.">
              <SegmentedControl aria-label="Gun set" size="xs" value={st.guns} onValueChange={(v) => set({ guns: v })}
                options={[{ value: "pilot", label: "pilot" }, { value: "crewed", label: "crewed" }, { value: "all", label: "+ AI turrets" }].map((o) => ({ ...o, value: o.value as GunSet, tip: GUN_TIPS[o.value as GunSet] }))} />
            </Filter>
            <Filter label="Columns">
              <span className="inline-flex gap-3">
                {GROUPS.map((g) => (
                  <Checkbox key={g.id} label={g.label} checked={st.cols.includes(g.id)} disabled={st.cols.length === 1 && st.cols.includes(g.id)} onCheckedChange={(v) => toggleGroup(g.id, v)} />
                ))}
              </span>
            </Filter>
          </FilterBar>
          <DataTable
            caption="Ships ranked by their stock loadout" columns={cols} groups={spans} rows={list} rowKey={(r) => r.id} presorted
            sort={{ key: st.sort, dir: st.dir }} onSortChange={(x) => set({ sort: x.key, dir: x.dir })}
            empty={<EmptyState title="No ship matches these filters" action={<Button size="xs" onClick={resetFilters}>Clear filters</Button>} />}
          />
          <Note>
            One row per ship, stock loadout only. Columns without a mark are game data as baked for TTK; <Tag tone="warning" dashed className="px-1">model</Tag> columns are
            our own counting (hover a header for how). Effective HP runs the TTK model at its default settings: see{" "}
            <a className="text-accent-300 hover:underline" href={`./ttk.html${st.channel !== "live" ? `?channel=${st.channel}` : ""}#s-gloss`}>How it's counted</a>.
            Click a ship for its own page with speed, cargo and upkeep; <b>TTK</b> and <b>Fire</b> open it as the target there.
          </Note>
        </Card>
      </PageShell>
    </TooltipProvider>
  );
}
