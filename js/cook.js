/* Cook: recipes that fit your kitchen, budget, comfort level and home cooking. */
import { S, save, t, esc, $, $$, ico, dish, mark, money, num, rt, recipeInLang, activeCuisine, langDefaultCuisine, shareThing, shareBase, toast, announce } from "./core.js";
import { food, canCook, dietOk, contains, dietNotes, sodium, AVOIDS, facts, perServing, missing, qty, name, rank, CUISINES, price, cuisineMatch, priceNote } from "./food.js";
import { foot, setInert, movedInApp } from "./app.js";

let FD;
const BUDGETS = [0, 1, 1.5, 2.5];
const KIT = ["stove", "hotplate", "micro"];
const PANTRY = ["rice", "pasta", "dbeans", "cbeans", "lentils", "oats", "ctom", "tuna", "pb", "eggs", "potato", "ftort", "onion", "cheddar", "milk", "bread", "ramen", "chleg", "tofu", "cabbage", "banana", "flour"];

function visible() {
  return FD.recipes.filter(r => canCook(r) && dietOk(r) && r.lvl <= S.comfort && (!S.maxCost || perServing(r) <= S.maxCost));
}

function card(r) {
  const tx = rt(r.id), f = facts(r), miss = S.have.size ? missing(r) : -1;
  const saved = S.saved.has(r.id);
  return `<li><button class="rcard" type="button" data-r="${r.id}">
    <span class="art">${dish(r.id, r.icon)}</span>
    <span>
      <h3>${esc(tx.t)}${saved ? ` <span class="sr">(${esc(t("saved"))})</span>` : ""}</h3>
      <span class="meta">
        <span class="tag">${esc(money(perServing(r)))}<small>${esc(t("per_serving"))}</small></span>
        <span class="tm">${ico("clock", "i sm")}<span>${esc(t("mins", { n: r.mins }))}</span><span aria-hidden="true">·</span><span>${esc(t("serves", { n: r.serves }))}</span></span>
      </span>
      <span class="tags">
        ${f.vegan ? `<span class="badge ok">${esc(t("diet_vegan"))}</span>` : f.veg ? `<span class="badge ok">${esc(t("diet_veg"))}</span>` : ""}
        ${r.kid ? `<span class="badge">${esc(t("kid_ok"))}</span>` : ""}
        ${saved ? `<span class="badge yolk">${ico("heart", "i sm")}</span>` : ""}
      </span>
      ${miss >= 0 ? `<span class="miss">${esc(miss ? t("need_n", { n: miss }) : t("have_all"))}</span>` : ""}
    </span>
  </button></li>`;
}

function paint() {
  const vis = visible();
  const mine = rank(vis.filter(cuisineMatch)), rest = rank(vis.filter(r => !cuisineMatch(r)));
  const saved = vis.filter(r => S.saved.has(r.id));
  const cu = activeCuisine();
  $("#rcount").textContent = t("recipes_n", { n: vis.length });
  if ($("#fsum")) $("#fsum").textContent = fsum();
  if ($("#mfsum")) $("#mfsum").textContent = msum();
  $("#rlist").innerHTML = !vis.length
    ? `<div class="card empty">${ico("pot")}<p><b>${esc(t("no_recipes"))}</b></p><p class="mute">${esc(t("no_recipes_p"))}</p></div>`
    : [
      saved.length ? `<div class="sec"><h2>${esc(t("saved_h"))}</h2></div><ul class="rgrid">${saved.map(card).join("")}</ul>` : "",
      mine.length ? `<div class="sec"><h2>${esc(t("cu_h", { c: t("cu_" + cu) }))}</h2></div><ul class="rgrid">${mine.map(card).join("")}</ul>` : "",
      rest.length ? `<div class="sec"><h2>${esc(mine.length ? t("more_ideas") : t("all_recipes"))}</h2></div><ul class="rgrid">${rest.map(card).join("")}</ul>` : "",
    ].join("");
  $$("[data-r]").forEach(b => b.onclick = () => { location.hash = "#/cook/" + b.dataset.r; });
}

/* Each kind of choice gets its own control, so the panel reads like a printed menu, not a wall of pills:
   tiles = pick any (kitchen), seg = pick one of a few (cost, cooking), opt = pick one (diet),
   ck = tick any (what you have), out = leave out (allergens). All are buttons with aria-pressed. */
