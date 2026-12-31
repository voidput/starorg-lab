// What was just taken away on the trade page, with a way back: Reset, a cleared ship list, a place or commodity left out.
import { X } from "lucide-react";
import { useEffect } from "react";
import { Button } from "../ui/Button.tsx";

export interface Undone { id: number; text: string; undo: () => void }
const STAYS_MS = 20_000;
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
