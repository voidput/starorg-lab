// Quick wheel (src/wheel/wheel.ts): the fair pick, the stop rotation, the mode rules, names, saved list, share link.
// Run: node --no-warnings tests/wheel.test.ts
import {
  addNames, afterWin, cleanName, fromSaved, labelFor, landed, linkFrom, LINK_MAX, MAX_NAMES, NAME_SEPARATORS, newRound, NAME_MAX, otherQuery,
  parseLink, parseNames, parseNamesInfo, planSpin, onWheelFlags, randomBelow, refill, removeAt, removeOne, SAMPLE_NAMES, setMode, sliceAt,
  sliceColor, sliceDeg, slicePath, slicePoint, startNames, stopRotation, toLink, WHEEL_C, WHEEL_R, whyNoSpin,
} from "../src/wheel/wheel.ts";

let failed = 0;
const ok = (c: unknown, msg: string) => { if (!c) { failed++; console.error(`FAIL ${msg}`); } };
const seq = (...xs: number[]) => { let i = 0; return () => { if (i >= xs.length) throw new Error("sequence ran out"); return xs[i++]; }; };

// the pick: rejection sampling, no modulo bias
ok(randomBelow(3, seq(0)) === 0 && randomBelow(3, seq(5)) === 2 && randomBelow(1, seq(123456)) === 0, "randomBelow: in range");
// 2^32 % 3 = 1: 4294967295 is the one value that would favour slice 0, so it is thrown away and the next draw used
ok(randomBelow(3, seq(4294967295, 7)) === 1, "randomBelow: the biased top value is rejected");
ok(randomBelow(3, seq(4294967294)) === 4294967294 % 3, "randomBelow: the last value below the limit is kept");
// n = 2^31 + 1: almost half the range is rejected
ok(randomBelow(2 ** 31 + 1, seq(2 ** 31 + 1, 5)) === 5, "randomBelow: a draw at the limit is rejected");
let threw = false;
try { randomBelow(0); } catch { threw = true; }
ok(threw, "randomBelow: n < 1 throws");
// real crypto: every value turns up, nothing outside [0, n)
const counts = new Array(7).fill(0);
for (let i = 0; i < 7000; i++) counts[randomBelow(7)]++;
ok(counts.every((c) => c > 800 && c < 1200), `randomBelow(7) with crypto is roughly even (${counts.join(",")})`);

// the stop lands on the picked slice, for every size, slice, start, turn count and offset
let lands = true;
for (const n of [2, 3, 5, 7, 12, 37, 60]) {
  for (let i = 0; i < n; i++) {
    for (const from of [0, 17.3, 359.9, 7200.5, -45]) {
      for (const off of [-0.5, -0.2, 0, 0.3, 0.5]) {
        const to = stopRotation(from, i, n, 6, off);
        if (sliceAt(to, n) !== i || to < from + 6 * 360 || to >= from + 7 * 360) lands = false;
      }
    }
  }
}
ok(lands, "stopRotation: the pointer stops inside the picked slice, 6 turns plus less than one past the start");
ok(sliceAt(0, 4) === 0 && sliceAt(-1, 4) === 0 && sliceAt(1, 4) === 3 && sliceAt(90, 4) === 3 && sliceAt(-91, 4) === 1, "sliceAt: slices run clockwise from the top");
const plan = planSpin(100, 5, seq(3, 2, 500));
ok(plan.index === 3 && sliceAt(plan.to, 5) === 3 && plan.to >= 100 + 7 * 360, "planSpin: the pick comes first and the stop lands on it");
let planOk = true;
for (let k = 0; k < 300; k++) { const n = 2 + (k % 59), p = planSpin(k * 13.7, n); if (sliceAt(p.to, n) !== p.index) planOk = false; }
ok(planOk, "planSpin with crypto always lands on its pick");

// names
ok(cleanName("  Ann \u0000\u202e Bo\t") === "Ann Bo" && cleanName(42) === "" && cleanName("x".repeat(99)).length === NAME_MAX, "cleanName");
ok(parseNames("Ann\nBo, Cy;Dee\tEve\r\n\n , ").join("|") === "Ann|Bo|Cy|Dee|Eve" && parseNames("").length === 0, "parseNames: lines, commas, semicolons, tabs; blanks dropped");
ok(parseNames("Ann\nAnn").length === 2, "parseNames keeps duplicates");
// joiners stay: emoji sequences and Persian / Indic words are one unit; direction marks and zero-width space go
ok(cleanName("\u{1F469}\u200d\u{1F680} Sam") === "\u{1F469}\u200d\u{1F680} Sam" && cleanName("\u{1F3F3}\ufe0f\u200d\u{1F308}") === "\u{1F3F3}\ufe0f\u200d\u{1F308}"
  && cleanName("\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645") === "\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645", "cleanName keeps U+200C / U+200D");
