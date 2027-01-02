---
title: "Shops: who sells an item, what a place sells, shopping list, refineries"
tags: [docs, shops, uex, data, links]
updated: 2027-01-01
---

# Shops

`shops.html` answers "where do I buy this" for everything players report a shop selling: armour, clothing, weapons,
medical, food, ship parts and weapons, mining gear, and ships to buy or rent.

| Tab | What it does |
| --- | --- |
| Items | Search; each item with its lowest price, and every shop that sells it, cheapest first |
| Places | One city, station or outpost: its shops, what they sell, and whether it is cheaper elsewhere |
| My list | Up to 25 different items with how many of each, and the stops to buy them at |
| Refineries | Every refinery and what it refines best, or one ore's refineries best first; the full table is on the Mining page |

## Where the prices come from

Shop prices are not in the game files. They are player reports to UEX Corp, for LIVE. `npm run bake:shop-prices`
fetches a fresh copy with five anonymous requests and writes `public/shop-items.json` (this page) and
`public/shops.json` (the component and ship pages), so the two never disagree. Run it on a dev machine; CI never asks
UEX. A price older than 90 days at the time of the copy is marked. A shop whose place is not on the map is left out and
named in the script's output. Refinery bonuses are `public/resources-uex.json`, from `bake:refineries`.

## The shopping list

A stop is a whole place, however many shops it has.

- **Fewest stops** tries every set of one place, then two, and so on, until a set sells everything; among sets of that
  size it takes the cheapest. After 200,000 tries it keeps the best answer so far, and the page says so.
- **Lowest price** buys each item where it is cheapest. Where places tie it prefers one already on the trip.

Stops are put in the order of the shortest straight-line trip, from the map's positions, starting at any of them. It
does not know where you are, and it counts no fuel or time.

The list is kept in the browser (`lab:shops:v1`). Copy link on that tab puts it in the address (`list=i77:4,i215`); an
opened link is shown beside your own list and changes it only when you press the button.

## Files

`src/shops/model.ts` (data, search, plan, link state; tested by `tests/shops.test.ts`), `App.tsx`, `ShoppingList.tsx`,
`Refineries.tsx`, `scripts/build_shop_items.py`.
