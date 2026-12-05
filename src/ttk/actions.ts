// Build edits, ported from the old page's event handlers. Each one mutates a draft copy of the state.
import type { Channel } from "../shared/channels.ts";
import {
  gBaseAfter, gkey, groupsOf, MAXB, multOf, normalize, seatsOf, setBuildChannel, shipIn, stockRows, type Build, type DataSets, type St,
} from "./state.ts";

export type BuildAct =
  | { t: "ch"; ch: string } | { t: "stock"; v: string } | { t: "pilot"; v: boolean }
  | { t: "ships"; v: number } | { t: "gunners"; v: number } | { t: "salvo"; v: number }
  | { t: "grp"; j: number; key: string } | { t: "by"; key: string; v: string } | { t: "mult"; key: string; v: number }
  | { t: "gun"; j: number; v: string } | { t: "swap"; j: number; v: string; all: boolean } | { t: "n"; j: number; v: number } | { t: "lock"; j: number } | { t: "rm"; j: number }
  | { t: "add" } | { t: "addto"; key: string } | { t: "dupg"; key: string } | { t: "rmg"; key: string }
  | { t: "restock" } | { t: "dup" } | { t: "rmb" };

export function applyBuildAct(DS: DataSets, chans: Channel[], d: St, i: number, a: BuildAct) {
  const b = d.builds[i];
  if (!b) return;
  switch (a.t) {
    case "ch": setBuildChannel(DS, d, b, a.ch); break;
    case "stock": b.stock = a.v; b.rows = stockRows(DS[b.ch], shipIn(DS[b.ch], a.v)); b.gunners = -1; b.pilot = true; break;
    case "pilot": b.pilot = a.v; break;
    case "ships": b.n = Math.max(1, Math.min(99, Math.round(a.v || 1))); break;
    case "gunners": b.gunners = Math.max(0, Math.min(seatsOf(b), Math.round(a.v || 0))); break;
    case "salvo": b.salvo = Math.max(0, Math.min(16, Math.round(a.v || 0))); break;
    case "grp": {
      // move a gun to another group (or a new gunner): it takes that group's gunners
      const r = b.rows[a.j], key = a.key;
      if (!r) return;
      const mate = b.rows.find((x) => x !== r && gkey(x) === key);
      r.who = key === "p" ? "pilot" : key === "a" ? "auto" : key === "x" ? undefined : "gunner";
      r.seat = key.startsWith("g") ? +key.slice(1) : undefined;
      r.at = mate?.at ?? (r.who === "gunner" ? "your group" : undefined);
      r.mult = mate ? multOf(mate) : 1;
      r.by = mate?.by;
      if (r.who === "gunner" && b.gunners != null && b.gunners >= 0) b.gunners = -1;
      normalize(b);
      break;
    }
    case "by":
      for (const r of b.rows) if (gkey(r) === a.key) { if (a.v === "pilot") r.by = "pilot"; else delete r.by; }
      b.gunners = -1;
      break;
    case "mult": {
      const v = Math.max(0, Math.min(99, Math.round(a.v || 0)));
      for (const r of b.rows) if (gkey(r) === a.key) r.mult = v;
      // changing a group's gunners means "this many people here": man everything again
      b.gunners = -1;
      break;
    }
    case "gun": if (b.rows[a.j]) b.rows[a.j].gun = a.v; break;
    case "swap": {
      // from Compare options: put a gun in place of this one, on this row or on every row that carries the same gun
      const was = b.rows[a.j]?.gun;
      if (was == null) return;
      b.rows.forEach((r, x) => { if (a.all ? r.gun === was : x === a.j) r.gun = a.v; });
      break;
    }
    case "n": if (b.rows[a.j]) b.rows[a.j].count = Math.max(0, Math.min(99, Math.round(a.v || 0))); break;
    case "lock": {
      const r = b.rows[a.j];
      if (!r) return;
      r.lock = !r.lock;
      // locking picks that build as the Guns table base; unlocking goes back to automatic
      d.gBase = r.lock ? String(i) : "auto";
      break;
    }
    case "rm": b.rows.splice(a.j, 1); normalize(b); break;
    case "add": b.rows.push({ gun: b.rows[b.rows.length - 1]?.gun ?? DS[b.ch].guns[0].name, count: 1 }); break;
    case "addto": {
      const mates = b.rows.filter((r) => gkey(r) === a.key), m = mates[mates.length - 1];
      if (m) b.rows.splice(b.rows.indexOf(m) + 1, 0, { gun: m.gun, count: 1, who: m.who, seat: m.seat, at: m.at, mult: m.mult, ...(m.by ? { by: m.by } : {}) });
      break;
    }
    case "dupg": {
      // a gunner group is copied as a new gunner (after the last one); other groups just get their guns doubled up
      const mates = b.rows.filter((r) => gkey(r) === a.key);
      const seat = mates[0]?.who === "gunner" ? groupsOf(b) + 1 : undefined;
      // a group of several gunners gives one up: the copy is that one gunner split off, the rest stay together
      const split = !!seat && multOf(mates[0]) > 1;
      if (split) for (const r of mates) r.mult = multOf(r) - 1;
      b.rows.push(...mates.map((r) => ({ ...r, lock: false, ...(seat ? { seat, mult: 1, at: r.at?.replace(/^(.*) turrets with the same guns$/, "$1 turret, split off") } : {}) })));
      if (seat && !split) b.gunners = -1;
      normalize(b);
      break;
    }
    case "rmg": b.rows = b.rows.filter((r) => gkey(r) !== a.key); normalize(b); break;
    case "restock": b.rows = stockRows(DS[b.ch], shipIn(DS[b.ch], b.stock)); b.gunners = -1; b.pilot = true; break;
    case "dup": {
      if (d.builds.length >= MAXB) return;
      // a copy flips to the other channel when there is one: the LIVE vs PTU comparison in one click
      const other = chans.find((c) => c.id !== b.ch && DS[c.id] && shipIn(DS[c.id], b.stock));
      const copy: Build = JSON.parse(JSON.stringify(b));
      if (other) copy.ch = other.id;
      d.builds.splice(i + 1, 0, copy);
      d.gBase = gBaseAfter(d.gBase, "insert", i + 1);
      break;
    }
    case "rmb": if (d.builds.length > 1) { d.builds.splice(i, 1); d.gBase = gBaseAfter(d.gBase, "remove", i); } break;
  }
}

export function addBuild(DS: DataSets, d: St) {
  if (d.builds.length >= MAXB) return;
  const ch = d.channel, s = shipIn(DS[ch], d.ship) ?? DS[ch].ships[0];
  d.builds.push({ ch, stock: s.name, rows: stockRows(DS[ch], s), salvo: 0 });
}