ok(cleanName("A\u200bB\u200eC\u200fD\ufeffE") === "A B C D E", "cleanName removes U+200B, U+200E, U+200F, U+FEFF");
// a long comma list typed or pasted on one line: every name comes through (no 800-character box cap), cut names counted
const long50 = Array.from({ length: 50 }, (_, i) => `Commander_Name_${String(i + 1).padStart(4, "0")}`).join(", ");
const info50 = parseNamesInfo(long50);
ok(long50.length > 1000 && info50.names.length === 50 && info50.names[49] === "Commander_Name_0050" && info50.cut === 0, "parseNamesInfo: a 1 000+ character comma list keeps all 50 names");
ok(parseNamesInfo(`Ann, ${"x".repeat(41)}; ${"y".repeat(40)}`).cut === 1, "parseNamesInfo counts names cut to NAME_MAX");
ok(NAME_SEPARATORS.test("Ann, Bo") && NAME_SEPARATORS.test("Ann;Bo") && NAME_SEPARATORS.test("Ann\nBo") && !NAME_SEPARATORS.test("Ann Bo"), "NAME_SEPARATORS: a comma or semicolon paste is a list");
ok(removeOne(["Ann", "Bo", "Ann"], "Ann").join() === "Bo,Ann" && removeOne(["Ann", "Bo", "Ann"], "Ann", 2).join() === "Ann,Bo" && removeOne(["Ann"], "Cy").join() === "Ann"
  && removeOne(["Ann", "Bo"], "Ann", 1).join() === "Bo", "removeOne: one entry, at the hint when it still matches");

// the round: modes
const r0 = newRound(["Ann", "Ann", "Bo"]);
const add = addNames(r0, ["Cy", " ", "Dee"]);
ok(add.added === 2 && add.dropped === 0 && add.round.names.join() === "Ann,Ann,Bo,Cy,Dee" && add.round.wheel.join() === add.round.names.join(), "addNames");
const full = addNames(newRound(Array.from({ length: MAX_NAMES - 1 }, (_, i) => `P${i}`)), ["x", "y", "z"]);
ok(full.added === 1 && full.dropped === 2 && full.round.names.length === MAX_NAMES, "addNames stops at MAX_NAMES");
// spin to win: nobody leaves
const s1 = landed(r0, 0)!;
ok(s1.winner === "Ann" && afterWin(s1.round, s1.winner, 0).wheel.length === 3, "spin to win keeps the winner on the wheel");
// elimination: one Ann leaves the wheel and the list
const e0 = setMode(r0, "elimination");
const e1 = landed(e0, 1)!;
const e2 = afterWin(e1.round, e1.winner, 1);
ok(e2.wheel.join() === "Ann,Bo" && e2.names.join() === "Ann,Bo", "elimination takes one entry off the wheel and the list, duplicates survive");
// round robin: off the wheel, kept on the list, counted; refill starts a new round
const rr0 = setMode(r0, "round-robin");
const rr1 = landed(rr0, 2)!;
const rr2 = afterWin(rr1.round, rr1.winner, 2);
ok(rr2.wheel.join() === "Ann,Ann" && rr2.names.join() === "Ann,Ann,Bo" && rr2.won.join() === "Bo", "round robin: winner off the wheel, still on the list, counted");
ok(refill(rr2).wheel.join() === "Ann,Ann,Bo" && refill(rr2).won.length === 0, "refill: a new round");
// removing a name after the wheel shrank removes that name, not the slice at the list index
const rm = removeAt(rr2, 2);
ok(rm.names.join() === "Ann,Ann" && rm.wheel.join() === "Ann,Ann", "removeAt: the name leaves the list; the wheel had already lost it");
const rm2 = removeAt(afterWin(landed(setMode(newRound(["A", "B", "C", "D"]), "round-robin"), 0)!.round, "A", 0), 2);
ok(rm2.wheel.join() === "B,D" && rm2.names.join() === "A,B,D", "removeAt on a shrunk round robin wheel removes the named entry");
ok(removeAt(r0, 9) === r0, "removeAt: a bad index changes nothing");
// round robin, a name entered twice, one copy won: removing the won copy keeps the unspent one on the wheel
const dup = afterWin(landed(setMode(newRound(["Ann", "Ann", "Bo"]), "round-robin"), 0)!.round, "Ann", 0);
ok(dup.wheel.join() === "Ann,Bo" && onWheelFlags(dup.names, dup.wheel).join() === "true,false,true", "dup setup: one Ann won");
const dupWon = removeAt(dup, 1);
ok(dupWon.names.join() === "Ann,Bo" && dupWon.wheel.join() === "Ann,Bo" && dupWon.won.length === 0, "removeAt on the won copy: the other Ann stays on the wheel, won count follows");
const dupLive = removeAt(dup, 0);
ok(dupLive.names.join() === "Ann,Bo" && dupLive.wheel.join() === "Bo" && dupLive.won.join() === "Ann", "removeAt on the unspent copy: it leaves the wheel");
// why Spin is off
const rrA = newRound(["A", "B", "C"], "round-robin");
const rrLast = { ...rrA, wheel: ["B"], won: ["A", "C"] };
ok(whyNoSpin(rrA, false) === "" && whyNoSpin(rrLast, true) === "B is the last one left this round. Next round puts everyone back.", "whyNoSpin: round robin, one left");
ok(whyNoSpin({ ...rrA, wheel: [], won: ["A", "B", "C"] }, true).startsWith("Everyone has won this round"), "whyNoSpin: round robin, nobody left");
// removing A (won) from the round robin above: B is still the one left, not "everyone has won"
const rrRm = removeAt(rrLast, 0);
ok(rrRm.won.join() === "C" && whyNoSpin(rrRm, true).startsWith("B is the last one left"), "whyNoSpin after removing a winner: wording and won count right");
ok(whyNoSpin({ ...newRound(["A"], "elimination") }, true) === "A is the last one standing." && whyNoSpin(newRound(["A"], "elimination"), false) === "Add at least 2 names to spin.", "whyNoSpin: elimination last one standing after play");
ok(whyNoSpin({ ...newRound(["A", "B"]), wheel: ["A"] }, true) === "Refill the wheel to spin again.", "whyNoSpin: spin to win, refill");
// switching mode starts over from the list
ok(setMode(rr2, "spin-to-win").wheel.join() === "Ann,Ann,Bo" && setMode(rr2, "spin-to-win").won.length === 0 && setMode(rr2, "round-robin") === rr2, "setMode refills; the same mode is a no-op");
ok(landed(r0, 7) === null, "landed: an index off the wheel is ignored");