function chip(attr, v, label, on, kind = "ck") {
  return `<button class="chip ${kind}" type="button" ${attr}="${v}" aria-pressed="${on}">${mark(kind)}<span>${label}</span></button>`;
}
const segBtn = (attr, v, label, on) => `<button type="button" ${attr}="${v}" aria-pressed="${on}">${label}</button>`;
const tile = (v, icon, label, on) => `<button class="tile" type="button" data-kit="${v}" aria-pressed="${on}">${ico(icon)}<span>${label}</span>${mark("ck")}</button>`;

const fcount = () => (S.diet !== "any") + S.avoid.size;
const cnt = (id, n) => `<span class="cnt" id="${id}" ${n ? "" : "hidden"}>${n ? num(n) : ""}</span>`;
const setCnt = (id, n) => { const el = $("#" + id); if (el) { el.textContent = n ? num(n) : ""; el.hidden = !n; } };

function fsum() {
  const k = (S.kit.length ? S.kit.map(x => t("kit_" + x)).join(", ") : t("kit_none")) + (S.fridge ? "" : ", " + t("no_fridge"));
  const c = S.maxCost ? t("under", { m: money(S.maxCost) }) : t("any_cost");
  const n = fcount() + S.have.size;
  return [k, c].join(" · ") + (n ? " · +" + num(n) : "");
}
/* what "More filters" is set to, shown on its folded row so nothing is hidden */
function msum() {
  const av = [...S.avoid].filter(a => a !== "salt");
  const out = av.length ? t("avoid_q") + ": " + av.map(a => t("avoid_" + a)).join(", ") : "";
  return [t("lvl_" + S.comfort), t("diet_" + S.diet), out, S.avoid.has("salt") ? t("low_na") : "", t("cu_" + activeCuisine())].filter(Boolean).join(" · ");
}
const foldOpen = id => { try { return sessionStorage.getItem("pm.fold." + id) === "1"; } catch { return false; } };
const keepFold = el => el.addEventListener("toggle", () => { try { sessionStorage.setItem("pm.fold." + el.dataset.fold, el.open ? "1" : "0"); } catch { /* private mode: folds just start closed */ } });
const WIDE = "(min-width: 760px)";
function filters() {
  const cu = activeCuisine();
  const grp = (id, title, body) => `<div class="fg" role="group" aria-labelledby="${id}"><div class="fg-h" id="${id}">${esc(title)}</div><div class="fg-c">${body}</div></div>`;
  const wide = matchMedia(WIDE).matches;
  return `<div class="card filters" id="filters">
    ${wide ? "" : `<details class="fold allfl" data-fold="all" ${foldOpen("all") ? "open" : ""}><summary><span class="fs-h">${ico("filter", "i sm")}${esc(t("filters"))}</span><span class="fsum" id="fsum">${esc(fsum())}</span>${ico("chev", "i chev")}</summary><div class="fold-b">`}
    ${grp("l-kit", t("kit_q"), `<div class="tiles">
        ${tile("stove", "flame", esc(t("kit_stove")), S.kit.includes("stove"))}
        ${tile("hotplate", "plug", esc(t("kit_hotplate")), S.kit.includes("hotplate"))}
        ${tile("micro", "micro", esc(t("kit_micro")), S.kit.includes("micro"))}
        ${tile("none", "bowl", esc(t("kit_none")), !S.kit.length)}
      </div>`)}
    ${grp("l-fridge", t("fridge_q"), `<div class="seg n2">
        ${segBtn("data-fridge", 1, esc(t("fridge_yes")), S.fridge)}
        ${segBtn("data-fridge", 0, esc(t("fridge_no")), !S.fridge)}
      </div>`)}
    ${grp("l-cost", t("budget_q"), `<div class="seg n${BUDGETS.length}">
        ${BUDGETS.map(b => segBtn("data-cost", b, esc(b ? t("under", { m: money(b) }) : t("any_cost")), S.maxCost === b)).join("")}
      </div>`)}
    <details class="fold morefl" data-fold="more" ${foldOpen("more") ? "open" : ""}><summary><span class="fs-t">${esc(t("more_filters"))}</span>${cnt("flcount", fcount())}<span class="msum" id="mfsum">${esc(msum())}</span>${ico("chev", "i chev")}</summary><div class="fold-b">
    ${grp("l-lvl", t("comfort_q"), `<div class="seg n3">
        ${[1, 2, 3].map(l => segBtn("data-lvl", l, esc(t("lvl_" + l)), S.comfort === l)).join("")}
      </div>`)}
    ${grp("l-diet", t("diet_q"), `<div class="chips wrap">
        ${["any", "veg", "vegan", "halal", "kosher"].map(d => chip("data-diet", d, esc(t("diet_" + d)), S.diet === d, "opt")).join("")}
      </div>`)}
    ${grp("l-avoid", t("avoid_q"), `<div class="chips wrap">
        ${AVOIDS.filter(a => a !== "salt").map(a => chip("data-avoid", a, esc(t("avoid_" + a)), S.avoid.has(a), "out")).join("")}
      </div>`)}
    ${grp("l-salt", t("salt_q"), `<div class="chips wrap">
        ${chip("data-avoid", "salt", esc(t("low_na")), S.avoid.has("salt"), "ck")}
      </div>`)}
    <div class="fg"><label class="fg-h" for="cusel">${esc(t("cu_q"))}</label><div class="fg-c">
      <select class="in" id="cusel">${CUISINES.map(c => `<option value="${c}" ${c === cu ? "selected" : ""}>${esc(t("cu_" + c))}</option>`).join("")}</select>
    </div></div>
    </div></details>
    <details class="fold"><summary><span>${esc(t("have_q"))}</span>${cnt("hvcount", S.have.size)}${ico("chev", "i chev")}</summary><div class="fold-b">
      <div class="chips wrap" role="group" aria-label="${esc(t("have_q"))}">
        ${PANTRY.filter(id => FD.ing[id]).map(id => chip("data-have", id, esc(name(id)), S.have.has(id))).join("")}
      </div></div></details>
    ${wide ? "" : "</div></details>"}
  </div>`;
}

