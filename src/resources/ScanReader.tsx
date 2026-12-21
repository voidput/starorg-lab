// Mining and resources page, the Calculator's "Read a scan screenshot" card. The player drops, pastes (Ctrl+V) or
// picks a screenshot of the ship's scan panel; the text is read on this device (ocr.ts, tesseract.js in a web
// worker, loaded only now), turned into mass, resistance, instability and composition (scan.ts), and shown as an
// editable form. Nothing reaches the calculator until the player checks it and presses "Fill the calculator". The
// picture is never uploaded and never kept: it lives in the page while the card shows it.
import { ClipboardPaste, ImageUp, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { Alert } from "../ui/Alert.tsx";
import { Button } from "../ui/Button.tsx";
import { Card, Note } from "../ui/Card.tsx";
import { Combobox } from "../ui/Combobox.tsx";
import { NumberField } from "../ui/NumberField.tsx";
import { ProgressBar } from "../ui/Progress.tsx";
import { Tag } from "../ui/Tag.tsx";
import { cn } from "../ui/tokens.ts";
import type { ResourcesData } from "./data.ts";
import { parseScan, toComp, type ScanCandidate, type ScanField, type ScanRead, type ScanRow } from "./scan.ts";

const LINK = "text-accent-300 underline-offset-2 hover:underline";
/** the largest picture accepted (a 4K PNG screenshot is about 10-15 MB) */
const MAX_BYTES = 30e6;
const STATUS: Record<string, string> = {
  "preparing the picture": "Preparing the picture",
  "loading tesseract core": "Loading the reader (about 3 MB, first time only)",
  "initializing tesseract": "Starting the reader",
  "loading language traineddata": "Loading the English model (about 3 MB, first time only)",
  "initializing api": "Starting the reader",
  "recognizing text": "Reading the text",
};

export interface ScanFill { mass: number | null; rres: number | null; rinst: number | null; comp: [string, number][]; rm: string }

export function ScanReader({ d, onFill, onMineral }: { d: ResourcesData; onFill: (p: ScanFill) => void; onMineral: (id: string) => void }) {
  const cands = useMemo((): ScanCandidate[] => (Array.isArray(d.minerals) ? d.minerals : []).map((m) => ({ id: m.id, name: m.name, ship: m.kinds.includes("ship") })), [d]);
  const shipOpts = useMemo(() => [{ value: "", label: "Not known" }, ...cands.filter((c) => c.ship).sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ value: c.id, label: c.name }))], [cands]);
  const candsRef = useRef(cands);
  candsRef.current = cands;

  const [phase, setPhase] = useState<"idle" | "reading" | "done">("idle");
  const [prog, setProg] = useState<{ status: string; progress: number } | null>(null);
  const [err, setErr] = useState("");
  const [read, setRead] = useState<ScanRead | null>(null);
  const [text, setText] = useState("");
  const [fields, setFields] = useState<Record<ScanField, number | null>>({ mass: null, res: null, inst: null });
  const [rows, setRows] = useState<ScanRow[]>([]);
  const [preview, setPreview] = useState("");
  const [filled, setFilled] = useState(false);
  const [over, setOver] = useState(false);
  const runId = useRef(0);
  const used = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // the preview's object URL goes when it is replaced or the card closes
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  // leaving the tab stops the reader (only if it was ever started: no load for nothing)
  useEffect(() => () => { runId.current++; if (used.current) void import("./ocr.ts").then((m) => m.stopReader()); }, []);

  const run = useCallback(async (file: File) => {
    const id = ++runId.current;
    setErr(""); setFilled(false);
    if (!file.type.startsWith("image/")) { setErr(`"${file.name || "That"}" is not a picture. Use a PNG, JPEG or WebP screenshot.`); return; }
    if (file.size > MAX_BYTES) { setErr("That picture is over 30 MB. Crop it to the scan panel first."); return; }
    used.current = true;
    setPreview(URL.createObjectURL(file));
    setPhase("reading"); setRead(null); setText(""); setProg({ status: "preparing the picture", progress: 0 });
    try {
      const ocr = await import("./ocr.ts");
      const t = await ocr.readText(file, (p) => { if (runId.current === id) setProg(p); });
      if (runId.current !== id) return;
      const r = parseScan(t, candsRef.current);
      setText(t); setRead(r); setRows(r.rows); setFields({ mass: r.mass, res: r.res, inst: r.inst }); setPhase("done");
    } catch (e) {
      if (runId.current !== id) return;
      const msg = e instanceof Error ? e.message : String(e);
      setErr(`Could not read the picture: ${msg || "the reader failed to start"}. ${/fetch|network|load/i.test(msg) ? "The reader's files did not load: check your connection (the English model comes from cdn.jsdelivr.net). " : ""}You can still enter the rock by hand below.`);
      setPhase("idle");
    }
  }, []);

  // Ctrl+V anywhere on the tab, when the clipboard holds a picture (text pastes are left alone)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = Array.from(e.clipboardData?.files ?? []).find((x) => x.type.startsWith("image/"));
      if (!f) return;
      e.preventDefault();
      void run(f);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [run]);

  const cancel = () => {
    runId.current++;
    setPhase("idle"); setProg(null);
    void import("./ocr.ts").then((m) => m.stopReader());
  };
  const clear = () => { runId.current++; setPhase("idle"); setRead(null); setRows([]); setText(""); setPreview(""); setErr(""); setFilled(false); };
  const onDrop = (e: DragEvent) => {
    e.preventDefault(); setOver(false);
    const f = Array.from(e.dataTransfer.files).find((x) => x.type.startsWith("image/")) ?? e.dataTransfer.files[0];
    if (f) void run(f);
  };

  const comp = toComp(rows, cands);
  const main = [...comp].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
  const fill = () => {
    onFill({ mass: fields.mass, rres: fields.res, rinst: fields.inst, comp, rm: main });
    setFilled(true);
  };
  const editRow = (i: number, p: Partial<ScanRow>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...p, ...(p.id !== undefined ? { name: cands.find((c) => c.id === p.id)?.name ?? null, score: p.id ? 1 : 0 } : {}) } : r)));
  const sum = rows.reduce((a, r) => a + (r.pct ?? 0), 0);
  const pct = prog ? Math.round(prog.progress * 100) : 0;

  return (
    <Card id="rc-scan" title="Read a scan screenshot"
      description={<>Drop, paste (Ctrl+V) or pick a screenshot of your ship's scan panel to fill in the rock. <b className="font-medium text-fg">The picture is read in your browser and never leaves your device.</b></>}>
      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={onDrop}
        className={cn("flex min-w-0 flex-wrap items-center gap-3 rounded-lg border border-dashed px-3 py-3", over ? "border-accent bg-accent/10" : "border-line")}>
        {preview ? <img src={preview} alt="Your screenshot" className="h-16 max-w-[8rem] shrink-0 rounded border border-line-soft object-contain" /> : <ImageUp aria-hidden className="h-6 w-6 shrink-0 text-muted" />}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="xs" icon={<ImageUp aria-hidden className="h-3.5 w-3.5" />} onClick={() => fileRef.current?.click()} disabled={phase === "reading"}>Pick a screenshot</Button>
            <span className="inline-flex items-center gap-1 text-xs text-muted"><ClipboardPaste aria-hidden className="h-3.5 w-3.5" /> or paste / drop it here</span>
            {phase === "reading" && <Button size="xs" variant="ghost" icon={<X aria-hidden className="h-3.5 w-3.5" />} onClick={cancel}>Cancel</Button>}
            {phase !== "reading" && (read || preview) && <Button size="xs" variant="ghost" onClick={clear}>Clear</Button>}
          </div>
          <span className="text-[11px] leading-snug text-muted">Best: snip just the panel (Win+Shift+S). The first read downloads the reader from this site and its English model from cdn.jsdelivr.net, about 6 MB in all, then the browser keeps them.</span>
        </div>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/bmp" className="sr-only" tabIndex={-1} aria-hidden
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void run(f); }} />
      </div>

      <div aria-live="polite" className="mt-2 flex flex-col gap-2">
        {phase === "reading" && prog && (
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted">{STATUS[prog.status] ?? "Working"}… {pct > 0 && pct < 100 ? `${pct} %` : ""}</span>
            <ProgressBar value={pct} total={100} />
          </div>
        )}
        {err && <Alert tone="critical">{err}</Alert>}
      </div>

      {phase === "done" && read && (
        <div className="mt-2 flex flex-col gap-3">
          {read.problems.length > 0 ? (
            <Alert tone="warning" title="Check these">
              <ul className="m-0 list-disc pl-4">{read.problems.map((p, i) => <li key={i}>{p}</li>)}</ul>
            </Alert>
          ) : <Note className="mt-0">Everything was found. Still check each value against the game before you use it.</Note>}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {(["mass", "res", "inst"] as ScanField[]).map((k) => (
              <div key={k} className="flex min-w-0 flex-col gap-1">
                <label htmlFor={`sc-${k}`} className="text-xs font-medium text-muted">{k === "mass" ? "Mass (kg)" : k === "res" ? "Resistance (%)" : "Instability"}</label>
                <NumberField id={`sc-${k}`} size="sm" value={fields[k]} min={0} max={k === "res" ? 100 : undefined} step={k === "mass" ? 100 : 1}
                  className={fields[k] === null ? "ring-1 ring-warning/60 rounded-md" : undefined}
                  onValueChange={(v) => setFields((f) => ({ ...f, [k]: v !== null && v >= 0 && (k !== "res" || v <= 100) && (k !== "mass" || v > 0) ? v : null }))} />
                {read.rejected[k] && <span className="text-[11px] text-warning-ink">read “{read.rejected[k]}”</span>}
              </div>
            ))}
          </div>

          {rows.length > 0 && (
            <section aria-labelledby="sc-rows" className="flex flex-col gap-2">
              <h4 id="sc-rows" className="m-0 text-xs font-semibold text-fg/90">Composition</h4>
              {rows.map((r, i) => (
                <div key={i} className="grid grid-cols-1 items-center gap-x-2 gap-y-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_5.5rem]">
                  <span className="min-w-0 truncate font-mono text-[11px] text-muted" title={`As read: ${r.raw}`}>{r.raw}</span>
                  {r.inert ? <span className="text-[13px]">Inert materials</span> : (
                    <span className="flex min-w-0 items-center gap-1.5">
                      <Combobox aria-label={`Mineral for "${r.raw}"`} size="sm" className="min-w-0 flex-1" value={r.id && shipOpts.some((o) => o.value === r.id) ? r.id : ""} options={shipOpts}
                        onValueChange={(v) => editRow(i, { id: v || null })} placeholder="Pick a mineral…" />
                      {r.id && r.score < 1 && <Tag tone="warning" title={`Closest name, ${Math.round(r.score * 100)} % alike`}>close</Tag>}
                      {r.id && !shipOpts.some((o) => o.value === r.id) && <Tag title="Not mined by ships: left out of the calculator">not ship</Tag>}
                    </span>
                  )}
                  <NumberField size="sm" aria-label={`Share of ${r.name ?? r.raw}, percent`} value={r.pct} min={0} max={100} step={0.01}
                    className={r.pct === null ? "ring-1 ring-warning/60 rounded-md" : undefined}
                    onValueChange={(v) => editRow(i, { pct: v !== null && v >= 0 && v <= 100 ? v : null })} />
                </div>
              ))}
              <span className={cn("text-xs tabular-nums", Math.abs(sum - 100) > 2 ? "text-warning-ink" : "text-muted")}>Shares add up to {Math.round(sum * 100) / 100} %.</span>
            </section>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button size="xs" variant="primary" onClick={fill} disabled={fields.mass === null && fields.res === null && fields.inst === null && !comp.length}>Fill the calculator</Button>
            {Array.from(new Set(rows.filter((r) => r.id).map((r) => r.id!))).slice(0, 3).map((id) => (
              <button key={id} type="button" className={cn(LINK, "rounded-sm text-xs")} onClick={() => onMineral(id)} title="Where it is mined and its quality, on the Mining tab">
                {cands.find((c) => c.id === id)?.name ?? id} details
              </button>
            ))}
          </div>
          {filled && <Alert tone="nominal">The rock below now holds these values{comp.length ? ` and ${comp.length} ore${comp.length > 1 ? "s" : ""}` : ""}; the link holds them too.</Alert>}

          <details className="text-xs text-muted">
            <summary className="cursor-pointer">The text as read</summary>
            <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded border border-line-soft p-2 font-mono text-[11px]">{text || "(nothing)"}</pre>
          </details>
        </div>
      )}

      <Note>
        Reading text from a picture is a best effort. It depends on the screenshot's size, your HUD colour and UI scale, and blur or
        compression. Decimal points and % signs are often lost or misread (1 and 7, 0 and 8, 5 and S), and rows can run together.
        A value outside its range is left empty, not guessed; names are matched to the game's minerals only when they are at
        least 80 % alike. Check every value against the game. Tested on sample text, not on a set of real screenshots.
      </Note>
    </Card>
  );
}
