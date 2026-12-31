# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Any Star Citizen player. A stranger who arrives from a link or a search must understand a page without help and without
knowing the org behind it.

They use the Lab in four situations, all of which count:

- on a second monitor while playing: quick glances while flying, trading or fighting;
- on a phone beside the game;
- at a desk before a session: longer sittings over builds, routes and comparisons;
- from a link someone posted in Discord, on any device.

## Product Purpose

Free Star Citizen tools that answer one practical question a page, such as what kills this ship, what fits in this hold,
or what to buy where. It succeeds when a player can act on the answer in the game and the answer holds up there.

## Positioning

The numbers are read from the game files, for the LIVE and PTU channels, and each data file carries the game build it
came from. Where a figure is not game data, the page says so.

## Operating Context

- A static site at https://lab.starorg.tools/: one HTML page a tool, each loading baked JSON. No server of its own.
- Game data is baked from the sc-gamedata datasets. Commodity prices, stock and demand are player reports from UEX.
- Neighbouring projects: the StarOrg Tools Discord bot, StarOrg Codex (desktop app), RSI+ (browser extension, hands over the ship list on a click), the
  turret sim, Hullprint and Bindings.
- Merging to `main` puts the site live and posts to Discord.

## Capabilities and Constraints

- Pages, one line each: [README.md](README.md). How each one counts: [docs/](docs/README.md).
- Record values are game data; the rules that combine them are partly inferred.
- Terms as in the game: SCU, aUEC, quantum, Stanton, Pyro, Nyx, LIVE, PTU.
- The My ships list holds ship names only. It never goes into an address, a request, a log or a copied link
  ([docs/my-ships.md](docs/my-ships.md)).

## Brand Commitments

- Name: StarOrg Lab, one of the StarOrg projects under starorg.tools.
- Unofficial fan project, not endorsed by or affiliated with Cloud Imperium Games; the footer notice stays.
- Code is MIT-licensed. Game data and the Made by the Community mark belong to Cloud Imperium Games.

## Evidence on Hand

- Baked data with its game build: `public/*.json`.
- How time to kill is counted, claim by claim: [docs/research/ttk-how-its-counted.md](docs/research/ttk-how-its-counted.md).
- How trade figures are counted, with checks against past stock reports: [docs/trade-routes.md](docs/trade-routes.md).
- No testimonials, user counts or usage figures are recorded. Do not invent any.

## Product Principles

1. **Say what a number is.** Every page marks what is game data, what players reported and what is a model choice.
2. **Safe answer first.** Where an outcome can vary, plan on the worst case by default and show the likely and best case
   beside it.
3. **Private, no account.** Free and without login. Personal lists and names stay in the browser unless the player
   shares them.
4. **Everything has a link.** A page's state can be shared as an address, with private lists left out.
5. **Clear to a stranger.** A first-time visitor understands the page alone; exact detail stays within reach for those
   who want it.

## Accessibility & Inclusion

No standard has been chosen yet (open decision). Phone use is a confirmed need.