function setFridge(on) {
  S.fridge = on; save("fridge");
  $$("[data-fridge]").forEach(x => x.setAttribute("aria-pressed", (x.dataset.fridge === "1") === on));
}
function bindFilters() {
  $$("#filters details[data-fold]").forEach(keepFold);
  $$("[data-kit]").forEach(b => b.onclick = () => {
    const k = b.dataset.kit;
    // No kitchen usually means no fridge either; the fridge answer flips with it and can be set back.
    if (k === "none") { if (S.kit.length) setFridge(false); S.kit = []; }
    else S.kit = S.kit.includes(k) ? S.kit.filter(x => x !== k) : [...S.kit, k];
    save("kit");
    $$("[data-kit]").forEach(x => x.setAttribute("aria-pressed", x.dataset.kit === "none" ? !S.kit.length : S.kit.includes(x.dataset.kit)));
    paint();
  });
  $$("[data-fridge]").forEach(b => b.onclick = () => { setFridge(b.dataset.fridge === "1"); paint(); });
  $$("[data-cost]").forEach(b => b.onclick = () => { S.maxCost = +b.dataset.cost; save("maxCost"); $$("[data-cost]").forEach(x => x.setAttribute("aria-pressed", x === b)); paint(); });
  $$("[data-lvl]").forEach(b => b.onclick = () => { S.comfort = +b.dataset.lvl; save("comfort"); $$("[data-lvl]").forEach(x => x.setAttribute("aria-pressed", x === b)); paint(); });
  $$("[data-diet]").forEach(b => b.onclick = () => { S.diet = b.dataset.diet; save("diet"); $$("[data-diet]").forEach(x => x.setAttribute("aria-pressed", x === b)); setCnt("flcount", fcount()); paint(); });
  $$("[data-avoid]").forEach(b => b.onclick = () => {
    const a = b.dataset.avoid; S.avoid.has(a) ? S.avoid.delete(a) : S.avoid.add(a); save("avoid");
    b.setAttribute("aria-pressed", S.avoid.has(a)); setCnt("flcount", fcount()); paint();
  });
  $("#cusel").onchange = e => { S.cuisine = e.target.value === langDefaultCuisine() ? null : e.target.value; save("cuisine"); paint(); };
  $$("[data-have]").forEach(b => b.onclick = () => {
    const id = b.dataset.have; S.have.has(id) ? S.have.delete(id) : S.have.add(id); save("have");
    b.setAttribute("aria-pressed", S.have.has(id)); setCnt("hvcount", S.have.size); paint();
  });
}

