// Cargo grids (cargo.html): put ships on a floor, see every cargo grid of each as a bay of cells, and the boxes
// that go in it. Set the boxes per size or take a full load, largest boxes first.
// Data: public/cargo(-ptu).json (scripts/build_cargo.py). Boxes, placement, floor plan and the URL: ./model.ts.
import { ImageDown, Link2, PackageOpen, PackagePlus, RotateCcw, ScanSearch, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useChannels } from "../shared/channels.ts";
import { loadJson, saveJsonDebounced } from "../shared/persist.ts";
import { shipPage } from "../shared/shipPage.ts";
import { Alert } from "../ui/Alert.tsx";
import { ActionButton, AppBar, type AppBarProps } from "../ui/AppBar.tsx";
import { Button } from "../ui/Button.tsx";
import { Card, InsetPanel, Note } from "../ui/Card.tsx";
import { Checkbox } from "../ui/Checkbox.tsx";
import { Combobox } from "../ui/Combobox.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { NumberField } from "../ui/NumberField.tsx";
import { MyShipsButton } from "../ui/MyShips.tsx";
import { mineFirst, useMyIds } from "../shared/myShips.ts";
import { PageShell } from "../ui/PageShell.tsx";
import { SectionHeading } from "../ui/SectionHeading.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { Select } from "../ui/Select.tsx";
import { Tag } from "../ui/Tag.tsx";
import { Tooltip, TooltipProvider } from "../ui/Tooltip.tsx";
import { SIZE_COLOR } from "./colors.ts";
import {
  autoLoad, baysOf, bestMods, fitted, modsOf, countsText, DEFAULT_SHIP, duration, largestBox, limitMatters, listed, LS_KEY, MAX_COUNT, MAX_VEHICLES, onlySize, pack, padOf, parseState, placesWith, planOf, scu, scuOf,
  SERVICE_LABEL, SIZES, toQuery,
  type CargoData, type CargoState, type Counts, type Packing, type Pad, type Saved, type Service, type Ship, type Vehicle,
} from "./model.ts";
import { Scene, type SceneHandle, type SceneShip } from "./Scene.tsx";

const Model = () => <Tag tone="warning" dashed className="ml-1 px-1" title="model choice, not measured in game">model</Tag>;
const th = "px-2 py-1.5 text-left text-xs font-medium text-muted";
const td = "px-2 py-1.5 font-mono text-[13px] tabular-nums whitespace-nowrap";
const Swatch = ({ size }: { size: (typeof SIZES)[number] }) => <i aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: SIZE_COLOR[size] }} />;

const auec = (n: number) => `${Math.round(n).toLocaleString("en-US")} aUEC`;
/** "Large (L)": a pad size with the letter the star map's hangars and pads use; the two smallest have no letter */
const padText = (pad: Pad | null | undefined) => (pad === undefined ? "" : pad === null ? "No hangar or pad size holds it" : pad.l ? `${pad.n} (${pad.l})` : `${pad.n}: any hangar or pad`);
const SERVICES: Service[] = ["ld", "dk", "fe"];
const ALL_SYSTEMS = "all";

/** `ship` = the ship with its chosen modules in; `base` = as the data has it */
interface Row { v: Vehicle; i: number; ship?: Ship; base?: Ship; packing?: Packing }

