/* Settings, Privacy and About. */
import { S, save, store, t, esc, $, ico, toast, LANG, VERSION, dateFmt, locLabel, safeUrl } from "./core.js";
import { foot, showWelcome, applyTheme, locForm, bindLoc, legalUrl } from "./app.js";
import { region, setLoc } from "./region.js";
import { CONFIG } from "./config.js";
import { AS_OF } from "./benefits.js";

function settings(main) {
  main.innerHTML = `<div class="setwrap">
    <h1 class="disp">${esc(t("settings"))}</h1>
    <div class="card pad stack gap-t">
      <div class="row between"><span><b>${esc(t("language"))}</b><br><span class="mute small" lang="${S.lang}">${esc(LANG[S.lang].name)}</span></span>
        <button class="btn sm" type="button" id="chlang">${ico("globe", "i sm")} ${esc(t("change"))}</button></div>
      <hr class="hr">
      <div><b>${esc(t("your_area"))}</b><p class="mute small">${esc(S.loc ? locLabel() : t("no_area"))}</p></div>
      ${locForm("st", "")}
      <p class="small mute" id="st-msg" role="status"></p>
      ${S.loc ? `<button class="link" type="button" id="clrloc">${esc(t("forget_area"))}</button>` : ""}
      <hr class="hr">
      <label class="switch"><span><b>${esc(t("senior_q"))}</b><br><span class="mute small">${esc(t("senior_hint"))}</span></span><input type="checkbox" role="switch" id="senior" ${S.senior ? "checked" : ""}></label>
      <hr class="hr">
      <div class="stack-s"><span id="l-th"><b>${esc(t("theme"))}</b></span>
        <div class="seg n3" role="group" aria-labelledby="l-th">${["auto", "light", "dark"].map(x => `<button type="button" data-th="${x}" aria-pressed="${S.theme === x}">${esc(t("theme_" + x))}</button>`).join("")}</div></div>
    </div>
    <div class="card pad stack gap-t">
      <h2>${esc(t("your_data"))}</h2>
      <p class="mute">${esc(t("your_data_p"))}</p>
      <button class="btn" type="button" id="wipe">${ico("trash", "i sm")} ${esc(t("erase_all"))}</button>
    </div></div>
    ${foot()}`;
  $("#chlang").onclick = () => showWelcome(true);
  bindLoc("st", () => { toast(t("area_saved")); settings(main); });
  $("#clrloc")?.addEventListener("click", () => { setLoc(null); store.del("loc"); toast(t("area_forgot")); settings(main); });
  $("#senior").onchange = e => { S.senior = e.target.checked; save("senior"); };
  main.querySelectorAll("[data-th]").forEach(b => b.onclick = () => {
    S.theme = b.dataset.th; save("theme"); applyTheme();
    main.querySelectorAll("[data-th]").forEach(x => x.setAttribute("aria-pressed", x === b));
  });
  $("#wipe").onclick = async () => {
    const btn = $("#wipe");
    if (btn.dataset.sure !== "1") { btn.dataset.sure = "1"; btn.innerHTML = `${ico("trash", "i sm")} ${esc(t("erase_sure"))}`; btn.classList.add("pri"); return; }
    store.clear();
    try { await Promise.all((await caches.keys()).map(n => caches.delete(n))); } catch { /* no cache storage: nothing to clear */ }
    location.hash = ""; location.reload();
  };
}

function privacy(main) {
  const li = k => `<li>${esc(t(k))}</li>`;
  main.innerHTML = `<div class="prose">
    <h1 class="disp">${esc(t("privacy"))}</h1>
    <p class="lead">${esc(t("pv_lead"))}</p>
    <h2>${esc(t("pv_h1"))}</h2>
    <ul>${["pv_1", "pv_2", "pv_3", "pv_4", "pv_11"].map(li).join("")}</ul>
    <h2>${esc(t("pv_h2"))}</h2>
    <ul>${["pv_5", "pv_6", "pv_7"].map(li).join("")}</ul>
    <h2>${esc(t("pv_h3"))}</h2>
    <ul>${["pv_8", "pv_9"].map(li).join("")}</ul>
    <h2>${esc(t("pv_h4"))}</h2>
    <p>${esc(t("pv_10"))} <a href="mailto:${CONFIG.contact}">${CONFIG.contact}</a></p>
    <p><a class="btn sm ghost" href="${legalUrl("privacy")}" target="_blank" rel="noopener">${esc(t("pv_full"))}</a></p>
    <p class="small mute">${esc(t("legal_en"))} ${esc(t("pv_updated", { d: dateFmt(new Date("2026-11-19T12:00:00"), { year: "numeric", month: "long", day: "numeric" }) }))}</p>
  </div>${foot()}`;
}

/* The food banks whose own lists feed this person's area, biggest first (San Diego Food Bank and Feeding San
   Diego at home; the local food bank elsewhere; none where we only have OpenStreetMap and USDA places) */
const NOT_BANKS = ["snap", "osm", "zcta", "sfsp"];
export function foodBanks(R, max = 4) {
  const n = new Map();
  for (const s of R?.sites || []) for (const d of s.d || []) if (d.src && !NOT_BANKS.includes(d.src)) n.set(d.src, (n.get(d.src) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([id]) => R.sources?.[id]).filter(b => b?.name && safeUrl(b.url)).slice(0, max).map(b => ({ name: b.name, url: safeUrl(b.url) }));
}

async function about(main, alive) {
  const R = await region();
  if (alive && !alive()) return;
  // the area's files didn't load (offline, first visit): the page still opens, without the date
  const when = R.built ? new Date(R.built) : null;
  const built = when && !isNaN(when) ? dateFmt(when, { year: "numeric", month: "long", day: "numeric" }) : "…";
  const banks = foodBanks(R).map(b => `<a href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">${esc(b.name)}</a>`).join(" · ");
  main.innerHTML = `<div class="prose">
    <h1 class="disp">${esc(t("about"))}</h1>
    <p class="lead">${esc(t("ab_lead"))}</p>
    <h2>${esc(t("ab_h1"))}</h2>
    <ul>
      <li>${banks ? esc(t("ab_sites", { d: built })) + " " + banks : esc(t("ab_sites", { d: built }).replace(/\s*[:：]\s*$/, /^zh/.test(S.lang) ? "。" : "."))}</li>
      <li>${esc(t("ab_stores"))} <a href="https://www.fns.usda.gov/snap/retailer-locator" target="_blank" rel="noopener noreferrer">USDA SNAP Retailer Locator</a></li>
      <li>${esc(t("ab_osm"))} <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>, Protomaps.</li>
      <li>${esc(t("ab_prices"))}</li>
      <li>${esc(t("ab_benefits", { d: AS_OF }))}</li>
      <li>${esc(t("ab_recipes"))}</li>
    </ul>
    <h2>${esc(t("ab_h2"))}</h2>
    <p>${esc(t("ab_wrong"))} <a href="mailto:${CONFIG.contact}">${CONFIG.contact}</a></p>
    <h2>${esc(t("ab_h3"))}</h2>
    <p>${esc(t("ab_translate"))}</p>
    <p class="small mute">Plenty Map ${esc(VERSION)} · MapLibre GL, PMTiles, Protomaps basemaps (BSD-3-Clause). Fonts: Caprasimo, Figtree, Noto Sans (SIL Open Font License).</p>
  </div>${foot()}`;
}

export async function render(main, { view, alive }) {
  if (view === "settings") return settings(main);
  if (view === "privacy") return privacy(main);
  return about(main, alive);
}
