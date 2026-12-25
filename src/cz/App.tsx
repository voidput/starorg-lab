// CZ timer page (cz.html): executive hangar cycle, keycard printers, vault door. Rules and sources: model.ts.
import { RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { BUILTIN, cleanState, CYCLE_URL, fmtLeft, parseCycle, phaseAt, PRESETS, syncTo, vaultAt, windows, ZONES, type Cycle, type CzState, type Light, type Preset } from "./model.ts";
import { loadJson, saveJson } from "../shared/persist.ts";
import { useNow } from "../shared/position/usePosition.ts";
import { Alert } from "../ui/Alert.tsx";
import { AppBar } from "../ui/AppBar.tsx";
import { Button } from "../ui/Button.tsx";
import { Card, Note } from "../ui/Card.tsx";
import { PageShell } from "../ui/PageShell.tsx";
import { Switch } from "../ui/Switch.tsx";
import { cn } from "../ui/tokens.ts";
import { TooltipProvider } from "../ui/Tooltip.tsx";

const SKEY = "lab:cz:v1";
const SYNC_MS = 15 * 60_000;
const SOON_MS = 5 * 60_000;
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const day = (t: number) => new Date(t).toLocaleDateString([], { weekday: "short" });

/** two short tones; silent where the browser does not allow sound yet */
function beep() {
  try {
    const ctx = new AudioContext();
    for (const [at, hz] of [[0, 660], [0.22, 880]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = hz; g.gain.setValueAtTime(0.15, ctx.currentTime + at); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + at + 0.2);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + at); o.stop(ctx.currentTime + at + 0.2);
    }
    setTimeout(() => void ctx.close(), 800);
  } catch { /* no sound */ }
}

const LIGHT: Record<Light, string> = {
  green: "border-nominal bg-nominal shadow-[0_0_14px_var(--color-nominal)]", red: "border-critical bg-critical shadow-[0_0_14px_var(--color-critical)]", off: "border-line bg-void",
};
const TINT: Record<Preset["tint"], string> = { blue: "bg-info", green: "bg-nominal", yellow: "bg-warning", red: "bg-critical", plain: "bg-muted" };

