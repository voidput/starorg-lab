// Blueprints page, owned list import: a modal (Radix Dialog: focus trap, Escape, scroll lock) that says what a picked
// file would change before anything is written: how many blueprints it adds, how many it keeps, how many owned ones
// are not in the file, and how many of its ids this game version does not have. Add (merge) or Replace.
import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { BlueprintIndex } from "../contracts/data.ts";
import { Button } from "../ui/Button.tsx";
import { n } from "./bits.tsx";
import type { ImportDiff } from "./owned.ts";

export type ImportState =
  | { file: string; ok: false; error: string }
  | { file: string; ok: true; ids: Set<string>; skipped: number; diff: ImportDiff };

export function OwnedImport({ state, ix, onClose, onApply }: {
  state: ImportState | null;
  ix: BlueprintIndex | null;
  onClose: () => void;
  onApply: (mode: "merge" | "replace") => void;
}) {
  const s = state;
  const names = (ids: string[]) => {
    const out = ids.slice(0, 6).map((id) => { const i = ix?.byId.get(id); return i !== undefined ? ix!.d.rows[i]?.n ?? id : id; });
    return out.join(", ") + (ids.length > 6 ? ` and ${n(ids.length - 6)} more` : "");
  };
  return (
    <D.Root open={!!s} onOpenChange={(o) => { if (!o) onClose(); }}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-(--layer-sheet) bg-void/80 backdrop-blur-[6px]" />
        <D.Content aria-describedby="owned-import-desc"
          className="fixed top-1/2 left-1/2 z-(--layer-sheet) flex max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-line bg-card shadow-2xl outline-none">
          <div className="flex items-center justify-between gap-2 border-b border-line-soft py-1 pr-1 pl-4">
            <D.Title className="m-0 font-orbitron text-xs font-bold uppercase tracking-[0.12em] text-fg">Import owned blueprints</D.Title>
            <D.Close aria-label="Close" className="inline-flex h-10 w-10 items-center justify-center rounded-md text-muted hover:bg-elevated/60 hover:text-fg"><X aria-hidden className="h-4 w-4" /></D.Close>
          </div>
          <div className="flex min-h-0 flex-col gap-3 overflow-y-auto p-4 text-sm">
            <p id="owned-import-desc" className="m-0 truncate text-xs text-muted" title={s?.file}>{s?.file}</p>
            {s && !s.ok && <p className="m-0 rounded-lg border border-critical/50 bg-critical/10 px-3 py-2 text-critical-ink" role="alert">{s.error} Nothing was changed.</p>}
            {s?.ok && (
              <>
                <dl className="m-0 grid grid-cols-2 gap-2">
                  {([["In the file", s.ids.size], ["New to you", s.diff.add.length], ["Already owned", s.diff.same], ["Owned, not in the file", s.diff.drop.length]] as [string, number][]).map(([k, v]) => (
                    <div key={k} className="rounded-lg border border-line-soft bg-void/30 px-3 py-2"><dt className="text-[11px] text-muted">{k}</dt><dd className="m-0 text-lg font-bold tabular-nums">{n(v)}</dd></div>
                  ))}
                </dl>
                {s.diff.add.length > 0 && <p className="m-0 text-xs text-muted"><span className="text-fg/90">Adds:</span> {names(s.diff.add)}</p>}
                {s.diff.drop.length > 0 && <p className="m-0 text-xs text-muted"><span className="text-fg/90">Replace would remove:</span> {names(s.diff.drop)}</p>}
                {(s.diff.unknown > 0 || s.skipped > 0) && (
                  <p className="m-0 text-xs text-muted">
                    {s.diff.unknown > 0 && <>{n(s.diff.unknown)} id{s.diff.unknown === 1 ? " is" : "s are"} not in this game version (kept: the other version may have {s.diff.unknown === 1 ? "it" : "them"}). </>}
                    {s.skipped > 0 && <>{n(s.skipped)} entr{s.skipped === 1 ? "y is" : "ies are"} not a blueprint id and skipped.</>}
                  </p>
                )}
                <p className="m-0 text-xs text-muted">Your list stays in this browser only.</p>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line-soft px-4 py-3">
            <D.Close asChild><Button size="sm" variant="ghost">Cancel</Button></D.Close>
            {s?.ok && (
              <>
                <Button size="sm" variant="secondary" disabled={!s.diff.add.length && !s.diff.drop.length} onClick={() => onApply("replace")}
                  title="Your owned list becomes exactly the file's">Replace ({n(s.diff.add.length)} in, {n(s.diff.drop.length)} out)</Button>
                <Button size="sm" variant="primary" disabled={!s.diff.add.length} onClick={() => onApply("merge")}>Add {n(s.diff.add.length)}</Button>
              </>
            )}
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
