// Upcoming times (js/hours.js nextTimes): what "open now", "today" and the next dates come out as at the
// edges: the opening minute, the closing minute, "until food runs out", closures, extra days, other time
// zones and the days the clocks change. A wrong answer sends someone to a closed door.
// Run: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { nextTimes, todayISO, laParts } from "../js/hours.js";

// Wednesdays 10:00-12:00, San Diego time. 2026-12-09 is a Wednesday; Pacific Standard Time is UTC-8.
const WED = { rules: [{ wd: 3, nth: null, t: [["10:00", "12:00"]] }] };
const at = (day, hm, off = "-08:00") => new Date(`${day}T${hm}:00${off}`);
const first = (sc, now, tz) => nextTimes(sc, now, 1, 45, tz)[0];

test("before opening: today, not yet open", () => {
  const x = first(WED, at("2026-12-09", "09:59"));
  assert.deepEqual([x.date, x.today, x.now], ["2026-12-09", true, false]);
});
test("the opening minute counts as open", () => {
  assert.equal(first(WED, at("2026-12-09", "10:00")).now, true);
});
test("the last minute is open; the closing minute is over and next week shows", () => {
  assert.equal(first(WED, at("2026-12-09", "11:59")).now, true);
  const x = first(WED, at("2026-12-09", "12:00"));
  assert.deepEqual([x.date, x.today, x.now], ["2026-12-16", false, false]);
});
test("\"until food runs out\" shows for three hours after it starts, then moves on", () => {
  const open = { rules: [{ wd: 3, nth: null, t: [["10:00", null]] }] };
  assert.equal(first(open, at("2026-12-09", "12:59")).date, "2026-12-09");
  assert.equal(first(open, at("2026-12-09", "12:59")).now, true);
  assert.equal(first(open, at("2026-12-09", "13:01")).date, "2026-12-16");
});
test("two sessions in one day: the finished one drops, the later one stays", () => {
  const two = { rules: [{ wd: 3, nth: null, t: [["09:00", "10:00"], ["15:00", "16:00"]] }] };
  const list = nextTimes(two, at("2026-12-09", "12:00"), 2);
  assert.deepEqual(list.map(x => [x.date, x.t[0]]), [["2026-12-09", "15:00"], ["2026-12-16", "09:00"]]);
});
test("a closed date is skipped and an extra date is added", () => {
  const sc = { ...WED, skip: ["2026-12-09"], add: ["2026-12-11"] };
  assert.deepEqual(nextTimes(sc, at("2026-12-07", "08:00"), 3).map(x => x.date), ["2026-12-11", "2026-12-16", "2026-12-23"]);
});
test("a moved date replaces the nearest regular one", () => {
  const sc = { ...WED, moved: ["2026-12-22"] }; // instead of Wednesday the 23rd
  assert.deepEqual(nextTimes(sc, at("2026-12-07", "08:00"), 4).map(x => x.date), ["2026-12-09", "2026-12-16", "2026-12-22", "2026-12-30"]);
});
test("a one-time event shows once", () => {
  const sc = { rules: [], once: [{ date: "2026-12-19", t: [["11:00", "13:00"]] }] };
  assert.deepEqual(nextTimes(sc, at("2026-12-07", "08:00"), 5).map(x => x.date), ["2026-12-19"]);
  assert.deepEqual(nextTimes(sc, at("2026-12-19", "13:00"), 5), []);
});
test("months off (a school pantry in summer) show nothing in those months", () => {
  const sc = { ...WED, skipMonths: [12] };
  assert.equal(first(sc, at("2026-12-07", "08:00")).date, "2027-01-06");
});
test("\"2nd Wednesday\" and \"last Wednesday\" land on the right dates", () => {
  const second = { rules: [{ wd: 3, nth: [2], t: [["10:00", "12:00"]] }] };
  const last = { rules: [{ wd: 3, nth: [-1], t: [["10:00", "12:00"]] }] };
  assert.deepEqual(nextTimes(second, at("2026-12-01", "08:00"), 2, 60).map(x => x.date), ["2026-12-09", "2027-01-13"]);
  assert.deepEqual(nextTimes(last, at("2026-12-01", "08:00"), 2, 60).map(x => x.date), ["2026-12-30", "2027-01-27"]);
});
test("an exception (\"except the 1st Wednesday\") removes only that week", () => {
  const sc = { ...WED, except: [{ wd: 3, nth: [1] }] };
  assert.deepEqual(nextTimes(sc, at("2026-11-30", "08:00"), 2).map(x => x.date), ["2026-12-09", "2026-12-16"]);
});
test("a place in another time zone is judged by its own clock", () => {
  // 10:30 in New York is 07:30 in San Diego: open there, not yet open here
  const now = at("2026-12-09", "10:30", "-05:00");
  assert.equal(first(WED, now, "America/New_York").now, true);
  assert.equal(first(WED, now).now, false);
  // late evening in Honolulu is already tomorrow on the mainland
  const hon = at("2026-12-08", "23:30", "-10:00");
  assert.equal(todayISO(hon, "Pacific/Honolulu"), "2026-12-08");
  assert.equal(todayISO(hon, "America/New_York"), "2026-12-09");
});
test("an unknown time zone falls back instead of failing", () => {
  assert.doesNotThrow(() => nextTimes(WED, at("2026-12-09", "10:30"), 1, 45, "Mars/Olympus"));
  assert.doesNotThrow(() => laParts(new Date(), "Mars/Olympus"));
});
test("the days the clocks change keep the right day and time", () => {
  // Sunday 2027-03-14: clocks jump from 2:00 to 3:00 in San Diego. Sundays 9:00-11:00.
  const sun = { rules: [{ wd: 0, nth: null, t: [["09:00", "11:00"]] }] };
  const spring = first(sun, new Date("2027-03-14T16:30:00Z")); // 9:30 PDT
  assert.deepEqual([spring.date, spring.now], ["2027-03-14", true]);
  // Sunday 2027-11-07: clocks fall back. 17:30 UTC is 9:30 PST.
  const fall = first(sun, new Date("2027-11-07T17:30:00Z"));
  assert.deepEqual([fall.date, fall.now], ["2027-11-07", true]);
  // the night before the change, the list still starts on that Sunday
  assert.equal(first(sun, new Date("2027-03-14T07:30:00Z")).date, "2027-03-14");
});
test("nothing scheduled gives nothing", () => {
  assert.deepEqual(nextTimes(null), []);
  assert.deepEqual(nextTimes({ rules: [] }, at("2026-12-09", "10:00")), []);
});
