import type { ReactNode } from "react";
import { Badge } from "../ui/Badge.tsx";

const GLOSS: [string, "data" | "hyp", ReactNode][] = [
  ["Baseline", "data", "The ship's default-loadout value (IR, EM, CS, flares, noise, shield+armor, SCM speed, attacker's missiles and controller limits). Sliders start there; an amber value = changed; ↺ resets."],
  ["Tracking signal", "data", <>What the seeker homes on: <b>IR</b> (heat — coolers, thrusters, firing), <b>EM</b> (power use — power plant, shields, quantum drive, radar), or <b>CS</b> cross-section (physical size/shape; can't be turned off).</>],
  ["trackingSignalMin (lock min)", "data", <>Weakest signal of that type the missile can lock. Records hold small numbers (4–41); this page multiplies by a per-seeker scale (<i>IR / EM / CS lock ×</i>). <b>IR is calibrated in game</b>: a VT-T10 Veritas (11.2) locks at 7.2k target IR on the HUD (PTU 5.0.202), so IR ×643. <span className="text-warning-ink">EM and CS have no reading yet: ×1000 by default; the same ×643 may apply to every seeker type (unconfirmed, one-click switch under Model assumptions).</span> Use <i>Calibrate</i> to enter your own readings.</>],
  ["lockSignalAmplifier", "hyp", <>2.5–6. RSI 3.14 notes: as the lock builds, the seeker multiplies your signal by up to this factor to resist decoys (×1 when just acquired, full value at full lock; <i>Lock quality</i> sets where you are). The model applies it in the decoy pull test, not to acquisition. Toggle <i>Amplifier also on the lock check</i> to apply it there too — it makes low-power hiding much harder.</>],
  ["minRatioForLock", "data", "Signal ÷ lock min must reach this (1.0 on every missile) to start locking."],
  ["lockTime / lockingAngle", "data", <>Seconds the target must stay inside the cone for the lock to complete. The angle is read as the half-angle (<span className="text-warning-ink">inferred</span>; switchable). <i>Off-boresight</i> beyond it = no lock; the Kinematics tile checks whether your crossing speed carries you out of the cone before lockTime (lockDecreaseRate 9999 = the lock drops at once).</>],
  ["lockRangeMin / Max", "data", "Launch-lock window in metres. The Launch range slider is limited to it."],
  ["Missile controller (maxArmed / cooldown)", "data", <>SCItemMissileControllerParams on the attacker: <b>maxArmedMissiles</b> = missiles armed and fired in one salvo, <b>launchCooldownTime</b> = seconds before the next salvo. Most ships: 4 / 4 s; Polaris torpedoes 8 / 4 s. <span className="text-warning-ink">Which controller governs which rack is not linked in the records</span>: a controller named "torpedo" is read as governing torpedoes.</>],
  ["Rack launchDelay", "data", "SCItemMissileRackParams.launchDelay: seconds between missiles leaving a rack inside one salvo (0.125 s on most racks). Shown read-only; the shortest of the attacker's racks is used."],
  ["lockResolutionRadius", "hyp", "700 m on every missile. How far apart two signal sources can be before the seeker tells them apart. A decoy inside this radius of you blends into your signal and can steal the lock; once it drifts beyond, it stops counting. Flares eject at 65–90 m/s, so they stay inside ~8–10 s."],
  ["lockResolutionFalloffPower", "hyp", <>4.5. How sharp that edge is. Modelled as weight = 1 / (1 + (d/R)^power): ~1 near you, 0.5 at the radius, ~0.04 at twice the radius. <span className="text-warning-ink">The shape is invented</span>; <i>Decoy falloff: hard edge</i> compares with 1 inside / 0 outside.</>],
  ["signalResilienceMin / Max", "hyp", "1.0–1.7 on every missile. How stubborn the seeker is: decoys must be louder than you × amplifier × resilience to pull it. Modelled as a roll uniform in that band, one per missile. Decoys ≥ 1.7× your amplified signal = always pulls; ≤ 1.0× = never pulls; between = a chance."],
  ["Resilience roll mode", "hyp", <><i>Decoys stack</i> (model default, per RSI 3.12: the number deployed drives spoof chance): flares inside the radius add their signals, one roll → you need enough flares to out-shout you × amplifier × 1.7. <i>Per decoy</i>: each flare is its own roll → more flares per release = more chances (old default; <i>Legacy model</i> preset).</>],
  ["Decoy signature source", "hyp", "Flare / noise ammo carries two signature sets: typeParams Start/End (default) and baseSignatureParams (lower). Which one the seeker reads is not known; the switch picks."],
  ["Salvo / total", "hyp", <>You arm 1 up to the controller's maxArmed missiles and fire them together; the next salvo leaves after the controller cooldown (and no sooner than the missile's arm time), with the rack delay between missiles inside a salvo. The gap is not a player setting. Total = all salvos together. One release can pull every missile in flight, so missiles fired together share flares; the cost scales with how long the salvo keeps arriving (flight + last launch), not with how many. A re-acquiring missile (maxTimesCanMiss −1) counts as defended if your stock lasts until it arrives; a one-pass missile (0) is beaten by any successful pull during its flight.</>],
  ["CM launcher fire rate", "data", <>Each countermeasure launcher has a fire rate (rounds / min), a burst cooldown and burst / single mode. They limit how fast a burst leaves and how many rounds can be out at once. <span className="text-warning-ink">Paired launchers are assumed to fire together</span> (not in the records).</>],
  ["Flares needed", "hyp", "Per release: enough for the Goal chance. Releases: salvo time span ÷ how long one release stays credible (half its best pull, or the launcher cycle if longer). Total = both."],
  ["Expected hits / damage", "hyp", "Σ over missiles of (1 − chance it was pulled) × missile damage, against the target's shield + armor. Ignores shield faces, armor deflection and point defence."],
  ["Engagement envelope", "data", <>Min range = max(lockRangeMin, explosionSafetyDistance, speed × armTime); max = min(lockRangeMax, speed × lifetime); flight time = range ÷ (speed + closure). <i>Too close / too far = miss</i> counts unarmed or unreachable missiles as no hit. <span className="text-warning-ink">Straight-line flight; turn rates ignored.</span></>],
  ["maxTimesCanMiss", "data", <>−1 on 41 missiles: read as unlimited — a decoyed missile is not discarded and can re-acquire you if you're still in its cone. 0 on Scimitar V and Hellion VII: one pass, a successful pull ends it. <span className="text-warning-ink">Meaning inferred from the record spread.</span></>],
  ["Decoy (flare)", "data", "Hot point source emitting IR + EM + CS at once (Behring 20k/20k/6.5k for 8 s, Joker 40k/60k/20k for 12 s). Inherits your velocity, flies off at its ejection speed."],
  ["Noise (chaff)", "data", <>A shell that bursts after ~1 s into a cloud (Talon/Nova 400 m, Joker 800 m radius) emitting IR/EM/CS (Joker 80k/150k/100k) for 8–12 s. Big signal, beats almost anything while you're inside. <span className="text-warning-ink">Inferred:</span> the cloud stays where it bursts, so at speed you fly out of it in a few seconds (Joker at 200 m/s ≈ 3 s); <i>rides along</i> = the old reading. <i>Masks you</i> reads it as a field that hides you instead of a lure.</>],
  ["Master mode (SCM / NAV)", "hyp", "SCM leaves the quantum drive's EM / IR out, NAV drops the shields and counts the QD, All on = every default component. The mined records do not hold master-mode power states; the split is inferred. The EM / IR sliders start at the value for the chosen mode."],
  ["Ship IR / EM baseline", "hyp", "Sum of the default power plants, coolers, shields, radar and life support em/ir (+ quantum drive in NAV, which drops the shields; SCM leaves the QD out) × armor signal multiplier. Powered components do not go below 0.7 of nominal. Real values move with power and heat — that's what the sliders are for."],
  ["Ship CS", "data", "crossSection x/y/z from the ship record. Read as X = from the side, Y = from nose/tail, Z = from above (fits the bounding boxes). Off-axis = box projected-area blend."],
  ["Un-flareable", "hyp", "Per decoy roll: your signal (of the missile's type) ≥ decoy signal ÷ (resilience min × amplifier). Stacking: only when you carry fewer decoys than one release needs to reach you × amplifier × resilience min. Attacker: pick the seeker type where the target outshines its own decoys. Defender: lower that signal or show a smaller aspect so decoys win."],
];

export function Glossary() {
  return (
    <dl className="m-0 grid gap-x-6 gap-y-2.5 text-sm md:grid-cols-[minmax(12rem,15rem)_1fr]">
      {GLOSS.map(([t, g, d]) => (
        <div key={t} className="contents">
          <dt className="min-w-0 font-mono text-xs leading-5 text-accent-300 [overflow-wrap:anywhere]">
            {t} <Badge variant={g === "data" ? "nominal" : "warning"} className="ml-1">{g === "data" ? "game data" : "inferred"}</Badge>
          </dt>
          <dd className="m-0 mb-1.5 leading-relaxed text-fg/85 md:mb-0 [&_b]:font-semibold [&_b]:text-fg">{d}</dd>
        </div>
      ))}
    </dl>
  );
}
