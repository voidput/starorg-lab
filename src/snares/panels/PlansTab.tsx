// Plans: save by name in this browser, open, delete, export and import as JSON.
import { Download, Upload } from "lucide-react";
import { useRef } from "react";

import { Button } from "../../ui/Button.tsx";
import { TextInput } from "../../ui/TextInput.tsx";
import { cn } from "../../ui/tokens.ts";
import { Note, PanelSection } from "../bits";
import { encodeState } from "../lib/share";
import type { Ready } from "../usePlanner";

export function PlansTab({ p }: { p: Ready }) {
  const { plans, planName, setPlanName, defaultPlanName, savePlan, openPlan, deletePlan, armed, encoded } = p;
  const importInput = useRef<HTMLInputElement>(null);
  return (
    <PanelSection title="Plans">
      <div className="flex gap-1.5">
        <TextInput
          className="flex-1"
          value={planName}
          maxLength={60}
          placeholder={defaultPlanName}
          aria-label="Plan name"
          onChange={(e) => setPlanName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") savePlan();
          }}
        />
        <Button variant="primary" onClick={savePlan}>Save</Button>
      </div>
      {plans.length > 0 && (
        <ul className="m-0 mt-2.5 list-none overflow-hidden rounded-lg border border-line p-0">
          {plans.map((plan) => {
            const on = encodeState(plan.state) === encoded;
            return (
              <li key={plan.id} className={cn("flex items-stretch border-t border-line-soft first:border-t-0", on && "bg-primary/20 shadow-[inset_2px_0_0_var(--color-accent)]")}>
                <button type="button" className="grid min-w-0 flex-1 cursor-pointer gap-0.5 px-2.5 py-2 text-left hover:bg-elevated/50" onClick={() => openPlan(plan)} title={`Open "${plan.name}"`}>
                  <span className="truncate text-[13px] font-medium text-fg">{plan.name}</span>
                  <span className="font-mono text-[11px] text-muted">
                    {plan.state.system} · {plan.state.mode === "dampen" ? "dampen" : "snare"} · {plan.savedAt.slice(0, 10)}
                  </span>
                </button>
                <Button
                  variant={armed === plan.id ? "danger" : "ghost"}
                  size="xs"
                  className="m-1 self-center"
                  onClick={() => deletePlan(plan)}
                  aria-label={`Delete "${plan.name}"`}
                >
                  {armed === plan.id ? "Sure?" : "×"}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <Button variant="secondary" size="xs" icon={<Download aria-hidden className="h-3.5 w-3.5" />} onClick={p.exportAll}>
          {plans.length > 0 ? "Export all (JSON)" : "Export this plan (JSON)"}
        </Button>
        <Button variant="secondary" size="xs" icon={<Upload aria-hidden className="h-3.5 w-3.5" />} onClick={() => importInput.current?.click()}>
          Import
        </Button>
        <input
          ref={importInput}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) =>
            void p.importFile(e.target.files?.[0]).finally(() => {
              if (importInput.current) importInput.current.value = "";
            })
          }
        />
      </div>
      <Note role="status">{p.planNote ?? "Saved plans live in this browser only. Export to back them up or hand them to someone else."}</Note>
    </PanelSection>
  );
}
