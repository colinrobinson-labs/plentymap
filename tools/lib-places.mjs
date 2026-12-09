// Rules the data builders share for listing ids, misplaced map pins and duplicate listings.
// Pure functions, tested in tests/tools-places.test.mjs with real records.

export const km = (a, b, c, d) => { const R = 6371, x = (c - a) * Math.PI / 180, y = (d - b) * Math.PI / 180; const h = Math.sin(x / 2) ** 2 + Math.cos(a * Math.PI / 180) * Math.cos(c * Math.PI / 180) * Math.sin(y / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };

// ---------- ids ----------
// A listing id goes into web addresses, page element ids and the report server (worker/src/index.js ID_RE),
// so it may only hold letters, digits and _ . : -
export const ID_RE = /^[a-z0-9][a-z0-9_.:-]{1,79}$/i;
const SAFE_PART = /^[a-z0-9][a-z0-9_.:-]*$/i;
export function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
const slug = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 28).replace(/-+$/, "");

/* The id for one row of a food bank's list.
   rid: the row's own id in that list (a number, or text). r: {n, a, c, z, lat, lon}.
   Ids that were already safe come out exactly as before, because visitors' reports are filed under them:
     a number or short safe text -> "<src>-<rid>";  long text -> "<src>-<hash of rid>".
   Short text with spaces, quotes, commas or "|" (Google My Maps rows named "abc123:Mott Food Pantry|")
   becomes "<src>-<name-as-a-slug>-<hash of rid>".
   shared: true when another row in the same list has the same rid (four "Salvation Army" rows with no
   address); then the place's name, address and map point are hashed in, so each such row gets its own id.
   taken: a Set of ids already used; a last-resort counter keeps ids unique. */
export function listingId(srcId, rid, r = {}, { shared = false, taken = null } = {}) {
  const t = rid == null ? "" : String(rid);
  let part, made = false;
  if (t && t.length <= 24 && SAFE_PART.test(t)) part = t;
  else if (t.length > 24) part = hash(t);
  else { part = [slug(r.n) || "place", hash(t + "|" + (r.n || ""))].join("-"); made = true; }
  // ids that were already safe never change shape: a repeat of one of those gets the counter below instead
  if (made && (shared || !t)) part += "-" + hash([r.n, r.a, r.c, r.z, r.lat, r.lon].join("|"));
  let id = `${srcId}-${part}`;
  if (id.length > 80) id = `${srcId}-${hash(part)}`;
  if (taken) { let n = 2, base = id; while (taken.has(id)) id = `${base}-${n++}`; }
  return id;
}

// ---------- pins ----------
export const PIN_LIMIT_KM = 24.14;   // 15 miles: the same line js/home.js draws before it trusts a pin

/* Is a listing's map point believable? Compares it with the middle of its own ZIP code and of the town in
   its address (Census points). Returns:
     "ok"        the pin is within 15 miles of its ZIP's middle, or there is no ZIP to compare with
     "zip-wrong" the pin is in the town the address names, and the ZIP is somewhere else: the ZIP was typed
                 wrong in the source ("Wilbraham, 01050": 01050 is Huntington, 39 km away). Keep the pin.
     "pin-wrong" the ZIP is in the town the address names, and the pin is somewhere else: the source's map
                 point is wrong. Place it again from the street address.
     "unsure"    far from the ZIP's middle but nothing says which is wrong (big rural ZIPs, unknown town).
                 Leave it alone. */
export function pinVerdict(pin, zipPt, townPt, limit = PIN_LIMIT_KM) {
  if (!zipPt || pin?.lat == null || pin?.lon == null) return "ok";
  if (km(pin.lat, pin.lon, zipPt[0], zipPt[1]) <= limit) return "ok";
  if (!townPt) return "unsure";
  const pinNearTown = km(pin.lat, pin.lon, townPt[0], townPt[1]) <= limit;
  const zipNearTown = km(zipPt[0], zipPt[1], townPt[0], townPt[1]) <= limit;
  if (pinNearTown && !zipNearTown) return "zip-wrong";
  if (zipNearTown && !pinNearTown) return "pin-wrong";
  return "unsure";
}

/* Census place names as people write them ("Wilbraham CDP" -> "wilbraham"), for looking a town up by name. */
export const townKey = (st, name) => String(st || "").toUpperCase() + "|" + String(name || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/\s+\(balance\)$/, "")
  .replace(/\s+(city and borough|consolidated government|metropolitan government|metro government|unified government|urban county|city|town|village|cdp|borough|municipality|comunidad|zona urbana|plantation|corporation)$/i, "")
  .replace(/\bsainte\b/g, "ste").replace(/\bsaint\b/g, "st").replace(/\bmount\b/g, "mt").replace(/\bfort\b/g, "ft")
  .replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/* One line of the Census batch geocoder's answer:
     "7","80 W Merrick Rd, Freeport, NY, 11520","Match","Exact","80 W MERRICK RD, FREEPORT, NY, 11520","-73.58,40.65","59","L"
   -> {i: 7, hit: true, lat, lon, zip: "11520"}; "No_Match" and "Tie" lines give {i, hit: false}. */
