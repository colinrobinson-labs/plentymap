// Money typed on the Budget tab (weekly budget, a price you correct). Phones set to a comma-decimal
// region show only a comma on the number pad, so "1,29" must mean $1.29, not $129.
// Run: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseMoney } from "../js/benefits.js";

test("a decimal comma is read as cents", () => {
  assert.equal(parseMoney("1,29"), 1.29);
  assert.equal(parseMoney("80,50"), 80.5);
  assert.equal(parseMoney("1.234,56"), 1234.56);
  assert.equal(parseMoney("0,99"), 0.99);
});
test("ordinary U.S. typing still works", () => {
  assert.equal(parseMoney("1.29"), 1.29);
  assert.equal(parseMoney("$120"), 120);
  assert.equal(parseMoney("1,250"), 1250);
  assert.equal(parseMoney("80"), 80);
  assert.equal(parseMoney(""), 0);
});
test("the Budget tab reads its money boxes with parseMoney", () => {
  const src = readFileSync(new URL("../js/budget.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /parseFloat\([^)]*replace\(\/\[\^0-9\.\]\/g/, "the old digits-and-dots reader turned 1,29 into 129");
  assert.equal((src.match(/parseMoney\((inp|el)\.value\)/g) || []).length, 2);
});
