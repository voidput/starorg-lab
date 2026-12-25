// Shared position store (src/shared/position/store.ts): round trip, remember, stale flag, share-link hash with
// rounding, nothing in the query. Run: node --no-warnings tests/position_store.test.ts
import { createStore, decodeMe, encodeMe, fmtAge, isStale, KEY, linkTime, LINK_MAX_AGE_MS, parseFix, REMEMBER_KEY, STALE_MS, TURNS_KEY, withMe, withoutMe, type Fix } from "../src/shared/position/store.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const mem = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } };

const fix: Fix = { sys: "Stanton", pos: [12850457093.4, -903464.6, 496489], t: 1_700_000_000_000, src: "pasted", channel: "live" };

// ---- round trip ----
let ss = mem(), ls = mem();
let s = createStore(ss, ls);
ok(s.get().fix === undefined && !s.get().remember, "empty store");
let calls = 0;
const un = s.subscribe(() => calls++);
s.setFix(fix);
ok(calls === 1, "subscribers hear a change");
ok(JSON.stringify(parseFix(JSON.parse(ss.m.get(KEY)!))) === JSON.stringify(fix), "fix round-trips through sessionStorage");
ok(!ls.m.has(KEY), "nothing in localStorage without remember");
ok(JSON.stringify(createStore(ss, ls).get().fix) === JSON.stringify(fix), "a new store (refresh, next page) reads it back");
s.setSys("Pyro");
ok(s.get().fix?.sys === "Pyro" && s.get().fix?.pos === fix.pos, "setSys moves the fix to another system, same point");
s.setTurn("Stanton1", { deg: 12, t: 5 });
ok(JSON.parse(ss.m.get(TURNS_KEY)!).Stanton1.deg === 12, "a calibrated turn is kept with the fix");
s.setRemember(true);
ok(ls.m.has(KEY) && ls.m.has(TURNS_KEY), "remember copies fix and turns to localStorage");
const fresh = createStore(mem(), ls);
ok(fresh.get().fix?.sys === "Pyro" && fresh.get().remember && fresh.get().turns.Stanton1?.deg === 12, "a new tab reads the remembered copy");
s.setRemember(false);
ok(!ls.m.has(KEY) && !ls.m.has(TURNS_KEY), "unticking remember wipes the local copy");
s.clear();
ok(!ss.m.has(KEY) && !ss.m.has(TURNS_KEY) && s.get().fix === undefined && Object.keys(s.get().turns).length === 0, "clear forgets fix and turns");
un();
s.setFix(fix);
ok(calls === 6, "unsubscribed listener hears nothing more");

// ---- the remember choice is stored itself ----
{
  const ls2 = mem();
  const a = createStore(mem(), ls2);
  a.setRemember(true);
  ok(ls2.m.get(REMEMBER_KEY) === "1", "ticking remember with no position stores the choice");
  const b = createStore(mem(), ls2);
  ok(b.get().remember, "after a reload with no fix the box is still ticked");
  b.setFix(fix);
  ok(ls2.m.has(KEY), "the next paste is remembered");
  b.clear();
  ok(createStore(mem(), ls2).get().remember && !ls2.m.has(KEY), "clear forgets the fix but keeps the choice");
  b.setRemember(false);
  ok(!ls2.m.has(REMEMBER_KEY) && !createStore(mem(), ls2).get().remember, "unticking removes the choice");
}

// ---- broken / hostile storage ----
s = createStore(broken, broken);
s.setFix(fix);
ok(s.get().fix?.sys === "Stanton", "blocked storage: still works in memory");
ss = mem(); ss.m.set(KEY, "{not json"); ok(createStore(ss, mem()).get().fix === undefined, "broken JSON: no fix");
ok(parseFix({ sys: "Stanton", pos: [1, 2], t: 1 }) === undefined, "short pos rejected");
ok(parseFix({ sys: "Stanton", pos: [1, 2, Infinity], t: 1 }) === undefined, "non-finite pos rejected");
ok(parseFix({ sys: "", pos: [1, 2, 3], t: 1 }) === undefined, "empty system rejected");
ok(parseFix({ sys: "Stanton", pos: [1, 2, 3], t: 1, src: "evil", channel: "../x" })?.src === "pasted", "unknown source -> pasted");
ok(parseFix({ sys: "Stanton", pos: [1, 2, 3], t: 1, channel: "../x" })?.channel === "live", "bad channel -> live");

