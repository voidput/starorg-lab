// Quick wheel page (wheel.html): a prize wheel for org events, ported from the SC-ORG-BOT Quick Wheel without the
// account and API parts. A list of names, a prize, three modes (spin to win, elimination, round robin), a winners
// log. The winner is picked with crypto before the wheel moves (wheel.ts planSpin) and the wheel stops on it.
// The list and prize are saved in this browser (localStorage) and the address carries them in its fragment
// (#n=…&p=…&mode=…), which browsers never send to the web host (not on reload, not in Referer); they leave the
// browser only in a link the player copies and shares. Pure parts in wheel.ts. Guide: docs/quick-wheel.md.
import { Link2, Plus, RotateCcw, Trash2, Trophy, UserX } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type FormEvent } from "react";
import { loadJson, saveJson } from "../shared/persist.ts";
import { Alert } from "../ui/Alert.tsx";
import { ActionButton, AppBar } from "../ui/AppBar.tsx";
import { Button } from "../ui/Button.tsx";
import { Card, Note } from "../ui/Card.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { PageShell } from "../ui/PageShell.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { Tag } from "../ui/Tag.tsx";
import { TextInput } from "../ui/TextInput.tsx";
import { Tooltip, TooltipProvider } from "../ui/Tooltip.tsx";
import { cn } from "../ui/tokens.ts";
import { useMediaQuery } from "../ui/useMediaQuery.ts";
import { Wheel, type SpinRun } from "./Wheel.tsx";
import {
  addNames, afterWin, fromSaved, landed, linkFrom, MAX_NAMES, MODE_LABEL, MODES, NAME_MAX, NAME_SEPARATORS, newRound, onWheelFlags, otherQuery,
  parseNamesInfo, planSpin, PRIZE_MAX, refill, REMOVE_DELAY, removeAt, removesWinner, setMode, startNames, toLink, whyNoSpin, type Mode, type Round,
} from "./wheel.ts";

const KEY = "lab:wheel:v1";
const MODE_TIP: Record<Mode, string> = {
  "spin-to-win": "Every spin picks a winner; everyone stays on the wheel.",
  elimination: "The name the wheel stops on is out: off the wheel and off the list.",
  "round-robin": "Each name can win once per round; Next round puts everyone back.",
};

interface Win { n: number; name: string; prize: string; mode: Mode }

/** first state: the link's names, else the saved ones, else the sample. A link with names brings its own prize (even
 *  none); without names, the link's prize, else the saved one. Old links (?n=…) are read too. */
function initial() {
  const link = linkFrom(location.search, location.hash);
  const saved = fromSaved(loadJson(KEY));
  const names = startNames(link.names, saved.names);
  const fromLink = link.names !== null && saved.names !== null && saved.names.length > 0 && saved.names.join("\n") !== names.join("\n");
  return {
    round: newRound(names, link.mode),
    prize: link.names !== null ? link.prize : link.prize || saved.prize,
    savedOther: fromLink ? saved.names : null,
  };
}

/** the page address with the wheel's state in the fragment (other query keys kept) */
const pageUrl = (query: string, origin = "") => `${origin}${location.pathname}${otherQuery(location.search)}${query ? `#${query}` : ""}`;

