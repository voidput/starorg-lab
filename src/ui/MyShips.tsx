// The "My ships" button of the top bar with its panel, and the filter that goes with it. The list: ../shared/myShips.ts.
import { Download, Upload, Warehouse } from "lucide-react";
import { useRef, useState } from "react";
import { askRsiPlus, setMyShips, useMyShips } from "../shared/myShips.ts";
import { readFleet } from "../trade/fleet.ts";
import { ActionButton } from "./ActionButton.tsx";
import { Alert } from "./Alert.tsx";
import { Button } from "./Button.tsx";
import { Checkbox } from "./Checkbox.tsx";
import { Sheet } from "./Sheet.tsx";

type Said = { tone: "info" | "warning" | "critical" | "nominal"; title: string; text: string; setup?: true };
const count = (n: number) => `${n} ship${n === 1 ? "" : "s"}`;

/** `on`: what this page does with the list, one sentence */
export function MyShipsButton({ on }: { on: string }) {
  const names = useMyShips();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [said, setSaid] = useState<Said | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const load = () => {
    // asked before anything else: RSI+ answers only inside the click
    const answer = askRsiPlus();
    setBusy(true); setSaid(null);
    void answer.then((r) => {
      setBusy(false);
      if (!r) { setSaid({ tone: "info", title: "RSI+ did not answer", text: "", setup: true }); return; }
      if (r.status === "error") { setSaid({ tone: "warning", title: "RSI+ could not send your ships", text: "Reload this page. If that does not help, check that StarOrg Lab is still on in RSI+ under Settings, Integrations." }); return; }
      if (r.status === "empty") { setSaid({ tone: "warning", title: "No ships in RSI+ yet", text: "Load your hangar in RSI+ first, then try again." }); return; }
      if (r.status === "partial") {
        setMyShips([...names, ...r.names]);
        setSaid({ tone: "warning", title: `${count(r.names.length)} loaded, some may be missing`, text: "RSI+ had not read your whole hangar. Your earlier list was kept." });
        return;
      }
      setMyShips(r.names);
      setSaid({ tone: "nominal", title: `${count(r.names.length)} loaded from RSI+`, text: "" });
    });
  };
  const read = (f: File | undefined) => {
    if (!f) return;
    f.text().then((t) => {
      const got = readFleet(JSON.parse(t));
      if (!got) throw new Error("no ships");
      const list = got.map((o) => o.name || o.code);
      setMyShips(list);
      setSaid({ tone: "nominal", title: `${count(new Set(list).size)} loaded from ${f.name}`, text: "" });
    }).catch(() => setSaid({ tone: "critical", title: "Not loaded", text: `${f.name} is not a fleet file. In RSI+: My ships, Export fleet, JSON file.` }));
  };
  return (
    <>
      <ActionButton icon={<Warehouse aria-hidden className="h-3.5 w-3.5" />} label="My ships" hint={names.length ? `${count(names.length)} on your list` : "Load your ships from RSI+ or a file"} onClick={() => { setSaid(null); setOpen(true); }} />
      <Sheet open={open} onOpenChange={setOpen} title="My ships" side="right">
        <div className="flex flex-col gap-4 text-sm">
          <p className="m-0 text-fg/85">{on} The list holds ship names only, stays in this browser and works on every Lab page that has this button.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={load} disabled={busy} icon={<Download aria-hidden className="h-3.5 w-3.5" />}>{busy ? "Asking RSI+…" : "Load from RSI+"}</Button>
            <Button onClick={() => file.current?.click()} icon={<Upload aria-hidden className="h-3.5 w-3.5" />}>Load a file</Button>
            <input ref={file} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-label="Fleet file" onChange={(e) => { read(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
          <div role="status">
            {said && <Alert tone={said.tone} title={said.title}>{said.setup ? <>
              <ol className="m-0 list-decimal pl-5"><li>Install the RSI+ browser extension.</li><li>In RSI+, open Settings, Integrations and switch on StarOrg Lab.</li><li>Reload this page and try again.</li></ol>
              <p className="m-0 mt-2">Without RSI+, load a fleet file: RSI+, HangarXPLOR and FleetView files work.</p></> : said.text}</Alert>}
          </div>
          {names.length > 0 && <section>
            <div className="mb-1 flex items-center justify-between gap-2"><h3 className="m-0 text-sm font-semibold">{count(names.length)}</h3><Button size="xs" variant="ghost" onClick={() => { setMyShips([]); setSaid(null); }}>Clear the list</Button></div>
            <ul className="m-0 list-none p-0">{[...names].sort((a, b) => a.localeCompare(b)).map((n) => <li key={n} className="border-b border-line-soft py-1.5 last:border-b-0">{n}</li>)}</ul>
          </section>}
        </div>
      </Sheet>
    </>
  );
}

/** shown once there is a list */
export function MyShipsFilter({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return useMyShips().length ? <Checkbox label="my ships" help="Only the ships on your list. This filter is not part of a copied link." checked={checked} onCheckedChange={onChange} /> : null;
}
