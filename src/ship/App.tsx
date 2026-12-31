// Ship pages (ship.html): ?ship=<record id or RSI name> opens one ship, no ship lists them all. Data: the files the
// other pages bake, joined by record id (./model.ts); its own files are the pictures and paints (./art.ts). docs/ship-pages.md.
import { ArrowLeft, Link2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { LoadoutData } from "../build/schema.ts";
import type { CargoData } from "../cargo/model.ts";
import type { RepairData } from "../repair/model.ts";
import type { RrrData } from "../rrr/model.ts";
import { useChannels, type Channel } from "../shared/channels.ts";
import type { TtkData } from "../ttkmodel.ts";
import { Alert } from "../ui/Alert.tsx";
import { ActionButton, AppBar } from "../ui/AppBar.tsx";
import { Card } from "../ui/Card.tsx";
import { MyShipsButton } from "../ui/MyShips.tsx";
import { PageShell } from "../ui/PageShell.tsx";
import { TooltipProvider } from "../ui/Tooltip.tsx";
import { useArt } from "./Art.tsx";
import { Detail } from "./Detail.tsx";
import { ShipList } from "./List.tsx";
import { warmRows } from "../ranking/model.ts";
import { addressOf, buildShips, resolveShip, stateIn, type Files, type ShipState } from "./model.ts";

const fileOf = (list: Channel[], id: string) => list.find((c) => c.id === id)?.file ?? "";

export function App() {
  const lo = useChannels("loadout"), tt = useChannels("ttk"), ca = useChannels("cargo"), re = useChannels("repair"), rr = useChannels("rrr");
  const ready = lo.ready && tt.ready && ca.ready && re.ready && rr.ready;
  const [st, setSt] = useState<ShipState>(() => stateIn(location).st);
  const [inHash, setInHash] = useState(() => stateIn(location).hash);
  const set = useCallback((p: Partial<ShipState>) => setSt((s) => ({ ...s, ...p })), []);
  const [data, setData] = useState<{ ch: string; files: Files } | null>(null);
  const [err, setErr] = useState("");
  const art = useArt();
  const [copied, setCopied] = useState(false);

  // a version that is not baked: LIVE
  const chan = lo.list.find((c) => c.id === st.channel) ?? lo.list.find((c) => c.id === "live") ?? lo.list[0];
  const ch = chan?.id ?? "live";
  useEffect(() => { if (ready && st.channel !== ch) set({ channel: ch }); }, [ready, ch, st.channel]);

  const names = ready ? [chan?.file ?? "", fileOf(tt.list, ch), fileOf(ca.list, ch), fileOf(re.list, ch), fileOf(rr.list, ch)].join("|") : "";
  useEffect(() => {
    if (!names) return;
    const ctl = new AbortController();
    const get = async (file: string): Promise<unknown> => {
      const r = await fetch(`${import.meta.env.BASE_URL}${file}`, { signal: ctl.signal });
      if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`);
      return r.json();
    };
    // only the loadout file is needed; without one of the others its part of the page is left out
    const extra = (file: string) => (file ? get(file).catch((e: Error) => { if (e.name === "AbortError") throw e; return null; }) : Promise.resolve(null));
    const [l, ...rest] = names.split("|");
    setErr("");
    Promise.all([get(l), ...rest.map(extra)]).then(async ([L, T, cargo, repair, rrr]) => {
      const load = L as LoadoutData | null;
      if (!load || !Array.isArray(load.ships) || !load.items) throw new Error(`${l}: not ship data`);
      const same = <X extends { build: string; ships: unknown[] }>(x: unknown) => { const y = x as X | null; return y && Array.isArray(y.ships) && y.build === load.build ? y : undefined; };
      const ttk = same<TtkData>(T);
      if (ttk) await warmRows(ttk, ctl.signal);
      if (ctl.signal.aborted) return;
      setData({ ch, files: { cd: { L: load, T: ttk }, cargo: same<CargoData>(cargo), repair: same<RepairData>(repair), rrr: same<RrrData>(rrr) } });
    }).catch((e: Error) => { if (e.name !== "AbortError") setErr(e.message); });
    return () => ctl.abort();
  }, [names]);

  const files = data?.files;
  const rows = useMemo(() => (files ? buildShips(files) : []), [files]);
  const ship = useMemo(() => resolveShip(rows, st.ship, st.code), [rows, st.ship, st.code]);
  const asked = st.ship || st.code;

  // the address says the record id once the ship is known, so a copied link does not depend on a name
  useEffect(() => { if (ship && (st.ship !== ship.id || st.code)) set({ ship: ship.id, code: "" }); }, [ship, st.ship, st.code]);
  const end = addressOf(st, inHash);
  useEffect(() => { if (end !== `${location.search}${location.hash}`) history.replaceState(null, "", `${location.pathname}${end}`); }, [end]);
  useEffect(() => { document.title = ship ? `${ship.name} · StarOrg Lab` : "StarOrg Lab · Ships"; }, [ship]);
  useEffect(() => {
    const back = () => { const a = stateIn(location); setSt(a.st); setInHash(a.hash); };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);

  /** another ship, or the list (""): a step the browser's back button undoes */
  const open = useCallback((id: string) => {
    const next: ShipState = { ...st, ship: id, code: "", add: [], paint: "", tab: id ? st.tab : "overview" };
    history.pushState(null, "", `${location.pathname}${addressOf(next, inHash)}`);
    setSt(next);
    window.scrollTo(0, 0);
  }, [st, inHash]);
  const copy = () => {
    navigator.clipboard?.writeText(location.href).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1600); }).catch(() => window.prompt("Copy this link", location.href));
  };

  const label = chan?.label ?? "LIVE";
  return (
    <TooltipProvider>
      <AppBar page="ship" title="Ships"
        version={{ value: ch, onChange: (id) => set({ channel: id }), hint: "Game data every figure is read from.",
          options: lo.list.map((c) => ({ id: c.id, label: c.label, title: `${c.label} game data ${c.build ?? ""}` })), note: <span title="game data build">{files?.cd.L.build ?? "loading…"}</span> }}
        summary={ship ? <span className="whitespace-nowrap text-fg/85">{ship.name}{copied && <span className="sr-only"> · link copied</span>}</span> : undefined}
        actions={<><MyShipsButton on="On this page it adds a filter for your ships to the list of all ships." />{asked && <>
          <ActionButton icon={<ArrowLeft aria-hidden className="h-3.5 w-3.5" />} label="All ships" hint="Back to the list of every ship" onClick={() => open("")} />
          <ActionButton icon={<Link2 aria-hidden className="h-3.5 w-3.5" />} label="Copy link" hint="Copy a link to this ship and tab" onClick={copy} confirm={copied ? "Link copied" : undefined} />
        </>}</>} />
      <PageShell banner={err ? <Alert tone="critical" title="Failed to load">{err}</Alert> : undefined}>
        {!files && !err && <Card><p className="m-0 text-sm text-muted">Loading game data…</p></Card>}
        {files && !files.cd.T && <Alert tone="warning" title="Combat data missing">The Time to kill data for this game version did not load or is from another build, so gun, missile and shield figures are left out.</Alert>}
        {files && ship && <Detail key={ship.id} r={ship} rows={rows} files={files} art={art} st={st} set={set} onOpen={open} />}
        {files && asked && !ship && <Alert tone="warning" title={`No page for ${asked}`}>The Lab's {label} data has no such ship. Ground vehicles and ships that are not in the game yet have no page. Pick one below.</Alert>}
        {files && !ship && <ShipList rows={rows} hulls={art.hulls} channel={ch} onOpen={open} />}
      </PageShell>
    </TooltipProvider>
  );
}
