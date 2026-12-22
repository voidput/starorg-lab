// Hauling route, the screenshot reader in the Contracts card. The player drops, pastes (Ctrl+V) or picks one or more
// screenshots of contracts, drags a box over the contract panel (remembered for next time, as the portal remembers
// its last crop) or reads the whole picture; each is read on this device by the Mining page's reader
// (src/resources/ocr.ts: tesseract.js in a web worker, loaded only now) and its text goes through parseContract.
// Every result is shown as editable fields first: nothing joins the list until the player adds it. The pictures are
// never uploaded and never kept.
import { ClipboardPaste, Crop, ImageUp, ScanText, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type DragEvent, type PointerEvent as RPointerEvent } from "react";
import { Alert } from "../ui/Alert.tsx";
import { Button } from "../ui/Button.tsx";
import { InsetPanel, Note } from "../ui/Card.tsx";
import { ProgressBar } from "../ui/Progress.tsx";
import { Tag } from "../ui/Tag.tsx";
import { cn } from "../ui/tokens.ts";
import { blankDelivery, ContractFields, incomplete, type Names } from "./ContractFields.tsx";
import { NumberField } from "../ui/NumberField.tsx";
import { cleanRect, cropBlob, inkBlob, loadCrop, MIN_SIDE, rectFrom, saveCrop, type Rect } from "./crop.ts";
import { newId, parseContract, readReward, type Contract } from "./model.ts";

/** the largest picture accepted (a 4K PNG screenshot is about 10-15 MB) */
const MAX_BYTES = 30e6;
/** pictures read in one go */
const MAX_FILES = 12;
const TYPES = "image/png,image/jpeg,image/webp,image/bmp";
const TYPE_SET = new Set(TYPES.split(","));
/** an error text ends with one full stop, however the thrown message ends */
const sentence = (s: string) => s.trim().replace(/[.\s]+$/, "");
const STATUS: Record<string, string> = {
  "preparing the picture": "Preparing the picture",
  "loading tesseract core": "Loading the reader (about 3 MB, first time only)",
  "initializing tesseract": "Starting the reader",
  "loading language traineddata": "Loading the English model (about 3 MB, first time only)",
  "initializing api": "Starting the reader",
  "recognizing text": "Reading the text",
};

interface Result { key: string; file: string; text: string; contract: Contract | null; /** the picture could not be read */ error?: string }