export function geocodeLine(line) {
  const m = String(line).match(/^"?(\d+)"?,.*?,"?(Match|No_Match|Tie)"?(?:,"?(Exact|Non_Exact)"?,"([^"]*)","([-\d.]+),([-\d.]+)")?/);
  if (!m) return null;
  if (m[2] !== "Match" || m[5] == null) return { i: +m[1], hit: false };
  return { i: +m[1], hit: true, lat: +m[6], lon: +m[5], zip: (m[4].match(/(\d{5})\s*$/) || ["", ""])[1] };
}

/* Picks the town point to judge a pin with, when several towns share the name and the state isn't known:
   the one near the pin if there is one, otherwise the one nearest the ZIP's middle. */
export function townFor(cands, pin, zipPt, limit = PIN_LIMIT_KM) {
  if (!cands || !cands.length) return null;
  const by = (la, lo) => cands.map(p => [km(la, lo, p[0], p[1]), p]).sort((a, b) => a[0] - b[0])[0];
  const nearPin = by(pin.lat, pin.lon);
  if (nearPin[0] <= limit || !zipPt) return nearPin[1];
  return by(zipPt[0], zipPt[1])[1];
}

// ---------- duplicates ----------
// the same folding the listing checks use (qa/scripts/data-checks.mjs): keep the two in step
export const foldName = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\b(the|inc|llc|church|of|and)\b/g, "").replace(/[^a-z0-9]+/g, "");
/* The house number an address starts with ("3120 Tyler Ave" -> "3120", "99-312 Moanalua Rd" -> "99-312"). */
export const streetNo = a => (String(a || "").trim().match(/^(\d+(?:-\d+)?[a-z]?)(?=\s|,|$)/i) || ["", ""])[1].toLowerCase();

/* Two records for one place: same kind, same name, within 150 m, and their street numbers don't disagree.
   ("City of El Monte" at 3120 and at 3125 Tyler Ave are two buildings with two schedules: not a duplicate.) */
export function sameSpot(a, b, metres = 150) {
  if (a.k !== b.k) return false;
  const na = foldName(a.n);
  if (na.length <= 3 || na !== foldName(b.n)) return false;
  if (km(a.lat, a.lon, b.lat, b.lon) * 1000 >= metres) return false;
  const x = streetNo(a.a), y = streetNo(b.a);
  return !(x && y && x !== y);
}
const hasTimes = d => !!(d.sc && ((d.sc.rules || []).length || (d.sc.once || []).length));
/* Which record to keep: the one that tells people more (real opening times, then a phone, then a website);
   a food bank's own row beats an OpenStreetMap pin; a tie goes to the id that sorts first, so the choice is
   the same every week. */
export const richness = s => (s.d || []).filter(hasTimes).length * 100 + (s.d || []).filter(d => d.when).length * 10
  + ((s.d || []).some(d => d.src && d.src !== "osm") ? 5 : 0) + (s.ph ? 2 : 0) + (s.w ? 1 : 0);

/* Folds duplicates into one record each. Returns {sites, merged: [[keptId, droppedId], ...]}.
   The kept record gains the other's schedule when it says something new (a different source, or different
   times), and its phone and website when it had none. Nothing else is changed. */
export function mergeDuplicates(list) {
  const cellOf = (la, lo) => [Math.round(la * 100), Math.round(lo * 100)];
  const grid = new Map(), out = [], merged = [];
  const order = [...list].sort((a, b) => richness(b) - richness(a) || String(a.id).localeCompare(String(b.id)));
  const gone = new Set();
  for (const s of order) {
    const [y, x] = cellOf(s.lat, s.lon);
    let keep = null;
    for (let dy = -1; dy <= 1 && !keep; dy++) for (let dx = -1; dx <= 1 && !keep; dx++) keep = (grid.get(`${y + dy}_${x + dx}`) || []).find(o => sameSpot(o, s)) || null;
    if (!keep) { const k = `${y}_${x}`; (grid.get(k) || grid.set(k, []).get(k)).push(s); continue; }
    for (const d of s.d || []) {
      const sameSrc = (keep.d || []).some(o => o.src === d.src);
      const sameWhen = (keep.d || []).some(o => o.when === d.when);
      if (!sameSrc || (d.when && !sameWhen)) (keep.d ||= []).push(d);
    }
    if (!keep.ph && s.ph) keep.ph = s.ph;
    if (!keep.w && s.w) keep.w = s.w;
    if (!keep.z && s.z) keep.z = s.z;
    gone.add(s); merged.push([keep.id, s.id]);
  }
  for (const s of list) if (!gone.has(s)) out.push(s);   // the list's own order is kept
  return { sites: out, merged };
}