export function App() {
  const [init] = useState(initial);
  const [round, setRound] = useState<Round>(init.round);
  const [prize, setPrize] = useState(init.prize);
  /** the saved list, when the link brought a different one (offered back in a notice) */
  const [savedOther, setSavedOther] = useState<string[] | null>(init.savedOther);
  /** saving starts with the player's first change, so opening a link never overwrites the saved list; names and
   *  prize apart, so a prize edit alone does not write a link's names over the saved list */
  const [namesDirty, setNamesDirty] = useState(false);
  const [prizeDirty, setPrizeDirty] = useState(false);
  const [draft, setDraft] = useState("");
  const [addNote, setAddNote] = useState("");
  const [rotation, setRotation] = useState(0);
  const [spin, setSpin] = useState<SpinRun | null>(null);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<(Win & { index: number }) | null>(null);
  const [log, setLog] = useState<Win[]>([]);
  /** "" or the copy confirmation: with the names, or without them (list too long for a link) */
  const [copied, setCopied] = useState<"" | "full" | "short">("");
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const seq = useRef(0);
  const removeTimer = useRef<number | undefined>(undefined);
  const copyTimer = useRef<number | undefined>(undefined);
  /** false once unmounted: a clipboard promise that settles later sets no state and no timer */
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; window.clearTimeout(removeTimer.current); window.clearTimeout(copyTimer.current); };
  }, []);
  // focus to restore after the focused control goes away (a removed name, an emptied list, a hidden button)
  const addRef = useRef<HTMLInputElement>(null);
  const spinRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const focusNext = useRef<number | "add" | "spin" | null>(null);
  useLayoutEffect(() => {
    const f = focusNext.current;
    if (f === null) return;
    focusNext.current = null;
    if (f === "spin") { spinRef.current?.focus(); return; }
    const buttons = f === "add" ? [] : [...(listRef.current?.querySelectorAll<HTMLButtonElement>("button[data-remove]") ?? [])];
    (buttons[Math.min(f as number, buttons.length - 1)] ?? addRef.current)?.focus();
  });

  const busy = spin !== null || pending;
  const { names, wheel, mode } = round;
  const edit = (r: Round) => { setRound(r); setNamesDirty(true); };

  // the address fragment follows the list, prize and mode (defaults left out); an old ?n= query is dropped from it.
  // localStorage after the first change.
  const link = toLink({ names, prize, mode });
  const linkQuery = useRef(link.query);
  linkQuery.current = link.query;
  useEffect(() => { history.replaceState(null, "", pageUrl(link.query)); }, [link.query]);
  // a wheel link pasted into this tab's address bar changes only the fragment (no page load): load it
  useEffect(() => {
    const onHash = () => {
      const q = location.hash.replace(/^#/, "");
      if (q !== linkQuery.current && /(^|&)(n|p|mode)=/.test(q)) location.reload();
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const namesKey = names.join("\n");
  useEffect(() => {
    if (!namesDirty && !prizeDirty) return;
    // what is not changed here keeps its saved value (a link's names stay out of storage until the list is edited)
    const before = fromSaved(loadJson(KEY));
    const keepNames = namesDirty ? (namesKey ? namesKey.split("\n") : []) : before.names;
    saveJson(KEY, { ...(keepNames ? { names: keepNames } : {}), prize: prizeDirty ? prize : before.prize });
  }, [namesDirty, prizeDirty, namesKey, prize]);

  const add = (text: string) => {
    const { names: got, cut } = parseNamesInfo(text);
    if (!got.length) return;
    const { round: r, added, dropped } = addNames(round, got);
    if (added) edit(r);
    const note = [
      added > 1 ? `Added ${added} names.` : "",
      dropped ? `The wheel holds ${MAX_NAMES} names: ${dropped} not added.` : "",
      cut ? `${cut === 1 ? "1 name was" : `${cut} names were`} longer than ${NAME_MAX} characters and cut short.` : "",
    ];
    setAddNote(note.filter(Boolean).join(" "));
  };
  const submit = (e: FormEvent) => { e.preventDefault(); add(draft); setDraft(""); };
  // a pasted list (lines, tabs, commas or semicolons) goes in whole; a single name is pasted into the box as usual
  const paste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData("text");
    if (NAME_SEPARATORS.test(text.trim())) { e.preventDefault(); add(text); }
  };

  const spinNow = () => {
    if (busy || wheel.length < 2) return;
    const p = planSpin(rotation, wheel.length);
    seq.current += 1;
    setResult(null);
    setSpin({ id: seq.current, from: rotation, to: p.to, index: p.index });
  };
  const spinDone = (id: number) => {
    if (!spin || spin.id !== id) return;
    setRotation(spin.to);
    setSpin(null);
    const l = landed(round, spin.index);
    if (!l) return;
    const win: Win = { n: log.length + 1, name: l.winner, prize: mode === "elimination" ? "" : prize.trim(), mode };
    setRound(l.round);
    setResult({ ...win, index: spin.index });
    setLog((prev) => [win, ...prev]);
    if (!removesWinner(mode)) return;
    // the winner stays on the wheel a moment so it can be seen, then leaves (one entry: duplicates survive)
    setPending(true);
    const index = spin.index, wasMode = mode;
    removeTimer.current = window.setTimeout(() => {
      removeTimer.current = undefined;
      setRound((r) => afterWin(r, l.winner, index));
      if (wasMode === "elimination") setNamesDirty(true);
      setResult((x) => (x ? { ...x, index: -1 } : x));
      setPending(false);
    }, REMOVE_DELAY);
  };

  const copyLink = () => {
    const url = pageUrl(link.query, location.origin), withNames = link.names;
    const done = () => {
      if (!mounted.current) return;
      setCopied(withNames ? "full" : "short");
      window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(""), withNames ? 1600 : 4000);
    };
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(done).catch(() => window.prompt("Copy this link", url));
    else window.prompt("Copy this link", url);
  };
  const reset = () => { setRound(refill(round)); setLog([]); setResult(null); };
  const clearList = () => {
    if (!names.length || window.confirm(`Remove all ${names.length} names from the list?`)) { focusNext.current = "add"; edit(newRound([], mode)); setResult(null); }
  };
  const removeName = (i: number) => { focusNext.current = i; edit(removeAt(round, i)); setResult(null); };
  const refillWheel = () => { focusNext.current = "spin"; setRound(refill(round)); setResult(null); };
  const useSaved = () => { if (savedOther) { focusNext.current = "add"; setRound(newRound(savedOther, mode)); setSavedOther(null); setResult(null); } };
  const keepLinked = () => { focusNext.current = "add"; setSavedOther(null); };

  const flags = onWheelFlags(names, wheel);
  // stable keys: a name and which copy of it (a removal above does not remount the rows below)
  const seen = new Map<string, number>();
  const keys = names.map((x) => { const k = seen.get(x) ?? 0; seen.set(x, k + 1); return `${x}\u0000${k}`; });
  const off = names.length - wheel.length;
  const canSpin = !busy && wheel.length >= 2;
  // why Spin is off: shown under the result too once the wheel is down to one (or none), and announced with it
  const why = busy ? "" : whyNoSpin(round, log.length > 0);
  const said = result ? (result.mode === "elimination" ? `Eliminated: ${result.name}` : `Winner: ${result.name}${result.prize ? `, wins ${result.prize}` : ""}`) : "";
  const live = spin ? "Spinning…" : [said, said ? why : ""].filter(Boolean).join(". ");

  return (
    <TooltipProvider>
      <AppBar page="wheel" title="Quick wheel"
        summary={<span className="text-fg/85">{wheel.length} on the wheel{copied && <span className="sr-only"> · {copied === "full" ? "link copied" : "link copied without the names (list too long)"}</span>}</span>}
        actions={<>
          <ActionButton icon={<Link2 aria-hidden className="h-3.5 w-3.5" />} label="Copy link" onClick={copyLink}
            confirm={copied === "full" ? "Link copied" : copied === "short" ? "Copied without names" : undefined}
            hint={link.names ? "Copy a link with the names, the prize and the mode. Anyone you send it to sees the names." : "Copy a link with the prize and the mode (the list is too long for a link)."} />
          <ActionButton icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} label="Reset" disabled={busy}
            hint="Put everyone on the list back on the wheel and clear the winners (keeps the names and the prize)" onClick={reset} />
        </>} />
      <PageShell banner={savedOther ? (
        <Alert tone="info" title="Names from a link"
          action={<>
            <Button size="xs" onClick={useSaved} disabled={busy}>Use my saved list ({savedOther.length})</Button>
            <Button size="xs" variant="ghost" onClick={keepLinked}>Keep these</Button>
          </>}>
          This page opened with the names in its link. Your saved list stays as it was until you change this one.
        </Alert>
      ) : undefined}>
        <Card className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <label className="flex min-w-0 flex-col gap-1 max-sm:w-full">
            <span className="font-orbitron text-[11px] font-bold uppercase tracking-[0.16em] text-muted">Prize</span>
            <TextInput value={prize} maxLength={PRIZE_MAX} placeholder="What the winner gets (optional)" disabled={spin !== null}
              onChange={(e) => { setPrize(e.target.value); setPrizeDirty(true); }} className="w-72 max-sm:w-full" />
          </label>
          <div className="flex min-w-0 flex-col gap-1 max-sm:w-full">
            <span className="font-orbitron text-[11px] font-bold uppercase tracking-[0.16em] text-muted">Mode</span>
            <SegmentedControl<Mode> aria-label="Mode" value={mode} onValueChange={(m) => { if (!busy) { setRound(setMode(round, m)); setResult(null); } }}
              className="max-sm:w-full max-sm:[&>*]:flex-1"
              options={MODES.map((m) => ({ value: m, label: MODE_LABEL[m], tip: MODE_TIP[m], disabled: busy && m !== mode }))} />
          </div>
          <p className="m-0 min-w-0 flex-1 basis-64 text-xs text-muted">
            {MODE_TIP[mode]} The pick is made with your browser's secure random numbers before the wheel turns; the wheel stops on it.
          </p>
        </Card>

        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <Card title="Wheel" className="min-w-0"
            action={mode === "round-robin" ? (
              <span className="flex items-center gap-2">
                <span className="font-mono tabular-nums">{round.won.length} won · {wheel.length} left</span>
                <Button size="xs" icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} onClick={() => { setRound(refill(round)); setResult(null); }} disabled={busy}>Next round</Button>
              </span>
            ) : off > 0 ? (
              <Button size="xs" icon={<RotateCcw aria-hidden className="h-3.5 w-3.5" />} onClick={refillWheel} disabled={busy}>Refill wheel</Button>
            ) : undefined}>
            <Wheel names={wheel} rotation={rotation} spin={spin} reduced={reduced} highlight={result && !spin ? result.index : -1}
              onDone={spinDone} canSpin={canSpin} onSpin={spinNow} spinRef={spinRef} />
            <div className="mt-3 flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 text-center">
              <p role="status" aria-live="polite" className="sr-only">{live}</p>
              {result ? (
                <div aria-hidden className="flex w-full min-w-0 max-w-full flex-col items-center gap-1">
                  <span className={cn("flex items-center gap-2 font-orbitron text-xs font-bold uppercase tracking-[0.2em]", result.mode === "elimination" ? "text-critical-ink" : "text-accent-300")}>
                    {result.mode === "elimination" ? <UserX aria-hidden className="h-4 w-4" /> : <Trophy aria-hidden className="h-4 w-4" />}
                    {result.mode === "elimination" ? "Eliminated" : "Winner"}
                  </span>
                  <span className="max-w-full font-orbitron text-2xl font-bold text-fg [overflow-wrap:anywhere] sm:text-3xl">{result.name}</span>
                  {result.prize && <span className="max-w-full text-sm text-muted [overflow-wrap:anywhere]">wins <b className="font-semibold text-fg">{result.prize}</b></span>}
                  {why && <span className="mt-1 max-w-full text-sm text-muted [overflow-wrap:anywhere]">{why}</span>}
                </div>
              ) : spin ? (
                <span aria-hidden className="font-mono text-xs uppercase tracking-[0.2em] text-muted">Spinning…</span>
              ) : why ? (
                <span className="max-w-full text-sm text-muted [overflow-wrap:anywhere]">{why}</span>
              ) : (
                <span className="text-sm text-muted">Press Spin (or focus it and press Enter or Space).</span>
              )}
            </div>
          </Card>

          <div className="flex min-w-0 flex-col gap-4">
            <Card title={`Names (${names.length})`}
              action={names.length ? <Button size="xs" variant="danger" icon={<Trash2 aria-hidden className="h-3.5 w-3.5" />} onClick={clearList} disabled={busy}>Clear list</Button> : undefined}>
              <form onSubmit={submit} className="flex gap-2">
                {/* no maxLength: a cap here would cut a pasted or typed comma list (and its last name) without a word; each
                    name is capped at NAME_MAX when added, and a name cut short is reported */}
                <TextInput ref={addRef} aria-label="Name to add" placeholder="Add a name, or paste a list" value={draft}
                  onChange={(e) => setDraft(e.target.value)} onPaste={paste} disabled={busy} className="flex-1" autoComplete="off" />
                <Button type="submit" variant="primary" icon={<Plus aria-hidden className="h-3.5 w-3.5" />} disabled={busy || !draft.trim() || names.length >= MAX_NAMES}>Add</Button>
              </form>
              <Note>Separate several names with commas, or paste one per line. Up to {MAX_NAMES} names; a name may appear twice (two chances).</Note>
              <p role="status" className="m-0 min-h-0 text-xs text-muted empty:hidden">{addNote}</p>
              {!link.names && (
                <Note className="text-warning-ink">This list is too long for a page link: Copy link carries the prize and the mode, not the names.</Note>
              )}
              {names.length === 0 ? (
                <EmptyState title="No names yet">Add the players taking part, one by one or as a pasted list.</EmptyState>
              ) : (
                <ul ref={listRef} aria-label="Names" className="m-0 mt-2 flex max-h-[26rem] list-none flex-col gap-1 overflow-y-auto p-0 pr-1">
                  {Array.isArray(names) && names.map((name, i) => (
                    <li key={keys[i]} className={cn("flex min-w-0 items-center gap-2 rounded-md border border-line-soft bg-void/40 py-0.5 pr-0.5 pl-2", !flags[i] && "opacity-60")}>
                      <span className="min-w-0 flex-1 truncate text-sm" title={name}>{name}</span>
                      {!flags[i] && <Tag tone={mode === "round-robin" ? "nominal" : "neutral"}>{mode === "round-robin" ? "won" : "off wheel"}</Tag>}
                      <Tooltip content={`Remove ${name}`}>
                        <Button size="icon" variant="danger" aria-label={`Remove ${name}`} icon={<Trash2 aria-hidden className="h-3.5 w-3.5" />} disabled={busy}
                          data-remove onClick={() => removeName(i)} />
                      </Tooltip>
                    </li>
                  ))}
                </ul>
              )}
              <Note className="mt-3">
                The names and the prize stay in this browser (saved on this device only). The address carries them after a #,
                which browsers never send to the web host; they leave this browser only if you copy the link and share it.
              </Note>
            </Card>

            <Card title="Winners" action={log.length ? <Button size="xs" variant="ghost" onClick={() => setLog([])} disabled={busy}>Clear log</Button> : undefined}>
              {log.length === 0 ? (
                <p className="m-0 text-sm text-muted">Winners show here, newest first. The log is not saved: it clears when the page is closed.</p>
              ) : (
                <ol aria-label="Winners, newest first" className="m-0 flex max-h-72 list-none flex-col gap-1 overflow-y-auto p-0 pr-1">
                  {Array.isArray(log) && log.map((w) => (
                    <li key={w.n} className="flex min-w-0 items-center gap-2 rounded-md border border-line-soft bg-void/40 px-2 py-1">
                      <span className="w-7 shrink-0 font-mono text-xs tabular-nums text-muted">#{w.n}</span>
                      <span className="min-w-0 flex-1 truncate text-sm" title={w.name}>{w.name}</span>
                      {w.mode === "elimination" ? <Tag tone="critical">out</Tag> : w.prize ? <Tag tone="info" title={w.prize} className="max-w-[45%] truncate">{w.prize}</Tag> : null}
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </div>
        </div>
      </PageShell>
    </TooltipProvider>
  );
}
