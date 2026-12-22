// Hauling route (hauling.html): hauling contracts, read off screenshots in the browser or typed in, and the order to
// fly their pickups and drop-offs in with the hold you have. Ported from the StarOrg portal's cargo optimizer, with no
// server: places and distances come from the game map (public/map.json), ships and commodity names from
// public/hauling.json (scripts/build_hauling.py). Contracts, the text parser and saved state: ./model.ts; the route:
// ./route.ts; the reader: ./Reader.tsx. Everything stays in this browser (localStorage), nothing goes in the URL.
import { Download, Plus, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { indexMap } from "../map/data.ts";
import { loadJson, saveJsonDebounced } from "../shared/persist.ts";
import { Alert } from "../ui/Alert.tsx";
import { AppBar } from "../ui/AppBar.tsx";
import { Button } from "../ui/Button.tsx";
import { Card, InsetPanel, Note } from "../ui/Card.tsx";
import { Combobox } from "../ui/Combobox.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { NumberField } from "../ui/NumberField.tsx";
import { PageShell } from "../ui/PageShell.tsx";
import { SectionHeading } from "../ui/SectionHeading.tsx";
import { Switch } from "../ui/Switch.tsx";
import { Tag } from "../ui/Tag.tsx";
import { TooltipProvider } from "../ui/Tooltip.tsx";
import { blankDelivery, ContractFields, incomplete, type Names } from "./ContractFields.tsx";
import type { FreeOption } from "./FreeCombo.tsx";
import { auec, cleanContracts, cleanState, contractRows, fmtDist, LS_KEY, MAX_CONTRACTS, newId, scuFmt, type Contract, type HaulData, type HaulState } from "./model.ts";
import { Reader } from "./Reader.tsx";
import { atlasOf, EXACT_MAX, planRoute, type Atlas } from "./route.ts";
import { RoutePlan } from "./RoutePlan.tsx";

const SECTIONS = [["s-contracts", "Contracts"], ["s-route", "Route"]] as const;
/** an import bigger than this is not a contracts file */
const MAX_IMPORT = 2e6;
const blank = (): Contract => ({ id: newId("c"), reward: 0, deliveries: [blankDelivery()] });

interface Loaded { data: HaulData; atlas: Atlas; /** the build the map was baked from */ mapBuild: string }

export function App() {
  const [st, setSt] = useState<HaulState>(() => cleanState(loadJson(LS_KEY)));
  const set = useCallback((p: Partial<HaulState>) => setSt((s) => ({ ...s, ...p })), []);
  const [got, setGot] = useState<Loaded | null>(null);
  const [err, setErr] = useState("");
  const [draft, setDraft] = useState<Contract>(blank);
  const [notice, setNotice] = useState<{ tone: "critical" | "nominal" | "warning"; text: string } | null>(null);
  const [pending, setPending] = useState<Contract[] | null>(null);
  const [clearing, setClearing] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);
  const importBtn = useRef<HTMLButtonElement>(null);
  const handRef = useRef<HTMLDivElement>(null);

  // both files at once: the page needs the ships and commodity names, and the map for places and distances
  useEffect(() => {
    const ctl = new AbortController();
    const get = (file: string) => fetch(`${import.meta.env.BASE_URL}${file}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${file}: HTTP ${r.status}`))));
    Promise.all([get("hauling.json"), get("map.json")])
      .then(([h, m]: [HaulData, unknown]) => {
        if (!h || !Array.isArray(h.ships) || !Array.isArray(h.commodities)) throw new Error("hauling.json: not hauling data");
        const atlas = atlasOf(indexMap(m));
        if (!atlas.places.length) throw new Error("map.json: no places to route between");
        const mb = (m as { build?: unknown } | null)?.build;
        setGot({ data: h, atlas, mapBuild: typeof mb === "string" ? mb : "" });
      })
      .catch((e: Error) => { if (e.name !== "AbortError") setErr(String(e.message ?? e)); });
    return () => ctl.abort();
  }, []);

  const saved = JSON.stringify(st);
  useEffect(() => { saveJsonDebounced(LS_KEY, JSON.parse(saved), 200); }, [saved]);

  // ticks of deliveries that are gone (removed, or their contract) are dropped; a tick survives edits to its delivery
  const liveKeys = st.contracts.flatMap((c) => c.deliveries.flatMap((d) => [`${c.id}/${d.id}/pickup`, `${c.id}/${d.id}/dropoff`])).join(" ");
  const doneKey = st.done.join(" ");
  useEffect(() => {
    const live = new Set(liveKeys.split(" "));
    if (st.done.some((k) => !live.has(k))) set({ done: st.done.filter((k) => live.has(k)) });
  }, [liveKeys, doneKey]);

  const atlas = got?.atlas;
  const ships = useMemo(() => (Array.isArray(got?.data.ships) ? got.data.ships : []), [got]);
  const commodities = useMemo(() => (Array.isArray(got?.data.commodities) ? got.data.commodities : []), [got]);
  const placeNames = useMemo(() => (atlas ? atlas.places.map((p) => p.name) : []), [atlas]);
  const names = useMemo((): Names => ({
    places: (atlas?.places ?? []).map((p): FreeOption => ({ value: p.name, hint: [p.where === p.sys ? "" : p.where, p.also.length ? `also in ${p.also.join(", ")}` : ""].filter(Boolean).join(" · ") || undefined, group: p.sys }))
      .sort((a, b) => (a.group ?? "").localeCompare(b.group ?? "") || a.value.localeCompare(b.value, "en", { numeric: true })),
    commodities: commodities.map((c) => ({ value: c })),
    known: (n: string) => !!atlas?.find(n),
  }), [atlas, commodities]);
  const route = useMemo(() => (atlas ? planRoute(st.contracts, st.capacity, atlas, { dock: st.dock, start: st.start }) : null), [atlas, st.contracts, st.capacity, st.dock, st.start]);
  const done = useMemo(() => new Set(st.done), [doneKey]);

  const ship = ships.find((s) => s.id === st.ship);
  const shipOpts = useMemo(() => [{ value: "", label: "No ship: set the SCU below" },
    ...[...ships].sort((a, b) => a.name.localeCompare(b.name)).map((s) => ({ value: s.id, label: `${s.name} · ${scuFmt(s.cargo)} SCU` }))], [ships]);
  const startOpts = useMemo(() => {
    const ps = [...(atlas?.places ?? [])].sort((a, b) => a.sys.localeCompare(b.sys) || a.name.localeCompare(b.name, "en", { numeric: true }));
    const o = [{ value: "", label: "At the first pickup" }, ...ps.map((p) => ({ value: p.name, label: p.where === p.sys ? p.name : `${p.name} · ${p.where}`, group: p.sys }))];
    if (st.start && !o.some((x) => x.value === st.start)) o.push({ value: st.start, label: `${st.start} (not on the map)`, group: "Other" });
    return o;
  }, [atlas, st.start]);

  /** adds what fits; returns how many were taken, so a caller keeps the rest (a read result, the typed contract) */
  const add = (cs: Contract[]): number => {
    const room = MAX_CONTRACTS - st.contracts.length;
    const take = cs.slice(0, Math.max(0, room));
    if (take.length) setSt((s) => ({ ...s, contracts: [...s.contracts, ...take] }));
    setNotice(take.length < cs.length ? { tone: "warning", text: `The list holds ${MAX_CONTRACTS} contracts: ${cs.length - take.length} not added${take.length ? "" : ". Remove some first"}.` } : null);
    return take.length;
  };
  // a tick stays through edits to SCU or commodity, not when the place of the step changes (that step is not flown yet)
  const edit = (c: Contract) => setSt((s) => {
    const old = s.contracts.find((x) => x.id === c.id);
    const moved = new Set<string>();
    for (const d of c.deliveries) {
      const o = old?.deliveries.find((x) => x.id === d.id);
      if (o && o.pickup !== d.pickup) moved.add(`${c.id}/${d.id}/pickup`);
      if (o && o.dropoff !== d.dropoff) moved.add(`${c.id}/${d.id}/dropoff`);
    }
    return { ...s, contracts: s.contracts.map((x) => (x.id === c.id ? c : x)), ...(moved.size ? { done: s.done.filter((k) => !moved.has(k)) } : {}) };
  });
  /** focus after the element that had it is gone (the page body otherwise) */
  const focusSoon = (el: () => HTMLElement | null | undefined) => window.setTimeout(() => el()?.focus(), 0);
  const remove = (id: string) => setSt((s) => ({ ...s, contracts: s.contracts.filter((x) => x.id !== id) }));

  const exportFile = () => {
    // the portal's export shape (a bare list, source_file), so a file goes either way
    const out = st.contracts.map(({ source, ...c }) => ({ ...c, ...(source ? { source_file: source } : {}) }));
    const url = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url; a.download = "hauling-contracts.json";
    document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importFile = (f: File) => {
    if (f.size > MAX_IMPORT) { setNotice({ tone: "critical", text: `"${f.name}" is over 2 MB: not a contracts file.` }); return; }
    f.text().then((t) => {
      const raw = JSON.parse(t), rows = contractRows(raw).length, cs = cleanContracts(raw);
      if (!cs.length) { setNotice({ tone: "critical", text: `"${f.name}" holds no contracts (a list of contracts, each with its deliveries, was expected).` }); return; }
      // rows past the cap or without a delivery are not taken: say so
      const skipped = rows > cs.length ? ` ${rows - cs.length} of its ${rows} rows were not taken (the list holds ${MAX_CONTRACTS}; a row needs a delivery).` : "";
      if (st.contracts.length) { setPending(cs); setNotice(skipped ? { tone: "warning", text: `"${f.name}":${skipped}` } : null); return; }
      set({ contracts: cs, done: [] });
      setNotice({ tone: skipped ? "warning" : "nominal", text: `Imported ${cs.length} contract${cs.length === 1 ? "" : "s"}.${skipped}` });
    }).catch(() => setNotice({ tone: "critical", text: `"${f.name}" is not a JSON file.` }));
  };

  const totalScu = st.contracts.reduce((a, c) => a + c.deliveries.reduce((b, d) => b + d.scu, 0), 0);
  const summary = route && st.contracts.length ? <span className="text-fg/85">{route.visits} stop{route.visits === 1 ? "" : "s"} · {fmtDist(route.dist)}{route.unknownLegs ? " +?" : ""}</span> : undefined;
  const appBar = <AppBar page="hauling" title="Hauling route" sections={SECTIONS} summary={summary} />;

  if (!got || !atlas || !route) {
    return (
      <TooltipProvider>
        {appBar}
        <PageShell banner={err ? <Alert tone="critical" title="Failed to load the game data">{err}. Reload the page; if it stays, the site is being updated.</Alert> : undefined}>
          {!err && <div className="card p-4"><p className="m-0 text-sm text-muted">Loading game data…</p></div>}
        </PageShell>
      </TooltipProvider>
    );
  }

  const rail = (
    <div className="flex flex-col gap-4">
      <div>
        <SectionHeading>Ship</SectionHeading>
        <Combobox aria-label="Ship" placeholder="Pick a ship…" options={shipOpts} value={ship ? ship.id : ""}
          onValueChange={(id) => { const s = ships.find((x) => x.id === id); set(s ? { ship: s.id, capacity: Math.max(1, s.cargo) } : { ship: "" }); }} className="w-full" />
        <div className="mt-2 flex items-center gap-2">
          <label htmlFor="hr-cap" className="text-sm">Hold</label>
          <NumberField id="hr-cap" size="sm" min={1} max={1e6} value={st.capacity} onValueChange={(v) => set({ capacity: v && v > 0 ? Math.min(1e6, Math.round(v)) : st.capacity })} className="w-28" />
          <span className="text-xs text-muted">SCU{ship ? (ship.cargo === st.capacity ? " (cargo grid, game data)" : ` · grid ${scuFmt(ship.cargo)}`) : ""}</span>
        </div>
        <p className="m-0 mt-1.5 text-xs text-muted">Picking a ship sets the hold to its cargo grid. Lower it for what you leave aboard, or set it with no ship.</p>
      </div>
      <div>
        <SectionHeading>Start</SectionHeading>
        <Combobox aria-label="Start place" placeholder="At the first pickup" options={startOpts} value={st.start} onValueChange={(v) => set({ start: v })} className="w-full" />
        <p className="m-0 mt-1.5 text-xs text-muted">Where you are now: the first leg is measured from here. Empty: the route starts at a pickup.</p>
      </div>
      <div>
        <SectionHeading>Stops</SectionHeading>
        <Switch label="Loading dock only" checked={st.dock} onCheckedChange={(dock) => set({ dock })} />
        <p className="m-0 text-xs text-muted">For a ship too big for the freight elevators: deliveries to or from a place without a loading dock are left out.</p>
      </div>
    </div>
  );

  const banner = notice ? <Alert tone={notice.tone} action={<Button size="xs" variant="ghost" onClick={() => setNotice(null)}>Dismiss</Button>}>{notice.text}</Alert> : undefined;

  return (
    <TooltipProvider>
      {appBar}
      <PageShell rail={rail} railTitle="Ship & route" banner={banner}>
        <Card id="s-contracts" title="Contracts"
          description={st.contracts.length ? `${st.contracts.length} contract${st.contracts.length === 1 ? "" : "s"}, ${scuFmt(totalScu)} SCU in all` : "Read them off screenshots, type them in, or import a file."}
          action={<span className="flex flex-wrap items-center justify-end gap-1">
            <Button ref={importBtn} size="xs" variant="ghost" icon={<Upload aria-hidden className="h-3.5 w-3.5" />} onClick={() => importRef.current?.click()} title="Open a contracts file (this page's or the StarOrg portal's export)">Import</Button>
            <Button size="xs" variant="ghost" icon={<Download aria-hidden className="h-3.5 w-3.5" />} onClick={exportFile} disabled={!st.contracts.length} title="Save the contracts as a JSON file">Export</Button>
            <Button size="xs" variant="danger" icon={<Trash2 aria-hidden className="h-3.5 w-3.5" />} onClick={() => setClearing(true)} disabled={!st.contracts.length || clearing}>Clear all</Button>
          </span>}>
          <input ref={importRef} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-hidden
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importFile(f); }} />
          <div className="flex flex-col gap-4">
            {clearing && (
              <Alert tone="warning" title={`Remove all ${st.contracts.length} contracts?`}
                action={<>
                  <Button size="xs" variant="danger" onClick={() => { set({ contracts: [], done: [] }); setClearing(false); setNotice(null); focusSoon(() => importBtn.current); }}>Remove all</Button>
                  <Button size="xs" variant="ghost" autoFocus onClick={() => setClearing(false)}>Keep them</Button>
                </>}>
                The route and its ticks go too. Export them first to keep a copy.
              </Alert>
            )}
            {pending && (
              <Alert tone="info" title={`The file holds ${pending.length} contract${pending.length === 1 ? "" : "s"}`}
                action={<>
                  <Button size="xs" variant="primary" onClick={() => { set({ contracts: pending, done: [] }); setPending(null); }}>Replace mine</Button>
                  <Button size="xs" onClick={() => { add(cleanContracts(pending, st.contracts.flatMap((c) => [c.id, ...c.deliveries.map((d) => d.id)]))); setPending(null); }}>Add to mine</Button>
                  <Button size="xs" variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
                </>}>
                You have {st.contracts.length} already. Replace them, or add these after them.
              </Alert>
            )}

            <Reader names={names} placeNames={placeNames} commodities={commodities} start={st.contracts.length + 1} onAdd={add} />

            <section aria-labelledby="hr-hand" className="flex min-w-0 flex-col gap-2">
              <h3 id="hr-hand" className="m-0 text-sm font-semibold text-fg/90">Enter a contract by hand</h3>
              <InsetPanel className="p-2 sm:p-3">
                <div ref={handRef}><ContractFields c={draft} n={st.contracts.length + 1} names={names} onChange={setDraft}
                  head={<Button size="xs" variant="primary" icon={<Plus aria-hidden className="h-3.5 w-3.5" />} disabled={incomplete(draft)}
                    title={incomplete(draft) ? "Fill in every pickup and drop-off first" : undefined}
                    onClick={() => { if (add([draft])) { setDraft(blank()); focusSoon(() => handRef.current?.querySelector<HTMLElement>("[role=combobox]")); } }}>Add contract</Button>} /></div>
              </InsetPanel>
              <p className="m-0 text-xs text-muted">Names come from the game map and the commodity list; type any other name and pick “Use …” to keep it.</p>
            </section>

            <section aria-labelledby="hr-list" className="flex min-w-0 flex-col gap-2">
              <h3 id="hr-list" className="m-0 text-sm font-semibold text-fg/90">Your contracts</h3>
              {st.contracts.length === 0 ? <p className="m-0 text-sm text-muted">None yet.</p> : (
                <ol className="m-0 flex list-none flex-col gap-2 p-0">
                  {st.contracts.map((c, i) => {
                    const scu = c.deliveries.reduce((a, d) => a + d.scu, 0);
                    const left = route.left.filter((l) => l.contract === c.id).length;
                    return (
                      <li key={c.id} className="inset-panel min-w-0 p-2 sm:p-3">
                        <div className="mb-2 flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-fg">Contract {i + 1}</span>
                          <span className="font-mono text-xs tabular-nums text-muted">{auec(c.reward)} · {scuFmt(scu)} SCU</span>
                          {left > 0 && <Tag tone="warning">{left} left out</Tag>}
                        </div>
                        <ContractFields c={c} n={i + 1} names={names} onChange={edit}
                          head={<Button size="xs" variant="ghost" icon={<Trash2 aria-hidden className="h-3.5 w-3.5" />} aria-label={`Remove contract ${i + 1}`} onClick={() => remove(c.id)}>Remove</Button>} />
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          </div>
        </Card>

        <Card id="s-route" title="Route"
          description={st.contracts.length ? `Pickups and drop-offs in flying order for a ${scuFmt(st.capacity)} SCU hold${st.dock ? ", loading docks only" : ""}. Tick each step as you go.` : undefined}>
          {st.contracts.length === 0 ? (
            <EmptyState title="No contracts yet" action={<Button size="xs" icon={<Plus aria-hidden className="h-3.5 w-3.5" />} onClick={() => document.getElementById("s-contracts")?.scrollIntoView({ behavior: "smooth" })}>Add one above</Button>}>
              Read a contract screenshot, type one in, or import a file in Contracts. The route shows up here as soon as there is one.
            </EmptyState>
          ) : (
            <RoutePlan route={route} contracts={st.contracts} capacity={st.capacity} atlas={atlas} start={st.start} done={done}
              onTick={(k, on) => setSt((s) => ({ ...s, done: on ? [...new Set([...s.done, k])] : s.done.filter((x) => x !== k) }))} />
          )}
          <Note>
            <b>Game data</b> ({got.data.channel.toUpperCase()} {got.mapBuild && got.mapBuild !== got.data.build ? `map ${got.mapBuild}, ships ${got.data.build}` : got.data.build}): the places, their positions and which have a loading dock (the game's star map),
            the ships' cargo grids and the commodity names. <b>Model:</b> distances are straight lines between positions, a place without one of its own counts
            from its planet or moon, a trip to another system goes to its gateway and the jump counts as none; the order is the shortest for up to {EXACT_MAX} deliveries; past that a
            greedy walk (the nearest allowed step next; at equal distance a drop-off first), good but not proven the best. Rewards are what you enter. <b>Screenshots</b> are read by tesseract.js in this
            browser; nothing is uploaded. Contracts and ticks are kept in this browser only.
          </Note>
        </Card>
      </PageShell>
    </TooltipProvider>
  );
}