export function App() {
  const { list: chans, ready, known } = useChannels("cargo");
  const [st, setSt] = useState<CargoState>(() => parseState(location.search, loadJson<Saved>(LS_KEY)));
  const set = useCallback((p: Partial<CargoState>) => setSt((s) => ({ ...s, ...p })), []);
  const [data, setData] = useState<CargoData | null>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [service, setService] = useState<Service>("ld");
  const [system, setSystem] = useState(ALL_SYSTEMS);
  const cache = useRef(new Map<string, CargoData>());
  const view = useRef<SceneHandle>(null);

  const chan = ready ? chans.find((c) => c.id === st.channel) : undefined;
  const hasChan = !!chan;
  useEffect(() => { if (ready && !hasChan) set({ channel: chans.find((c) => c.id === "live")?.id ?? chans[0]?.id ?? "live" }); }, [ready, hasChan]);

  const file = chan?.file ?? "";
  useEffect(() => {
    if (!file) return;
    const have = cache.current.get(file);
    if (have) { setData(have); return; }
    const ctl = new AbortController();
    setErr("");
    fetch(`${import.meta.env.BASE_URL}${file}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${file}: HTTP ${r.status}`))))
      .then((j: CargoData) => {
        if (!j || !Array.isArray(j.ships) || !j.ships.length) throw new Error(`${file}: not cargo grid data`);
        cache.current.set(file, j);
        setData(j);
      })
      .catch((e: Error) => { if (e.name !== "AbortError") setErr(String(e.message ?? e)); });
    return () => ctl.abort();
  }, [file]);

  const qs = toQuery(st);
  useEffect(() => { history.replaceState(null, "", `${location.pathname}?${qs}${location.hash}`); }, [qs]);
  const vehiclesKey = JSON.stringify(st.vehicles);
  useEffect(() => { saveJsonDebounced(LS_KEY, { vehicles: st.vehicles } satisfies Saved, 150); }, [vehiclesKey]);

  const byId = useMemo(() => new Map((Array.isArray(data?.ships) ? data.ships : []).map((s) => [s.id, s])), [data]);
  const rows: Row[] = useMemo(() => st.vehicles.map((v, i) => {
    const base = byId.get(v.id), ship = base && fitted(base, v.mods);
    return { v, i, ship, base, packing: ship ? pack(ship, { counts: v.counts, limit: v.limit }) : undefined };
  }), [byId, vehiclesKey]);
  const sceneShips: SceneShip[] = useMemo(() => rows.flatMap(({ v, i, ship, packing }) => {
    if (!ship || !packing) return [];
    const bays = baysOf(ship);
    return [{ key: `${i}:${v.id}`, name: ship.name, scu: ship.scu, bays, plan: planOf(bays), boxes: packing.boxes }];
  }), [rows]);
  const myIds = useMyIds(data?.ships);
  const shipOpts = useMemo(() => mineFirst((Array.isArray(data?.ships) ? data.ships : [])
    .map((s) => ({ value: s.id, label: `${s.name} · ${s.scu} SCU${s.mods?.length ? `, ${fitted(s, bestMods(s)).scu} with modules` : ""}`, group: s.role || "Other" }))
    .sort((a, b) => a.group.localeCompare(b.group) || a.label.localeCompare(b.label)), myIds), [data, myIds]);

  const systems = useMemo(() => [...new Set((Array.isArray(data?.places) ? data.places : []).map((p) => p.sys))].sort(), [data]);
  const sys = systems.includes(system) ? system : ALL_SYSTEMS;
  const places = useMemo(() => placesWith(data?.places, service, sys === ALL_SYSTEMS ? "" : sys), [data, service, sys]);

  const full = st.vehicles.length >= MAX_VEHICLES;
  const add = (id: string) => { if (id && !full) set({ vehicles: [...st.vehicles, { id, counts: null, limit: false }] }); };
  const patch = (i: number, p: Partial<Vehicle>) => set({ vehicles: st.vehicles.map((v, j) => (j === i ? { ...v, ...p } : v)) });
  const remove = (i: number) => set({ vehicles: st.vehicles.filter((_, j) => j !== i) });
  const copyLink = () => {
    navigator.clipboard?.writeText(location.href).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1600); }).catch(() => window.prompt("Copy this link", location.href));
  };
  const savePicture = () => {
    void view.current?.snapshot().then((blob) => {
      if (!blob) return;
      const a = document.createElement("a"), url = URL.createObjectURL(blob);
      a.href = url;
      a.download = `cargo-grids-${rows.flatMap((r) => (r.ship ? [r.ship.id.toLowerCase()] : [])).join("+") || "empty"}.png`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  };

  const loading = !!chan && !!data && data.channel !== chan.id;
  const version: AppBarProps["version"] = {
    value: chan?.id ?? st.channel,
    onChange: (id) => { if (id !== st.channel) set({ channel: id }); },
    hint: "Game data for the ships and their cargo grids.",
    options: [...known, ...chans.filter((c) => !known.some((x) => x.id === c.id))].map((c) => {
      const have = chans.find((x) => x.id === c.id);
      return { id: c.id, label: have?.label ?? c.label, disabled: !have, title: have ? `${have.label} game data ${have.build ?? ""}` : `${c.label}: not baked yet` };
    }),
    note: <span title="game data build">{data?.build ?? chan?.build ?? ""}{loading ? ` · loading ${chan?.label}…` : ""}</span>,
  };
  const onFloor = rows.filter((r) => r.ship && r.packing);
  const loaded = onFloor.reduce((a, r) => a + r.packing!.scu, 0), room = onFloor.reduce((a, r) => a + r.ship!.scu, 0);
  const summary = onFloor.length ? <span className="text-fg/85">{scu(loaded)} of {scu(room)} SCU{copied && <span className="sr-only"> · link copied</span>}</span> : undefined;
  const appBar = (
    <AppBar page="cargo" title="Cargo grids" version={version} summary={summary}
      actions={<>
        <MyShipsButton on="On this page your ships come first in the ship picker." />
        <ActionButton icon={<Link2 aria-hidden className="h-3.5 w-3.5" />} label="Copy link" hint="Copy a link to these ships and their boxes" onClick={copyLink} confirm={copied ? "Link copied" : undefined} />
        <ActionButton icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} label="Reset" hint="Back to one Caterpillar with a full load (keeps LIVE / PTU)" onClick={() => set({ vehicles: [{ id: DEFAULT_SHIP, counts: null, limit: false }] })} />
      </>} />
  );
  const banner = err ? <Alert tone="critical" title="Failed to load">{err}</Alert> : undefined;

  if (!data) {
    return (
      <TooltipProvider>
        {appBar}
        <PageShell banner={banner}>{!err && <Card><p className="m-0 text-sm text-muted">Loading game data…</p></Card>}</PageShell>
      </TooltipProvider>
    );
  }

  const chanLabel = chan?.label ?? st.channel.toUpperCase();
  const rail = (
    <div className="flex flex-col gap-4">
      <div>
        <SectionHeading>Add a ship</SectionHeading>
        <Combobox aria-label="Add a ship" options={full ? [] : shipOpts} value="" onValueChange={add} placeholder={full ? `${MAX_VEHICLES} ships is the most` : "Pick a ship…"} />
        <p className="m-0 mt-1.5 text-xs text-muted">Every ship with a cargo grid in the game files, up to {MAX_VEHICLES} side by side. The same ship can go on twice, to compare two loads.</p>
      </div>
      {rows.map(({ v, i, ship, base, packing }) => {
        if (!ship || !packing) {
          return (
            <InsetPanel key={`${i}:${v.id}`} className="p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="m-0 text-sm"><b className="font-medium">{v.id}</b> is not in the Lab's {chanLabel} data.</p>
                <Button size="icon" variant="ghost" aria-label={`Remove ${v.id}`} onClick={() => remove(i)} icon={<Trash2 aria-hidden className="h-3.5 w-3.5" />} />
              </div>
            </InsetPanel>
          );
        }
        const share = ship.scu ? packing.scu / ship.scu : 0, left = scuOf(packing.left), auto = v.counts === null;
        const setCount = (si: number, n: number | null) => {
          const counts: Counts = [...(v.counts ?? packing.placed)];
          counts[si] = Math.min(MAX_COUNT, Math.max(0, Math.round(n ?? 0)));
          patch(i, { counts });
        };
        const big = largestBox(ship, v.limit);
        const al = autoLoad(packing.placed, data.loading), pad = padOf(ship, data.pads), only = onlySize(ship);
        return (
          <InsetPanel key={`${i}:${v.id}`} className="p-3">
            <div className="flex items-start justify-between gap-2">
              <h3 className="m-0 min-w-0 text-sm font-semibold leading-snug"><a href={shipPage(ship.id, st.channel)} className="hover:text-accent-300 hover:underline" title={`Every figure of the ${ship.name}`}>{ship.name}</a></h3>
              <Button size="icon" variant="ghost" aria-label={`Remove ${ship.name}`} title="Remove" onClick={() => remove(i)} icon={<Trash2 aria-hidden className="h-3.5 w-3.5" />} />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-2 text-xs text-muted">
              <span>Loaded</span>
              <span className="font-mono tabular-nums text-fg">{scu(packing.scu)} / {scu(ship.scu)} SCU</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line-soft" role="img" aria-label={`${Math.round(share * 100)} % of the grids taken`}>
              <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, share * 100)}%` }} />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2">
              {SIZES.map((size, si) => {
                const id = `cargo-${i}-${size}`;
                return (
                  <div key={size} className="flex items-center justify-between gap-2">
                    <label htmlFor={id} className="inline-flex items-center gap-1.5 text-xs text-muted"><Swatch size={size} />{size} SCU</label>
                    <NumberField id={id} size="sm" min={0} max={MAX_COUNT} value={(v.counts ?? packing.placed)[si]} onValueChange={(n) => setCount(si, n)} className="w-[4.5rem]" />
                  </div>
                );
              })}
            </div>
            {left > 0 && (
              <p className="m-0 mt-2 text-xs text-warning-ink" role="status">No room for {countsText(packing.left)}: {scu(left)} SCU stay on the pad.</p>
            )}
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Button size="xs" variant={auto ? "secondary" : "primary"} disabled={auto} onClick={() => patch(i, { counts: null })} title="As many boxes as fit, largest sizes first">Full load</Button>
              <Button size="xs" variant="ghost" disabled={auto || packing.scu >= ship.scu} icon={<PackagePlus aria-hidden className="h-3.5 w-3.5" />}
                onClick={() => patch(i, { counts: pack(ship, { counts: v.counts, fill: true, limit: v.limit }).placed })} title="Keep these boxes and fill the free cells with the largest boxes that fit">Fill the rest</Button>
              <Button size="xs" variant="ghost" disabled={!auto && scuOf(v.counts ?? []) === 0} icon={<PackageOpen aria-hidden className="h-3.5 w-3.5" />} onClick={() => patch(i, { counts: SIZES.map(() => 0) })}>Empty</Button>
            </div>
            <p className="m-0 mt-2 text-xs text-muted">
              {baysOf(ship).length} grid{baysOf(ship).length === 1 ? "" : "s"}{big ? <> · largest box {big} SCU</> : null}{auto ? " · full load, largest boxes first" : ""}
            </p>
            {(al || pad !== undefined) && (
              <dl className="m-0 mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
                {al && <><dt className="text-muted">Auto-load</dt><dd className="m-0 text-right font-mono tabular-nums">{duration(al.load)} · {auec(al.fee)}</dd></>}
                {pad !== undefined && <><dt className="text-muted">Sets down on</dt><dd className="m-0 text-right">{padText(pad)}</dd></>}
              </dl>
            )}
            {only > 0 && (
              <p className="m-0 mt-2 text-xs text-muted">Its grids list {only} SCU boxes only. A ship like this loads at a station: auto-loading where the terminal offers it, or by hand at a loading dock, which is slower. <a className="underline" href="#s-services">Loading docks</a></p>
            )}
            {Array.isArray(base?.mods) && base.mods.length > 0 && (
              <fieldset className="m-0 mt-2 border-0 p-0">
                <legend className="p-0 text-xs text-muted">Modules{ship.scu === 0 ? ": it carries cargo only with one in" : ""}</legend>
                {base.mods.map((m, mi) => {
                  const on = modsOf(base, v.mods);
                  // one module a bay: a new one takes the place of the bay's other
                  const next = (yes: boolean) => (yes ? [mi, ...on.filter((k) => base.mods![k].p !== m.p)] : on.filter((k) => k !== mi));
                  return <Checkbox key={mi} className="mt-1" label={<span className="text-xs">{m.n} module <span className="text-muted">+{scu(m.scu)} SCU</span></span>}
                    checked={on.includes(mi)} onCheckedChange={(yes) => patch(i, { mods: modsOf(base, next(yes)) })} />;
                })}
              </fieldset>
            )}
            {limitMatters(ship) && (
              <Checkbox className="mt-2" label={<span className="text-xs">Only the box sizes the files list</span>} checked={v.limit} onCheckedChange={(limit) => patch(i, { limit })}
                help="Each grid's record names a largest (and for a few a smallest) item. On some ships that is smaller than what the grid's shape takes; whether the game enforces it there is not checked." />
            )}
          </InsetPanel>
        );
      })}
      {!rows.length && <p className="m-0 text-xs text-muted">No ship on the floor. Pick one above.</p>}
    </div>
  );

  return (
    <TooltipProvider>
      {appBar}
      <PageShell banner={banner} rail={rail} railTitle="Ships & boxes">
        <Card id="s-floor" title="Floor" description={onFloor.length
          ? `${onFloor.map((r) => r.ship!.name).join(", ")} · ${scu(loaded)} of ${scu(room)} SCU loaded · ${chanLabel} ${data.build}`
          : `No ship picked · ${chanLabel} ${data.build}`}
          action={<span className="flex items-center gap-1">
            <Tooltip content="Put every ship back in view"><Button size="icon" variant="ghost" aria-label="Reset view" onClick={() => view.current?.resetView()} icon={<ScanSearch aria-hidden className="h-4 w-4" />} /></Tooltip>
            <Tooltip content="Save this view as a PNG"><Button size="icon" variant="ghost" aria-label="Save picture" onClick={savePicture} icon={<ImageDown aria-hidden className="h-4 w-4" />} /></Tooltip>
          </span>}>
          <div className="relative">
            <Scene ref={view} ships={sceneShips} className="h-[clamp(22rem,calc(100vh-var(--hdr,4rem)-11rem),56rem)] w-full overflow-hidden rounded-lg border border-line-soft"
              label={onFloor.length ? `3D view: ${onFloor.map((r) => `${r.ship!.name} with ${countsText(r.packing!.placed) || "no boxes"}`).join("; ")}` : "3D view: empty floor"} />
            {!onFloor.length && <div className="pointer-events-none absolute inset-0 grid place-items-center"><EmptyState title="Empty floor">Pick a ship to see its cargo grids.</EmptyState></div>}
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <ul className="m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0 text-xs text-muted" aria-label="Box colours">
              {SIZES.map((size) => <li key={size} className="inline-flex items-center gap-1.5"><Swatch size={size} />{size} SCU</li>)}
            </ul>
            <span className="text-xs text-muted">Drag to turn · right-drag or two fingers to move · wheel or pinch to zoom</span>
          </div>
          <Note>
            One square is one grid cell, 1.25 m: a 1 SCU box. Grid sizes are from the game files. <b>Where the grids stand is not</b>: the page puts a ship's grids side by side in the files' order, not where they are in the hull. <Model />
          </Note>
        </Card>

        {onFloor.length > 0 && (
          <Card id="s-grids" title="Grids" description="Each grid of the ships on the floor: cells wide, long and high, and what it holds.">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="border-b border-line">
                    <th scope="col" className={th}>Ship</th><th scope="col" className={th}>Grid</th><th scope="col" className={`${th} text-right`}>Count</th>
                    <th scope="col" className={`${th} text-right`}>Cells (W × L × H)</th><th scope="col" className={`${th} text-right`}>SCU each</th>
                    <th scope="col" className={`${th} text-right`}>SCU</th><th scope="col" className={`${th} text-right`} title="The largest standard box the grid's record lists">Files list up to</th>
                  </tr>
                </thead>
                <tbody>
                  {onFloor.flatMap(({ ship, i }) => ship!.grids.map((g, gi) => {
                    const each = g.d[0] * g.d[1] * g.d[2], top = [...SIZES].reverse().find((s) => listed(g, s));
                    return (
                      <tr key={`${i}:${gi}`} className="border-b border-line-soft last:border-0">
                        <td className="px-2 py-1.5 text-[13px]">{gi === 0 ? ship!.name : ""}</td>
                        <td className="px-2 py-1.5 text-[13px]">{g.n}</td>
                        <td className={`${td} text-right`}>{g.c}</td>
                        <td className={`${td} text-right`}>{g.d.join(" × ")}</td>
                        <td className={`${td} text-right`}>{each}</td>
                        <td className={`${td} text-right`}>{each * g.c}</td>
                        <td className={`${td} text-right`}>{top ? `${top} SCU` : "—"}{g.min ? " only" : ""}</td>
                      </tr>
                    );
                  }))}
                </tbody>
              </table>
            </div>
            <Note>
              Boxes go in largest first, each on the floor or on other boxes, lying along the grid or across it, never on end. <Model /> "Files list up to" is the largest item in the grid's record; a full load ignores it unless you tick the box on the ship, because on some ships it is smaller than what plainly fits.
            </Note>
          </Card>
        )}

        {onFloor.length > 0 && (data.loading || data.pads) && (
          <Card id="s-loading" title="Loading" description="Auto-loading the boxes now on each ship, and the smallest hangar or pad the ship fits.">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="border-b border-line">
                    <th scope="col" className={th}>Ship</th><th scope="col" className={`${th} text-right`}>Boxes</th><th scope="col" className={`${th} text-right`}>SCU</th>
                    <th scope="col" className={`${th} text-right`}>Auto-load</th><th scope="col" className={`${th} text-right`}>Auto-unload</th><th scope="col" className={`${th} text-right`}>Fee</th>
                    <th scope="col" className={th} title="The smallest landing pad size of the game that holds the ship's bounding box">Sets down on</th>
                  </tr>
                </thead>
                <tbody>
                  {onFloor.map(({ ship, packing, i }) => {
                    const al = autoLoad(packing!.placed, data.loading);
                    return (
                      <tr key={i} className="border-b border-line-soft last:border-0">
                        <td className="px-2 py-1.5 text-[13px]">{ship!.name}</td>
                        <td className={`${td} text-right`}>{al?.boxes ?? 0}</td>
                        <td className={`${td} text-right`}>{scu(packing!.scu)}</td>
                        <td className={`${td} text-right`}>{al ? duration(al.load) : "—"}</td>
                        <td className={`${td} text-right`}>{al ? duration(al.unload) : "—"}</td>
                        <td className={`${td} text-right`}>{al ? auec(al.fee) : "—"}</td>
                        <td className="px-2 py-1.5 text-[13px]">{padText(padOf(ship!, data.pads)) || "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {data.loading && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse">
                  <caption className="sr-only">Auto-loading values per box size</caption>
                  <thead>
                    <tr className="border-b border-line">
                      <th scope="col" className={th}>Per box</th>
                      {SIZES.map((size) => <th key={size} scope="col" className={`${th} text-right`}><span className="inline-flex items-center gap-1.5"><Swatch size={size} />{size} SCU</span></th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {(["Seconds to load", "Seconds to unload", "Fee, aUEC"] as const).map((label, k) => (
                      <tr key={label} className="border-b border-line-soft last:border-0">
                        <th scope="row" className="px-2 py-1.5 text-left text-[13px] font-normal">{label}</th>
                        {SIZES.map((size) => <td key={size} className={`${td} text-right`}>{data.loading!.box[String(size)]?.[k] ?? "—"}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Note>
              {data.loading && <>The game files give a base ({duration(data.loading.load)} to load, {duration(data.loading.unload)} to unload, {auec(data.loading.fee)}) and a value per box. The page adds the base and every box; the files do not say that this is the sum, and it is not checked in game. <Model /> The same SCU in fewer, larger boxes is quicker and cheaper. </>}
              {data.pads && <>"Sets down on" is the smallest of the game's {data.pads.length} landing pad sizes that holds the ship's bounding box; a ship close to a size's limit may be let into the smaller one. <Model /></>}
            </Note>
          </Card>
        )}

        {Array.isArray(data.places) && data.places.length > 0 && (
          <Card id="s-services" title="Cargo services" description={`${places.length} place${places.length === 1 ? "" : "s"} with ${service === "dk" ? "docking" : `a ${SERVICE_LABEL[service].toLowerCase()}`}${sys === ALL_SYSTEMS ? "" : ` in ${sys}`}, as the star map lists them.`}
            action={<span className="flex flex-wrap items-center justify-end gap-2">
              <SegmentedControl aria-label="Cargo service" size="xs" value={service} onValueChange={setService} options={SERVICES.map((s) => ({ value: s, label: SERVICE_LABEL[s] }))} />
              <Select aria-label="Star system" size="sm" value={sys} onValueChange={setSystem} className="w-32"
                options={[{ value: ALL_SYSTEMS, label: "All systems" }, ...systems.map((s) => ({ value: s, label: s }))]} />
            </span>}>
            <div className="max-h-[28rem] overflow-auto">
              <table className="w-full border-collapse">
                <thead className="sticky top-0 bg-card">
                  <tr className="border-b border-line">
                    <th scope="col" className={th}>Place</th><th scope="col" className={th}>System</th><th scope="col" className={th}>At</th>
                    <th scope="col" className={th}>Hangars and pads</th><th scope="col" className={th}>Also</th>
                  </tr>
                </thead>
                <tbody>
                  {places.map((p) => (
                    <tr key={`${p.sys}:${p.at ?? ""}:${p.n}`} className="border-b border-line-soft last:border-0">
                      <td className="px-2 py-1.5 text-[13px]">{p.n}</td>
                      <td className="px-2 py-1.5 text-[13px] text-muted">{p.sys}</td>
                      <td className="px-2 py-1.5 text-[13px] text-muted">{p.at ?? "—"}</td>
                      <td className="px-2 py-1.5 text-[13px]">{Array.isArray(p.land) && p.land.length ? p.land.join(", ") : "—"}</td>
                      <td className="px-2 py-1.5 text-[13px] text-muted">{SERVICES.filter((s) => s !== service && p[s] === 1).map((s) => SERVICE_LABEL[s]).join(", ") || "—"}</td>
                    </tr>
                  ))}
                  {!places.length && <tr><td colSpan={5} className="px-2 py-3 text-center text-[13px] text-muted">No place in {sys} lists it.</td></tr>}
                </tbody>
              </table>
            </div>
            <Note>
              From each place's star map record. A freight elevator brings cargo to your hangar or pad. A loading dock is the outside freight elevator of a station: for ships that carry their cargo outside the hull, loaded and unloaded by hand, so auto-loading is the first choice where a terminal offers it. Which terminals auto-load is not in the game files. A place whose record lists nothing is not here, which does not prove it has none.
            </Note>
          </Card>
        )}
      </PageShell>
    </TooltipProvider>
  );
}
