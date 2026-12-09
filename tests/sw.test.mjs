// The service worker (sw.js), run for real against an in-memory Cache API and a pretend network.
// Run: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ORIGIN = "https://plentymap.com";
const CODE = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
const VERSION = CODE.match(/const V = "([^"]+)"/)[1];
const abs = u => new URL(typeof u === "string" ? u : u.url, ORIGIN + "/").href;
const noSearch = u => { const x = new URL(u); x.search = ""; return x.href; };

function world() {
  const stores = new Map();
  const net = { online: true, pages: {}, hits: [], slow: null, delay: 0, files: {} };
  // same-site answers have type "basic" in a browser; node's Response says "default"
  const basic = res => Object.defineProperty(res, "type", { value: "basic" });
  const page = name => basic(new Response(`<title>${name}</title>`, { headers: { "Content-Type": "text/html" } }));
  const fetchFn = async r => {
    const u = abs(r), p = new URL(u).pathname;
    net.hits.push(p);
    if (!net.online) throw new TypeError("offline");
    if (net.slow?.test(p)) await new Promise(r => setTimeout(r, net.delay));
    if (p in net.pages) return page(net.pages[p]);
    if (p === "/" || p === "/index.html") return page("app");
    if (/^\/(terms|privacy)\/$/.test(p)) return page(p.slice(1, -1));
    return basic(new Response(JSON.stringify(net.files[p] || { file: p })));
  };
  class Cache {
    constructor(m) { this.m = m; }
    async match(r, o) {
      const k = abs(r);
      if (this.m.has(k)) return this.m.get(k).clone();
      if (o?.ignoreSearch) for (const [kk, v] of this.m) if (noSearch(kk) === noSearch(k)) return v.clone();
    }
    async put(r, res) { this.m.set(abs(r), res); }
    async addAll(rs) { for (const r of rs) this.m.set(abs(r), await fetchFn(r)); }
    async keys() { return [...this.m.keys()].map(url => ({ url })); }
    async delete(r) { return this.m.delete(abs(r)); }
  }
  const caches = {
    async open(n) { if (!stores.has(n)) stores.set(n, new Map()); return new Cache(stores.get(n)); },
    async keys() { return [...stores.keys()]; },
    async delete(n) { return stores.delete(n); },
    async match(r, o) { for (const m of stores.values()) { const h = await new Cache(m).match(r, o); if (h) return h; } },
  };
  const start = async code => {
    const on = {};
    const self = { addEventListener: (t, f) => (on[t] = f), skipWaiting() {}, clients: { claim: async () => {} }, location: new URL(ORIGIN + "/sw.js") };
    class Req { constructor(u, o) { this.url = abs(u); Object.assign(this, o); } }
    vm.runInNewContext(code, { self, caches, fetch: fetchFn, Request: Req, Response, Headers, URL, encodeURIComponent, console, setTimeout, clearTimeout, Promise });
    const fire = async (type, ev = {}) => {
      let answer; const waits = [];
      await on[type]({ ...ev, waitUntil: p => waits.push(p), respondWith: p => (answer = p) });
      const res = await answer; await Promise.all(waits);
      return res;
    };
    await fire("install"); await fire("activate");
    const ask = (path, mode) => fire("fetch", { request: { method: "GET", mode, url: ORIGIN + path, headers: new Headers() } });
    return { open: path => ask(path, "navigate"), get: path => ask(path, "cors") };
  };
  return { stores, net, start };
}
const title = async res => ((await res.text()).match(/<title>(.*?)<\/title>/) || [])[1];

test("opening Terms or Privacy never replaces the offline copy of the app", async () => {
  const w = world(), sw = await w.start(CODE);
  assert.equal(await title(await sw.open("/")), "app");
  assert.equal(await title(await sw.open("/terms/")), "terms");
  assert.equal(await title(await sw.open("/privacy/")), "privacy");
  w.net.online = false;
  assert.equal(await title(await sw.open("/")), "app", "offline, the app still opens as the app");
  assert.equal(await title(await sw.open("/index.html")), "app");
  assert.equal(await title(await sw.open("/terms/")), "terms", "a page read before is still there offline");
});

