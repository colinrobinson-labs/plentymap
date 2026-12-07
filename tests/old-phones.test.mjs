// Things that stop the app from loading at all on older iPhones (iOS 15 to 16.3 can't be updated past
// what their Safari understands). A file that fails to parse takes down every screen that imports it.
// Run: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const dir = new URL("../js/", import.meta.url);
const sources = [...readdirSync(dir).filter(f => f.endsWith(".js")).map(f => ["js/" + f, readFileSync(new URL(f, dir), "utf8")]),
  ["sw.js", readFileSync(new URL("../sw.js", import.meta.url), "utf8")]];

test("no lookbehind in a regex literal (Safari before 16.4 rejects the whole file)", () => {
  for (const [name, src] of sources) {
    src.split("\n").forEach((line, i) => {
      if (!/\(\?<[=!]/.test(line)) return;
      assert.match(line, /new RegExp\(/, `${name}:${i + 1} has a lookbehind outside new RegExp("...")`);
    });
  }
});
test("AbortSignal.timeout is always optional (missing before Safari 16)", () => {
  for (const [name, src] of sources) assert.doesNotMatch(src, /AbortSignal\.timeout\(/, `${name}: use AbortSignal.timeout?.(ms)`);
});
test("requestSubmit always has a fallback (missing before Safari 16)", () => {
  for (const [name, src] of sources) for (const m of src.matchAll(/(\w+)\.requestSubmit\(\)/g)) {
    assert.ok(src.includes(`${m[1]}.requestSubmit ? ${m[1]}.requestSubmit()`), `${name}: ${m[0]} needs a fallback`);
  }
});