export function Reader({ names, placeNames, commodities, start, onAdd }: {
  names: Names; placeNames: readonly string[]; commodities: readonly string[];
  /** first contract number to label results with */ start: number;
  /** returns how many it took (the list has a cap): only those leave the results */
  onAdd: (cs: Contract[]) => number;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [preview, setPreview] = useState("");
  const [crop, setCrop] = useState<Rect | null>(loadCrop);
  const [drag, setDrag] = useState<Rect | null>(null);
  const [reading, setReading] = useState(false);
  const [prog, setProg] = useState<{ i: number; n: number; status: string; progress: number } | null>(null);
  const [results, setResults] = useState<Result[]>([]);
  const [err, setErr] = useState("");
  const [over, setOver] = useState(false);
  const runId = useRef(0);
  const used = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLHeadingElement>(null);
  /** pictures of the batch being read that are done (a cancel keeps the rest selected) */
  const doneN = useRef(0);
  const from = useRef<{ x: number; y: number; id: number } | null>(null);
  const dataRef = useRef({ placeNames, commodities });
  dataRef.current = { placeNames, commodities };
  const readingRef = useRef(false);
  readingRef.current = reading;

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  // leaving the page stops the reader (only if it was ever started: no load for nothing)
  useEffect(() => () => { runId.current++; if (used.current) void import("../resources/ocr.ts").then((m) => m.stopReader()); }, []);

  const choose = useCallback((list: File[]) => {
    if (!list.length) return;
    runId.current++;
    // a new picture during a read: the old read is dropped, and its worker stopped so the next does not wait on it
    if (readingRef.current) void import("../resources/ocr.ts").then((m) => m.stopReader());
    const bad: string[] = [], ok: File[] = [];
    for (const f of list) {
      if (!TYPE_SET.has(f.type)) bad.push(`"${f.name || "That"}" is not a PNG, JPEG, WebP or BMP picture`);
      else if (f.size > MAX_BYTES) bad.push(`"${f.name || "That picture"}" is over 30 MB`);
      else if (ok.length >= MAX_FILES) bad.push(`"${f.name}" is past the ${MAX_FILES} pictures read at once`);
      else ok.push(f);
    }
    setErr(bad.length ? `${bad.join("; ")}. Use PNG, JPEG, WebP or BMP screenshots.` : "");
    setReading(false); setProg(null);
    setFiles(ok);
    setPreview(ok.length ? URL.createObjectURL(ok[0]) : "");
  }, []);

  // Ctrl+V anywhere on the page, when the clipboard holds a picture (text pastes are left alone)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const fs = Array.from(e.clipboardData?.files ?? []).filter((x) => x.type.startsWith("image/"));
      // any picture is taken from the paste (choose says which kinds it cannot read); text pastes are left alone
      if (!fs.length) return;
      e.preventDefault();
      choose(fs);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [choose]);

  /** the batch minus the pictures already read: stays selected after a cancel or a reader that failed to start */
  const keepRest = (batch: File[]) => {
    const rest = batch.slice(doneN.current);
    setFiles(rest);
    if (rest.length !== batch.length) setPreview(rest.length ? URL.createObjectURL(rest[0]) : "");
  };

  const read = async (useCrop: boolean) => {
    const id = ++runId.current;
    const batch = files, r = useCrop ? crop : null;
    if (!batch.length) return;
    if (r) saveCrop(r);
    used.current = true;
    doneN.current = 0;
    setErr(""); setReading(true);
    let ocr: typeof import("../resources/ocr.ts");
    try {
      ocr = await import("../resources/ocr.ts");
    } catch (e) {
      if (runId.current === id) { setErr(`Could not load the reader: ${sentence(e instanceof Error ? e.message : String(e))}. Reload the page, or enter the contract by hand below.`); setReading(false); setProg(null); }
      return;
    }
    for (let i = 0; i < batch.length; i++) {
      if (runId.current !== id) return;
      const f = batch[i], name = f.name || `pasted picture ${i + 1}`;
      const onProg = (p: { status: string; progress: number }) => { if (runId.current === id) setProg({ i, n: batch.length, ...p }); };
      try {
        setProg({ i, n: batch.length, status: "preparing the picture", progress: 0 });
        const blob = r ? await cropBlob(f, r) : f;
        let text = await ocr.readText(blob, onProg);
        if (runId.current !== id) return;
        const { placeNames: pn, commodities: cm } = dataRef.current;
        let contract = parseContract(text, pn, cm, name);
        // nothing found: once more with the text picked out by local contrast (a flat panel on a flat ground)
        if (!contract) {
          const again = await ocr.readText(await inkBlob(blob), onProg);
          if (runId.current !== id) return;
          const c2 = parseContract(again, pn, cm, name);
          if (c2) { contract = c2; text = again; }
        }
        setResults((rs) => [...rs, { key: newId("r"), file: name, text, contract }]);
      } catch (e) {
        if (runId.current !== id) return;
        const msg = sentence(e instanceof Error ? e.message : String(e));
        // the reader itself did not start: every picture would fail the same way, stop here and keep them selected
        if (/did not start|stopped|fetch|network|failed to start|worker/i.test(msg)) {
          setErr(`Could not start the reader: ${msg || "it failed to start"}. The reader's files did not load: check your connection (the English model comes from cdn.jsdelivr.net). You can still enter the contract by hand below.`);
          keepRest(batch); setReading(false); setProg(null);
          return;
        }
        // one bad picture (not decodable, too large) does not stop the others
        setResults((rs) => [...rs, { key: newId("r"), file: name, text: "", contract: null, error: msg || "the picture could not be read" }]);
      }
      doneN.current = i + 1;
    }
    if (runId.current !== id) return;
    setFiles([]); setPreview(""); setReading(false); setProg(null);
    // the Read button went with the preview: focus the results
    window.setTimeout(() => resultsRef.current?.focus(), 0);
  };

  const cancel = () => {
    runId.current++;
    keepRest(files);
    setReading(false); setProg(null);
    void import("../resources/ocr.ts").then((m) => m.stopReader());
  };
  const clearCrop = () => { setCrop(null); saveCrop(null); };
  const close = () => { runId.current++; setFiles([]); setPreview(""); setReading(false); setProg(null); setDrag(null); };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setOver(false); choose(Array.from(e.dataTransfer.files)); };

  // the selection box: drag on the picture (mouse, pen or finger); a tap clears it
  const at = (e: RPointerEvent) => {
    const b = boxRef.current!.getBoundingClientRect();
    return { x: (e.clientX - b.left) / Math.max(1, b.width), y: (e.clientY - b.top) / Math.max(1, b.height) };
  };
  const down = (e: RPointerEvent) => {
    if (reading || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = at(e);
    from.current = { ...p, id: e.pointerId };
    setDrag(rectFrom(p.x, p.y, p.x, p.y));
  };
  const move = (e: RPointerEvent) => {
    const f = from.current;
    if (!f || f.id !== e.pointerId) return;
    const p = at(e);
    setDrag(rectFrom(f.x, f.y, p.x, p.y));
  };
  const up = (e: RPointerEvent) => {
    const f = from.current;
    if (!f || f.id !== e.pointerId) return;
    from.current = null;
    const p = at(e), r = rectFrom(f.x, f.y, p.x, p.y);
    setDrag(null);
    if (r.w >= MIN_SIDE && r.h >= MIN_SIDE) setCrop(r); else clearCrop();
  };
  /** the box by numbers (% of the picture): the keyboard's way to set it */
  const setSide = (k: keyof Rect, pct: number | null) => {
    const base = crop ?? { x: 0, y: 0, w: 1, h: 1 };
    const next = cleanRect({ ...base, [k]: (pct ?? 0) / 100 });
    if (next) setCrop(next);
  };
  const shown = drag ?? crop;

  const setResult = (key: string, p: Partial<Result>) => setResults((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const drop = (key: string) => setResults((rs) => rs.filter((r) => r.key !== key));
  const ready = results.filter((r) => r.contract);
  /** a result's contract number: counted over the results that have one */
  const numOf = new Map(ready.map((r, i) => [r.key, start + i]));
  const addMany = (rs: Result[]) => {
    const taken = onAdd(rs.map((r) => r.contract!));
    const gone = new Set(rs.slice(0, taken).map((r) => r.key));
    setResults((all) => all.filter((r) => !gone.has(r.key)));
  };
  const pct = prog ? Math.round(((prog.i + (prog.status === "recognizing text" ? prog.progress : 0)) / prog.n) * 100) : 0;

  return (
    <section aria-labelledby="hr-read" className="flex min-w-0 flex-col gap-2">
      <h3 id="hr-read" className="m-0 text-sm font-semibold text-fg/90">Read screenshots</h3>
      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={onDrop}
        className={cn("flex min-w-0 flex-wrap items-center gap-3 rounded-lg border border-dashed px-3 py-3", over ? "border-accent bg-accent/10" : "border-line")}>
        <ImageUp aria-hidden className="h-6 w-6 shrink-0 text-muted" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="xs" icon={<ImageUp aria-hidden className="h-3.5 w-3.5" />} onClick={() => fileRef.current?.click()} disabled={reading}>Pick screenshots</Button>
            <span className="inline-flex items-center gap-1 text-xs text-muted"><ClipboardPaste aria-hidden className="h-3.5 w-3.5" /> or paste (Ctrl+V) / drop them here</span>
          </div>
          <span className="text-[11px] leading-snug text-muted">
            <b className="font-medium text-fg">The pictures are read in your browser and never leave your device.</b> Open the contract in the mobiGlas, screenshot it, then
            box the contract panel. The first read downloads the reader from this site and its English model from cdn.jsdelivr.net, about 6 MB, then the browser keeps them.
          </span>
        </div>
        <input ref={fileRef} type="file" multiple accept={TYPES} className="sr-only" tabIndex={-1} aria-hidden
          onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; choose(fs); }} />
      </div>

      {preview && (
        <InsetPanel className="flex flex-col gap-2 p-2">
          <p className="m-0 text-xs text-muted" id="hr-crop-help">
            <Crop aria-hidden className="mr-1 inline h-3.5 w-3.5" />
            Drag a box around the contract panel (the list of Collect and Deliver lines and the reward); a tap clears it.
            {files.length > 1 && ` ${files.length} pictures: the same box is used for each, so take them at the same screen size.`}
          </p>
          <div ref={boxRef} className="relative mx-auto inline-block max-w-full overflow-hidden rounded border border-line-soft select-none">
            <img src={preview} alt={`Your screenshot${files[0]?.name ? `, ${files[0].name}` : ""}`} draggable={false} className="block max-h-[55vh] max-w-full"
              onError={() => { const n = files[0]?.name; setFiles((fs) => fs.slice(1)); setPreview(files[1] ? URL.createObjectURL(files[1]) : ""); setErr(`"${n || "That picture"}" is not a picture this browser can open.`); }} />
            <div aria-hidden className={cn("absolute inset-0 touch-none", reading ? "cursor-progress" : "cursor-crosshair")}
              onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { from.current = null; setDrag(null); }}>
              {shown && (
                <div className="pointer-events-none absolute border-2 border-accent shadow-[0_0_0_9999px_color-mix(in_srgb,var(--color-void)_60%,transparent)]"
                  style={{ left: `${shown.x * 100}%`, top: `${shown.y * 100}%`, width: `${shown.w * 100}%`, height: `${shown.h * 100}%` }} />
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {crop && <Button size="xs" variant="primary" icon={<ScanText aria-hidden className="h-3.5 w-3.5" />} disabled={reading} onClick={() => void read(true)}>Read the box</Button>}
            <Button size="xs" variant={crop ? "secondary" : "primary"} icon={<ScanText aria-hidden className="h-3.5 w-3.5" />} disabled={reading} onClick={() => void read(false)}>Read the whole picture</Button>
            {crop && !reading && <Button size="xs" variant="ghost" onClick={clearCrop}>Clear the box</Button>}
            {reading ? <Button size="xs" variant="ghost" icon={<X aria-hidden className="h-3.5 w-3.5" />} onClick={cancel}>Cancel</Button>
              : <Button size="xs" variant="ghost" icon={<X aria-hidden className="h-3.5 w-3.5" />} onClick={close}>Close</Button>}
            {crop && <span className="text-[11px] text-muted">Box: {Math.round(crop.w * 100)} × {Math.round(crop.h * 100)} % of the picture; kept for the next picture once read</span>}
          </div>
          <details className="text-xs text-muted">
            <summary className="cursor-pointer">Set the box by numbers</summary>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {([["x", "Left"], ["y", "Top"], ["w", "Width"], ["h", "Height"]] as const).map(([k, label]) => (
                <span key={k} className="inline-flex items-center gap-1">
                  <span aria-hidden>{label}</span>
                  <NumberField size="sm" aria-label={`Box ${label.toLowerCase()}, % of the picture`} min={0} max={100} disabled={reading}
                    value={crop ? Math.round(crop[k] * 100) : k === "w" || k === "h" ? 100 : 0} onValueChange={(v) => setSide(k, v)} className="w-16" />
                </span>
              ))}
              <span>% of the picture</span>
            </div>
          </details>
        </InsetPanel>
      )}

      <div aria-live="polite" className="flex flex-col gap-2">
        {reading && prog && (
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted">
              {prog.n > 1 ? `Picture ${prog.i + 1} of ${prog.n}: ` : ""}{STATUS[prog.status] ?? "Working"}…{prog.status === "recognizing text" && prog.progress > 0 && prog.progress < 1 ? ` ${Math.round(prog.progress * 100)} %` : ""}
            </span>
            <ProgressBar value={pct} total={100} />
          </div>
        )}
        {err && <Alert tone="critical">{err}</Alert>}
      </div>

      {results.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h4 ref={resultsRef} tabIndex={-1} className="m-0 text-xs font-medium text-fg/90 outline-none">Read: {results.length} picture{results.length === 1 ? "" : "s"}</h4>
            <span className="text-xs text-muted">Check each against the game, fix what was misread, then add it. Places the map does not know are marked.</span>
            {ready.length > 1 && <Button size="xs" variant="primary" className="ml-auto" onClick={() => addMany(ready)}>Add all {ready.length}</Button>}
          </div>
          {results.map((r) => (
            <InsetPanel key={r.key} className="flex flex-col gap-2 p-2 sm:p-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="min-w-0 truncate text-xs font-medium text-fg/90" title={r.file}>{r.file}</span>
                {r.contract ? <Tag tone="info">read: {r.contract.deliveries.length} deliver{r.contract.deliveries.length === 1 ? "y" : "ies"}</Tag> : <Tag tone="warning">{r.error ? "not read" : "no delivery line"}</Tag>}
              </div>
              {r.contract ? (
                <ContractFields c={r.contract} n={numOf.get(r.key) ?? start} names={names} onChange={(c) => setResult(r.key, { contract: c })}
                  head={<>
                    <Button size="xs" variant="primary" onClick={() => addMany([r])}
                      title={incomplete(r.contract) ? "A pickup or drop-off is empty: that delivery stays off the route until it is filled in" : undefined}>Add</Button>
                    <Button size="xs" variant="ghost" onClick={() => drop(r.key)}>Discard</Button>
                  </>} />
              ) : (
                <Alert tone="warning" title={r.error ? `Could not read this picture: ${r.error}.` : "No delivery line was found in this picture"}
                  action={<span className="flex flex-wrap gap-1">
                    <Button size="xs" onClick={() => setResult(r.key, { contract: { id: newId("c"), reward: readReward(r.text), deliveries: [blankDelivery()], source: r.file } })}>Enter it by hand</Button>
                    <Button size="xs" variant="ghost" onClick={() => drop(r.key)}>Discard</Button>
                  </span>}>
                  {r.error ? "Pick it again as a PNG, JPEG, WebP or BMP screenshot, or type the contract in." : "The reader found no “Deliver … SCU of … to …” line. Box just the contract panel and try again, or type the contract in."}
                </Alert>
              )}
              <details className="text-xs text-muted">
                <summary className="cursor-pointer">The text as read</summary>
                <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded border border-line-soft p-2 font-mono text-[11px]">{r.text || "(nothing)"}</pre>
              </details>
            </InsetPanel>
          ))}
        </div>
      )}
      <Note className="mt-0">
        Reading text from a picture is a best effort: small or compressed screenshots, a busy background and odd HUD colours
        cause misreads (1 and 7, 0 and 8, l and I). Names are matched to the game's places and commodities when they are close; check every line.
      </Note>
    </section>
  );
}