test("the app opens from the stored copy without waiting, and refreshes it behind", async () => {
  const w = world(), sw = await w.start(CODE);
  w.net.pages["/"] = "app v2";
  assert.equal(await title(await sw.open("/")), "app", "the stored copy answers first");
  assert.equal(await title(await sw.open("/")), "app v2", "the fresh copy is used the next time");
  assert.equal(await title(await sw.open("/?source=pwa")), "app v2", "a start address with a query is still the app");
});

test("a new version keeps the person's language and area files for offline use", async () => {
  const w = world();
  let sw = await w.start(CODE);
  await sw.get("/i18n/es.json"); await sw.get("/data/us/index.json"); await sw.get("/data/us/cells/77_-155.json");
  await new Promise(r => setTimeout(r, 20)); // background saves
  const next = VERSION.replace(/\d+$/, n => +n + 1);
  sw = await w.start(CODE.replace(VERSION, next));
  assert.deepEqual([...w.stores.keys()].filter(k => k.includes(VERSION)), [], "old caches are removed");
  w.net.online = false;
  for (const f of ["/i18n/es.json", "/data/us/index.json", "/data/us/cells/77_-155.json"]) {
    const res = await sw.get(f);
    assert.equal(res.status, 200, f + " is still stored");
    assert.deepEqual(await res.json(), { file: f });
  }
  assert.equal((await sw.get("/i18n/en.json")).status, 200, "files stored on install come from the new version");
  assert.equal((await sw.get("/i18n/ko.json")).status, 503, "a file never loaded is still missing offline");
});

test("listings come fresh when the network answers in time, and from the saved copy when it is slow", async () => {
  const w = world();
  // the 3 second wait, shortened so the test is quick
  const sw = await w.start(CODE.replace("const FRESH_WAIT = 3000", "const FRESH_WAIT = 40"));
  const f = "/data/us/cells/65_-235.json";
  w.net.files[f] = { day: "monday" };
  assert.deepEqual(await (await sw.get(f)).json(), { day: "monday" }, "first visit: straight from the network");
  w.net.files[f] = { day: "tuesday" };
  assert.deepEqual(await (await sw.get(f)).json(), { day: "tuesday" }, "a later visit gets today's file, not the saved one");
  // a weak signal: the saved copy answers after the short wait, and the slow download is still kept for next time
  w.net.files[f] = { day: "wednesday" }; w.net.slow = /\/data\//; w.net.delay = 150;
  const t0 = Date.now();
  assert.deepEqual(await (await sw.get(f)).json(), { day: "tuesday" }, "the saved copy answers when the network is slow");
  w.net.slow = null; w.net.online = false;
  assert.deepEqual(await (await sw.get(f)).json(), { day: "wednesday" }, "offline: the newest file that arrived is the one stored");
  assert.ok(Date.now() - t0 < 2000);
});

test("on a weak signal the saved listings show after the wait instead of hanging", async () => {
  const w = world();
  const sw = await w.start(CODE.replace("const FRESH_WAIT = 3000", "const FRESH_WAIT = 30"));
  const f = "/data/regions/san-diego.json"; // stored on install
  let answered = null;
  w.net.files[f] = { day: "new" }; w.net.slow = /\/data\//; w.net.delay = 400;
  const started = Date.now();
  const asking = sw.get(f).then(async r => { answered = Date.now() - started; return r.json(); });
  const body = await asking;
  assert.deepEqual(body, { file: f }, "the copy saved earlier answers");
  // (the harness resolves once the background download is stored too, so only the content is asserted here)
  assert.ok(answered >= 30);
});

test("language files still answer from the saved copy at once", async () => {
  const w = world(), sw = await w.start(CODE);
  await sw.get("/i18n/es.json");
  w.net.files["/i18n/es.json"] = { v: 2 };
  assert.deepEqual(await (await sw.get("/i18n/es.json")).json(), { file: "/i18n/es.json" }, "saved copy first");
  await new Promise(r => setTimeout(r, 20));
  assert.deepEqual(await (await sw.get("/i18n/es.json")).json(), { v: 2 }, "the refreshed copy next time");
});
