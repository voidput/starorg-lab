// "How it is counted": game data vs model choices (fps-kit-lab.md M1..M16), with the phase-1 settings.
import { memo } from "react";
import { Card } from "../ui/Card.tsx";
import { DefList } from "../ui/DefList.tsx";
import { FieldRow } from "../ui/FieldRow.tsx";
import { SegmentedControl } from "../ui/SegmentedControl.tsx";
import { LAYER_LABEL, LOAD_LABEL, MIT_LABEL, MIX_LABEL, SETTINGS_DEFAULT, TEMP_LABEL, type Settings } from "./state.ts";

/** segment labels short enough for a phone row; the full name (and which is the default) is the segment's tip */
const SHORT = { multiply: "Multiply ★", outer: "Outer only", weakest: "Weakest ★", widest: "Widest", all: "Everything ★", carried: "Carried only", blocked: "Blocked share ★", through: "Let-through", average: "Average" } as const;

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
    ["Weight tiers", "Armour: the weight class of the piece (Light, Medium, Heavy); the dataset's weight field also holds Helmet, Personal and LightArmor, which are not classes and read as no class. Weapons have no class, so their tier is the size. The tier table counts the mass of every item of this game version; nothing in it is typed by hand.", "data"],
    ["Speed steps", "The game's speed-by-weight table (speedThresholds of the player status record): carried mass → speed factor. LIVE 4.10 has 10 steps from 15 to 80, each 5 % slower; 5.0 has 39 steps every 5 from 10 to 200. It is only in the raw records, so it is baked by hand and stamped with its build, which the page names when it differs from the items' build.", "data"],
    ["M11 Speed factor", "The last step at or under the carried mass; 100 % under the first step, the last step's value above it. Whether the game steps or interpolates is not in the records.", "hyp"],
    ["M12 Carried weight", "Everything worn and carried by default. The alternative counts only weapons and free mass. The records do not say what inventoryWeight sums; an in-game test is needed.", "hyp"],
    ["M19 Swaps", "A swap is listed when that one change alone moves the kit a step up: the nearest lighter weight class of the same armour slot at its usual mass, or the lightest weapon of the same type and size.", "hyp"],
    ["Crafted modifiers", "A blueprint's crafting slots carry modifiers: a property and one or more quality ranges with a factor at each end (0 to 1000 → ×0.9 to ×1.1, for example). Read from the raw blueprint records for every item of the kit data that a blueprint makes. No crafting property is a mass, so quality never changes weight.", "data"],
    ["M20 Factor at a quality", "A straight line between the two ends of the range that holds the quality; outside every range the nearest end; a modifier whose range list is empty in the records gives ×1. One quality per item is used on all its crafting slots. The same property on two slots multiplies by default (average is the alternative); the records do not say.", "hyp"],
    ["M22 Damage mitigation", "By default the factor scales the share a piece blocks: a 0.6 multiplier blocks 40 %, ×1.1 blocks 44 %, so 56 % gets through. The alternative divides the share let through by the factor. Applied to every damage type and kept between 0 and 100 %. No record links the property to the resistance. Three LIVE blueprints record ×9 at quality 0, probably a typo of 0.9; shown as recorded.", "hyp"],
    ["M23 Temperature, radiation", "Each temperature bound and the radiation dissipation of a crafted piece is its record value times the factor, so above ×1 a negative minimum gets colder and a positive maximum hotter. What the factor multiplies in the game is not in the records.", "hyp"],
    ["Weapon quality", "Damage and fire rate factors are shown against the weapon's damage per shot (sum of the ammo's damage types) and fire rate; they will feed the time-to-kill matrix. Recoil factors are shown only. Stock items carry no modifier.", "hyp"],
    ["Kit link", "Share link copies a URL with the kit (?k=), the model settings that differ from the defaults (?s=) and the game version (?channel=, left out for LIVE). Pieces are stored by record id; a link opened on a game version that lacks one drops it and lists it. Saved kits stay in this browser (Reset all keeps them).", "data"],
    ["Not counted yet", "Damage multipliers per body zone and health pools (time to kill), attachments, magazines, grenades and pens, stamina and stance speeds: all only in raw records today. They come with the kit-rules data in later versions of this page.", "hyp"],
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
        <FieldRow label="M12 Weight" help="What the speed steps read as carried weight. The records do not say.">
          <SegmentedControl aria-label="M12 carried weight" size="xs" fullWidth value={settings.load} onValueChange={(v) => setSettings({ load: v })}
            options={(["all", "carried"] as const).map((v) => ({ value: v, label: SHORT[v], tip: `${LOAD_LABEL[v]}${SETTINGS_DEFAULT.load === v ? " (default)" : ""}` }))} />
        </FieldRow>
        <FieldRow label="M20 Slots" help="How one crafted property on several crafting slots of an item combines. The records do not say.">
          <SegmentedControl aria-label="M20 crafting slots" size="xs" fullWidth value={settings.mix} onValueChange={(v) => setSettings({ mix: v })}
            options={(["multiply", "average"] as const).map((v) => ({ value: v, label: SHORT[v], tip: `${MIX_LABEL[v]}${SETTINGS_DEFAULT.mix === v ? " (default)" : ""}` }))} />
        </FieldRow>
        <FieldRow label="M22 Mitigation" help="What a crafted piece's damage mitigation factor is applied to. The records do not say.">
          <SegmentedControl aria-label="M22 damage mitigation" size="xs" fullWidth value={settings.mit} onValueChange={(v) => setSettings({ mit: v })}
            options={(["blocked", "through"] as const).map((v) => ({ value: v, label: SHORT[v], tip: `${MIT_LABEL[v]}${SETTINGS_DEFAULT.mit === v ? " (default)" : ""}` }))} />
        </FieldRow>
      </div>
      <p className="mt-0 mb-3 text-xs text-muted">★ = default. Each choice is explained below.</p>
      <DefList items={items.map(([t, dd, tag]) => ({ term: t, tag: tag === "data" ? "data" : "hypothesis", tagLabel: tag === "data" ? "data" : "model", children: dd }))} />
    </Card>
  );
});
