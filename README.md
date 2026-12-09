# Plenty Map

Find food. Cook cheap. Get help. In your language.

Plenty Map helps anyone in the United States eat well for less. It has cheap recipes that fit your kitchen, a weekly meal plan and shopping list that fit your budget, stores and farmers markets that take SNAP/EBT, free food nearby (food banks, pantries, senior boxes, community fridges), and a quick check for SNAP, WIC and other benefits. It works in 15 languages, with no accounts, no ads and no tracking.

Live at **https://plentymap.com**.

## How it is built

- Plain HTML, CSS and JavaScript modules. No build step for the website.
- Everything the phone loads comes from plentymap.com, plus the street map from our own tiles host (tiles.plentymap.com, Cloudflare R2). Listings, fonts and recipes are static files, so no third party sees what people look at.
- "Something wrong here?" reports go to our own report service (report.plentymap.com, code in `worker/`).
- Works offline after the first visit (service worker in `sw.js`).

| Folder | What is in it |
| --- | --- |
| `js/`, `css/`, `index.html` | The app |
| `i18n/` | Screen text and recipes per language (`tools/check-i18n.mjs` checks them) |
| `data/regions/` | The San Diego County listings file, rebuilt every night. Listings for the rest of the US are built weekly on the `usdata` branch and added when the site is published |
| `data/food.json`, `data/kids.json`, `data/extra/` | Ingredient prices and recipes, kids-eat-free deals, extra map layers (gardens, little free pantries) |
| `vendor/` | MapLibre and PMTiles, the map drawing code, kept in the repo so nothing loads from another company |
| `pages/` | Privacy Policy, Terms of Use, Credits and Licenses, Accessibility, Legal and Support pages (built to `privacy/`, `terms/`, `attributions/`, `accessibility/`, `legal/` and `support/` by `tools/build-pages.py`) |
| `tools/` | Data fetchers and builders, phone app helpers, store and link checks |
| `worker/` | The Cloudflare Worker behind report.plentymap.com |
| `qa/`, `tests/` | Automatic checks: every screen in every language and size (`qa/README.md`), and unit tests for opening hours and the benefits check |
| `store/` | App Store and Google Play listing text and screenshots (`store/README.md`) |
| `docs/` | How to add a region or country, and how food bank pantry lists are added |

## Automation (GitHub Actions)

| Workflow | When | What it does |
| --- | --- | --- |
| `data.yml` | Nightly | Pulls public listings for San Diego County (San Diego Food Bank, Feeding San Diego, USDA SNAP retailers, OpenStreetMap), saves raw data and the fallback map tiles to the `data` branch, rebuilds `data/regions/san-diego.json` |
| `us-data.yml` | Weekly | Builds the nationwide listing packs (USDA SNAP retailers, OpenStreetMap, food banks' own pantry lists) on the `usdata` branch |
| `intl-data.yml` | Daily | Builds UK and Canada packs on the `intldata` branch (not shown in the app yet) |
| `extra-data.yml` | Nightly and weekly | Extra map layers, kids-eat-free checks, and re-checks of listings people reported, on the `extradata` branch |
| `tiles.yml` | Monthly | Cuts the street map and uploads it to tiles.plentymap.com |
| `site.yml` | Every change to `main` or `launch` | Runs the QA gate, then publishes the app with the data branches merged in to the `gh-pages` branch, which Cloudflare Pages serves as plentymap.com |
| `qa.yml`, `qa-visual.yml` | Pull requests, before each publish, nightly | Layout, accessibility, link, data and screenshot checks (`qa/README.md`) |
| `links.yml` | Monthly | Checks the official links in the UK and Canada benefits modules |
| `apps.yml` | Every change to `main` | Builds the Android and iPhone apps with Capacitor, signed for the stores |
| `store-apple.yml` | By hand | Sends listing text and screenshots to App Store Connect, submits for review, releases (`store/README.md`) |
| `pantry-probe.yml` | Research branch only | Tests candidate food bank pantry sources; never touches the live site |

## Run it on a computer

```
node tools/dev-server.mjs 8080
```

Then open http://localhost:8080. The map reads tiles.plentymap.com first, which only answers plentymap.com, so to see the map locally copy the fallback tiles from the `data` branch (`tiles/`) into `data/tiles/`. `bash qa/build-site.sh _site` builds the full site folder, with all data, the way `site.yml` does.

## Contact

hello@plentymap.com
