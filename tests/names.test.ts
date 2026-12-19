// Readable forms of record and scope names (src/contracts/names.ts): only a reformatting of the files' names.
// Run: node --no-warnings tests/names.test.ts
import { readableRecord, readableScope, splitWords } from "../src/contracts/names.ts";

let fails = 0;
const eq = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error("FAIL", m, "got", JSON.stringify(a), "want", JSON.stringify(b)); fails++; } else console.log("ok  ", m); };

eq(splitWords("BlackBoxRecovery"), ["Black", "Box", "Recovery"], "camelCase split");
eq(splitWords("AToB"), ["A", "to", "B"], "A to B (capital To)");
eq(splitWords("AtoB"), ["A", "to", "B"], "A to B (lower to)");
eq(splitWords("Stage1"), ["Stage", "1"], "word then digit");
eq(splitWords("2AsteroidBase"), ["2", "Asteroid", "Base"], "digit then word");
eq(splitWords("S3"), ["S3"], "a size code stays whole");
eq(splitWords("XTFeature"), ["XT", "Feature"], "acronym then word");
eq(splitWords("easy"), ["Easy"], "lower case word title cased");
eq(splitWords("BOUNTYHUNTER"), ["Bountyhunter"], "shouted name title cased, short acronyms kept");
eq(splitWords("Multi3ToSingle"), ["Multi", "3", "to", "Single"], "small joining word lower case");

eq(readableRecord("BitZeros_BlackBoxRecovery_Nyx_Easy", "Bit Zeros"), "Black Box Recovery · Nyx · Easy", "giver prefix dropped (the example)");
eq(readableRecord("BitZeros_BlackBoxRecovery_Nyx_Easy"), "Bit Zeros · Black Box Recovery · Nyx · Easy", "no giver: nothing dropped");
eq(readableRecord("RedWind_RecoverPackage_Nyx_3Box", "Red Wind Linehaul"), "Recover Package · Nyx · 3 Box", "giver's first words repeated: dropped");
eq(readableRecord("HH_Pyro_RegionA_VLRT_Criminals_KillShip", "Headhunters"), "HH · Pyro · Region A · VLRT · Criminals · Kill Ship", "an abbreviation is not taken for the giver");
eq(readableRecord("PU_Theft_Outpost_Pyro_HH_vs_XT", "Headhunters"), "PU · Theft · Outpost · Pyro · HH · vs · XT", "acronyms kept");
eq(readableRecord("BitZeros", "Bit Zeros"), "Bit Zeros", "a name that is only the giver is kept (split)");
eq(readableRecord("__Odd__Name_", null), "Odd · Name", "empty parts skipped");
eq(readableRecord("", "x"), "", "empty stays empty");

eq(readableScope("BountyHunter_BountyHuntersGuild", "Bounty Hunters Guild"), "Bounty Hunter", "scope: part repeating the faction left out");
eq(readableScope("ShipCombat_HeadHunters", "Headhunters"), "Ship Combat", "scope: faction repeated in another case");
eq(readableScope("NPC_Reliability"), "NPC · Reliability", "scope without faction: split only");
eq(readableScope("FactionReputation", "Anything"), "Faction Reputation", "single part");
eq(readableScope("Headhunters", "Headhunters"), "Headhunters", "a scope that is only the faction is kept");

if (fails) { console.error(`names: ${fails} FAIL`); process.exit(1); }
console.log("names: all ok");
