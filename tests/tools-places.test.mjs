// Listing ids, misplaced map pins, mistyped ZIPs and duplicate listings (tools/lib-places.mjs).
// Every record below is a real one, copied from the live nationwide packs (data/us) in December 2026.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ID_RE, hash, listingId, pinVerdict, townKey, townFor, geocodeLine, km, foldName, streetNo, sameSpot, mergeDuplicates, PIN_LIMIT_KM } from "../tools/lib-places.mjs";

// ---------- ids ----------
test("the id rule here is the report server's rule", () => {
  const w = readFileSync(new URL("../worker/src/index.js", import.meta.url), "utf8");
  const m = w.match(/const ID_RE = (\/.+\/[a-z]*);/);
  assert.ok(m, "worker ID_RE not found");
  assert.equal(String(ID_RE), m[1]);
});

test("ids that were already safe come out exactly as before", () => {
  // the old rule: `${src}-${long text ? hash(text) : rid}`
  const old = (src, rid) => `${src}-${typeof rid === "string" && rid.length > 24 ? hash(rid) : rid}`;
  const real = [["lafb", 67622122], ["ih", "26435330"], ["shsga", 2180], ["gsfb", 28735], ["fbwm", "5011"], ["foodshare", 466],
    ["iffs", "1e1qqec"], ["x", "a.b_c:d-e"], ["mm", "1fJPIU:Great Plains Food Bank Mobile Pantry|1720 3rd Ave N, Fargo"]];
  for (const [src, rid] of real) {
    assert.equal(listingId(src, rid, { n: "Any Name" }), old(src, rid));
    assert.match(listingId(src, rid, { n: "Any Name" }), ID_RE);
  }
  // a repeat of a safe id keeps its shape and gets a counter, so the first one doesn't move
  const taken = new Set(["gsfb-28735"]);
  assert.equal(listingId("gsfb", 28735, {}, { shared: true, taken }), "gsfb-28735-2");
});

const GPFB = [   // Great Plains Food Bank's Google map: rows with no address, ids made of "map:name|"
  { rid: "1fJPIU:Mott Food Pantry|", n: "Mott Food Pantry", lat: 46.37279, lon: -102.32261 },
  { rid: "1fJPIU:Youthworks|", n: "Youthworks", lat: 46.8517, lon: -96.80122 },
  { rid: "1fJPIU:Youthworks|", n: "Youthworks", lat: 48.23281, lon: -101.29263 },
  { rid: "1fJPIU:Salvation Army|", n: "Salvation Army", lat: 46.91146, lon: -98.70818 },
  { rid: "1fJPIU:Salvation Army|", n: "Salvation Army", lat: 46.79983, lon: -100.79409 },
  { rid: "1fJPIU:Salvation Army|", n: "Salvation Army", lat: 48.23379, lon: -101.29808 },
  { rid: "1fJPIU:Salvation Army|", n: "Salvation Army", lat: 48.14397, lon: -103.62178 },
];
test("ids with spaces and | become safe, readable and one of a kind", () => {
  assert.doesNotMatch("gpfb-1fJPIU:Mott Food Pantry|", ID_RE);            // what is live today
  const n = new Map(); for (const r of GPFB) n.set(r.rid, (n.get(r.rid) || 0) + 1);
  const make = () => { const taken = new Set(); return GPFB.map(r => { const id = listingId("gpfb", r.rid, { ...r, a: "", c: "", z: "" }, { shared: n.get(r.rid) > 1, taken }); taken.add(id); return id; }); };
  const ids = make();
  for (const id of ids) { assert.match(id, ID_RE); assert.equal(encodeURIComponent(id).replace(/%3A/g, ":"), id); }
  assert.equal(new Set(ids).size, GPFB.length, "four Salvation Army rows used to share one id");
  assert.match(ids[0], /^gpfb-mott-food-pantry-[a-z0-9]+$/);
  assert.match(ids[3], /^gpfb-salvation-army-/);
  assert.deepEqual(make(), ids, "the same rows give the same ids every week");
  // a row moving in the list doesn't change the others' ids
  const taken = new Set();
  assert.equal(listingId("gpfb", GPFB[6].rid, { ...GPFB[6], a: "", c: "", z: "" }, { shared: true, taken }), ids[6]);
});

test("odd ids never break the rule", () => {
  for (const [rid, r] of [[undefined, { n: "Hope Pantry" }], ["", {}], ["a b", { n: "!!!" }], ["ünï|cödé", { n: "Café Ñandú" }], ["x".repeat(200), {}], ["../../etc", { n: "<script>" }]])
    assert.match(listingId("src", rid, r), ID_RE, JSON.stringify(rid));
  assert.match(listingId("a-very-long-source-name-indeed", "has space", { n: "A name that goes on and on and on and on and on and on and on" }, { shared: true }), ID_RE);
});

