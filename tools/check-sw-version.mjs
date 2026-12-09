// Stops a publish that would leave installed apps on old code.
// The service worker (sw.js) keeps the app's own files (index.html, css/, js/, fonts/, icons/, vendor/ and
// the manifest) under a name built from its version `V`, and serves them from that copy first. If any of
// those files change while `V` stays the same, phones that already have the app never fetch the new ones.
// This compares the commit about to be published with what is live on the gh-pages branch and fails when
// app files differ but `V` does not, or when `V` is older than the live one (a stale branch rolling the site back).
// Usage: node tools/check-sw-version.mjs [liveRef]     (liveRef defaults to origin's gh-pages, fetched here)
// Can't reach gh-pages (first publish, no network)? It warns and passes: it must never block for that.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const SHELL_PATHS = ["index.html", "sw.js", "manifest.webmanifest", "favicon.ico", "css", "js", "fonts", "icons", "vendor"];
export const versionOf = src => (String(src || "").match(/^const V = "([^"]+)"/m) || [])[1] || null;

/* liveFiles / newFiles: Map(path -> content hash). Returns {ok, changed: [paths], message}. */
export function verdict(liveFiles, newFiles, liveV, newV) {
  const changed = [];
  for (const [p, h] of newFiles) if (liveFiles.get(p) !== h) changed.push(p);
  for (const p of liveFiles.keys()) if (!newFiles.has(p)) changed.push(p);
  changed.sort();
  if (!newV) return { ok: false, changed, message: 'sw.js has no `const V = "..."` line, so the app version can\'t be read.' };
  // an older build pushed over a newer one (a working branch that fell behind main) would roll the live site back
  const num = v => { const m = String(v || "").match(/(\d+)$/); return m ? +m[1] : null; };
  if (changed.length && liveV && num(liveV) != null && num(newV) != null && liveV.replace(/\d+$/, "") === newV.replace(/\d+$/, "") && num(newV) < num(liveV))
    return { ok: false, changed, message: `sw.js says ${newV}, which is older than the live site (${liveV}). Publishing this would roll the site back. Bring this branch up to date with main first.` };
  if (!changed.length) return { ok: true, changed, message: `No app files changed since the live site (${liveV || "no version"}).` };
  if (!liveV || liveV !== newV) return { ok: true, changed, message: `${changed.length} app file(s) changed and the version moved from ${liveV || "none"} to ${newV}.` };
  const only = changed.filter(p => p !== "sw.js");
  const list = (only.length ? only : changed).slice(0, 8).join(", ") + (changed.length > 8 ? ", ..." : "");
  return { ok: false, changed, message: `App files changed (${list}) but sw.js still says ${newV}, the version that is already live. Installed apps would keep the old files. Raise the number at the end of V in sw.js (check main first and take the next free one).` };
}

const git = (...a) => execFileSync("git", a, { encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "pipe"] });
function tree(ref) {
  const m = new Map();
  for (const l of git("ls-tree", "-r", ref, "--", ...SHELL_PATHS).split("\n")) {
    const x = l.match(/^\d+ blob ([0-9a-f]+)\t(.+)$/);
    if (x) m.set(x[2], x[1]);
  }
  return m;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  let live = process.argv[2];
  try {
    if (!live) { git("fetch", "-q", "--depth", "1", "origin", "gh-pages"); live = "FETCH_HEAD"; }
    git("rev-parse", "--verify", "-q", live + "^{commit}");
  } catch {
    console.log("::warning::check-sw-version: the live site (gh-pages) can't be read here, so the app version was not checked.");
    process.exit(0);
  }
  let liveFiles, liveV;
  try { liveFiles = tree(live); liveV = versionOf(git("show", `${live}:sw.js`)); }
  catch { console.log("::warning::check-sw-version: the live site has no sw.js yet; nothing to compare."); process.exit(0); }
  const r = verdict(liveFiles, tree("HEAD"), liveV, versionOf(git("show", "HEAD:sw.js")));
  if (r.ok) { console.log("[check-sw-version] " + r.message); process.exit(0); }
  console.log("::error::" + r.message);
  process.exit(1);
}
