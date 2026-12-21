// The weekly person-like review's walk-through, run against a local build (the cloud box can't reach plentymap.com):
//   bash qa/build-site.sh /tmp/site && node qa/serve.mjs /tmp/site 4173 &
//   node qa/scripts/weekly-review.mjs <out-dir> en:en-US fa-AF:fa-AF pt:pt-BR uk:uk-UA
// For each language, at 390px light and 1440px dark: first run, bad ZIP, San Diego ZIP, Find food, Free food, a place,
// Budget, swap a meal, Benefits with an income, Settings, the language picker; then an out-of-state ZIP.
// Writes a screenshot per step and prints failures, script errors, the default Budget first-trip cost (must be <= $71),
// and the dates shown on Budget and Find food (must be in the chosen language, Gregorian).
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const BASE = process.env.QA_BASE || "http://localhost:4173/";
const [out = "/tmp/qa-review", ...pairs] = process.argv.slice(2);
const LANGS = (pairs.length ? pairs : ["en:en-US", "ar:ar"]).map(p => p.split(":"));
mkdirSync(out, { recursive: true });
const b = await chromium.launch();
const log = (...a) => console.log(...a);
async function setup(page, zip) {
  await page.goto(BASE); await page.waitForSelector("#welcome:not([hidden]) .langmain", { timeout: 15000 });
  await page.locator(".langmain").click(); await page.waitForSelector("#setup-h");
  await page.fill("#s-q", zip); await page.locator("#s-form [type=submit]").click();
}
for (const [code, locale] of LANGS) for (const c of [{ w: 390, h: 844, theme: "light", touch: true }, { w: 1440, h: 900, theme: "dark", touch: false }]) {
  const tag = `${code}-${c.w}-${c.theme}`;
  const ctx = await b.newContext({ viewport: { width: c.w, height: c.h }, colorScheme: c.theme, locale, hasTouch: c.touch, serviceWorkers: "block" });
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", e => errs.push("js: " + e.message));
  const step = async (n, fn) => { try { await fn(); await page.waitForTimeout(400); await page.screenshot({ path: `${out}/${tag}-${n}.jpg`, type: "jpeg", quality: 60 }); } catch (e) { log(`${tag} ${n} FAIL ${String(e.message).split("\n")[0]}`); } };
  await step("01-welcome", () => page.goto(BASE).then(() => page.waitForSelector("#welcome:not([hidden]) .langmain", { timeout: 15000 })));
  await step("02-setup", async () => { await page.locator(".langmain").click(); await page.waitForSelector("#setup-h"); });
  await step("03-badzip", async () => { await page.fill("#s-q", "00000"); await page.locator("#s-form [type=submit]").click(); });
  await step("04-home", async () => { await page.fill("#s-q", "92113"); await page.locator("#s-form [type=submit]").click(); await page.waitForSelector("#app:not([hidden]) #main h1", { timeout: 15000 }); });
  await step("05-find", async () => { await page.goto(BASE + "#/find"); await page.waitForSelector("#flist > li", { timeout: 15000 }); });
  await step("06-free", async () => { await page.goto(BASE + "#/find/in/free"); await page.waitForSelector("#flist > li", { timeout: 15000 });
    const when = (await page.locator("#flist > li").first().innerText()).split("\n").find(s => /\d/.test(s) && /·/.test(s)); log(`${tag} next opening: ${when}`); });
  await step("07-place", async () => { await page.locator("#flist > li a, #flist > li button").first().click(); await page.waitForTimeout(800); });
  await step("08-budget", async () => { await page.goto(BASE + "#/budget"); await page.waitForSelector("[data-swap]", { timeout: 10000 });
    const money = await page.evaluate(() => [...document.querySelectorAll("#main *")].filter(e => !e.children.length && /^\s*(\$\s?[\d.,]+|[\d.,]+\s?\$)\s*$/.test(e.textContent)).map(e => e.textContent.trim()));
    const first = parseFloat((money[0] || "").replace(/[^\d.,]/g, "").replace(",", "."));
    log(`${tag} budget first trip ${money[0]}${first > 71 ? "  OVER $71" : ""}`); });
  await step("09-swap", async () => { await page.locator("[data-swap]").first().click(); await page.waitForSelector("#swap-h"); });
  await step("10-benefits", async () => { await page.goto(BASE + "#/help"); await page.waitForSelector("#inc"); await page.fill("#inc", "1800"); await page.locator("#qs [type=submit]").first().click(); });
  await step("11-settings", async () => { await page.goto(BASE + "#/settings"); await page.waitForSelector("#main h1"); });
  await step("12-langpick", async () => { await page.locator("#langbtn").click(); await page.waitForSelector("#w-pick"); });
  for (const e of errs.slice(0, 5)) log(`${tag} ${e}`);
  await ctx.close();
}
{ const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: "en-US", hasTouch: true, serviceWorkers: "block" }); const page = await ctx.newPage();
  await setup(page, "78240"); await page.waitForTimeout(2000);
  await page.goto(BASE + "#/find"); await page.waitForTimeout(3000); await page.screenshot({ path: `${out}/us-find.jpg`, type: "jpeg", quality: 60 });
  log(`out-of-state (78240) listings shown: ${await page.locator("#flist > li").count()}`);
  await page.goto(BASE + "#/help"); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/us-help.jpg`, type: "jpeg", quality: 60, fullPage: true });
  await ctx.close(); }
await b.close();
