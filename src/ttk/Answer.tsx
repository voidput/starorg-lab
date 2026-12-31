// The question and its answer on a narrow window, above the builds: the target there sits in the settings sheet, and a
// build's own total is a card's length down. Beside the settings rail neither is needed.
import type { Channel } from "../shared/channels.ts";
import { secs } from "../shared/format.ts";
import { Combobox } from "../ui/Combobox.tsx";
import { rankTime, type Results } from "./calc.ts";
import { BUILD_COLORS, chLabel, hitsText, NAMES, optionsFor, type DataSets, type St } from "./state.ts";

export function Answer({ DS, chans, st, results, setShip }: { DS: DataSets; chans: Channel[]; st: St; results: Results; setShip: (name: string) => void }) {
  return (
    <section aria-labelledby="ttk-answer-h" className="card min-w-0 p-3 rail:hidden">
      <h2 id="ttk-answer-h" className="m-0 mb-1.5 text-sm font-semibold text-fg">{results.wantHull ? "Time to kill" : "Time to strip shield and armour of"}</h2>
      <Combobox aria-label="Target ship" size="sm" options={optionsFor(DS[st.channel]).ships} value={st.ship} onValueChange={setShip} />
      <ul className="m-0 mt-2.5 flex list-none flex-col gap-1 p-0">
        {st.builds.map((b, i) => {
          const t = rankTime(results.res[i], results.wantHull);
          return (
            <li key={i} className="flex items-baseline gap-2">
              <span className="shrink-0 text-sm font-semibold" style={{ color: BUILD_COLORS[i] }}>{NAMES[i]}</span>
              <span className="min-w-0 flex-1 truncate text-sm text-muted">{b.stock}{b.ch !== st.channel && ` · ${chLabel(chans, b.ch)}`}</span>
              <span className={`shrink-0 font-mono text-xl font-semibold tabular-nums ${t == null ? "text-critical-ink" : "text-fg"}`}>{t == null ? "never" : secs(t)}</span>
            </li>
          );
        })}
      </ul>
      <p className="m-0 mt-1 text-xs text-muted">{hitsText(st, st.builds.flatMap((b) => b.rows.map((r) => r.gun)))}</p>
    </section>
  );
}
