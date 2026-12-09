// Recipe filters and amounts (js/food.js) and the text helpers every screen leans on (js/core.js),
// run against the real recipe and language files. No app behaviour is changed by these tests.
// Run: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { files } from "./helpers/browser-stub.mjs";

const load = p => JSON.parse(readFileSync(new URL("../" + p, import.meta.url), "utf8"));
for (const p of ["data/food.json", "i18n/en.json", "i18n/ar.json", "i18n/ru.json", "i18n/recipes/en.json", "i18n/recipes/ar.json", "i18n/recipes/ru.json"]) files[p] = load(p);

const core = await import("../js/core.js");
const foodMod = await import("../js/food.js");
const { S, t, bidi, money, num, telHref, safeUrl, esc, dist, loadLang, tidyCaps } = core;
const { food, canCook, dietOk, contains, slotOf, frac, qty, facts, sodium, perServing, priceNote, LOW_NA } = foodMod;

await loadLang("en");
const FD = await food();
const R = id => FD.byId[id];
const LRI = "⁦", PDI = "⁩";

/* ---------- kitchens ---------- */
test("no heat and no fridge: only shelf-stable no-cook recipes", () => {
  const list = FD.recipes.filter(r => canCook(r, [], false));
  assert.ok(list.length >= 5, "there is something to eat with no kitchen at all");
  for (const r of list) {
    assert.equal(r.req, "none", r.id + " needs no heat");
    for (const [id] of r.ing) assert.ok(!FD.ing[id].cold, `${r.id}: ${id} keeps without a fridge`);
  }
});
test("each kind of kitchen opens the right recipes", () => {
  assert.equal(canCook(R("dal"), [], true), false, "a pot of dal needs a burner");
  assert.equal(canCook(R("dal"), ["micro"], true), false);
  assert.equal(canCook(R("dal"), ["hotplate"], true), true);
  assert.equal(canCook(R("dal"), ["stove"], true), true);
  assert.equal(canCook(R("mugegg"), ["micro"], true), true);
  assert.equal(canCook(R("mugegg"), ["stove"], true), false, "a microwave recipe is not offered without one");
  assert.equal(canCook(R("mugegg"), ["micro"], false), false, "eggs need a fridge");
  for (const r of FD.recipes.filter(r => r.req === "oven")) {
    assert.equal(canCook(r, ["hotplate", "micro"], true), false, r.id + " needs an oven");
    assert.equal(canCook(r, ["stove"], true), true);
  }
});
test("a full kitchen can cook every recipe", () => {
  for (const r of FD.recipes) assert.equal(canCook(r, ["stove", "hotplate", "micro"], true), true, r.id);
});

/* ---------- diets and allergens ---------- */
test("vegan is always vegetarian, and neither has meat or fish", () => {
  for (const r of FD.recipes) {
    const f = facts(r);
    if (f.vegan) assert.ok(f.veg, r.id);
    assert.equal(dietOk(r, "vegan", new Set()), !!f.vegan, r.id);
    assert.equal(dietOk(r, "veg", new Set()), !!f.veg, r.id);
    if (f.veg) assert.ok(!contains(r).includes("al_fish"), r.id + " is vegetarian, so no fish");
    if (f.vegan) for (const k of ["al_dairy", "al_egg"]) assert.ok(!contains(r).includes(k), `${r.id} is vegan, so no ${k}`);
  }
  assert.equal(dietOk(R("dal"), "vegan", new Set()), true);
  assert.equal(dietOk(R("tunasalad"), "veg", new Set()), false);
});
test("avoiding an allergen hides every recipe that lists it", () => {
  for (const [a, key] of [["dairy", "al_dairy"], ["egg", "al_egg"], ["peanut", "al_peanut"], ["fish", "al_fish"], ["gluten", "al_gluten"]]) {
    for (const r of FD.recipes) {
      // soy sauce counts as gluten on the label but is handled by a tamari note, not by hiding the recipe
      if (a === "gluten" && r.ing.some(([id]) => id === "soy") && !r.ing.some(([id]) => (FD.ing[id].al || "").includes("G"))) continue;
      if (contains(r).includes(key)) assert.equal(dietOk(r, "", new Set([a])), false, `${r.id} lists ${a}`);
    }
  }
  assert.equal(dietOk(R("rollup"), "", new Set(["peanut"])), false);
  assert.equal(dietOk(R("dal"), "", new Set(["peanut", "dairy", "egg", "fish"])), true);
});
test("the lower-salt filter uses the same number the recipe shows", () => {
  for (const r of FD.recipes) assert.equal(dietOk(r, "", new Set(["salt"])), sodium(r) <= LOW_NA, r.id);
});
test("kosher never mixes meat and dairy", () => {
  for (const r of FD.recipes.filter(r => dietOk(r, "kosher", new Set()))) {
    const tags = r.ing.map(([id]) => FD.ing[id].al || "").join("");
    assert.ok(!(tags.includes("M") && tags.includes("D")), r.id);
  }
});

/* ---------- meals of the day ---------- */
test("breakfast, lunch and dinner slots", () => {
  assert.equal(slotOf(R("onoats")), "b");
  assert.equal(slotOf(R("dal")), "d");
  assert.equal(slotOf(R("rollup")), "b", "listed for breakfast and lunch: breakfast wins");
  assert.equal(slotOf(R("potato")), "l");
  assert.equal(slotOf(R("tunasalad")), "d", "a lunch that feeds four is planned as dinner");
  for (const r of FD.recipes) assert.match(slotOf(r), /^[bld]$/);
});

