/* Plenty Map service worker: the app works with no signal.
   - App shell, English text and San Diego data are stored on install.
   - The person's own language, the map code and any map area they've looked at are stored as they use them.
   - Everything comes from our own site, plus the street map from our own tiles host. */
const V = "pm-1.0.0-32";
const SHELL = `${V}-shell`, DATA = `${V}-data`, MAP = "pm-map-1", TILES = "pm-tiles-1";
const PRECACHE = [
  "./", "index.html", "manifest.webmanifest", "favicon.ico",
  "css/app.css",
  "js/app.js", "js/core.js", "js/config.js", "js/region.js", "js/hours.js", "js/find.js", "js/food.js", "js/cook.js",
  "js/budget.js", "js/help.js", "js/benefits.js", "js/pages.js", "js/map.js", "js/icons.js", "js/glyphs.js", "js/home.js",
  "js/kids.js", "js/report.js",
  "fonts/figtree-latin.woff2", "fonts/caprasimo-latin.woff2",
  "icons/favicon.svg", "icons/icon-192.png", "icons/apple-touch-icon.png",
  "i18n/en.json", "i18n/recipes/en.json",
  "data/food.json", "data/regions/index.json", "data/regions/san-diego.json", "data/kids.json",
];
const MAX_TILES = 2500;

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    await c.addAll(PRECACHE.map(u => new Request(u, { cache: "reload" })));
    // the person's language, if the page told us before install finished, is picked up on first use
    self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    // Keep what the person already has for offline use (their language, their area's listings) across a new
    // version. Files stored on install are left out: the fresh copies in the new shell cache win.
    const fresh = new Set(PRECACHE.map(u => new URL(u, self.location.href).href));
    const data = await caches.open(DATA);
    for (const k of keys) {
      if (!k.startsWith("pm-") || !k.endsWith("-data") || k === DATA) continue;
      try {
        const old = await caches.open(k);
        for (const req of await old.keys()) {
          if (fresh.has(req.url.split("?")[0]) || (await data.match(req))) continue;
          const res = await old.match(req);
          if (res) await data.put(req, res);
        }
      } catch { /* storage full: the files load again when online */ }
    }
    for (const k of keys) if (k.startsWith("pm-") && ![SHELL, DATA, MAP, TILES].includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

const sameOrigin = u => u.origin === self.location.origin;
const TILES_HOST = "https://tiles.plentymap.com";

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const p = url.pathname;
  if (p.endsWith(".pmtiles") && (sameOrigin(url) || url.origin === TILES_HOST)) return e.respondWith(tile(req, url));
  if (!sameOrigin(url)) return;
  if (req.mode === "navigate") return e.respondWith(isApp(p) ? appShell(e) : networkFirst(req, SHELL));
  if (/\/vendor\/|\/data\/tiles\/fonts\//.test(p)) return e.respondWith(cacheFirst(req, MAP));
  if (/\/data\//.test(p)) return e.respondWith(freshFirst(e, req, DATA));
  if (/\/i18n\//.test(p)) return e.respondWith(staleWhileRevalidate(req, DATA));
  e.respondWith(cacheFirst(req, SHELL));
});

async function cacheFirst(req, name) {
  const hit = await caches.match(req, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type === "basic") (await caches.open(name)).put(req, res.clone());
  return res;
}
/* The app's own page (the folder the worker lives in, or its index.html). Terms, Privacy and the other
   static pages are separate documents and must never be stored in its place. */
const ROOT = new URL("./", self.location.href).pathname;
const isApp = p => p === ROOT || p === ROOT + "index.html";
/* The app page opens from the stored copy at once (its scripts and styles are stored with it), so a weak
   signal can't hold up the launch; a fresh copy is fetched behind it for next time. */
async function appShell(e) {
  const cache = await caches.open(SHELL);
  const hit = (await cache.match("index.html")) || (await cache.match("./"));
  const net = fetch(e.request).then(async res => { if (res.ok && res.type === "basic") await cache.put("index.html", res.clone()); return res; });
  if (!hit) return net.catch(() => Response.error());
  e.waitUntil(net.catch(() => {}));
  return hit;
}
/* Other pages on the site: the live page when online, the copy from the last visit when not. */
async function networkFirst(req, name) {
  try {
    const res = await fetch(req);
    if (res.ok && res.type === "basic") (await caches.open(name)).put(req, res.clone());
    return res;
  } catch {
    return (await caches.match(req, { ignoreSearch: true })) || Response.error();
  }
}
async function staleWhileRevalidate(req, name) {
  const cache = await caches.open(name);
  // the shell cache holds the install-time copies; prefer the freshest we have
  const hit = (await cache.match(req, { ignoreSearch: true })) || (await caches.match(req, { ignoreSearch: true }));
  const net = fetch(req, { cache: "no-cache" }).then(res => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
  return hit || (await net) || new Response("{}", { status: 503, headers: { "Content-Type": "application/json" } });
}

/* Listings and prices: today's file when the network answers within a few seconds, otherwise the saved copy
   (the fresh one is still stored when it lands, for next time). Without this, someone who opens the app once
   a week would always be shown last week's listings. */
const FRESH_WAIT = 3000;
async function freshFirst(e, req, name) {
  const cache = await caches.open(name);
  const hit = (await cache.match(req, { ignoreSearch: true })) || (await caches.match(req, { ignoreSearch: true }));
  const net = fetch(req, { cache: "no-cache" }).then(async res => { if (res.ok) await cache.put(req, res.clone()); return res; });
  if (!hit) return net.catch(() => new Response("{}", { status: 503, headers: { "Content-Type": "application/json" } }));
  let timer;
  const late = new Promise(done => { timer = setTimeout(() => done(null), FRESH_WAIT); });
  const res = await Promise.race([net.then(r => (r.ok ? r : null), () => null), late]);
  clearTimeout(timer);
  if (res) return res;
  e.waitUntil(net.catch(() => {})); // let the slow download finish and be stored
  return hit;
}

/* Map tiles come as byte ranges of one big file. The Cache API can't store 206 responses, so each
   range is stored as a 200 under its own key and turned back into a 206 when read. */
async function tile(req, url) {
  const range = req.headers.get("range");
  if (!range) return fetch(req);
  const key = new Request(url.origin + url.pathname + "?r=" + encodeURIComponent(range));
  const cache = await caches.open(TILES);
  const hit = await cache.match(key);
  if (hit) return as206(hit, range);
  let res;
  try { res = await fetch(req); } catch { return new Response(null, { status: 504 }); }
  if (res.status === 206) {
    const body = await res.arrayBuffer();
    const headers = new Headers({ "Content-Type": "application/octet-stream", "x-pm-range": res.headers.get("content-range") || "" });
    cache.put(key, new Response(body, { status: 200, headers })).then(() => trim(cache));
    return new Response(body, { status: 206, headers: res.headers });
  }
  return res;
}
function as206(res, range) {
  const h = new Headers(res.headers);
  const cr = h.get("x-pm-range");
  if (cr) h.set("Content-Range", cr);
  return res.arrayBuffer().then(b => { h.set("Content-Length", String(b.byteLength)); return new Response(b, { status: 206, headers: h }); });
}
let trimming = false;
async function trim(cache) {
  if (trimming) return; trimming = true;
  try {
    const keys = await cache.keys();
    if (keys.length > MAX_TILES) for (const k of keys.slice(0, keys.length - MAX_TILES)) await cache.delete(k);
  } finally { trimming = false; }
}

/* The tiles file is renamed each time it is rebuilt. The map tells us the current name, and pieces
   of any older file are dropped so they can never mix with the new one. */
self.addEventListener("message", e => {
  if (e.data?.type !== "tiles-file" || typeof e.data.url !== "string") return;
  let cur; try { cur = new URL(e.data.url); } catch { return; }
  e.waitUntil(caches.open(TILES).then(async c => {
    for (const k of await c.keys()) { const u = new URL(k.url); if (u.origin !== cur.origin || u.pathname !== cur.pathname) await c.delete(k); }
  }));
});
