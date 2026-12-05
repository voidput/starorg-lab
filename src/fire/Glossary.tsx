// Glossary: how each number is read from the records (game data) or inferred (hypothesis).
import { memo } from "react";
import { T_AMBIENT, type FireData } from "../firemodel.ts";
import { DefList, type DefItem } from "../ui/DefList.tsx";
import { MISFIRE_UNCONFIRMED } from "./lib.ts";

export const Glossary = memo(function Glossary({ D }: { D: FireData }) {
  const items: [string, string, "data" | "hyp"][] = [
    ["Ignite roll", "FireHazardIgniteEvent on the component's Destroyed state: ignitionChance %, ignitionStrength, ignitionRadius (m).", "data"],
    ["Kill cost", "Health × 0.99 ÷ the component's damage multiplier for your damage type. Shields and hull armor come first and are not included.", "data"],
    ["Per fire", "Kill cost ÷ ignite chance: damage per expected fire. The kill order sorts by it.", "data"],
    ["P(≥1)", "1 − Π(1 − chance) over the kills so far, assuming each roll is independent.", "hyp"],
    ["Hits", "Hits of the picked gun (or the manual per-hit damage) to take one component from full health to Destroyed: ⌈health × 0.99 ÷ Σ(per-hit damage × the component's multiplier for that type)⌉. Gun damage is this channel's (PTU 5.0 guns hit ~2.45× harder; component health is unchanged). Getting through shields and armor first is not counted.", "data"],
    ["Death blast", "What a component does when it is destroyed: it explodes (DeathExplosionParams). Every power plant's blast is 100 energy + 100 thermal damage within 3–5 m; missiles explode with their warhead (physical) plus a small thermal part. Bullets never ignite, but explosion damage of the thermal type can (×0.25 in the fire rules), so a power plant has no 20 % roll yet can still start a fire around it. The exact explosion → fire chance is in game code.", "data"],
    ["Misfire → fire", `EntityComponentMisfireParams: at the top misfire level, an SFireMisfireEffect entry. Triggers are stat ratios (damage, heat, distortion); which ratio maps to which level is not in the records. ${MISFIRE_UNCONFIRMED}`, "hyp"],
    ["Physical", `Item port Flags (game-ships loadout ports). A part whose every port is flagged invisible is treated as probably not a physical item in the ship (Idris: the radar; small ships: nearly everything). Not a targeting flag: those parts can still be sub-targeted. "Kill last" puts them after the physical ones, "Leave out" drops them, "Cost penalty" multiplies their damage per fire. Parts with no port data count as physical.`, "hyp"],
    ["Distortion → misfire", `Misfire stat condition distortion ratio (0.6 on every part) × the part's distortion pool (SDistortionParams.Maximum) ÷ its distortion damage multiplier. Read as "the pool reaching 60 % can trigger a misfire": the records do not say whether the condition numbers are thresholds or weights. The pool drains only after decayDelay s without a hit, then at decayRate/s, so a gun firing slower than that loses (interval − delay) × rate per shot. Distortion fills the pool, not health: it never counts toward Hits / kill cost. Only radar, shield and QD misfires can be fires; other parts misfire with no effect in the records. ${MISFIRE_UNCONFIRMED}`, "hyp"],
    ["Self-repair", "durability.selfRepair: once, back to 20 % health after the delay. Whether re-entering Destroyed rolls fire again is untested.", "hyp"],
    ["Deflection", "Per-hit damage the hull armor ignores (game-ships.json armor.deflection).", "data"],
    ["In a fire", `Heat cascade estimate. Records give each part a cooling equalization (coolingEqualizationRate K/s per temperatureDifference K of gap, e.g. 3.75 per 400) and its own heat while powered (baselineTemperatureChange, 0.45–1.0 K/s depending on the part, e.g. 0.45 on the Idris shield). Read as dT/dt = rate × gap ÷ diff + own heat: an uncooled part settles at ambient (${T_AMBIENT} K) + heat × diff ÷ rate, which is ship- and part-dependent: for some (e.g. the Idris shield, ~+48 K) losing coolers alone never misfires, for others it does (the card says which). In a room at ${D.rules.convectionTemp} K (standardConvectionTemperature) T(t) = Teq − (Teq − T0) e^(−t·rate/diff), starting from T0 = minCoolingTemperature (else ${T_AMBIENT} K), reaches the misfire / overheat temperature (Idris shield: about half a minute). Radar, shield and QD misfires can be fires, so a fire next to them can start more.`, "hyp"],
    ["Not modelled", "Room layout and which parts share a room, how exposed each part is, the explosion → fire chance, oxygen state at the moment of the kill.", "hyp"],
  ];
  const list: DefItem[] = items.map(([term, d, tag]) => (tag === "data"
    ? { term, tag: "data", tagLabel: "game data", children: d }
    : { term, tag: "hypothesis", tagLabel: "hypothesis", children: d }));
  return <DefList items={list} />;
});