// ---------- pins ----------
const ZIP = { "11520": [40.6494, -73.58295], "39828": [30.79859, -84.22672], "90004": [34.07622, -118.31096], "01050": [42.29126, -72.8748], "01095": [42.13853, -72.4207], "93040": [34.60204, -119.01979], "34972": [27.47799, -80.90874] };
const TOWN = { "NY|freeport": [40.65085, -73.58457], "GA|cairo": [30.87923, -84.2055], "MA|wilbraham": [42.13211, -72.43815], "CA|piru": [34.40568, -118.8051], "FL|okeechobee": [27.24161, -80.82931] };

test("a pin far from both its ZIP and its town is the source's mistake", () => {
  // ih-26435330: 80 W Merrick Road, Freeport 11520, pinned in Brooklyn, 30 km west
  assert.equal(pinVerdict({ lat: 40.69968, lon: -73.93696 }, ZIP["11520"], TOWN[townKey("NY", "Freeport")]), "pin-wrong");
  // shsga-2180: 5034 Ga Hwy 11 South, Cairo 39828, pinned 387 km north near Gainesville
  assert.equal(pinVerdict({ lat: 34.25998, lon: -83.76583 }, ZIP["39828"], TOWN[townKey("GA", "Cairo")]), "pin-wrong");
  assert.ok(km(34.25998, -83.76583, ...ZIP["39828"]) > 380);
});

test("a pin in its town with a ZIP from somewhere else: the ZIP was typed wrong", () => {
  // fbwm-5011: 240 Springfield street, Wilbraham 01050. 01050 is Huntington, 39 km away; Wilbraham is 01095
  const pin = { lat: 42.152, lon: -72.44193 };
  assert.equal(pinVerdict(pin, ZIP["01050"], TOWN[townKey("MA", "Wilbraham")]), "zip-wrong");
  assert.equal(pinVerdict(pin, ZIP["01095"], TOWN[townKey("MA", "Wilbraham")]), "ok");
});

test("good pins, missing ZIPs and unknown towns are left alone", () => {
  assert.equal(pinVerdict({ lat: 44.38664, lon: -68.2069 }, [44.3889, -68.2607], null), "ok");          // Bar Harbor
  assert.equal(pinVerdict({ lat: 46.37279, lon: -102.32261 }, null, null), "ok");                        // no ZIP given
  assert.equal(pinVerdict({ lat: 34.25998, lon: -83.76583 }, ZIP["39828"], null), "unsure");             // town not found
  assert.equal(pinVerdict({ lat: null, lon: null }, ZIP["39828"], TOWN["GA|cairo"]), "ok");
  assert.equal(pinVerdict({ lat: 10, lon: 10 }, ZIP["39828"], [50, 50]), "unsure");                      // nothing agrees
  assert.ok(Math.abs(PIN_LIMIT_KM - 15 * 1.609344) < 0.01);
});

test("big country ZIPs whose middle is far from town look like a wrong ZIP by distance alone", () => {
  // foodshare-466: 4268 Center St, Piru 93040. 93040 IS Piru's ZIP; its middle is 30 km off in the mountains.
  // pinVerdict can't tell, which is why tools/build-us.mjs asks for more proof before it takes a ZIP off:
  // another ZIP that belongs to the town near the pin, and no SNAP store with this ZIP near the pin.
  assert.equal(pinVerdict({ lat: 34.41358, lon: -118.78543 }, ZIP["93040"], TOWN["CA|piru"]), "zip-wrong");
  const us = readFileSync(new URL("../tools/build-us.mjs", import.meta.url), "utf8");
  assert.match(us, /zipsOfTown\.get\(pfold\(s\.c\)\)/);
  assert.match(us, /zll\[s\.z\]/);
});

test("town names are matched the way people write them", () => {
  assert.equal(townKey("MA", "Wilbraham CDP"), townKey("ma", "Wilbraham"));
  assert.equal(townKey("NY", "Freeport village"), "NY|freeport");
  assert.equal(townKey("MO", "St. Louis city"), townKey("MO", "Saint Louis"));
  assert.equal(townKey("TX", "Fort Worth city"), townKey("TX", "Ft Worth"));
  assert.notEqual(townKey("NY", "Cairo"), townKey("GA", "Cairo"));
});

