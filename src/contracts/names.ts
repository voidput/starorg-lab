// Readable forms of the game files' internal names, for contracts that have no title (the game builds it at run
// time) and for reputation scope names. Only a reformatting of the name the files give: split on "_" and camelCase,
// drop a leading part that repeats the giver (or, for a scope, a part that repeats the faction), title case. Nothing
// is added that the name does not say; the raw name stays available to the pages (detail, search, tooltips).
// No DOM: tests/names.test.ts.

/** small joining words kept lower case inside a part ("Station to Outpost", "HH vs XT") */
const SMALL = new Set(["to", "and", "vs", "of", "the", "for", "in", "on", "at", "or"]);

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** "BlackBoxRecovery" -> ["Black", "Box", "Recovery"], "AToB" -> ["A", "to", "B"], "Stage1" -> ["Stage", "1"],
 *  "2AsteroidBase" -> ["2", "Asteroid", "Base"]; acronyms (HH, CFP, XT) stay upper case, a size code (S3) stays whole.
 *  `lead`: the part starts the name (a joining word there is capitalised) */
export function splitWords(part: string, lead = true): string[] {
  const s = part
    .replace(/^AtoB$/i, "AToB")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/([A-Za-z]{2,})(\d)/g, "$1 $2")
    .replace(/(\d)([A-Z][a-z])/g, "$1 $2");
  return s.split(/[\s-]+/).filter(Boolean).map((w, i) => {
    const lo = w.toLowerCase();
    if ((i > 0 || !lead) && SMALL.has(lo)) return lo;
    if (/^[a-z]/.test(w)) return w[0].toUpperCase() + w.slice(1);
    // a long all-caps word is a shouted name, not an acronym: title case it
    if (/^[A-Z]{6,}$/.test(w)) return w[0] + w.slice(1).toLowerCase();
    return w;
  });
}

/** how many leading parts repeat `name` (the giver): its whole name or its first words ("RedWind" for "Red Wind
 *  Linehaul", "BitZeros" for "Bit Zeros"); 0 when none does */
function repeatsName(parts: readonly string[], name: string): number {
  const ws = name.split(/\s+/).map(norm).filter(Boolean);
  if (!ws.length || !parts.length) return 0;
  const heads = new Set<string>();
  for (let k = 1; k <= ws.length; k++) { const h = ws.slice(0, k).join(""); if (h.length >= 4) heads.add(h); }
  return heads.has(norm(parts[0])) ? 1 : 0;
}

/** a record name as words: "BitZeros_BlackBoxRecovery_Nyx_Easy" with giver "Bit Zeros" -> "Black Box Recovery · Nyx ·
 *  Easy". Without a giver nothing is dropped. A name that would be left empty is only split. */
export function readableRecord(record: string, giver?: string | null): string {
  const parts = String(record ?? "").split(/_+/).map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return String(record ?? "");
  const drop = giver ? repeatsName(parts, giver) : 0;
  const keep = parts.length > drop ? parts.slice(drop) : parts;
  return keep.map((p, i) => splitWords(p, i === 0).join(" ")).join(" · ");
}

/** a reputation scope as words, leaving out a part that repeats the faction: "BountyHunter_BountyHuntersGuild" with
 *  "Bounty Hunters Guild" -> "Bounty Hunter"; "NPC_Reliability" -> "NPC · Reliability" */
export function readableScope(scope: string, faction?: string | null): string {
  const parts = String(scope ?? "").split(/_+/).map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return String(scope ?? "");
  const f = faction ? norm(faction) : "";
  const keep = f ? parts.filter((p) => norm(p) !== f) : parts;
  return (keep.length ? keep : parts).map((p, i) => splitWords(p, i === 0).join(" ")).join(" · ");
}
