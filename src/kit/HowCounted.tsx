// "How it is counted": game data vs model choices (fps-kit-lab.md M1..M16), with the phase-1 settings.
import { memo } from "react";
import { Card } from "../ui/Card.tsx";
import { DefList } from "../ui/DefList.tsx";
import { FieldRow } from "../ui/FieldRow.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { LAYER_LABEL, SETTINGS_DEFAULT, TEMP_LABEL, type Settings } from "./state.ts";

/** segment labels short enough for a phone row; the full name (and which is the default) is the segment's tip */
const SHORT = { multiply: "Multiply ★", outer: "Outer only", weakest: "Weakest ★", widest: "Widest" } as const;

export const HowCounted = memo(function HowCounted({ settings, setSettings }: { settings: Settings; setSettings: (p: Partial<Settings>) => void }) {
  const items: [string, string, "data" | "hyp"][] = [
    ["Armour pieces", "Every armour row of the game-armor dataset for the chosen game version: slot, weight class, manufacturer, mass, resistance profile and its multiplier per damage type, damageCap where set (SuperHeavy only), temperature range, radiation capacity and dissipation, storage. Clothing is not listed. Names repeat on some records; a repeated name shows its record id.", "data"],
    ["Resistance", "A profile's multiplier is the share of a hit's damage of that type that gets through (0.6 = 40 % stopped). Every piece with one profile name has the same multipliers. Backpacks have none.", "data"],
    ["Weapons", "Non-template FPS weapons of the game-weapons dataset, with their mass. Which slot a weapon may go in is the page's rule until the carry ports are published: weapon type Small = sidearm, Medium / Large / Gun = primary or secondary, gadgets anywhere.", "hyp"],
    ["M1 Piece → zone", "Helmet = head, core = torso, arms = arms, legs = legs, undersuit = torso, arms and legs, backpack = none. This slot map matches the record counts of protectedBodyParts, which no dataset publishes yet; when it is published the page reads it instead.", "hyp"],
    ["M2 Layers", "Undersuit under armour on the same zone: multipliers multiply (0.95 × 0.6 = 0.57) by default; Outer piece only counts the armour piece and ignores the undersuit there. The records do not say how layers combine.", "hyp"],
    ["M4 damageCap", "Caps one hit's damage of that type after the multiplier (shown as ≤ n). Only SuperHeavy armour has it (45; biochemical 10). With several capped layers the lowest cap is shown. The rule is not in the records.", "hyp"],
    ["M14 Temperature", "The kit's range from the worn pieces. Weakest piece (default): the highest minimum and the lowest maximum, so every piece is inside its own range. Widest envelope: the lowest minimum and the highest maximum. The game's rule for mixed pieces is not in the records; the unit is not stated.", "hyp"],
    ["M15 Radiation, storage", "Sums over the worn pieces: radiation capacity, radiation dissipation (the spec leaves dissipation open; summing is this page's reading) and storage in µSCU. The actor records cap suit radiation at 55,000; a sum above it is marked.", "hyp"],
    ["Mass", "Each item's mass as the record gives it, summed. The unit is not stated anywhere (kg is the usual reading). Free mass adds anything else you carry. What the game counts towards speed (worn armour or only carried items, M12) is an open question for the movement section.", "data"],
    ["Kit link", "Share link copies a URL with the kit (?k=), the model settings that differ from the defaults (?s=) and the game version (?channel=, left out for LIVE). Pieces are stored by record id; a link opened on a game version that lacks one drops it and lists it. Saved kits stay in this browser (Reset all keeps them).", "data"],
    ["Not counted yet", "Damage multipliers per body zone and health pools (time to kill), attachments, magazines, grenades and pens, speed by weight and stamina: all only in raw records today. They come with the kit-rules data in later versions of this page.", "hyp"],
  ];
  return (
    <Card id="s-how" title="How it is counted">
      <div className="mb-4 flex flex-col gap-2">
        <FieldRow label="M2 Layers" help="How an undersuit and an armour piece on the same zone combine. The records do not say.">
          <SegmentedControl aria-label="M2 layers" size="xs" fullWidth value={settings.layer} onValueChange={(v) => setSettings({ layer: v })}
            options={(["multiply", "outer"] as const).map((v) => ({ value: v, label: SHORT[v], tip: `${LAYER_LABEL[v]}${SETTINGS_DEFAULT.layer === v ? " (default)" : ""}` }))} />
        </FieldRow>
        <FieldRow label="M14 Temperature" help="How the kit's temperature range comes from the worn pieces. The records do not say.">
          <SegmentedControl aria-label="M14 temperature" size="xs" fullWidth value={settings.temp} onValueChange={(v) => setSettings({ temp: v })}
            options={(["weakest", "widest"] as const).map((v) => ({ value: v, label: SHORT[v], tip: `${TEMP_LABEL[v]}${SETTINGS_DEFAULT.temp === v ? " (default)" : ""}` }))} />
        </FieldRow>
      </div>
      <p className="mt-0 mb-3 text-xs text-muted">★ = default. Each choice is explained below.</p>
      <DefList items={items.map(([t, dd, tag]) => ({ term: t, tag: tag === "data" ? "data" : "hypothesis", tagLabel: tag === "data" ? "data" : "model", children: dd }))} />
    </Card>
  );
});