// ---- stale ----
ok(!isStale(fix, fix.t + STALE_MS), "exactly 10 min: not stale");
ok(isStale(fix, fix.t + STALE_MS + 1), "over 10 min: stale");
ok(fmtAge(30_000) === "just now" && fmtAge(3 * 60_000) === "3 min ago" && fmtAge(125 * 60_000) === "2 h 5 min ago", "age text");

// ---- share link: hash only, rounded to 100 m ----
ok(encodeMe([12850457093.4, -903464.6, 496449]) === "12850457100,-903500,496400", "rounded to 100 m");
ok(encodeMe([-40, 49, 0]) === "0,0,0", "no -0 in a link");
const link = withMe("https://lab.starorg.tools/map.html?channel=live&sys=Stanton#x=1", fix.pos);
ok(link.startsWith("https://lab.starorg.tools/map.html?channel=live&sys=Stanton#"), "query untouched");
ok(!link.split("#")[0].includes("me="), "nothing written to the query");
const me = decodeMe(link.slice(link.indexOf("#")))?.pos;
ok(!!me && me[0] === 12850457100 && me[1] === -903500 && me[2] === 496500, "decode reads the rounded position back");
ok(decodeMe(link.slice(link.indexOf("#")))?.sys === undefined, "a link made without a system carries none");
// the link carries the fix's system, so a Stanton fix copied while the page shows Pyro is read back in Stanton
const sysLink = withMe("https://lab.starorg.tools/map.html?channel=live&sys=Pyro", fix.pos, "Stanton");
ok(sysLink.endsWith("#me=12850457100,-903500,496500,Stanton"), "the fix's system is put in the link");
ok(decodeMe(sysLink.slice(sysLink.indexOf("#")))?.sys === "Stanton", "decode reads the system back");
ok(encodeMe([1, 2, 3], "<script>") === "0,0,0", "an odd system name is left out");
ok(decodeMe("#me=1,2,3,<x>") === undefined && decodeMe("#me=1,2,3,4") === undefined, "bad 4th part -> none");
ok(new URLSearchParams(link.split("#")[1]).get("x") === "1", "other hash keys kept");
ok(withMe(withMe("a.html#me=1,2,3", [5, 5, 5]), [7, 7, 7]).match(/me=/g)!.length === 1, "one me= only");
ok(withMe("snares.html#s=Stanton&o=A", [0, 0, 0]) === "snares.html#s=Stanton&o=A&me=0,0,0", "appended to a Snares plan hash");
ok(decodeMe("#me=1,2") === undefined && decodeMe("#me=a,b,c") === undefined && decodeMe("#me=1,,3") === undefined && decodeMe("") === undefined, "bad me= -> none");
ok(withoutMe("#s=Stanton&me=1,2,3") === "#s=Stanton" && withoutMe("#me=1,2,3") === "", "withoutMe drops only me=");

// met=: when the position was read (ms since epoch), so a point on a turning body is placed by the turn then
const T = 1_798_226_000_000;
const timed = withMe("https://lab.starorg.tools/map.html?channel=live&sys=Nyx", [1, 2, 3], "Nyx", T);
ok(timed.endsWith("#me=0,0,0,Nyx&met=1798226000000"), "withMe adds met= after me=");
ok(decodeMe(timed.slice(timed.indexOf("#")))?.t === T, "decodeMe reads met= back");
ok(decodeMe("#me=1,2,3")?.t === undefined && decodeMe("#me=1,2,3&met=soon")?.t === undefined && decodeMe("#me=1,2,3&met=12")?.t === undefined, "no or bad met= -> no time");
ok(decodeMe("#met=1798226000000") === undefined, "met= alone is no position");
ok(withoutMe("#s=Stanton&o=A&me=1,2,3&met=1798226000000") === "#s=Stanton&o=A", "withoutMe drops met= too, a Snares plan stays");
ok(withMe(timed, [7, 7, 7]).match(/met=/g) === null, "a new me= without a time drops the old met=");
ok(linkTime(T, T + 60_000) === T && linkTime(undefined, T) === T, "a believable time is kept; none -> now");
ok(linkTime(T + 120_000, T) === T && linkTime(T - LINK_MAX_AGE_MS - 1, T) === T && linkTime(T + 30_000, T) === T, "ahead of the clock or too old -> now");

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("position store: all ok");