ok(onWheelFlags(["Ann", "Ann", "Bo"], ["Bo", "Ann"]).join() === "true,false,true" && onWheelFlags(["A"], []).join() === "false", "onWheelFlags: duplicates counted one by one");

// slices
let colours = true;
for (let n = 2; n <= 60; n++) {
  for (let i = 0; i < n; i++) if (sliceColor(i, n) === sliceColor((i + 1) % n, n) || sliceColor(i, n) < 1 || sliceColor(i, n) > 10) colours = false;
}
ok(colours, "sliceColor: neighbours (also last and first) differ, 2..60 slices");
// the drawn slice geometry agrees with sliceAt: slice i's path starts at i × 360/n and ends at (i + 1) × 360/n, and a
// point inside it, turned to the top, is slice i under the pointer
const angleOf = (x: number, y: number) => { const a = (Math.atan2(x - WHEEL_C, -(y - WHEEL_C)) * 180) / Math.PI; return a < 0 ? a + 360 : a; };
let geo = true;
for (const n of [2, 3, 5, 7, 12, 37, 60]) {
  for (let i = 0; i < n; i++) {
    const nums = slicePath(i, n).match(/-?\d+(\.\d+)?/g)!.map(Number);
    // M c c L x0 y0 A r r 0 large 1 x1 y1 Z
    const [x0, y0, x1, y1] = [nums[2], nums[3], nums[9], nums[10]];
    const near = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b)) < 0.05;
    if (!near(angleOf(x0, y0), i * sliceDeg(n)) || !near(angleOf(x1, y1), (i + 1) * sliceDeg(n))) geo = false;
    if (Math.abs(Math.hypot(x0 - WHEEL_C, y0 - WHEEL_C) - WHEEL_R) > 0.02) geo = false;
    for (const f of [0.1, 0.5, 0.9]) {
      const [x, y] = slicePoint((i + f) * sliceDeg(n), WHEEL_R / 2);
      // the wheel turned by -angle brings that point to the top
      if (sliceAt(-angleOf(x, y), n) !== i) geo = false;
    }
    // the stop rotation for slice i, applied to its drawn middle, puts it at the top
    const to = stopRotation(0, i, n, 5);
    const [mx, my] = slicePoint((i + 0.5) * sliceDeg(n), 100);
    const top = (angleOf(mx, my) + to) % 360;
    if (Math.min(top, 360 - top) > sliceDeg(n) / 2) geo = false;
  }
}
ok(geo, "slicePath / slicePoint: drawn slices match sliceAt and stopRotation, 2..60 slices");
ok(slicePath(0, 1).startsWith(`M ${WHEEL_C} ${WHEEL_C - WHEEL_R} A`), "slicePath: one entry is a full disc");