/* ---------- the recipe sheet ---------- */
function dietBox(r) {
  const c = contains(r), n = dietNotes(r);
  if (!c.length && !n.length) return "";
  return `<div class="notice dietbox">${ico("info")}<div>
    ${c.length ? `<p><b>${esc(t("contains"))}</b> ${esc(c.map(k => t(k)).join(", "))}</p>` : ""}
    ${n.length ? `<ul>${n.map(k => `<li>${esc(t(k))}</li>`).join("")}</ul>` : ""}
    <p class="tiny">${esc(t("label_check"))}</p></div></div>`;
}
/* Without a fridge or a kitchen: eat it fresh, and how to open a can without an opener */
function keepBox(r) {
  const out = [];
  if (!S.fridge) out.push(t("nofridge_note"));
  if ((!S.fridge || !S.kit.length) && r.ing.some(([id]) => FD.ing[id].u === "can")) out.push(t("canopener_tip"));
  return out.length ? `<div class="notice dietbox">${ico("snow")}<div>${out.map(x => `<p>${esc(x)}</p>`).join("")}</div></div>` : "";
}
let wake = null, lastFocus = null, sheetWasOpen = false;
async function setWake(on, btn) {
  try {
    if (on && "wakeLock" in navigator) { wake = await navigator.wakeLock.request("screen"); const w = wake; w.addEventListener("release", () => { if (wake === w) wake = null; $("#wake")?.setAttribute("aria-pressed", "false"); }); }
    else { await wake?.release(); wake = null; }
    btn?.setAttribute("aria-pressed", String(!!wake));
  } catch { toast(t("wake_failed")); }
}

