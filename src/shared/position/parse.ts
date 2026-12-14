// Read a position out of pasted `/showlocation` output (moved from src/snares/lib/showlocation.ts). Pure; node tests
// in tests/position_parse.test.ts. The exact in-game text is an open question (docs/plans/specs/live-position.md),
// so this is lenient: labelled x / y / z first, then three numbers in a row (only when the text has no x / y / z labels
// and no thousands separators, which are not supported). Metres, system frame (model choice).
export type Vec3 = [number, number, number];

/** systems the Lab knows; a name in the pasted text picks the system (assumed: not seen in a capture yet) */
export const SYSTEM_NAMES = ["Stanton", "Pyro", "Nyx"] as const;

export interface Parsed {
  pos: Vec3;
  /** a system named in the text, when there is exactly one */
  system?: string;
  /** "labelled": x / y / z labels found; "triple": three numbers in a row */
  how: "labelled" | "triple";
}

// a number: optional sign (ASCII or Unicode minus), digits, optional fraction, optional exponent
const NUM = "([-+−]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][-+]?\\d+)?)";
// an optional unit straight after a labelled number; km is scaled, m / metres left as is (assumed: the game prints none)
const UNIT = "(?:\\s*(km|m|metres|meters)\\b)?";
const SEP = "[\\s,;|/]*";
const label = (axis: string) => `\\b${axis}\\s*[:=]?\\s*${NUM}${UNIT}`;
const LABELLED = new RegExp(`${label("x")}${SEP}${label("y")}${SEP}${label("z")}`, "i");
// three numbers in a row. Not glued to a word, a clock (`:`), a date (`-`, `/`) or a comma run (`12,850,457`): the
// sign is part of NUM, so a number may start after whitespace but not straight after another number's `-`.
const TSEP = "[\\s,;]+";
const TRIPLE = new RegExp(`(?<![\\w.:/-]|\\d,)${NUM}${TSEP}${NUM}${TSEP}${NUM}(?![\\w.:/-]|,\\d)`);
// x / y / z labels with a number after them (two or more): the text means a labelled line, so no triple fallback
const AXIS = /\b([xyz])\s*[:=]\s*[-+−]?[\d.]/gi;
const hasLabels = (t: string) => new Set(Array.from(t.matchAll(AXIS), (m) => m[1].toLowerCase())).size >= 2;
// thousands separators (not supported): "1,234.5" or four comma groups "12,850,457,093". Such text gives no position
// rather than digit groups read as x, y, z. "100,200,300" stays a triple (ambiguous; read as three numbers).
const THOUSANDS = /(?<![\d.])\d{1,3}(?:,\d{3})+\.\d|(?<![\d.])\d{1,3}(?:,\d{3}){3,}(?!\d)/;

const num = (s: string) => Number(s.replace("−", "-"));
const scaled = (v: string, unit: string | undefined) => num(v) * (unit?.toLowerCase() === "km" ? 1000 : 1);

/** the position in `text`, or undefined when there is none */
export function parsePosition(text: string): Parsed | undefined {
  if (typeof text !== "string" || !text.trim()) return undefined;
  const t = text.slice(0, 4000);
  let pos: Vec3 | undefined, how: Parsed["how"] = "labelled";
  const m = LABELLED.exec(t);
  if (m) pos = [scaled(m[1], m[2]), scaled(m[3], m[4]), scaled(m[5], m[6])];
  else if (!hasLabels(t) && !THOUSANDS.test(t)) {
    const r = TRIPLE.exec(t);
    if (r) { pos = [num(r[1]), num(r[2]), num(r[3])]; how = "triple"; }
  }
  if (!pos || !pos.every(Number.isFinite)) return undefined;
  const named = SYSTEM_NAMES.filter((s) => new RegExp(`\\b${s}\\b`, "i").test(t));
  return { pos, how, ...(named.length === 1 ? { system: named[0] } : {}) };
}

/** the position alone (the old Snares helper's signature) */
export const parseShowLocation = (text: string): Vec3 | undefined => parsePosition(text)?.pos;
