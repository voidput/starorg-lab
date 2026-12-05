import type { ReactNode } from "react";
import { SIGS, canReacquire, cmSignal, emFloor, hideLevel, lockNeed, pullAmp, shipSignal, type CMAmmo, type Missile, type Model, type Pose, type SalvoResult, type Ship } from "../cm.ts";
import { cmName, k, SIGNAME } from "./lib.ts";

const G = ({ children }: { children: ReactNode }) => <span className="text-nominal-ink">{children}</span>;
const R = ({ children }: { children: ReactNode }) => <span className="text-critical-ink">{children}</span>;

export interface LeversProps {
  /** t = target as the sliders set it, s = the ship record (default loadout, per-slot parts) */
  t: Ship; s: Ship; m: Missile; p: Pose; md: Model; sig: number; locked: boolean;
  dec?: CMAmmo; noi?: CMAmmo; r: SalvoResult; volley: number; volleyGap: number; lockQuality: number;
}

/** "How to beat it": what the defender (and attacker) can change, from the current numbers. */
export function Levers({ t, s, m, p, md, sig, locked, dec, noi, r, volley, volleyGap, lockQuality }: LeversProps) {
  const out: ReactNode[] = [];
  const nm = SIGNAME[m.signal];
  const lockAt = (lockNeed(m, md) * m.minRatioForLock) / (md.ampOnLock ? m.amplifier : 1);
  const amp = pullAmp(m, md, lockQuality);
  if (m.signal === "CrossSection") {
    const asp = (["nose", "side", "top"] as const).map((n, i) => ({ n, v: [t.cs?.y ?? 0, t.cs?.x ?? 0, t.cs?.z ?? 0][i] * t.mult.cs }));
    const small = asp.reduce((a, b) => (b.v < a.v ? b : a));
    out.push(<><b>Lock (CS)</b>: can't be powered down; needs CS ≥ <b>{k(lockAt)}</b>. Smallest aspect: <b>{small.n}</b> ({k(small.v)}) — {small.v < lockAt ? <><G>below it</G>: point it at the launcher</> : <R>still lockable</R>}.</>);
  } else {
    // hideLevel on the ship record in this master mode: below emFloor only by switching components off
    const h = hideLevel(m, s, { ...p, emPct: 1, irPct: 1 }, md);
    const off = h !== null && h < emFloor;
    out.push(<><b>Lock ({nm})</b>: needs {nm} ≥ <b>{k(lockAt)}</b>; you're at {k(sig)} — {sig < lockAt ? <G>can't lock you</G> : <>drop {k(sig - lockAt)} to hide{h !== null && <> ({Math.round(h * 100)}% of default{off ? <>: <R>below the 70% powered floor, only by switching components off</R></> : ""})</>}. {m.signal === "Electromagnetic" ? "EM = power: shields / QD / weapons off (SCM leaves the QD out, NAV the shields)." : "IR = heat: coolers, throttle, stop firing."}</>}</>);
  }
  for (const [lab, c, sc] of [["Decoy", dec, r.decoy], ["Noise", noi, r.noise]] as const) {
    if (!c || !sc) continue;
    const peak = cmSignal(c, m.signal, 0, md), pl = sc.plan;
    const sure = peak / (m.resilienceMax * amp), any = peak / (m.resilienceMin * amp);
    const ampNote = amp > 1 ? ` (× amplifier ${amp.toFixed(2)})` : "";
    if (!isFinite(pl.burst)) out.push(<><b>{lab}</b>: <R>{cmName(c)} can't pull it</R> — your {nm} {k(sig)}{ampNote} is too strong for one. Get under {k(any)} for a chance, under <b>{k(sure)}</b> for 1 per release.</>);
    else out.push(<><b>{lab}</b>: at {nm} {k(sig)}{ampNote} → <b>{isFinite(sc.needed) ? sc.needed : "∞"}</b> {cmName(c)} for this salvo ({sc.burst} per release × {isFinite(sc.presses) ? sc.presses : "∞"} releases, one every {(sc.spacing ?? pl.window).toFixed(1)} s{sc.burst !== sc.recBurst ? `; rec. burst ${sc.recBurst}` : ""}), you have {sc.stock}{sc.maxAlive !== undefined && sc.burst > sc.maxAlive ? <R>{sc.stock < sc.burst ? ` (only ${sc.stock} on board, ${sc.burst} needed at once)` : ` (launcher can't have ${sc.burst} out at once, max ${sc.maxAlive})`}</R> : null}. Under <b>{k(sure)}</b> = 1 per release.</>);
  }
  if (Array.isArray(r.per) && r.per.length > 1 && locked) {
    const unc = r.per.filter((q) => q.pDef < 0.05).length;
    out.push(<><b>Salvo timing</b>: one release can pull every missile in flight, so a salvo of {volley} costs the same as one missile; salvos {volleyGap} s apart stretch the cover to {r.span.toFixed(1)} s.{unc > 0 && <> <R>{unc} missile(s) arrive after your stock runs out.</R></>}</>);
  }
  if (locked && dec) {
    const best = SIGS.map((g) => ({ g, mine: shipSignal(t, g, p), cm: cmSignal(dec, g, 0, md) })).map((o) => ({ ...o, r: o.mine / Math.max(1, o.cm) })).sort((a, b) => b.r - a.r)[0];
    out.push(<><b>Attacker</b>: vs {cmName(dec)} the best seeker here is <b>{SIGNAME[best.g]}</b> (target {k(best.mine)} vs decoy {k(best.cm)}, ×{best.r.toFixed(2)}) — {best.r * amp >= m.resilienceMin ? <G>hard to flare</G> : "flareable; wait for a bigger aspect or for them to heat / power up"}. Fire full salvos at the cooldown to stretch their cover; launch close for less flight time.</>);
  }
  if (noi) out.push(<><b>Noise</b> is a {noi.cloudRadius} m cloud for {noi.cloudLifetime} s{md.noiseFrame === "ship" ? "; its signal counts as on top of you while you're inside" : "; it stays where it bursts, so at speed you fly out of it (inside "}{md.noiseFrame !== "ship" && r.noise?.plan.inCloud !== undefined ? `${r.noise.plan.inCloud.toFixed(1)} s)` : ""}. {md.noiseMode === "damp" ? "Read as a mask: inside it you can't be tracked." : "Fly through it."}</>);
  if (canReacquire(m)) out.push(<span className="text-muted">maxTimesCanMiss = −1: a decoyed missile can re-acquire you if you're still inside {m.lockAngle}° once the decoy dies — keep releasing or break the angle.</span>);
  else out.push(<span className="text-muted">maxTimesCanMiss = {m.maxTimesCanMiss}: one pass — a single successful pull ends this missile.</span>);
  return (
    <ul className="m-0 grid list-none gap-2 p-0 text-sm leading-relaxed">
      {out.map((x, i) => (
        <li key={i} className="relative border-l-2 border-accent/50 pl-3 text-fg/90 [&_b]:font-semibold [&_b]:text-fg">{x}</li>
      ))}
    </ul>
  );
}
