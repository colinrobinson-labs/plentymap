// The rules that turn visitors' anonymous problem reports into an action on a listing.
// Kept apart from tools/check-reports.mjs so they can be tested (tests/tools-reports.test.mjs).
//
// Anyone can send a report, and nothing identifies who sent it (by design: no accounts, no IP addresses).
// So reports on their own are never enough to take a listing off the site: three made-up "closed" reports
// would hide a working pantry. Reports alone can only MARK a listing ("people reported this; call before
// you go") and put it in the weekly digest for a person to look at. HIDING needs a second signal that
// doesn't come from visitors:
//   - OpenStreetMap says the place was deleted or marked closed (for listings that come from OpenStreetMap)
//   - the source stops listing it (then the nightly/weekly data build drops it by itself)
//   - the weekly kids-eat-free source check (tools/check-kids.mjs) says the deal ended

export const PARTNER = new Set(["sdfb", "fsd"]);   // food banks we can ask directly

/* s: our listing ({k, src: [..], chg}) or null when we no longer list it.
   kinds: {kind: [count, first day, last day, distinct days, with note]} from the report server.
   osm: null, or the reason OpenStreetMap gives for the place being gone.
   Returns {action: "hidden"|"marked"|"watching"|"resolved", why, hide?, flag?, ask?}. */
export function decide(s, kinds, osm = null) {
  const get = k => kinds[k] || [0, "", "", 0, 0];
  const last = Object.values(kinds).map(v => v[2]).sort().pop();
  if (!s) return { action: "resolved", why: "no longer listed" };
  if (s.chg && s.chg >= last) return { action: "resolved", why: "the source changed this listing after the reports" };
  if (s.k === "kid") {
    const [n] = get("deal_ended");
    if (n >= 2) return { action: "marked", flag: "ended", ask: true, why: `${n} reports say the deal ended; the weekly source check has not confirmed it, so it stays listed with a "check first" note` };
    if (n === 1 || get("hours")[0] >= 2) return { action: "marked", flag: "ended", why: "a report says the deal may have changed" };
    return { action: "watching", why: "not enough reports yet" };
  }
  if (osm) return { action: "hidden", hide: osm, why: osm };
  const [cn, , , cd] = get("closed");
  if (cn >= 3 && cd >= 2) {
    const partner = (s.src || []).some(x => PARTNER.has(x));
    return { action: "marked", flag: "closed", ask: true,
      why: partner ? `${cn} closed reports on ${cd} days; the food bank's own list still has it, so ask them`
        : `${cn} closed reports on ${cd} days; its source still lists it, so it stays up with a "call first" note until someone confirms` };
  }
  if (cn >= 2 || get("nofood")[0] >= 3) return { action: "marked", flag: "closed", why: "several reports of closed or no food" };
  if (get("hours")[0] + get("address")[0] + get("phone")[0] >= 2) return { action: "marked", flag: "hours", why: "several reports of wrong times, address or phone" };
  return { action: "watching", why: "not enough reports yet" };
}

/* Should OpenStreetMap be asked about this listing? Only for its own listings with at least one "closed" report. */
export const wantsOsm = (id, s, kinds) => !!s && s.k !== "kid" && id.startsWith("osm-") && (kinds.closed?.[0] || 0) >= 1;
