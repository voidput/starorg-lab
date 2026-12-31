// Back closes what is open over a page (src/ui/backSteps.ts), walked on a stand-in for the browser's history.
// Run: node --no-warnings tests/back_steps.test.ts
import { stepsOf, stepTo, withSteps } from "../src/ui/backSteps.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

ok(eq(stepsOf(null), []) && eq(stepsOf({ trade: 1 }), []) && eq(stepsOf({ labDepths: ["x"] }), []) && eq(stepsOf({ labDepths: [] }), []), "an unmarked or broken state has no depths");
ok(eq(withSteps({ other: 1 }, [0, 1]), { other: 1, labDepths: [0, 1] }) && eq(stepsOf(withSteps(null, [2])), [2]), "depths are kept beside what else the state holds");

/** the entries of a tab, the way the hook drives them */
class Tab {
  entries: number[][] = [[]];
  at = 0;
  /** the page now stands at `depth` */
  to(depth: number) {
    for (let i = 0; i < 5; i++) {
      const s = stepTo(this.entries[this.at], depth);
      if (s.do === "back") { this.at -= s.by; continue; }
      if (s.do === "push") { this.entries = [...this.entries.slice(0, this.at + 1), s.steps]; this.at++; } else this.entries[this.at] = s.steps;
      return this;
    }
    throw new Error("does not settle");
  }
}
let t = new Tab().to(0).to(1);
ok(t.at === 1 && eq(t.entries, [[0], [0, 1]]), "opening adds one entry");
t.to(1).to(1);
ok(t.at === 1 && t.entries.length === 2, "the next detail takes the same entry");
t.to(0);
ok(t.at === 0 && eq(t.entries[0], [0]), "closing goes back to the page's entry");
t = new Tab().to(1).to(0);
ok(t.at === 0 && eq(t.entries, [[0]]), "opened by a link: closing stays, there is nothing underneath");
t.to(1);
ok(t.at === 1, "and the next one opened can be closed with Back");
t = new Tab().to(0).to(1).to(2).to(1);
ok(t.at === 1 && eq(t.entries[1], [0, 1]), "two deep: closing the inner one leaves the outer one");
t.to(2).to(0);
ok(t.at === 0, "two deep: closing both goes back over both");
t = new Tab().to(0).to(2).to(1);
ok(t.at === 1 && eq(t.entries[1], [0, 1]), "opened two at once: closing one keeps an entry Back can close");
t.to(0);
ok(t.at === 0, "and closing the other goes back");

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("back steps: all ok");