test("with several towns of one name, the one by the pin is used, else the one by the ZIP", () => {
  const cairos = [[30.87923, -84.2055], [42.30518, -74.01183]];   // Cairo GA, Cairo NY
  assert.deepEqual(townFor(cairos, { lat: 30.88, lon: -84.21 }, ZIP["39828"]), cairos[0]);
  assert.deepEqual(townFor(cairos, { lat: 34.25998, lon: -83.76583 }, ZIP["39828"]), cairos[0]);
  assert.deepEqual(townFor(cairos, { lat: 42.3, lon: -74.0 }, ZIP["39828"]), cairos[1]);
  assert.equal(townFor([], { lat: 1, lon: 1 }, null), null);
  assert.equal(townFor(undefined, { lat: 1, lon: 1 }, null), null);
});

test("the Census geocoder's answer lines are read with the ZIP it matched", () => {
  assert.deepEqual(geocodeLine('"7","80 W Merrick Road, Freeport, NY, 11520","Match","Exact","80 W MERRICK RD, FREEPORT, NY, 11520","-73.588,40.6535","59735678","L"'),
    { i: 7, hit: true, lat: 40.6535, lon: -73.588, zip: "11520" });
  // "350 W. 1st St, Los Angeles 90004" (lafb-67622122, really in San Pedro) matches a downtown address in 90012:
  // the build only moves a pin when the matched ZIP is the row's own ZIP, so this answer is refused
  assert.equal(geocodeLine('"0","350 W. 1st St, Los Angeles, CA, 90004","Match","Non_Exact","350 W 1ST ST, LOS ANGELES, CA, 90012","-118.2466,34.0530","1","R"').zip, "90012");
  assert.deepEqual(geocodeLine('"3","Silver Hill Rd, Lakeland, GA, 31645","No_Match"'), { i: 3, hit: false });
  assert.deepEqual(geocodeLine('"4","1 Main St, X, GA, 30000","Tie"'), { i: 4, hit: false });
  assert.equal(geocodeLine("garbage"), null);
  const bp = readFileSync(new URL("../tools/build-pantries.mjs", import.meta.url), "utf8");
  assert.match(bp, /r\.geoZip === zip5\(r\.z\)/);
  assert.match(bp, /\[r\.lat, r\.lon\] = r\.pin0/, "a refused answer puts the food bank's own point back");
});

// ---------- duplicates ----------
const sc = (...rules) => ({ rules, once: [] });
const BAR_A = { id: "gsfb-28735", k: "pantry", n: "Bar Harbor Food Pantry", a: "34 Kennebec Place", c: "Bar Harbor", z: "04609", lat: 44.38664, lon: -68.2069, ph: "207-288-3375", w: "https://www.barharborfoodpantry.org/food", d: [{ src: "gsfb", when: "", sc: sc() }] };
const BAR_B = { id: "gsfb-31913", k: "pantry", n: "Bar Harbor Food Pantry", a: "34 Kennebec Place", c: "Bar Harbor", z: "04609", lat: 44.38667, lon: -68.20694, ph: "207-288-3375", w: "", d: [{ src: "gsfb", when: "", sc: sc() }] };
const OSM_N = { id: "osm-n7125046743", k: "pantry", n: "Community Food Closet of Douglas County", a: "1251 Waterloo Lane", c: "Gardnerville", z: "89410", lat: 38.9319, lon: -119.74732, ph: "", w: "", d: [{ src: "osm", when: "", sc: null }] };
const OSM_W = { id: "osm-w762549386", k: "pantry", n: "Community Food Closet of Douglas County", a: "1251 Waterloo Lane", c: "Gardnerville", z: "89410", lat: 38.93188, lon: -119.74733, ph: "", w: "", d: [{ src: "osm", when: "", sc: null }] };
const MONTE_A = { id: "lafb-64828999", k: "pantry", n: "City of El Monte", a: "3120 Tyler Ave", c: "El Monte", z: "91731", lat: 34.06496, lon: -118.03532, ph: "626-580-2200", w: "", d: [{ src: "lafb", when: "Monday-Thursday 8am - 5pm", sc: sc({ wd: 1, nth: null, t: [["08:00", "17:00"]] }) }] };
const MONTE_B = { id: "lafb-64829020", k: "pantry", n: "City of El Monte", a: "3125 Tyler Avenue", c: "El Monte", z: "91731", lat: 34.0651, lon: -118.03598, ph: "626-580-2200", w: "", d: [{ src: "lafb", when: "Monday- Friday 2pm - 8pm, Saturdays 12pm - 5pm", sc: sc({ wd: 1, nth: null, t: [["14:00", "20:00"]] }) }] };
const copy = x => JSON.parse(JSON.stringify(x));

