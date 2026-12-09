// Area data (js/region.js): what a place's listings, state and coverage come out as.
// Run: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { files, failing, fetched } from "./helpers/browser-stub.mjs";

// A tiny made-up country: one cell that holds both Washington DC and Arlington VA, one around Chicago.
const DC = { lat: 38.9, lon: -77.03 }, VA = { lat: 38.88, lon: -77.1 }, CHI = { lat: 41.88, lon: -87.63 };
const cell = (lat, lon) => `${Math.floor(lat * 2)}_${Math.floor(lon * 2)}`;
const site = (id, k, at) => ({ id, k, n: id, lat: at.lat, lon: at.lon, d: [] });
Object.assign(files, {
  "data/regions/san-diego.json": { built: "2026-12-01T10:00:00Z", zips: { "92113": [32.697, -117.116, "San Diego"] }, sites: [], stores: [], places: [], sources: {} },
  "data/us/index.json": { built: "2026-12-05T10:00:00Z", sources: {}, cells: { [cell(DC.lat, DC.lon)]: 1, [cell(CHI.lat, CHI.lon)]: 1 } },
  [`data/us/cells/${cell(DC.lat, DC.lon)}.json`]: {
    sites: [site("pantry-dc", "pantry", DC), site("node-77", "fridge", DC)], stores: [],
    zips: { "20001": [38.91, -77.02, "Washington", "DC"], "22201": [38.89, -77.09, "Arlington", "VA"] },
  },
  [`data/us/cells/${cell(CHI.lat, CHI.lon)}.json`]: { sites: [site("pantry-chi", "pantry", CHI)], stores: [], zips: { "60601": [41.885, -87.62, "Chicago", "IL"] } },
  "data/us/zip/606.json": { "60601": [41.885, -87.62, "Chicago", "IL"] },
  "data/extra/index.json": { sources: {}, cells: { [cell(DC.lat, DC.lon)]: 1 } },
  // the same OpenStreetMap place as the pack's fridge, listed again as a give box, plus a garden of its own
  [`data/extra/cells/${cell(DC.lat, DC.lon)}.json`]: { sites: [{ ...site("node-77", "givebox", DC) }, site("garden-1", "garden", DC)], stores: [] },
});

// The nationwide index fails on the very first try, as on a weak signal. Everything after must recover.
failing.add("data/us/index.json");
const { region, findPlace } = await import("../js/region.js");

test("a failed load of the nationwide index is tried again, not remembered", async () => {
  const miss = await findPlace("60601");
  assert.ok(miss.error, "with the index down, the ZIP can't be placed");
  const cold = await region({ ...CHI, st: "IL" });
  assert.equal(cold.covered, false);

  failing.delete("data/us/index.json");
  const hit = await findPlace("60601");
  assert.equal(hit.st, "IL");
  assert.equal(hit.zip, "60601");
  const warm = await region({ ...CHI, st: "IL" });
  assert.equal(warm.covered, true, "the same place is covered once the index loads");
  assert.ok(warm.built, "and has a date to show");
  assert.ok(warm.byId.has("pantry-chi"));
});

test("two places that share map cells keep their own state", async () => {
  const a = await region({ ...DC, st: "DC" });
  assert.equal(a.st, "DC");
  const b = await region({ ...VA, st: "VA" });
  assert.equal(b.st, "VA", "Arlington must not inherit DC's SNAP office and limits");
  const c = await region({ ...DC, st: "DC" });
  assert.equal(c.st, "DC");
});

test("a place listed in both the main and the extra files shows once", async () => {
  const r = await region({ ...DC, st: "DC" });
  const ids = r.sites.map(s => s.id);
  assert.equal(ids.filter(id => id === "node-77").length, 1);
  assert.equal(r.byId.get("node-77").k, "fridge", "the fuller main listing wins");
  assert.ok(ids.includes("garden-1"), "extra places that aren't duplicates are kept");
});

test("each data file is asked for once, even by callers that overlap", async () => {
  const before = fetched.length;
  await Promise.all([region({ ...DC, st: "DC" }), region({ ...VA, st: "VA" }), findPlace("60601")]);
  assert.equal(fetched.length, before, "everything was already loaded");
});

test("a shared place link carries the place's own rough spot, and old links still read", async () => {
  const { readPlaceLink, placeTag } = await import("../js/region.js");
  assert.equal(placeTag({ lat: 32.75938, lon: -117.07136 }), "@32.76,-117.07");
  assert.equal(placeTag({}), "");
  assert.deepEqual(readPlaceLink("fsd-67242900@32.76,-117.07"), { id: "fsd-67242900", lat: 32.76, lon: -117.07 });
  assert.deepEqual(readPlaceLink("fsd-67242900"), { id: "fsd-67242900" }, "a link from before this change");
  assert.deepEqual(readPlaceLink("gpfb-1fJPIU:Mott Food Pantry|@46.37,-102.33"), { id: "gpfb-1fJPIU:Mott Food Pantry|", lat: 46.37, lon: -102.33 });
  assert.deepEqual(readPlaceLink("who@example@1,2").id, "who@example", "only the last @ is read as the spot");
  assert.deepEqual(readPlaceLink("x@999,999"), { id: "x@999,999" }, "numbers that aren't a place on Earth are ignored");
});
