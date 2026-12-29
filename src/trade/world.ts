// Where UEX terminals are and how far two places are apart, from the map index (public/map.json): the World the
// route model asks. Same rule as the hauling page's atlas, by place id instead of by name.
import { anchorOf, type Index } from "../map/data.ts";
import { PAD_RANKS, type Spot, type World } from "./model.ts";

const gap = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * Same system: the straight line between the two places (a place with no position of its own stands at its body).
 * Across systems: to the gateway of the other system, plus from that system's gateway on; the jump adds no
 * distance (`hops` counts it, and the two quantum hops either side of it). undefined when a place has no position or no gateway links the systems.
 */
export function worldOf(ix: Index): World {
  const at = new Map((ix.D.uex?.terminals ?? []).flatMap((t) => (t?.at ? [[t.id, t.at] as const] : [])));
  const pos = (id: string) => { const a = anchorOf(ix, id); return a ? ix.world.get(a.id) : undefined; };
  const gates = new Map<string, readonly number[] | null>();
  const gate = (from: string, to: string) => {
    const k = `${from}>${to}`;
    if (!gates.has(k)) {
      const g = ix.D.locations.find((l) => l.s === from && l.k === "gateway" && l.n.toLowerCase().startsWith(to.toLowerCase()));
      gates.set(k, (g && pos(g.id)) ?? null);
    }
    return gates.get(k) ?? undefined;
  };
  // "Landing Pad M", "Hangar XL" -> rank in PAD_RANKS; "Commodity Trading - Loading Dock"
  const LETTER: Record<string, number> = { S: PAD_RANKS.indexOf("Small"), M: PAD_RANKS.indexOf("Medium"), L: PAD_RANKS.indexOf("Large"), XL: PAD_RANKS.indexOf("XLarge") };
  const padOfAm = ix.D.amenities.map((a) => LETTER[/^(?:Landing Pad|Hangar) (S|M|L|XL)$/.exec(a)?.[1] ?? ""]);
  const dockAm = new Set(ix.D.amenities.flatMap((a, i) => (/Loading Dock/i.test(a) ? [i] : [])));
  const hubAm = new Set(ix.D.amenities.flatMap((a, i) => (/^Hangar |Loading Dock/i.test(a) ? [i] : [])));
  return {
    spot: (terminal): Spot | undefined => {
      const l = ix.byId.get(at.get(terminal) ?? "");
      if (!l) return undefined;
      const pads = (l.am ?? []).map((i) => padOfAm[i]).filter((r) => r !== undefined);
      return { id: l.id, name: l.n, sys: l.s, dock: !!l.am?.some((i) => dockAm.has(i)), pad: pads.length ? Math.max(...pads) : undefined, hub: !!l.am?.some((i) => hubAm.has(i)) };
    },
    hops: (a, b) => {
      if (a === b) return { legs: [], jumps: 0 };
      const A = ix.byId.get(a), B = ix.byId.get(b), pa = pos(a), pb = pos(b);
      if (!A || !B || !pa || !pb) return undefined;
      if (A.s === B.s) return { legs: [gap(pa, pb)], jumps: 0 };
      const ga = gate(A.s, B.s), gb = gate(B.s, A.s);
      return ga && gb ? { legs: [gap(pa, ga), gap(gb, pb)], jumps: 1 } : undefined;
    },
    dist: (a, b) => {
      if (a === b) return 0;
      const A = ix.byId.get(a), B = ix.byId.get(b), pa = pos(a), pb = pos(b);
      if (!A || !B || !pa || !pb) return undefined;
      if (A.s === B.s) return gap(pa, pb);
      const ga = gate(A.s, B.s), gb = gate(B.s, A.s);
      return ga && gb ? gap(pa, ga) + gap(gb, pb) : undefined;
    },
  };
}
