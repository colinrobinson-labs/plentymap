// Visitors' reports: what they can and can't do to a listing, and the report server's size limit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { decide, wantsOsm, PARTNER } from "../tools/lib-reports.mjs";
import worker from "../worker/src/index.js";

// kinds: {kind: [count, first day, last day, distinct days, with note]}
const K = (o) => Object.fromEntries(Object.entries(o).map(([k, [n, days = 1]]) => [k, [n, "2026-11-20", "2026-12-01", days, 0]]));
const pantry = { k: "pantry", src: ["lafb"] };
const osmPantry = { k: "pantry", src: ["osm"] };

test("reports alone never hide a listing, however many there are", () => {
  for (const n of [3, 5, 50, 500]) for (const days of [2, 5, 30]) {
    for (const s of [pantry, osmPantry, { k: "pantry", src: ["sdfb"] }, { k: "meal", src: ["fsd", "osm"] }]) {
      const r = decide(s, K({ closed: [n, days], nofood: [n, days], hours: [n, days] }));
      assert.notEqual(r.action, "hidden", `${n} reports on ${days} days`);
      assert.equal(r.hide, undefined);
    }
    const kid = decide({ k: "kid", src: ["kids"] }, K({ deal_ended: [n, days] }));
    assert.notEqual(kid.action, "hidden");
    assert.equal(kid.hide, undefined);
  }
});

test("three closed reports on two days: marked, and put to a person in the digest", () => {
  const r = decide(pantry, K({ closed: [3, 2] }));
  assert.equal(r.action, "marked");
  assert.equal(r.flag, "closed");
  assert.equal(r.ask, true);
  const p = decide({ k: "pantry", src: [...PARTNER][0] ? [[...PARTNER][0]] : [] }, K({ closed: [3, 2] }));
  assert.equal(p.action, "marked");
  assert.equal(p.ask, true);
  assert.match(p.why, /ask them/);
});

test("hiding needs a second signal that isn't a visitor: OpenStreetMap says the place is gone", () => {
  const r = decide(osmPantry, K({ closed: [1, 1] }), "OpenStreetMap: the place was deleted");
  assert.equal(r.action, "hidden");
  assert.equal(r.hide, "OpenStreetMap: the place was deleted");
  // and only OpenStreetMap's own listings with a closed report are looked up there
  assert.equal(wantsOsm("osm-n123", osmPantry, K({ closed: [1, 1] })), true);
  assert.equal(wantsOsm("osm-n123", osmPantry, K({ hours: [4, 2] })), false);
  assert.equal(wantsOsm("lafb-1", pantry, K({ closed: [9, 3] })), false);
  assert.equal(wantsOsm("osm-n123", null, K({ closed: [9, 3] })), false);
});

test("thresholds for marking", () => {
  assert.equal(decide(pantry, K({ closed: [1] })).action, "watching");
  assert.equal(decide(pantry, K({ closed: [2] })).flag, "closed");
  assert.equal(decide(pantry, K({ closed: [3, 1] })).ask, undefined);     // all on one day: marked, not yet a digest question
  assert.equal(decide(pantry, K({ nofood: [2] })).action, "watching");
  assert.equal(decide(pantry, K({ nofood: [3] })).flag, "closed");
  assert.equal(decide(pantry, K({ hours: [1] })).action, "watching");
  assert.equal(decide(pantry, K({ hours: [1], phone: [1] })).flag, "hours");
  assert.equal(decide(pantry, K({ address: [2] })).flag, "hours");
  assert.equal(decide(pantry, K({ other: [40] })).action, "watching");
});

test("kids-eat-free deals: marked, never hidden by reports", () => {
  const kid = { k: "kid", src: ["kids"] };
  assert.equal(decide(kid, K({ deal_ended: [1] })).action, "marked");
  const two = decide(kid, K({ deal_ended: [2] }));
  assert.equal(two.action, "marked");
  assert.equal(two.flag, "ended");
  assert.equal(two.ask, true);
  assert.equal(decide(kid, K({ hours: [1] })).action, "watching");
});

test("reports are settled when the listing is gone or its source changed it since", () => {
  assert.equal(decide(null, K({ closed: [5, 3] })).action, "resolved");
  assert.equal(decide({ ...pantry, chg: "2026-12-01" }, K({ closed: [5, 3] })).action, "resolved");
  assert.equal(decide({ ...pantry, chg: "2026-11-30" }, K({ closed: [5, 3] })).action, "marked");
});

// ---- the report server ----
function fakeDb() {
  const rows = [];
  return { rows, prepare(sql) { return { bind(...a) { return { all: async () => ({ results: [{ d: 0, l: 0 }] }), run: async () => { if (/^INSERT/.test(sql)) rows.push(a); } }; } }; } };
}
function post(body, headers = {}) {
  let read = false;
  const h = new Headers({ Origin: "https://plentymap.com", "Content-Type": "application/json", ...headers });
  const req = { method: "POST", url: "https://reports.example/r", headers: h, text: async () => { read = true; return body; } };
  return { req, wasRead: () => read };
}

test("the server turns away a body that says it is too big, without reading it", async () => {
  const db = fakeDb();
  const { req, wasRead } = post("x".repeat(50), { "Content-Length": "5000000" });
  const r = await worker.fetch(req, { DB: db });
  assert.equal(r.status, 413);
  assert.equal(wasRead(), false);
  assert.equal(db.rows.length, 0);
});

test("a body that is too big but doesn't say so is still refused after reading", async () => {
  const db = fakeDb();
  const { req } = post(JSON.stringify({ id: "lafb-1", k: "closed", note: "y".repeat(3000) }));
  assert.equal((await worker.fetch(req, { DB: db })).status, 413);
  assert.equal(db.rows.length, 0);
});

test("an ordinary report still goes through, with or without a Content-Length", async () => {
  const body = JSON.stringify({ id: "osm-n7125046743", k: "closed", lang: "en" });
  for (const h of [{}, { "Content-Length": String(body.length) }]) {
    const db = fakeDb();
    const { req } = post(body, h);
    assert.equal((await worker.fetch(req, { DB: db })).status, 204);
    assert.equal(db.rows.length, 1);
    assert.equal(db.rows[0][0], "osm-n7125046743");
  }
});

test("the server refuses listing ids with unsafe characters", async () => {
  const db = fakeDb();
  const { req } = post(JSON.stringify({ id: "gpfb-1fJPIU:Mott Food Pantry|", k: "closed" }));
  assert.equal((await worker.fetch(req, { DB: db })).status, 400);
  assert.equal(db.rows.length, 0);
});