export function App() {
  const now = useNow(true, 500);
  const [st, setSt] = useState<CzState>(() => cleanState(loadJson<CzState>(SKEY)));
  const set = useCallback((p: Partial<CzState>) => setSt((s) => ({ ...s, ...p })), []);
  useEffect(() => saveJson(SKEY, st), [st]);

  // the live cycle: a server restart moves it, cztimer.com follows
  const [cycle, setCycle] = useState<Cycle>(BUILTIN);
  const [synced, setSynced] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const ctl = new AbortController();
    const load = () => fetch(CYCLE_URL, { signal: ctl.signal, credentials: "omit", referrerPolicy: "no-referrer" })
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((raw: unknown) => { const c = parseCycle(raw); if (!c) throw new Error("unexpected values"); setCycle(c); setSynced(Date.now()); setFailed(false); })
      .catch((e: Error) => { if (e.name !== "AbortError") { console.warn("cztimer.com", e); setFailed(true); } });
    void load();
    const id = setInterval(load, SYNC_MS);
    return () => { ctl.abort(); clearInterval(id); };
  }, []);

  const p = phaseAt(now, cycle, st.offset), wins = windows(now, cycle, st.offset, 7);
  const closing = p.open && p.left <= SOON_MS;
  const vault = st.vault ? vaultAt(now, st.vault) : undefined;

  // sound when something changes state: hangars, a printer ready, the vault opens
  const done = Object.entries(st.ends).filter(([, end]) => end <= now).map(([id]) => id).sort().join(",");
  const signal = `${p.open}|${closing}|${done}|${vault?.open ?? false}`;
  const last = useRef(signal);
  useEffect(() => {
    const [o, c, d, v] = signal.split("|"), [o0, c0, d0, v0] = last.current.split("|");
    last.current = signal;
    if (st.sound && (o !== o0 || (c === "true" && c0 !== "true") || d.length > d0.length || (v === "true" && v0 !== "true"))) beep();
  }, [signal, st.sound]);
  const title = `${p.open ? "OPEN" : "CLOSED"} ${fmtLeft(p.left)} · CZ timer`;
  useEffect(() => { document.title = title; }, [title]);

  const start = (id: string) => set({ ends: { ...st.ends, [id]: Date.now() + PRESETS.get(id)!.min * 60_000 } });
  const clear = (id: string) => set({ ends: Object.fromEntries(Object.entries(st.ends).filter(([k]) => k !== id)) });

  return (
    <TooltipProvider>
      <AppBar page="cz" title="CZ timer" summary={<span>Hangars {p.open ? "open" : "closed"} <b className="font-medium text-accent-300">{fmtLeft(p.left)}</b></span>} />
      <PageShell banner={failed && !synced ? <Alert tone="warning" title="Live sync not reached">Using the cycle saved in this page (24 Dec 2026). A server restart since then shifts it: check the lights in game and use the buttons below.</Alert> : undefined}>
        <Card id="hangar" title="Executive hangars" description="PYAM hangars in Pyro: one shared cycle, about 65 min open, 120 min closed"
          action={<Switch label="Sound" checked={st.sound} onCheckedChange={(sound) => { set({ sound }); if (sound) beep(); }} />}>
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="flex min-w-0 flex-col items-center gap-4 py-3 text-center">
              <p className={cn("m-0 font-orbitron text-2xl font-bold tracking-wider uppercase", closing ? "text-warning-ink" : p.open ? "text-nominal-ink" : "text-critical-ink")}>{closing ? "Closing: get out" : p.open ? "Open" : "Closed"}</p>
              <p role="timer" aria-label={`${p.open ? "Closes" : "Opens"} in ${fmtLeft(p.left)}`} className="m-0 font-mono text-6xl font-semibold tabular-nums max-sm:text-5xl">{fmtLeft(p.left)}</p>
              <p className="m-0 text-sm text-muted">{p.open ? "Closes" : "Opens"} at <b className="font-medium text-fg">{clock(p.next)}</b> your time</p>
              <div role="img" aria-label={`Lights over the door: ${p.lights.join(", ")}`} className="flex gap-3">{p.lights.map((l, i) => <i key={i} aria-hidden className={cn("h-8 w-8 rounded-full border-2", LIGHT[l])} />)}</div>
              <div className="h-1.5 w-full max-w-md overflow-hidden rounded-full bg-elevated"><div className={cn("h-full", p.open ? "bg-nominal" : "bg-critical")} style={{ width: `${p.share * 100}%` }} /></div>
              <p className="m-0 max-w-md text-xs text-muted">{p.open ? "One light goes dark every 12 min; the last 5 min are all dark. Ships still inside when the doors shut are destroyed." : "One light turns green every 24 min. Four green: it opens within 24 min."}</p>
            </div>
            <div>
              <h3 className="m-0 mb-1.5 text-sm font-semibold">Next openings</h3>
              <ul className="m-0 flex list-none flex-col p-0 text-sm">
                {wins.map((w) => <li key={w.from} className="flex justify-between gap-3 border-b border-line-soft py-1.5"><span className="text-muted">{day(w.from)}</span><span className="font-mono tabular-nums">{clock(w.from)} to {clock(w.to)}</span><span className="w-16 text-right text-muted">{w.from <= now ? "now" : `in ${Math.floor((w.from - now) / 3_600_000)}h${String(Math.floor(((w.from - now) % 3_600_000) / 60_000)).padStart(2, "0")}`}</span></li>)}
              </ul>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line-soft pt-3 text-sm">
            <span className="text-muted">Lights in game disagree? Press when you see it happen:</span>
            <Button size="sm" onClick={() => set({ offset: syncTo("open", Date.now(), cycle) })}>Just opened</Button>
            <Button size="sm" onClick={() => set({ offset: syncTo("closed", Date.now(), cycle) })}>Just closed</Button>
            {st.offset !== 0 && <><span className="font-mono text-xs text-warning-ink">moved {st.offset > 0 ? "+" : "−"}{fmtLeft(Math.abs(st.offset) * 1000)}</span><Button size="sm" variant="ghost" onClick={() => set({ offset: 0 })}>Undo</Button></>}
          </div>
          <Note>{synced ? `Cycle synced from cztimer.com at ${clock(synced)}, again every 15 min.` : "Cycle saved in this page."} Your clock must be right for it to match.</Note>
        </Card>

        <Card id="vault" title="Ruin Station vault door" description="Open 1 min, closed 20 min, repeating. Nothing reports it: press the button the moment you see it open."
          action={st.vault ? <Button size="sm" variant="ghost" onClick={() => set({ vault: 0 })}>Clear</Button> : undefined}>
          <div className="flex flex-wrap items-center gap-4">
            <Button onClick={() => set({ vault: Date.now() })}>It just opened</Button>
            {vault && <p className="m-0 text-sm"><b className={cn("font-semibold", vault.open ? "text-nominal-ink" : "text-critical-ink")}>{vault.open ? "Open" : "Closed"}</b> <span className="font-mono text-2xl tabular-nums">{fmtLeft(vault.left)}</span> <span className="text-muted">{vault.open ? "until it shuts" : `opens at ${clock(now + vault.left)}`}</span></p>}
          </div>
        </Card>

        <Card id="printers" title="Keycards and mine" description="Start one when you or your team use the printer. Kept in this browser only.">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {ZONES.map((z) => (
              <section key={z.zone} aria-label={z.zone} className="flex min-w-0 flex-col gap-2">
                <h3 className="m-0 text-sm font-semibold">{z.zone}</h3>
                {z.items.map((it) => {
                  const end = st.ends[it.id], left = end ? end - now : 0, ready = !!end && left <= 0, mine = it.id === "align-mine-hole";
                  return (
                    <div key={it.id} className={cn("inset-panel flex min-h-14 items-center gap-2 px-3 py-2", ready ? "border-nominal/60" : end && left < 180_000 && "border-warning/60")}>
                      <i aria-hidden className={cn("h-2.5 w-2.5 shrink-0 rounded-full", TINT[it.tint])} />
                      <span className="min-w-0 flex-1 text-sm">{it.name}<span className="block text-xs text-muted">{ready ? (mine ? "imploded" : "ready") : end ? `${mine ? "implodes" : "ready"} at ${clock(end)}` : `${it.min} min`}</span></span>
                      {end && !ready && <span className={cn("font-mono text-lg tabular-nums", left < 180_000 && "text-warning-ink")}>{fmtLeft(left)}</span>}
                      {end && <Button size="icon" variant="ghost" aria-label={`Reset ${z.zone} ${it.name}`} onClick={() => clear(it.id)}><RotateCcw aria-hidden className="h-3.5 w-3.5" /></Button>}
                      {(!end || ready) && <Button size="sm" aria-label={`Start ${z.zone} ${it.name}`} onClick={() => start(it.id)}>Start</Button>}
                    </div>
                  );
                })}
              </section>
            ))}
          </div>
        </Card>

        <Note>
          Timings are found by players, not in the game files, and a patch can change them. Cycle and lights: <a href="https://cztimer.com/" target="_blank" rel="noreferrer" className="text-accent-300 hover:underline">cztimer.com</a> and{" "}
          <a href="https://exec.xyxyll.com/" target="_blank" rel="noreferrer" className="text-accent-300 hover:underline">exec.xyxyll.com</a> (MIT, © Xyxyll). This page asks cztimer.com for the cycle when it opens, so that site sees a request from your browser.
        </Note>
      </PageShell>
    </TooltipProvider>
  );
}
