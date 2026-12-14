// Dates and day names in every language (#204): always the Gregorian calendar, never placeholder
// months ("M01"), English or French names, or the Solar Hijri calendar.
// Run: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "./helpers/browser-stub.mjs";

const { S, LANGS, dateFmt, dayName, cap } = await import("../js/core.js");
const jan14 = new Date(Date.UTC(2027, 0, 14, 20));            // a Thursday
const opts = [{ weekday: "short", month: "short", day: "numeric" }, { weekday: "long" }, { month: "long", day: "numeric" },
  { month: "short", day: "numeric", year: "numeric" }, { month: "long", year: "numeric" }];
const EN = /\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\b|\bM\d\d\b/;

for (const { code } of LANGS) test(`dates in ${code}`, () => {
  S.lang = code;
  for (const o of opts) {
    const s = dateFmt(jan14, o);
    if (code !== "en" && code !== "so") assert.doesNotMatch(s, EN, `${code} ${JSON.stringify(o)}: ${s}`);
    assert.doesNotMatch(s, /M\d\d|[۰-۹٠-٩]|جدی|Dey|janv\.|janvier|jeu\./, `${code} ${JSON.stringify(o)}: ${s}`);
    if (o.day) assert.match(s, /14/, `${code}: ${s}`);
    if (o.year) assert.match(s, /2027/, `${code}: ${s}`);
  }
  const days = [0, 1, 2, 3, 4, 5, 6].map(d => dayName(d));
  assert.equal(new Set(days).size, 7, `${code}: ${days}`);
  assert.equal(cap(dayName(1))[0], cap(dayName(1))[0].toLocaleUpperCase(code));
});

test("own names where browsers have none", () => {
  const f = o => dateFmt(jan14, o);
  S.lang = "so"; assert.equal(f({ weekday: "long" }), "Khamiis"); assert.match(f({ month: "long", day: "numeric" }), /14 Jannaayo/);
  S.lang = "ht"; assert.equal(f({ weekday: "long" }), "jedi"); assert.equal(f({ weekday: "short", month: "short", day: "numeric" }), "jed 14 jan");
  S.lang = "ps"; assert.match(f({ weekday: "short", month: "short", day: "numeric" }), /پينځنۍ.*14.*جنوري|جنوري.*14/);
  S.lang = "fa-AF"; assert.match(f({ month: "long", day: "numeric" }), /جنوری/);
  S.lang = "ru"; assert.equal(cap(dayName(1)), "Понедельник");
});