const big = labelFor("A".repeat(40), 60), small = labelFor("Ann", 2);
ok(small.text === "Ann" && small.size === 18 && big.size >= 8 && big.text.endsWith("…") && big.text.length < 40, "labelFor: big text on 2 slices, cut text on 60");

// saved list
ok(fromSaved({ names: ["Ann", 3, "", "  Bo  "], prize: "Gold\u0000" }).names!.join() === "Ann,Bo" && fromSaved({ names: ["Ann"], prize: "Gold\u0000" }).prize === "Gold", "fromSaved: cleans names and prize");
ok(fromSaved(null).names === null && fromSaved({ names: "Ann" }).names === null && fromSaved([1, 2]).names === null && fromSaved({}).prize === "", "fromSaved: no list -> null");
ok(fromSaved({ names: Array.from({ length: 99 }, (_, i) => `P${i}`) }).names!.length === MAX_NAMES, "fromSaved: capped");
ok(startNames(["L"], ["S"]).join() === "L" && startNames(null, ["S"]).join() === "S" && startNames(null, []).length === 0 && startNames(null, null).join() === SAMPLE_NAMES.join(),
  "startNames: link, else saved (even empty), else the sample");

// share link
ok(toLink({ names: [...SAMPLE_NAMES], prize: "", mode: "spin-to-win" }).query === "", "toLink: defaults left out");
const l1 = toLink({ names: ["Ann", "Ann", "Bo, Jr"], prize: "500k aUEC", mode: "elimination" });
const back = parseLink(`?${l1.query}`);
ok(l1.names && back.names!.join("|") === "Ann|Ann|Bo, Jr" && back.prize === "500k aUEC" && back.mode === "elimination", `toLink / parseLink round trip (${l1.query})`);
ok(parseLink("?mode=nope&p=%00&n=&n=%20").mode === "spin-to-win" && parseLink("?mode=nope&n=&n=%20").names === null && parseLink("?p=%00").prize === "", "parseLink: bad values dropped");
ok(parseLink(`?${Array.from({ length: 80 }, (_, i) => `n=P${i}`).join("&")}`).names!.length === MAX_NAMES && parseLink(`?n=${"x".repeat(99)}`).names![0].length === NAME_MAX, "parseLink: list and names capped");
const huge = toLink({ names: Array.from({ length: 60 }, (_, i) => `${"名".repeat(38)}${i}`), prize: "Ship", mode: "round-robin" });
ok(!huge.names && huge.query === "mode=round-robin&p=Ship" && huge.query.length <= LINK_MAX, "toLink: a list too long for a link is left out whole");
ok(parseLink("").names === null && parseLink("?n=Ann").names!.join() === "Ann", "parseLink: no names -> null");
// the state lives in the fragment (never sent to the web host); old ?n= links still open
ok(parseLink(`#${l1.query}`).names!.join("|") === "Ann|Ann|Bo, Jr" && parseLink(`#${l1.query}`).mode === "elimination", "parseLink reads a #fragment");
ok(linkFrom("", "#n=Ann&n=Bo&p=Gold").names!.join() === "Ann,Bo" && linkFrom("?n=Old", "#n=New").names!.join() === "New"
  && linkFrom("?n=Old&p=X", "").names!.join() === "Old" && linkFrom("?n=Old", "#main").names!.join() === "Old" && linkFrom("?x=1", "#main").names === null,
  "linkFrom: the fragment first, an old query next");
ok(otherQuery("?n=Ann&p=Gold&mode=elimination") === "" && otherQuery("?n=Ann&lang=de") === "?lang=de" && otherQuery("") === "", "otherQuery drops n, p, mode");

if (failed) { console.error(`wheel: ${failed} failed`); process.exit(1); }
console.log("wheel: all ok");
