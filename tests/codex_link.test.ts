// The link to StarOrg Codex's Navigation page (src/shared/codexLink.ts). Run: node --no-warnings tests/codex_link.test.ts
import { codexLink } from "../src/shared/codexLink.ts";
let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const at = { body: "Nyx1", loc: [-861870, 164967, 488168] };
ok(codexLink({ ...at, name: "Western Expanse" }) === "starorg-codex://nav/go?v=1&body=Nyx1&loc=-861870,164967,488168&n=Western%20Expanse", "the agreed link, letter for letter");
ok(codexLink({ ...at, name: "A&B+C", ch: "live", sel: "s:Nyx1:4147ddf417" })!.endsWith("&n=A%26B%2BC&ch=live&sel=s%3ANyx1%3A4147ddf417"), "name, channel and id are encoded");
ok(codexLink({ body: "Nyx1", loc: [-0.2, 1.6, 2e6] })!.endsWith("&loc=0,2,2000000"), "whole plain metres, no -0");
ok(codexLink({ ...at, ch: "evo" }) === codexLink(at), "only live and ptu are named");
const long = new URL(codexLink({ ...at, name: "🚀".repeat(100) })!).searchParams.get("n")!;
ok(Array.from(long).length === 80, "a long name is cut at 80 characters, never through one");
ok(codexLink({ ...at, sel: "x".repeat(3000) }) === codexLink(at), "too long a link drops the way back");
ok(!codexLink({ ...at, loc: [1, 2] }) && !codexLink({ ...at, loc: [1, NaN, 2] }) && !codexLink({ ...at, body: "" }), "no spot on a body, no link");
if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("all good");
