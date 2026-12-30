// The "My ships" list (src/shared/myShips.ts): what counts as an answer of RSI+, and names -> record ids.
// Run: node --no-warnings tests/myships.test.ts
import { readFileSync } from "node:fs";
import { askRsiPlus, cleanNames, idsOf, mineFirst, readReply } from "../src/shared/myShips.ts";
import { idOfName } from "../src/shared/rsiNames.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const ships = (JSON.parse(readFileSync(new URL("../public/ship-names.json", import.meta.url), "utf8")).ships as [string, string][]).map(([id, name]) => ({ id, name }));

const good = { from: "rsi-plus", type: "ships", v: 1, status: "ok", ships: ["Arrow", " Cutlass Black ", "Arrow", 7, null, ""] };
ok(readReply(good)?.names.join() === "Arrow,Cutlass Black", "an answer: strings only, trimmed, each once");
ok([null, 1, "x", {}, { ...good, from: "x" }, { ...good, v: 2 }, { to: "rsi-plus", type: "ships" }].every((d) => readReply(d) === undefined), "other messages, our own question too, are no answer");
ok(readReply({ ...good, status: "error" })?.names.length === 0 && readReply({ ...good, status: "zzz" })?.status === "error" && readReply({ ...good, ships: "Arrow" })?.status === "empty", "errors and broken answers carry no ships");
ok(cleanNames(["x".repeat(500)])[0].length === 80 && cleanNames(Array(5000).fill(0).map((_, i) => `s${i}`)).length === 1000, "long names and long lists are cut");

ok([...idsOf(["Arrow", "Cutlass Black", "M50", "C8R Pisces", "Nova"], ships)].join() === "ANVL_Arrow,DRAK_Cutlass_Black,ORIG_m50,ANVL_C8R_Pisces", "site names become record ids, a ground vehicle is left out");
ok(idsOf(ships.map((s) => s.name), ships).size > 200, "more ships than the trade page's list may hold are all matched");
ok(ships.every((s) => idOfName(ships, s.name) !== undefined), "every name of ship-names.json is matched");
const opts = [{ value: "a", label: "A", group: "G" }, { value: "b", label: "B" }];
ok(mineFirst(opts, new Set(["b"])).map((o) => `${o.group}:${o.value}`).join() === "My ships:b,G:a" && mineFirst(opts, new Set()) === opts, "own ships first in a picker, untouched without any");

// a window of its own: right answer, wrong sender, no answer
const fake = (answer?: (say: (e: object) => void) => void) => {
  const on = new Set<(e: MessageEvent) => void>(), sent: unknown[] = [];
  const win = { location: { origin: "https://lab" }, addEventListener: (_: string, f: (e: MessageEvent) => void) => on.add(f), removeEventListener: (_: string, f: (e: MessageEvent) => void) => on.delete(f),
    postMessage: (d: unknown, o: string) => { sent.push([d, o]); answer?.((e) => queueMicrotask(() => on.forEach((f) => f(e as MessageEvent)))); } };
  return { win: win as unknown as Window, sent, on };
};
const a = fake((say) => { say({ source: null, origin: "https://lab", data: { ...good, ships: ["Fake"] } }); say({ source: a.win, origin: "https://evil", data: { ...good, ships: ["Fake"] } }); say({ source: a.win, origin: "https://lab", data: good }); });
const asked = askRsiPlus(a.win, 50);
ok(JSON.stringify(a.sent) === JSON.stringify([[{ to: "rsi-plus", type: "ships" }, "https://lab"]]), "the question goes out at once, to this origin only");
ok((await asked)?.names[0] === "Arrow" && a.on.size === 0, "only this window and origin are heard, then listening stops");
const b = fake();
ok((await askRsiPlus(b.win, 20)) === null && b.on.size === 0, "no answer is null");

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("myships: all ok");
