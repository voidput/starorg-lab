// What was just taken away, with a way back for 20 seconds: a page's Reset, a cleared list, a place left out.
import { X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "./Button.tsx";

export interface Undone { id: number; text: string; undo: () => void }
const STAYS_MS = 20_000;

/** `offer` after the change is made; `last` and `done` go to the UndoBar */
export function useUndo() {
  const [last, setLast] = useState<Undone | null>(null);
  const id = useRef(0);
  const offer = useCallback((text: string, undo: () => void) => setLast({ id: ++id.current, text, undo }), []);
  const done = useCallback(() => setLast(null), []);
  return { last, offer, done };
}

export function UndoBar({ last, onDone }: { last: Undone | null; onDone: () => void }) {
  const id = last?.id;
  useEffect(() => {
    if (id === undefined) return;
    const timer = window.setTimeout(onDone, STAYS_MS);
    return () => window.clearTimeout(timer);
  }, [id, onDone]);
  // the region stands before there is anything to say, so a screen reader hears the text arrive
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-(--layer-popover) flex justify-center px-4">
      {last && <div className="pointer-events-auto flex max-w-full items-center gap-2 rounded-lg border border-line bg-elevated py-1.5 pr-1.5 pl-4 text-sm text-fg shadow-lg">
        <span className="min-w-0">{last.text}</span>
        <Button variant="primary" onClick={() => { last.undo(); onDone(); }}>Undo</Button>
        <Button size="icon" variant="ghost" aria-label="Dismiss" onClick={onDone} icon={<X aria-hidden className="h-3.5 w-3.5" />} />
      </div>}
    </div>
  );
}
