// The address of a ship's own page (ship.html), used by every page that names a ship. A contract with RSI+, which links
// in with the RSI site's name: ship.html?ship=<record id or RSI name>[&code=<ship_code>][&channel=ptu]
// (docs/ship-pages.md, pinned by tests/ship.test.ts). Pure.
export function shipPage(ship: string, channel = "live", tab?: string): string {
  const q = new URLSearchParams({ ship });
  if (channel && channel !== "live") q.set("channel", channel);
  if (tab) q.set("tab", tab);
  return `./ship.html?${q}`;
}
