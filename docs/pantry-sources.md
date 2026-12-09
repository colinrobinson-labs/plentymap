# Food bank pantry lists (outside San Diego County)

The weekly US build (`.github/workflows/us-data.yml`) adds food banks' own pantry lists to the
OpenStreetMap pins. The phone never calls any of these sites; GitHub Actions reads them once a week.

| Step | File |
|---|---|
| Which food banks, and how each one's map is read | `tools/pantry-sources.mjs` |
| Download each list (checks robots.txt for every page and data call) | `tools/fetch-pantries.mjs` |
| Turn the lists into map listings (hours, filters, de-duplication) | `tools/build-pantries.mjs` |
| Merge into the US packs, drop OpenStreetMap pins for the same place | `tools/build-us.mjs` |
| Shared rules for listing ids, misplaced pins, mistyped ZIPs and duplicates (tested in `tests/tools-places.test.mjs`) | `tools/lib-places.mjs` |

## What the build fixes by itself, and what it leaves alone

- **Listing ids** only hold letters, digits and `_ . : -`, because they go into links and into the report
  server. A row whose own id has spaces or `|` (Google My Maps rows) gets `<source>-<name>-<hash>`. Ids that
  were already safe never change, so visitors' reports stay attached.
- **A pin far from both its ZIP and its town** (a Freeport, NY pantry pinned in Brooklyn) is placed again from
  its street address by the Census geocoder. The new point is used only when the Census found that address in
  the row's own ZIP. Otherwise the food bank's own point stays. Nothing is dropped and no point is invented.
- **A ZIP typed wrong** ("Wilbraham, 01050") is taken off the listing, pin and address unchanged, only when
  another ZIP of that town is by the pin and no SNAP store with the typed ZIP is anywhere near. Big country
  ZIPs whose middle is far from town are left alone.
- **The same place twice** (same kind, same name, within 150 m, street numbers not in conflict) becomes one
  listing with both schedules. Two buildings on one street with different numbers stay two listings.

## Rules for adding a food bank

1. The list must be the public one behind the food bank's own "find food" map, on its own website.
2. robots.txt must allow the page and the data call. The fetcher checks again every run and skips a
   list it isn't allowed to read.
3. Neither the website's terms nor the map platform's terms may forbid reuse.
   **Vivery and Plentiful forbid it.** Food banks on those platforms need a partnership
   (drafts in the project files: `plenty-map/pantry-sources/partnership-asks.md`).
4. Every listing names the food bank ("Listed by …") and links to its find-food page.
   Its main phone comes from Feeding America's list each run.

## Accuracy safeguards

- Health clinics, farms, farmers markets, clothing and diaper banks, offices and warehouses are dropped.
- Meals only for people already in a program (group homes, camps, scout troops) are dropped.
- Listings marked closed are dropped. Listings placed in the wrong state are dropped.
- A locator's default hours (the same 7-day hours on most rows) are treated as unknown, so the
  listing says to call first.
- Office hours are ignored where a food bank's hours field holds them (`ignoreHours`).
- Schedules the parser can't read fully show as "call first", never as a guessed time.
- A list that shrinks by more than half in a week is treated as a broken page: last week's list is kept.
  A food bank whose site fails keeps last week's list for up to 4 weeks, then drops out.
- KML maps with no coordinates are placed by the U.S. Census geocoder (cached on the usdata branch).

## Platforms supported

Storepoint, WP Store Locator, Store Locator Plus, Agile Store Locator, StoreRocket, Google My Maps (KML).
Still to do: ArcGIS, FreshTrak, custom Mapbox maps, state open-data portals.
