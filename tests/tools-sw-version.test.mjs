// The publish guard: app files can't change while the service worker's version stays the same.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { verdict, versionOf, SHELL_PATHS } from "../tools/check-sw-version.mjs";

const live = new Map([["index.html", "a1"], ["sw.js", "s1"], ["js/app.js", "j1"], ["css/app.css", "c1"]]);
const withChange = (extra) => new Map([...live, ...extra]);

test("reads the version out of the real sw.js", () => {
  const v = versionOf(readFileSync(new URL("../sw.js", import.meta.url), "utf8"));
  assert.match(v, /^pm-\d+\.\d+\.\d+-\d+$/);
  assert.equal(versionOf('const V = "pm-1.0.0-31";\nconst X = 1;'), "pm-1.0.0-31");
  assert.equal(versionOf("// nothing here"), null);
});

test("nothing changed: passes with the same version", () => {
  const r = verdict(live, new Map(live), "pm-1.0.0-31", "pm-1.0.0-31");
  assert.equal(r.ok, true);
  assert.deepEqual(r.changed, []);
});

test("a changed app file with the same version fails, and says which file", () => {
  const r = verdict(live, withChange([["js/app.js", "j2"]]), "pm-1.0.0-31", "pm-1.0.0-31");
  assert.equal(r.ok, false);
  assert.deepEqual(r.changed, ["js/app.js"]);
  assert.match(r.message, /js\/app\.js/);
  assert.match(r.message, /pm-1\.0\.0-31/);
});

test("a new or a deleted app file with the same version fails too", () => {
  assert.equal(verdict(live, withChange([["js/new.js", "n1"]]), "pm-1.0.0-31", "pm-1.0.0-31").ok, false);
  const fewer = new Map(live); fewer.delete("css/app.css");
  const r = verdict(live, fewer, "pm-1.0.0-31", "pm-1.0.0-31");
  assert.equal(r.ok, false);
  assert.deepEqual(r.changed, ["css/app.css"]);
});

test("changed files with a raised version pass", () => {
  const r = verdict(live, withChange([["js/app.js", "j2"], ["sw.js", "s2"]]), "pm-1.0.0-31", "pm-1.0.0-32");
  assert.equal(r.ok, true);
  assert.equal(r.changed.length, 2);
});

test("a version older than the live one fails (a stale branch would roll the site back)", () => {
  const r = verdict(live, withChange([["js/app.js", "j0"], ["sw.js", "s0"]]), "pm-1.0.0-31", "pm-1.0.0-30");
  assert.equal(r.ok, false);
  assert.match(r.message, /older/);
});

test("no version line in sw.js fails; no live version yet passes", () => {
  assert.equal(verdict(live, new Map(live), "pm-1.0.0-31", null).ok, false);
  assert.equal(verdict(new Map(), new Map(live), null, "pm-1.0.0-1").ok, true);
});

test("the guard watches every kind of file the service worker keeps", () => {
  const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  for (const p of ["index.html", "sw.js", "css", "js"]) assert.ok(SHELL_PATHS.includes(p), p);
  // every top-level folder named in sw.js's file list is covered
  for (const m of sw.matchAll(/"\.?\/?(css|js|fonts|icons|vendor)\//g)) assert.ok(SHELL_PATHS.includes(m[1]), m[1]);
});