test("the same place listed twice becomes one listing", () => {
  assert.equal(sameSpot(BAR_A, BAR_B), true);       // 5 m apart, same address
  assert.equal(sameSpot(OSM_N, OSM_W), true);       // an OpenStreetMap point and the building it stands in
  const { sites, merged } = mergeDuplicates([BAR_B, OSM_W, BAR_A, OSM_N].map(copy));
  assert.equal(sites.length, 2);
  assert.ok(sites.some(s => s.id === "gsfb-28735"), "the row with the website is the one kept");
  assert.ok(sites.some(s => s.id === "osm-n7125046743"), "a tie keeps the id that sorts first");
  assert.deepEqual(merged.sort(), [["gsfb-28735", "gsfb-31913"], ["osm-n7125046743", "osm-w762549386"]]);
});

test("two buildings on one street with two schedules stay two listings", () => {
  assert.ok(km(MONTE_A.lat, MONTE_A.lon, MONTE_B.lat, MONTE_B.lon) * 1000 < 150);
  assert.equal(sameSpot(MONTE_A, MONTE_B), false);  // 3120 and 3125 Tyler Ave
  const { sites, merged } = mergeDuplicates([MONTE_A, MONTE_B].map(copy));
  assert.equal(sites.length, 2);
  assert.equal(merged.length, 0);
});

test("not duplicates: another kind, another name, too far apart, or a name too short to trust", () => {
  assert.equal(sameSpot(BAR_A, { ...BAR_B, k: "meal" }), false);
  assert.equal(sameSpot(BAR_A, { ...BAR_B, n: "Bar Harbor Soup Kitchen" }), false);
  assert.equal(sameSpot(BAR_A, { ...BAR_B, lat: BAR_B.lat + 0.002 }), false);   // about 220 m
  assert.equal(sameSpot({ ...BAR_A, n: "The Inc" }, { ...BAR_B, n: "Inc." }), false);
  assert.equal(sameSpot(BAR_A, { ...BAR_B, a: "" }), true);                      // one row without an address still matches
});

test("merging keeps what each record knew and loses nothing", () => {
  const rich = { ...copy(BAR_A), ph: "", w: "", z: "" };
  const other = { ...copy(BAR_B), ph: "207-288-3375", w: "https://example.org", d: [{ src: "gsfb", when: "Tue 9-11", sc: sc({ wd: 2, nth: null, t: [["09:00", "11:00"]] }) }] };
  const { sites } = mergeDuplicates([rich, other]);
  assert.equal(sites.length, 1);
  const s = sites[0];
  assert.equal(s.id, "gsfb-31913", "the row with real opening times is kept");
  assert.equal(s.ph, "207-288-3375");
  assert.equal(s.d.length, 1, "an empty schedule from the same source adds nothing");
  const two = mergeDuplicates([copy(OSM_N), { ...copy(BAR_A), n: OSM_N.n, lat: OSM_N.lat, lon: OSM_N.lon, a: OSM_N.a }]).sites;
  assert.equal(two.length, 1);
  assert.equal(two[0].id, "gsfb-28735", "a food bank's own row beats an OpenStreetMap pin");
  assert.deepEqual(two[0].d.map(d => d.src), ["gsfb", "osm"]);
});

test("merging is steady: any order in, the same listings out; and the list's order is kept", () => {
  const all = [BAR_A, BAR_B, OSM_N, OSM_W, MONTE_A, MONTE_B];
  const a = mergeDuplicates(all.map(copy)).sites.map(s => s.id);
  const b = mergeDuplicates([...all].reverse().map(copy)).sites.map(s => s.id);
  assert.deepEqual([...a].sort(), [...b].sort());
  assert.deepEqual(a, ["gsfb-28735", "osm-n7125046743", "lafb-64828999", "lafb-64829020"]);
  assert.deepEqual(mergeDuplicates(mergeDuplicates(all.map(copy)).sites).merged, [], "a second pass finds nothing left");
});

test("names and street numbers are compared the way the listing checks do", () => {
  assert.equal(foldName("Grocery Outlet of North Highlands"), foldName("Grocery Outlet North Highlands"));
  assert.equal(foldName("The Grocery Outlet Of Bremerton"), foldName("Grocery Outlet Of Bremerton"));
  assert.equal(foldName("St. Luke’s Food Pantry"), foldName("St Lukes Food Pantry"));
  assert.equal(streetNo("3120 Tyler Ave"), "3120");
  assert.equal(streetNo("99-312 Moanalua Rd"), "99-312");
  assert.equal(streetNo("12B Main St"), "12b");
  assert.equal(streetNo("Corner of Franklin & Harlow Streets"), "");
  assert.equal(streetNo(""), "");
  const qa = readFileSync(new URL("../qa/scripts/data-checks.mjs", import.meta.url), "utf8");
  assert.ok(qa.includes(String(foldName).match(/replace\(\/\\b\(the\|inc\|llc\|church\|of\|and\)\\b\/g, ""\)/)[0]), "qa/scripts/data-checks.mjs folds names the same way");
});
