// Repair costs page (repair.html): what it takes to put a ship's hull, armour and components back with a hand repair
// tool: canister charge (RMC), canisters, aUEC and time. Fighters by default. Data: public/repair(-ptu).json
// (scripts/build_repair.py). Rows, sort, filters, the URL and the cost model: ./model.ts.
import { Link2, RotateCcw, Search } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { k } from "../shared/format.ts";
import { useChannels } from "../shared/channels.ts";
import { loadJson, saveJsonDebounced } from "../shared/persist.ts";
import { shipPage } from "../shared/shipPage.ts";
import { Alert } from "../ui/Alert.tsx";
import { ActionButton, AppBar, type AppBarProps } from "../ui/AppBar.tsx";
import { Button } from "../ui/Button.tsx";
import { Card, Note } from "../ui/Card.tsx";
import { Checkbox } from "../ui/Checkbox.tsx";
import { DataTable, type Column } from "../ui/DataTable.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { Filter, FilterBar } from "../ui/FilterBar.tsx";
import { MyShipsButton, MyShipsFilter } from "../ui/MyShips.tsx";
import { useMyIds } from "../shared/myShips.ts";
import { PageShell } from "../ui/PageShell.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { SliderRow } from "../ui/Slider.tsx";
import { Tag } from "../ui/Tag.tsx";
import { TextInput } from "../ui/TextInput.tsx";
import { TooltipProvider } from "../ui/Tooltip.tsx";
import {
  buildRows, COLS, DEFAULT, duration, filterRows, hpPerUnit, LS_KEY, parseState, sortRows, toQuery,
  type HullScope, type RepairData, type RepairRow, type RepairState, type RepairTool, type Saved, type ShipSet,
} from "./model.ts";

const D_ = "text-muted";
const num = (v: number | null) => (v == null ? "—" : k(v));
const Model = () => <Tag tone="warning" dashed className="ml-1 px-1" title="model choice">model</Tag>;
const MODEL = "Model choice, not measured in game: ";

function columnsFor(st: RepairState, tool: RepairTool, per: number): Column<RepairRow>[] {
  const view: Record<string, Omit<Column<RepairRow>, "key" | "sortValue">> = {
    name: { header: "Ship", sticky: true, cell: (r) => <a href={shipPage(r.id, st.channel)} className="hover:text-accent-300 hover:underline">{r.name}</a>, cellTitle: (r) => r.name },
    size: { header: "S", help: "Ship size", cell: (r) => r.size ?? "?" },
    role: { header: "Role", align: "left", cell: (r) => r.role, cellClass: () => D_ },
    hull: { header: "Main hull", divider: true, help: "Health of the hull part whose death destroys the ship (vehicle XML)", cell: (r) => num(r.hull), cellTitle: (r) => r.hullPart || undefined, cellClass: () => (st.hull === "main" ? undefined : D_) },
    hullAll: { header: "All hull parts", help: "Every hull part of the vehicle XML added up: body, wings, tail, nose and so on", cell: (r) => <>{num(r.hullAll)}<span className={D_}> ·{r.hullParts}</span></>, cellTitle: (r) => `${r.hullParts} hull parts`, cellClass: () => (st.hull === "all" ? undefined : D_) },
    armor: { header: "Armour", help: "Armour pool health. Whether the repair beam restores the armour pool is not established; off by default.", cell: (r) => k(r.armor), cellClass: () => (st.armor ? undefined : D_) },
    comps: { header: "Components", help: "Stock components with a health pool, count × health added up (radar, power plants, coolers, shields, drives, tanks). Hover a cell for the list.", cell: (r) => k(r.comps), cellTitle: (r) => r.compList || undefined, cellClass: () => (st.comps ? undefined : D_) },
    hp: { header: <>Health to restore<Model /></>, divider: true, help: `${MODEL}the chosen parts added up × the damage share.`, cell: (r) => k(r.hp) },
    units: { header: <>RMC charge<Model /></>, help: `${MODEL}canister charge used = health ÷ ${per} (healthToAmmoRatio ${tool.healthToAmmo} × ammoToMaterialFactor). One ${tool.canisterName} holds ${tool.canister}.`, cell: (r) => k(r.units) },
    cans: { header: <>Canisters<Model /></>, help: `${MODEL}full ${tool.canisterName}s used (${k(tool.canister * per)} health each); in brackets, how many to carry.`, cell: (r) => <>{r.cans.toFixed(r.cans < 10 ? 2 : 1)}<span className={D_}> ({r.carry})</span></> },
    cost: { header: <>aUEC<Model /></>, help: `${MODEL}canisters to carry × the median shop price${tool.price ? ` (${tool.price.median} aUEC, ${tool.price.shops} shops, UEX, player-reported)` : ""}. A canister you filled yourself by scraping costs nothing.`, cell: (r) => num(r.cost) },
    secs: { header: <>Beam time<Model /></>, help: `${MODEL}health ÷ the tool's top repair rate (${tool.rate} health per second), swapping canisters and moving around the ship left out.`, cell: (r) => duration(r.secs), cellClass: () => D_ },
  };
  return COLS.map((c) => ({ key: c.key, sortValue: c.sort, firstDir: c.text ? 1 : -1, ...view[c.key] }));
}

