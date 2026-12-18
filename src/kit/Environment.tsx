// Environment: kit temperature range (M14), radiation capacity and dissipation, storage (sums, M15).
import { memo } from "react";
import { ARMOR_SLOTS, SLOT_LABEL, type Environment, type TempRule, type Worn } from "../kitmodel.ts";
import { Card, Note } from "../ui/Card.tsx";
import { StatKPITile } from "../ui/StatKPITile.tsx";
import { int, ModelMark, n2 } from "./bits.tsx";
import { TEMP_LABEL } from "./state.ts";

/** SuitRadiation maximum in the actor status records (raw records, not a published dataset) */
const SUIT_RAD_MAX = 55000;

export const EnvironmentPanel = memo(function EnvironmentPanel({ env, worn, temp, crafted }: { env: Environment; worn: Worn; temp: TempRule;
  /** a crafted piece changes a temperature bound or the dissipation: `worn` already carries the crafted values */
  crafted?: boolean }) {
  const r1 = (v: number | null) => (v == null ? "—" : String(+v.toFixed(1)));
  const ps = ARMOR_SLOTS.flatMap((s) => (worn[s] ? [[s, worn[s]!] as const] : []));
  const temps = ps.filter(([, p]) => p.tMin != null && p.tMax != null).map(([s, p]) => `${SLOT_LABEL[s]} ${r1(p.tMin)} to ${r1(p.tMax)}`).join(", ");
  const sub = (f: (p: (typeof ps)[number][1]) => number | null) => ps.filter(([, p]) => f(p) != null).map(([s, p]) => `${SLOT_LABEL[s]} ${int(f(p))}`).join(", ");
  return (
    <Card id="s-env" title="Environment" description="What the worn pieces state for temperature, radiation and storage. Temperature unit is not stated in the records.">
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(13rem,1fr))]">
        <StatKPITile pill={false} size="sm" wrapTitle
          title={<span className="flex items-center gap-1.5">Temperature range <ModelMark m="M14" tip={`${TEMP_LABEL[temp]}: ${temp === "weakest" ? "the highest minimum and the lowest maximum of the worn pieces (the weakest piece sets each end)" : "the lowest minimum and the highest maximum of the worn pieces"}. How the game combines mixed pieces is not in the records.`} /></span>}
          value={env.tMin != null && env.tMax != null ? (env.tMin > env.tMax ? "no overlap" : `${r1(env.tMin)} to ${r1(env.tMax)}`) : "—"}
          subtitle={temps || "no worn piece states a temperature"} />
        <StatKPITile pill={false} size="sm" wrapTitle status={env.radCap != null && env.radCap > SUIT_RAD_MAX ? "warning" : "neutral"}
          title={<span className="flex items-center gap-1.5">Radiation capacity <ModelMark m="M15" tip="Sum over the worn pieces. The actor records cap suit radiation at 55,000; a sum above it is marked." /></span>}
          value={int(env.radCap)}
          subtitle={<>{sub((p) => p.radCap) || "no worn piece states one"}{env.radCap != null && env.radCap > SUIT_RAD_MAX && <><br /><b>above the 55,000 suit radiation maximum</b> of the actor records</>}</>} />
        <StatKPITile pill={false} size="sm" wrapTitle
          title={<span className="flex items-center gap-1.5">Radiation dissipation <ModelMark m="M15" tip="Sum over the worn pieces, as for capacity. The spec leaves dissipation open; summing is this page's reading." /></span>}
          value={n2(env.radDiss)} subtitle={ps.filter(([, p]) => p.radDiss != null).map(([s, p]) => `${SLOT_LABEL[s]} ${n2(p.radDiss)}`).join(", ") || "no worn piece states one"} />
        <StatKPITile pill={false} size="sm" wrapTitle
          title={<span className="flex items-center gap-1.5">Storage <ModelMark m="M15" tip="Sum of the worn pieces' storage (core, legs, backpack, some undersuits), in µSCU as the data has it; 1 SCU = 1,000,000 µSCU." /></span>}
          value={env.storage != null ? `${int(env.storage)} µSCU` : "—"}
          subtitle={env.storage != null ? `= ${+(env.storage / 1e6).toFixed(3)} SCU · ${sub((p) => p.storage)}` : "no worn piece has storage"} />
      </div>
      {crafted && <Note><b>Crafted pieces are counted at their quality</b> <ModelMark m="M23" tip="Each temperature bound and the radiation dissipation of a crafted piece is the record value times its quality factor. What the factor multiplies in the game is not in the records." /> — stock values are under Crafted quality.</Note>}
      <Note>Every piece value is game data; the kit figures above are the page's readings (marked). Pick pieces in the kit card to see their values here.</Note>
    </Card>
  );
});