function openSheet(id) {
  const r = FD.byId[id];
  if (!r) { location.hash = "#/cook"; return; }
  lastFocus ||= document.activeElement;
  closeSheet(true);
  const tx = rt(id);
  let sv = r.serves;
  const el = document.createElement("div");
  el.className = "sheet"; el.id = "sheet";
  const paintBody = () => {
    const mult = sv / r.serves, f = facts(r);
    const total = perServing(r) * sv;
    el.querySelector(".body").innerHTML = `
      ${!recipeInLang(id) ? `<p class="notice info">${ico("globe")}<span>${esc(t("rec_english"))}</span></p>` : ""}
      <div class="facts">
        <div class="fact"><b>${esc(money(perServing(r)))}</b><span>${esc(t("per_serving"))}</span></div>
        <div class="fact"><b>${esc(money(total))}</b><span>${esc(t("total_for", { n: sv }))}</span></div>
        <div class="fact"><b>${esc(t("mins", { n: r.mins }))}</b><span>${esc(t("time"))}</span></div>
        <div class="fact"><b>${esc(num(f.kcal))}</b><span>${esc(t("kcal_serving"))}</span></div>
        <div class="fact"><b>${esc(num(f.pro))} g</b><span>${esc(t("protein"))}</span></div>
        <div class="fact"><b>${esc(num(sodium(r)))} mg</b><span>${esc(t("sodium"))}</span></div>
      </div>
      ${keepBox(r)}
      ${dietBox(r)}
      <div class="row between"><h3>${esc(t("ingredients"))}</h3>
        <span class="row"><span class="small mute" id="svl">${esc(t("servings"))}</span><span class="stepper" role="group" aria-labelledby="svl">
          <button type="button" data-sv="-1" aria-label="${esc(t("fewer"))}">−</button><output aria-live="polite">${num(sv)}</output><button type="button" data-sv="1" aria-label="${esc(t("more"))}">+</button></span></span></div>
      <ul class="ings">${r.ing.map(([iid, q]) => `<li><span><span class="q">${esc(qty(iid, q * mult))}</span> ${esc(name(iid))}${S.have.has(iid) ? ` <span class="badge ok">${esc(t("have_it"))}</span>` : ""}</span><span class="p">${esc(money(price(iid) * q * mult))}</span></li>`).join("")}</ul>
      <h3 class="sec">${esc(t("steps"))}</h3>
      <ol class="steps">${tx.s.map(s => `<li><span>${esc(s)}</span></li>`).join("")}</ol>
      ${tx.tip ? `<p class="tip"><b>${esc(t("tip"))}</b> ${esc(tx.tip)}</p>` : ""}
      ${r.frz ? `<p class="small mute">${ico("snow", "i sm")} ${esc(t("freezes"))}</p>` : ""}
      <div class="row gap-t">
        <button class="btn pri" type="button" id="addlist">${ico("cart")} ${esc(t("add_list"))}</button>
        <button class="btn" type="button" id="wake" aria-pressed="${!!wake}">${ico("screen")} ${esc(t("keep_on"))}</button>
        <button class="btn ghost" type="button" id="print">${ico("print")} ${esc(t("print"))}</button>
      </div>
      <p class="tiny mute">${esc(priceNote())}</p>
      <p class="soon">${ico("clock", "i sm")}<span>${esc(t("soon_prices"))}</span></p>`;
    $$("[data-sv]", el).forEach(b => b.onclick = () => { sv = Math.max(1, Math.min(24, sv + +b.dataset.sv)); paintBody(); el.querySelector(`[data-sv="${b.dataset.sv}"]`).focus(); });
    $("#addlist", el).onclick = () => { S.extra[id] = (S.extra[id] || 0) + sv; save("extra"); toast(t("added_list"), { href: "#/budget", label: t("tab_budget") + " ›", go: () => { S.jumpList = true; } }); };
    $("#wake", el).onclick = e => setWake(!wake, e.currentTarget);
    $("#print", el).onclick = () => window.print();
  };
  el.innerHTML = `<div class="panel" role="dialog" aria-modal="true" aria-labelledby="sheet-h">
    <div class="bar">
      <button class="iconbtn" type="button" id="sclose" aria-label="${esc(t("close"))}">${ico("back", "i flip")}</button>
      <h2 id="sheet-h" tabindex="-1">${esc(tx.t)}</h2>
      <button class="iconbtn" type="button" id="ssave" aria-pressed="${S.saved.has(id)}" aria-label="${esc(t("save_recipe"))}">${ico("heart")}</button>
      <button class="iconbtn" type="button" id="sshare" aria-label="${esc(t("share"))}">${ico("share")}</button>
    </div>
    <div class="body"></div>
  </div>`;
  document.body.appendChild(el);
  document.body.style.overflow = "hidden";
  setInert(true);
  paintBody();
  $("#sheet-h", el).focus();
  $("#sclose", el).onclick = () => movedInApp() && history.length > 1 && /#\/cook\//.test(location.hash) ? history.back() : (location.hash = "#/cook");
  el.addEventListener("click", e => { if (e.target === el) $("#sclose", el).click(); });
  el.addEventListener("keydown", e => { if (e.key === "Escape") $("#sclose", el).click(); });
  $("#ssave", el).onclick = e => {
    S.saved.has(id) ? S.saved.delete(id) : S.saved.add(id); save("saved");
    e.currentTarget.setAttribute("aria-pressed", S.saved.has(id)); announce(t(S.saved.has(id) ? "saved" : "unsaved"));
  };
  $("#sshare", el).onclick = () => {
    const lines = [tx.t, "", ...r.ing.map(([iid, q]) => `• ${qty(iid, q)} ${name(iid)}`), "", ...tx.s.map((s, i) => `${i + 1}. ${s}`)];
    shareThing({ title: tx.t, text: lines.join("\n"), url: shareBase() + "#/cook/" + id });
  };
}
function closeSheet(silent) {
  const el = $("#sheet");
  if (el) { el.remove(); document.body.style.overflow = ""; setInert(false); if (wake) setWake(false); }
  if (!silent && lastFocus?.isConnected && lastFocus !== document.body) lastFocus.focus({ preventScroll: true });
  // opened straight from a link, there is no card to go back to: land on the page heading
  else if (!silent && (el || sheetWasOpen) && (!document.activeElement || document.activeElement === document.body)) { const h = $("#main h1"); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
  sheetWasOpen = silent && (!!el || sheetWasOpen);
  if (!silent) lastFocus = null;
}

export async function render(main, { args, changedView, alive }) {
  FD = await food();
  if (alive && !alive()) return;
  if (changedView || !$("#rlist")) {
    main.innerHTML = `
      <h1 class="disp">${esc(t("cook_h"))}</h1>
      <p class="lead">${esc(t("cook_p"))}</p>
      ${filters()}
      <p class="mute small" id="rcount" role="status"></p>
      <div id="rlist"></div>
      ${foot()}`;
    bindFilters(); paint();
  }
  if (args[0]) openSheet(args[0]); else closeSheet(false);
  // Folding or unfolding a phone (or turning a tablet) crosses this width while the page is open:
  // swap the filters between their folded phone form and their open form, keeping what is set.
  const mq = matchMedia(WIDE), onMq = () => { const f = $("#filters"); if (f) { f.outerHTML = filters(); bindFilters(); } };
  mq.addEventListener?.("change", onMq);
  return () => { mq.removeEventListener?.("change", onMq); closeSheet(true); };
}
export { closeSheet };