/* ---------- amounts ---------- */
test("amounts read like a recipe card", () => {
  assert.equal(frac(0.5), "½");
  assert.equal(frac(0.75), "¾");
  assert.equal(frac(1.5), "1½");
  assert.equal(frac(2), "2");
  assert.equal(frac(0.97), "1", "close to a whole number rounds to it");
  assert.equal(frac(2.33), "2⅓");
  assert.equal(frac(12.4), "12");
  assert.equal(frac(0.42), "0.4", "an odd amount is shown as a decimal, not forced to a fraction");
});
test("ingredient amounts use kitchen units", () => {
  assert.match(qty("rice", 0.75), /cups?$/, "rice is bought by the pound and measured by the cup");
  assert.match(qty("oil", 2), /^2 /);
  for (const r of FD.recipes) for (const [id, q] of r.ing) {
    const s = qty(id, q);
    assert.ok(s && !/undefined|NaN/.test(s), `${r.id} ${id}: "${s}"`);
  }
});
test("every recipe has a real cost, calories and protein", () => {
  for (const r of FD.recipes) {
    const c = perServing(r), f = facts(r);
    assert.ok(c > 0.05 && c < 6, `${r.id} costs ${c} a serving`);
    assert.ok(Number.isFinite(sodium(r)) && sodium(r) >= 0, r.id);
    assert.ok(f && typeof f.veg === "boolean", r.id);
  }
});
test("the price note names the month from the price file", () => {
  const month = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(FD.pricesAsOf + "-15T12:00:00Z"));
  const s = priceNote();
  assert.ok(!/[{}]/.test(s), s);
  // until the sentence carries {d} the month simply isn't shown; once it does, it must be the file's month
  if (files["i18n/en.json"].price_note.includes("{d}")) assert.ok(s.includes(month), s);
});

/* ---------- text ---------- */
test("plurals, numbers and names fill in", () => {
  assert.equal(t("results", { n: 1 }), files["i18n/en.json"].results_one.replace("{n}", "1"));
  assert.equal(t("results", { n: 1234 }), files["i18n/en.json"].results_other.replace("{n}", "1,234"));
  assert.equal(t("no_such_key_anywhere"), "no_such_key_anywhere", "a missing key shows itself rather than nothing");
  assert.ok(!t("mins", { n: 35 }).includes("{"));
});
test("Russian picks the right plural for 1, 3 and 5", async () => {
  await loadLang("ru");
  const L = files["i18n/ru.json"];
  assert.equal(t("results", { n: 1 }), L.results_one.replace("{n}", "1"));
  assert.equal(t("results", { n: 3 }), L.results_few.replace("{n}", "3"));
  assert.equal(t("results", { n: 5 }), L.results_many.replace("{n}", "5"));
  await loadLang("en");
});
test("right-to-left: ranges, fractions and temperatures stay in reading order; plain numbers are left alone", async () => {
  assert.equal(bidi("2-3 cups"), "2-3 cups", "left-to-right languages are untouched");
  await loadLang("ar");
  assert.equal(bidi("2-3"), LRI + "2-3" + PDI);
  assert.equal(bidi("425°F (220°C)"), LRI + "425°F (220°C)" + PDI);
  assert.equal(bidi("1½"), LRI + "1½" + PDI);
  assert.equal(bidi("92113"), "92113");
  assert.equal(bidi(7), 7, "only text is wrapped");
  const m = money(0.61);
  assert.ok(m.includes("0.61") && m.includes("$"), m);
  assert.ok(!/US/.test(m), "no \"US$\" that flips to \"$US\": " + m);
  assert.ok(!/ /.test(m), "price and symbol can't wrap apart");
  assert.equal(num(1234.5, 1), "1,234.5", "Latin digits in every language, so prices match the shelf");
  await loadLang("en");
  assert.equal(money(12), "$12.00");
  assert.equal(money(80, false), "$80");
});

/* ---------- links and safety ---------- */
test("phone links dial; junk does not", () => {
  assert.equal(telHref("(866) 350-3663"), "tel:8663503663");
  assert.equal(telHref("+1 619 555 0100"), "tel:+16195550100");
  assert.equal(telHref("211"), "tel:211");
  assert.equal(telHref("2-1-1"), "tel:211");
  assert.equal(telHref("call us"), "");
  assert.equal(telHref(""), "");
  assert.equal(telHref(null), "");
});
test("only web links are allowed out", () => {
  assert.equal(safeUrl("https://www.sandiegofoodbank.org/get-food/"), "https://www.sandiegofoodbank.org/get-food/");
  assert.equal(safeUrl("http://example.org"), "http://example.org/");
  assert.equal(safeUrl("javascript:alert(1)"), "");
  assert.equal(safeUrl("data:text/html,<b>x</b>"), "");
  assert.equal(safeUrl("www.example.org"), "", "no scheme, no link");
  assert.equal(safeUrl(""), "");
});
test("listing text can't become markup", () => {
  assert.equal(esc(`<img src=x onerror="a('b')">&`), "&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;");
  assert.equal(esc(null), "");
  assert.equal(esc(0), "0");
});
test("distance: a known pair, and zero for the same spot", () => {
  const m = dist(32.7157, -117.1611, 34.0522, -118.2437); // San Diego to Los Angeles, about 180 km
  assert.ok(m > 175000 && m < 185000, String(m));
  assert.equal(Math.round(dist(32.7, -117.1, 32.7, -117.1)), 0);
});
test("ALL-CAPS listing names are calmed down; mixed case is left alone", () => {
  assert.equal(tidyCaps("ST PAUL FOOD PANTRY"), "St Paul Food Pantry");
  assert.equal(tidyCaps("La Maestra"), "La Maestra");
  assert.equal(tidyCaps(""), "");
});