export function App() {
  const { list: chans, ready, known } = useChannels("repair");
  const [st, setSt] = useState<RepairState>(() => parseState(location.search, loadJson<Saved>(LS_KEY)));
  const set = useCallback((p: Partial<RepairState>) => setSt((s) => ({ ...s, ...p })), []);
  const [data, setData] = useState<RepairData | null>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const cache = useRef(new Map<string, RepairData>());

  const chan = ready ? chans.find((c) => c.id === st.channel) : undefined;
  useEffect(() => { if (ready && !chan) set({ channel: chans.find((c) => c.id === "live")?.id ?? chans[0]?.id ?? "live" }); }, [ready, !!chan]);

  const file = chan?.file ?? "";
  useEffect(() => {
    if (!file) return;
    const have = cache.current.get(file);
    if (have) { setData(have); return; }
    const ctl = new AbortController();
    setErr("");
    fetch(`${import.meta.env.BASE_URL}${file}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${file}: HTTP ${r.status}`))))
      .then((j: RepairData) => {
        if (!j || !Array.isArray(j.ships) || !Array.isArray(j.tools) || !j.tools.length || !j.rules) throw new Error(`${file}: not repair data`);
        cache.current.set(file, j);
        setData(j);
      })
      .catch((e: Error) => { if (e.name !== "AbortError") setErr(String(e.message ?? e)); });
    return () => ctl.abort();
  }, [file]);

  const qs = toQuery(st);
  useEffect(() => { history.replaceState(null, "", `${location.pathname}${qs ? `?${qs}` : ""}${location.hash}`); }, [qs]);
  useEffect(() => { saveJsonDebounced(LS_KEY, { tool: st.tool, set: st.set } satisfies Saved, 150); }, [st.tool, st.set]);

  const shown = data;
  const loading = !!chan && !!data && data.channel !== chan.id;
  const tools = Array.isArray(shown?.tools) ? shown.tools : [];
  const tool = tools.find((t) => t.id === st.tool) ?? tools[0];
  const per = shown && tool ? hpPerUnit(tool, shown) : 0;
  const rows = useMemo(() => (shown && tool ? buildRows(shown, tool, st) : []), [shown, tool, st.hull, st.armor, st.comps, st.dmg]);
  const f = useDeferredValue(st);
  const ids = useMyIds(rows), [own, setOwn] = useState(false), mine = own && ids.size > 0;
  const list = useMemo(() => sortRows(filterRows(rows, mine ? { ...f, set: "all" } : f).filter((r) => !mine || ids.has(r.id)), f.sort, f.dir), [rows, f, mine, ids]);
  const sizes = useMemo(() => [...new Set(rows.filter((r) => st.set === "all" || r.fighter).map((r) => r.size).filter((z): z is number => z != null))].sort((a, b) => a - b), [rows, st.set]);
  const cols = useMemo(() => (tool ? columnsFor(st, tool, per) : []), [tool, per, st.hull, st.armor, st.comps]);

  const filtered = st.q.trim() !== "" || st.sizes.length > 0 || mine;
  const resetFilters = () => { set({ q: "", sizes: [] }); setOwn(false); };
  const toggleSize = (z: number) => set({ sizes: st.sizes.includes(z) ? st.sizes.filter((x) => x !== z) : [...st.sizes, z].sort((a, b) => a - b) });
  const copyLink = () => {
    navigator.clipboard?.writeText(location.href).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1600); }).catch(() => window.prompt("Copy this link", location.href));
  };

  const version: AppBarProps["version"] = {
    value: chan?.id ?? st.channel,
    onChange: (id) => { if (id !== st.channel) set({ channel: id }); },
    hint: "Game data for the whole table.",
    options: [...known, ...chans.filter((c) => !known.some((x) => x.id === c.id))].map((c) => {
      const have = chans.find((x) => x.id === c.id);
      return { id: c.id, label: have?.label ?? c.label, disabled: !have, title: have ? `${have.label} game data ${have.build ?? ""}` : `${c.label}: not baked yet` };
    }),
    note: <span title="game data build">{shown?.build ?? chan?.build ?? ""}{loading ? ` · loading ${chan?.label}…` : ""}</span>,
  };
  const summary = shown ? <span className="text-fg/85">{list.length} of {rows.length} ships{copied && <span className="sr-only"> · link copied</span>}</span> : undefined;
  const appBar = (
    <AppBar page="repair" title="Repair costs" version={version} summary={summary}
      actions={<>
        <MyShipsButton on="On this page it adds a filter for your ships to the table." />
        <ActionButton icon={<Link2 aria-hidden className="h-3.5 w-3.5" />} label="Copy link" hint="Copy a link to this exact view" onClick={copyLink} confirm={copied ? "Link copied" : undefined} />
        <ActionButton icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} label="Reset" hint="Back to the default tool, damage, filters and sort (keeps LIVE / PTU)" onClick={() => setSt({ ...DEFAULT, channel: st.channel })} />
      </>} />
  );
  const banner = err ? <Alert tone="critical" title="Failed to load">{err}</Alert> : undefined;

  if (!shown || !tool) {
    return (
      <TooltipProvider>
        {appBar}
        <PageShell banner={banner}>{!err && <Card><p className="m-0 text-sm text-muted">Loading game data…</p></Card>}</PageShell>
      </TooltipProvider>
    );
  }

  return (
    <TooltipProvider>
      {appBar}
      <PageShell banner={banner}>
        <Card id="s-repair" title="Field repair with RMC" description={`What a hand repair tool needs to put a ship back together · ${chan?.label ?? st.channel.toUpperCase()} ${shown.build}`}>
          <FilterBar>
            <Filter label="Tool" help="The two hand tools with a Repair beam. Ship salvage heads have no Repair action in the game files.">
              <SegmentedControl aria-label="Repair tool" size="xs" value={tool.id} onValueChange={(v) => set({ tool: v })}
                options={tools.map((t) => ({ value: t.id, label: t.name, tip: `${t.rate} health per second, ${t.range} m reach, canister ${t.canister} charge (game data)` }))} />
            </Filter>
            <Filter label="Hull" help="All parts: body, wings, tail and the rest added up. Main part: only the part whose death destroys the ship.">
              <SegmentedControl aria-label="Hull parts" size="xs" value={st.hull} onValueChange={(v) => set({ hull: v })}
                options={[{ value: "all" as HullScope, label: "all parts" }, { value: "main" as HullScope, label: "main part" }]} />
            </Filter>
            <Checkbox label="components" help="Add the stock components' health (radar, power plants, coolers, shields, drives, tanks)" checked={st.comps} onCheckedChange={(v) => set({ comps: v })} />
            <Checkbox label="armour" help="Add the armour pool. Whether the repair beam restores it is not established." checked={st.armor} onCheckedChange={(v) => set({ armor: v })} />
          </FilterBar>
          <div className="mb-3 max-w-xl">
            <SliderRow label="Damage" help="Share of the chosen health that is missing. 100 % = everything at zero, the most a repair can cost." value={Math.round(st.dmg * 100)} min={5} max={100} step={5}
              fmt={(v) => `${v} %`} onChange={(v) => set({ dmg: v / 100 })} base={100} onReset={() => set({ dmg: 1 })} resetHint="worst case" />
          </div>
          <FilterBar summary={filtered ? <Button size="xs" variant="ghost" onClick={resetFilters}>Clear filters</Button> : undefined}>
            <Filter label="Ships">
              <SegmentedControl aria-label="Ship set" size="xs" value={st.set} onValueChange={(v) => set({ set: v, sizes: [] })}
                options={[{ value: "fighters" as ShipSet, label: "fighters", tip: "Roles with Fighter or Interceptor in the name" }, { value: "all" as ShipSet, label: "all ships" }]} />
            </Filter>
            <Filter label="Name / role" htmlFor="rp-q">
              <TextInput id="rp-q" size="sm" type="search" icon={<Search />} placeholder="filter" value={st.q} onChange={(e) => set({ q: e.target.value })} className="w-40" />
            </Filter>
            <Filter label="Size">
              <span role="group" aria-label="Ship size" className="inline-flex flex-wrap gap-1">
                {sizes.map((z) => <Button key={z} size="xs" active={st.sizes.includes(z)} onClick={() => toggleSize(z)} aria-label={`Size ${z}`}>{z}</Button>)}
              </span>
            </Filter>
            <MyShipsFilter checked={own} onChange={setOwn} />
          </FilterBar>
          <DataTable
            caption="Repair cost per ship" columns={cols} rows={list} rowKey={(r) => r.id} presorted
            groups={[{ label: "", span: 3 }, { label: "Health (game data)", span: 4 }, { label: `${tool.name}, ${Math.round(st.dmg * 100)} % damage`, span: 5 }]}
            sort={{ key: st.sort, dir: st.dir }} onSortChange={(x) => set({ sort: x.key, dir: x.dir })}
            empty={<EmptyState title="No ship matches these filters" action={<Button size="xs" onClick={resetFilters}>Clear filters</Button>} />}
          />
          <Note>
            <b>What is game data:</b> every health pool, the tools' repair rate and health-to-ammo ratio, canister size.{" "}
            <b>What is a <Tag tone="warning" dashed className="px-1">model</Tag> choice:</b> one unit of canister charge restores {per} health with the {tool.name}{" "}
            (healthToAmmoRatio {tool.healthToAmmo} × ammoToMaterialFactor {shown.rules.ammoToMaterial}), so a full canister restores {k(tool.canister * per)}. That reading fits the
            tools' salvage numbers, but nobody has measured it in game yet; treat the right-hand columns as estimates.
            The game files hold no repair price for stations or pads (it is set by the servers), so there is no aUEC column for a station repair.
            Canister prices{shown.uex ? ` are UEX shop prices, player-reported, snapshot ${shown.uex.fetched}${shown.uex.channel !== shown.channel ? " (LIVE)" : ""}` : " are not in this data"}.
            The developers' guide says a component repaired in flight does not come back to full health and cannot be field-repaired a second time; the table shows the upper bound.
          </Note>
        </Card>
      </PageShell>
    </TooltipProvider>
  );
}
