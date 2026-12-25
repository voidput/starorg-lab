// Links from outside (StarOrg Codex "Open in Lab", shared links) name a ship or an ore in the address:
// ?channel=live&ship=<record id>, map.html?channel=live&tab=mining&ore=<key>. Those parameter names are a contract,
// pinned by tests/link_miss.test.ts. When the page's data lacks what is named, it shows something else and must say so.

/** what the link asked for and what the page shows instead */
export interface LinkMiss { asked: string; shown: string }

/** the miss of `asked` (raw address value; null / "" = the link names nothing), or undefined when it was found */
export function linkMiss(asked: string | null | undefined, found: boolean, shown: string): LinkMiss | undefined {
  const a = (asked ?? "").trim();
  if (!a || found) return undefined;
  return { asked: a.length > 60 ? `${a.slice(0, 60)}…` : a, shown };
}

/** "AEGS_Example is not in the Lab's LIVE data yet. Showing Aegis Gladius." Plain text: the value comes from the address */
export const missText = (m: LinkMiss, channel: string) => `${m.asked} is not in the Lab's ${channel} data yet. ${m.shown ? `Showing ${m.shown}.` : "Nothing is picked."}`;
