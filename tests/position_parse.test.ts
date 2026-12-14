// Shared position parser (src/shared/position/parse.ts): every sample shape the live-position spec and the old Snares
// tests give, plus tolerance cases. Run: node --no-warnings tests/position_parse.test.ts
import { parsePosition, parseShowLocation } from "../src/shared/position/parse.ts";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); fails++; } else console.log("ok  ", m); };
const same = (a: number[] | undefined, b: number[]) => !!a && a.length === 3 && a.every((v, i) => Math.abs(v - b[i]) < 1e-9);

// spec "Coordinate frames" / old showlocation.ts doc comment: the labelled shape (assumed in-game format)
ok(same(parseShowLocation("Coordinates: x:12850457093.0 y:-1234.5 z:0.0"), [12850457093, -1234.5, 0]), "labelled: Coordinates: x:… y:… z:…");
ok(same(parseShowLocation("Coordinates: x:12850457093.5 y:-1234.25 z:0.0"), [12850457093.5, -1234.25, 0]), "labelled: old plan.test sample");
ok(parsePosition("Coordinates: x:1 y:2 z:3")?.how === "labelled", "labelled is reported as labelled");
ok(same(parseShowLocation("x=1 y=2 z=3"), [1, 2, 3]), "labelled with =");
ok(same(parseShowLocation("X: 1.5, Y: -2, Z: 3e2"), [1.5, -2, 300]), "labelled: capitals, commas, exponent");
ok(same(parseShowLocation("x 10 y 20 z 30"), [10, 20, 30]), "labelled without : or =");
ok(same(parseShowLocation("x:1km y:-2 km z:0.5km"), [1000, -2000, 500]), "labelled with km units (assumed: scaled)");
ok(same(parseShowLocation("x:1m y:2m z:3m"), [1, 2, 3]), "labelled with m units");
ok(same(parseShowLocation("Coordinates: x:\u22121 y:2 z:3"), [-1, 2, 3]), "Unicode minus");
// spec Tests: bare triple, scientific notation, extra chat text around it, garbage -> undefined
ok(same(parseShowLocation("-5.5, 6e3, 7"), [-5.5, 6000, 7]), "bare triple with exponent (old plan.test)");
ok(same(parseShowLocation("12850457093 -903464 496489"), [12850457093, -903464, 496489]), "bare triple, spaces");
ok(same(parseShowLocation("1.2E10; -3.4e+5; 0"), [1.2e10, -3.4e5, 0]), "bare triple, scientific, semicolons");
ok(parsePosition("1 2 3")?.how === "triple", "bare triple is reported as triple");
ok(same(parseShowLocation("[21:04:33] <Me> here: Coordinates: x:100 y:200 z:300 (copied)"), [100, 200, 300]), "chat text around a labelled line");
ok(same(parseShowLocation("[21:04] Me: I'm at 100, 200, 300 now"), [100, 200, 300]), "chat text and a timestamp around a bare triple");
ok(same(parseShowLocation("Coordinates: x:1 y:2 z:3\nCoordinates: x:4 y:5 z:6"), [1, 2, 3]), "two lines: the first wins");
ok(parseShowLocation("only 1 2") === undefined, "two numbers: none (old plan.test)");
ok(parseShowLocation("") === undefined, "empty: none (old plan.test)");
ok(parseShowLocation("   ") === undefined, "blank: none");
ok(parseShowLocation("hello there, no numbers") === undefined, "garbage: none");
ok(parseShowLocation("at 21:04:33 today") === undefined, "a clock time is not a position");
ok(parseShowLocation("x:abc y:1 z:2") === undefined, "broken label and only two numbers: none");
ok(parseShowLocation(undefined as unknown as string) === undefined, "not a string: none");
// thousands separators are not supported: no position rather than digit groups read as x, y, z
ok(parseShowLocation("Coordinates: x:12,850,457,093.0 y:-1,234.5 z:0.0") === undefined, "labels with thousands separators: none, no triple fallback");
ok(parseShowLocation("12,850,457,093.0 -1,234.5 0.0") === undefined, "bare comma-grouped numbers: none");
ok(parseShowLocation("x:1 y:2 then 4 5 6") === undefined, "labels present but broken: the triple is not used");
// dates around the numbers are not coordinates
ok(parseShowLocation("13/12/2026 21:04 hi") === undefined, "a slash date is not a position");
ok(same(parseShowLocation("2026-12-13 12850457093.0 -1234.5 0.0"), [12850457093, -1234.5, 0]), "an ISO date before a bare triple is skipped");
ok(parseShowLocation("2026-12-13") === undefined, "an ISO date alone is not a position");
ok(same(parseShowLocation("1 2 3 | 4 5 6"), [1, 2, 3]), "a | is not a separator inside a triple");
// a system name in the text (assumed: not seen in a capture), only when exactly one
ok(parsePosition("Stanton Coordinates: x:1 y:2 z:3")?.system === "Stanton", "system named in the text");
ok(parsePosition("Coordinates: x:1 y:2 z:3 Pyro")?.system === "Pyro", "system after the numbers");
ok(parsePosition("Stanton to Pyro x:1 y:2 z:3")?.system === undefined, "two systems named: none picked");
ok(parsePosition("Stanton1 x:1 y:2 z:3")?.system === undefined, "Stanton1 (a body id) is not a system name");

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("position parse: all ok");
