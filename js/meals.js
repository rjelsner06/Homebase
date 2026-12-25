/* Homebase: MEALS (page #meals). Calorie, macro and micronutrient tracker.
   Plain script (no modules). Shares one global scope with the other js/ files; load order is set in index.html.

   How it works
   ------------
   You type what you ate in plain words ("4 eggs with 1/2 cup cheese, a medium banana"). Homebase turns that into numbers:
     1. The built-in parser (js/foods.js) reads the words instantly and looks every food up in a ~230 food database
        (calories, protein, carbs, fat, fiber, sugar and 10 vitamins/minerals, with cup/tbsp/handful/size conversions).
     2. Only if some words aren't understood, Ollama (the free AI on your own computer) is asked to split the sentence into
        foods + amounts. Ollama never makes up nutrition numbers; they always come from the database.
     3. Foods in neither place are flagged. Type their numbers once and tap "Save as my food": it is remembered ("My foods").
   Either way you see the numbers first and can fix any of them before saving.

   Data (three synced kinds)
   "mealday"   one record per day, id = "YYYY-MM-DD": {v:1, entries:[{id, meal, name, qty, unit, nut, t}]}
               meal is breakfast / lunch / dinner / snack. nut holds the numbers for the WHOLE entry, keyed as NUT below.
   "mealsaved" a saved meal: {v:1, name, meal, items:[{name, qty, unit, nut}]}
   "mealfood"  a custom food R saved: {v:1, name, unit, per:{k,p,c,f,...}} (nutrition for ONE `unit`)
   "mealcfg"   one record "cfg": {v:1, kcal, p, c, f (daily goals), useAI (try Ollama first), model (Ollama model name)} */
"use strict";

const MealDays = DocStore("homebase.meals.days.v1", "mealday");
const MealSaved = DocStore("homebase.meals.saved.v1", "mealsaved");
const MealCfg = DocStore("homebase.meals.cfg.v1", "mealcfg", () => [{id:"cfg", d:{v:1, kcal:2200, p:140, c:250, f:70, useAI:true, model:"llama3.2:1b"}, _m:0}]);
const MealFoods = DocStore("homebase.meals.foods.v1", "mealfood");

const Meals = (() => {
  const MEALS = [["breakfast", "Breakfast"], ["lunch", "Lunch"], ["dinner", "Dinner"], ["snack", "Snack"]];
  /* nutrient keys: [key, label, unit, daily target for % bars (micros), group] */
  const NUT = [
    ["k", "Calories", "kcal"], ["p", "Protein", "g"], ["c", "Carbs", "g"], ["f", "Fat", "g"], ["fi", "Fiber", "g", 38, "macro"], ["su", "Sugar", "g", 50, "macro"],
    ["na", "Sodium", "mg", 2300, "min"], ["K", "Potassium", "mg", 4700, "min"], ["ca", "Calcium", "mg", 1300, "min"], ["fe", "Iron", "mg", 18, "min"], ["mg", "Magnesium", "mg", 420, "min"], ["zn", "Zinc", "mg", 11, "min"], ["ph", "Phosphorus", "mg", 1250, "min"], ["io", "Iodine", "mcg", 150, "min"],
    ["va", "Vitamin A", "mcg", 900, "vit"], ["vc", "Vitamin C", "mg", 90, "vit"], ["vd", "Vitamin D", "mcg", 20, "vit"], ["e", "Vitamin E", "mg", 15, "vit"], ["vk", "Vitamin K", "mcg", 120, "vit"], ["b12", "Vitamin B12", "mcg", 2.4, "vit"], ["ch", "Choline", "mg", 550, "vit"],
    ["b1", "Thiamin (B1)", "mg", 1.2, "ext"], ["b2", "Riboflavin (B2)", "mg", 1.3, "ext"], ["b3", "Niacin (B3)", "mg", 16, "ext"], ["b5", "Pantothenic acid (B5)", "mg", 5, "ext"], ["b6", "Vitamin B6", "mg", 1.7, "ext"], ["b7", "Biotin (B7)", "mcg", 30, "ext"], ["b9", "Folate (B9)", "mcg", 400, "ext"],
    ["cu", "Copper", "mg", .9, "ext"], ["mn", "Manganese", "mg", 2.3, "ext"], ["se", "Selenium", "mcg", 55, "ext"], ["cr", "Chromium", "mcg", 35, "ext"], ["mo", "Molybdenum", "mcg", 45, "ext"], ["cl", "Chloride", "mg", 2300, "ext"],
  ];
  const KEYS = NUT.map(n => n[0]);
  const COL = {k:"#FACC15", p:"#E879A8", c:"#5BB5E0", f:"#E8955A", fi:"#6CC48A"};
  const UNITS = ["each", "cup", "tbsp", "tsp", "oz", "g", "lb", "ml", "slice", "handful", "scoop", "serving"];

  /* ---------------- food list + parser live in js/foods.js (FoodLib) ---------------- */
  const r1 = n => Math.round(n * 10) / 10;
  const fmtN = n => (Math.round(n) === n ? String(n) : String(r1(n)));
  const parseBuiltIn = text => FoodLib.parse(text);
  const customList = () => MealFoods.all().filter(o => o.d && !o.d.ov).map(o => ({id:o.id, ...o.d}));
  const syncCustom = () => { FoodLib.setOverrides(Object.fromEntries(MealFoods.all().filter(o => o.d && o.d.ov).map(o => [o.d.key, o.d.n]))); FoodLib.setCustom(customList()); };

  /* Ollama (local AI). It ONLY splits the sentence into foods + amounts. It never supplies nutrition numbers:
     those always come from the built-in food list (FoodLib), so a tiny model can't get them wrong. */
  const cfg = () => ({kcal:2200, p:140, c:250, f:70, useAI:true, model:"llama3.2:1b", ...(MealCfg.get("cfg") || {})});
  const ollamaUrl = () => String((Settings.get().ai || {}).localUrl || "http://localhost:11434").replace(/\/+$/, "");
  const PROMPT = text => `Split this meal into separate foods. Output JSON only, with no nutrition numbers.
Each item: food (singular plain name), qty (number), unit (each, cup, tbsp, tsp, oz, g, lb, ml, slice, handful, serving), size (small, medium, large, or empty).
Example: "2 slices of toast with a tbsp of honey and a large apple" -> {"items":[{"food":"toast","qty":2,"unit":"slice","size":""},{"food":"honey","qty":1,"unit":"tbsp","size":""},{"food":"apple","qty":1,"unit":"each","size":"large"}]}
Meal: "${text}"`;
  async function askOllama(text, signal){
    let r; const url = ollamaUrl() + "/api/chat";
    try {
      r = await fetch(url, {method:"POST", signal, headers:{"content-type":"application/json"}, body:JSON.stringify({model:cfg().model || "llama3.2:1b", stream:false, format:"json", keep_alive:"30m", options:{temperature:0, num_predict:400, num_ctx:2048}, messages:[{role:"user", content:PROMPT(text)}]})});
    } catch(e){ if (e.name === "AbortError") throw e; throw new Error("Couldn't reach Ollama. Is it running, and did you finish the setup steps below?"); }
    if (r.status === 404) throw new Error(`Ollama doesn't have the model "${cfg().model}" yet. Run: ollama pull ${cfg().model}`);
    if (r.status === 403) throw new Error("Ollama blocked this website. Set OLLAMA_ORIGINS (step 3 of the setup guide below), then restart Ollama.");
    if (!r.ok) throw new Error(`Ollama error ${r.status}.`);
    S.ol = {state:"ok", msg:"Ready"}; const j = await r.json(), txt = (j.message && j.message.content) || "";
    let o; try { o = JSON.parse(txt); } catch(e){ const m = txt.match(/\{[\s\S]*\}/); try { o = m && JSON.parse(m[0]); } catch(e2){} }
    const arr = o && (Array.isArray(o) ? o : o.items || Object.values(o).find(Array.isArray));
    if (!arr || !arr.length) throw new Error("Ollama's answer wasn't readable.");
    const rows = FoodLib.fromItems(arr);
    if (!rows.length) throw new Error("Ollama's answer wasn't readable.");
    return rows;
  }
  const unknownCount = rows => rows.filter(r => r.unknown).length;

  /* ---------------- data helpers ---------------- */
  const blankNut = () => Object.fromEntries(KEYS.map(k => [k, 0]));
  const entries = s => ((MealDays.get(s) || {}).entries || []);
  const putEntries = (s, list) => { MealDays.put(s, {v:1, entries:list}); markDash(s); };
  function markDash(s){   // keep the Dashboard's Breakfast/Lunch/Dinner check-in in step
    try { const d = Daily.day(s), m = {...(d.meals || {})}; let ch = false;
      for (const [k] of MEALS) if (k !== "snack"){ const has = entries(s).some(e => e.meal === k); if (has && !m[k]){ m[k] = true; ch = true; } }
      if (ch){ d.meals = m; Daily.putDay(s, d); } } catch(e){}
  }
  /* An entry that remembers its food + weight is recalculated from the food list every time, so fixing a food in "All foods" fixes every day
     you already logged with it. Entries typed by hand (or from before this existed) keep the numbers they were saved with. */
  function entryNut(e){
    if (e.food && !e.pin){
      const fd = FoodLib.byKey(e.food);
      if (fd && fd.custom){ const o = {}; KEYS.forEach(k => { o[k] = r1((fd.per[k] || 0) * (+e.qty || 0)); }); return o; }
      if (fd && e.grams > 0){ const o = {}; FoodLib.KEYS.forEach((k, j) => { o[k] = r1(fd.n[j] * e.grams / 100); }); return o; }
    }
    return e.nut || {};
  }
  const sum = list => { const t = blankNut(); for (const e of list){ const n = e.food !== undefined || e.grams !== undefined ? entryNut(e) : (e.nut || {}); for (const k of KEYS) t[k] += +n[k] || 0; } return t; };
  const defGoal = k => (NUT.find(n => n[0] === k) || [])[3];
  const goalOf = k => { const c = cfg(); return k === "k" ? c.kcal : (k === "p" || k === "c" || k === "f") ? c[k] : ((c.g2 || {})[k] ?? defGoal(k)); };
  const gKey = k => k === "k" ? "kcal" : k;
  const dayTotals = s => sum(entries(s));
  const saved = () => MealSaved.all().filter(o => o.d).map(o => ({id:o.id, ...o.d})).sort((a, b) => a.name.localeCompare(b.name));
  const uid2 = () => Math.random().toString(36).slice(2, 10);
  const pct = (v, goal) => goal > 0 ? Math.min(100, Math.round(100 * v / goal)) : 0;

  /* ---------------- page state ---------------- */
  const defMeal = () => { const h = new Date().getHours(); return h < 11 ? "breakfast" : h < 15 ? "lunch" : h < 21 ? "dinner" : "snack"; };
  const S = {date:null, meal:defMeal(), tab:"micro", text:"", draft:null, busy:false, msg:"", editId:null, saveFor:null, test:"", ctl:null, goalEdit:null, open:{}, moreOpen:false, hopen:{}, cmp:[], fq:"", fsort:"az", foodEdit:null};
  const host = () => $("#meals");
  const dayName = s => s === todayS() ? "Today" : s === addDays(todayS(), -1) ? "Yesterday" : parseYmd(s).toLocaleDateString(undefined, {weekday:"long", month:"short", day:"numeric"});

  /* ---------------- drawing ---------------- */
  const bar = (v, goal, color, label, unit) => `<div class="ml-bar"><div class="ml-bl"><span>${label}</span><b>${fmtN(r1(v))}${goal ? ` / ${fmtN(goal)}` : ""} ${unit}</b></div><div class="ml-bt"><i style="width:${goal ? pct(v, goal) : 0}%;background:${color};box-shadow:0 0 10px ${color}"></i></div></div>`;
  const pendingCount = () => MealDays.all().reduce((n, o) => n + ((o.d && o.d.entries) || []).filter(e => e.pend).length, 0);
  const nutU = k => (NUT.find(n => n[0] === k) || [])[2] || "";
  const goalBtn = (k, cls = "") => S.goalEdit === k
    ? `<input type="number" min="0" step="any" inputmode="decimal" class="ml-gi" data-mlg="${gKey(k)}" value="${esc(goalOf(k))}" aria-label="Goal for ${k}">`
    : `<button type="button" class="ml-gb ${cls}" data-ml="goaledit" data-v="${k}" title="Tap to change this goal">Goal ${fmtN(goalOf(k))}${k === "k" ? "" : nutU(k)}</button>`;
  const mac = n => ({p:Math.round(+n.p || 0), c:Math.round(+n.c || 0), f:Math.round(+n.f || 0)});
  function mealRowsHTML(list){
    return MEALS.map(([k, n]) => {
      const l = list.filter(e => e.meal === k), t = sum(l), open = !!S.open[k];
      return `<div class="ml-meal"><div class="ml-mh"><button type="button" class="ml-mt" data-ml="mealtog" data-v="${k}" aria-expanded="${open}"><i>${open ? "▾" : "▸"}</i><b>${n}</b>${l.length ? "" : `<small>nothing yet</small>`}</button>
        <span class="ml-mk">${l.length ? Math.round(t.k) : ""}</span><button type="button" class="ml-plus" data-ml="meal" data-v="${k}" title="Add to ${n}" aria-label="Add food to ${n}">+</button>
        ${l.length ? (S.saveFor === k ? "" : `<button type="button" class="linkb" data-ml="save" data-v="${k}">Save as meal</button>`) : ""}</div>
        ${S.saveFor === k ? `<form data-ml-form="save" class="ml-sf"><input data-mlsn placeholder="Name this meal" value="${esc(S.saveName || "")}" aria-label="Meal name"><button class="btn small primary" type="submit">Save</button><button type="button" class="btn small ghost" data-ml="savex">Cancel</button></form>` : ""}
        ${open && l.length ? `<ul class="ml-list">${l.map(e => entryHTML(e)).join("")}</ul>` : ""}</div>`;
    }).join("");
  }
  function summaryHTML(t, g, list){
    const left = g.kcal - t.k, kc = COL.k;
    return `<div class="ml-bento"><div class="ml-calc" style="--k:${kc}"><div class="ml-cal"><small>Calories</small>${goalBtn("k")}</div>
      <div class="ml-big">${Math.round(t.k).toLocaleString()}</div><div class="ml-sub2">of ${esc(g.kcal.toLocaleString())} · <b class="${left < 0 ? "over" : ""}">${left >= 0 ? Math.round(left).toLocaleString() + " left" : Math.round(-left).toLocaleString() + " over"}</b></div>
      <div class="ml-bt big"><i style="width:${pct(t.k, g.kcal)}%;background:${kc};box-shadow:0 0 12px ${kc}"></i></div>
      <div class="ml-meals">${mealRowsHTML(list)}</div></div>
      ${[["p", "Protein"], ["c", "Carbs"], ["f", "Fat"], ["fi", "Fiber"]].map(([k, n]) => `<div class="ml-mc" style="--c:${COL[k]}"><div class="ml-cal"><small>${n}</small>${goalBtn(k)}</div><div class="ml-mn">${fmtN(r1(t[k]))}<span> / ${fmtN(goalOf(k))} g</span></div><div class="ml-bt"><i style="width:${pct(t[k], goalOf(k))}%;background:${COL[k]}"></i></div></div>`).join("")}</div>
      ${pendingCount() ? `<p class="ml-msg">${pendingCount()} entr${pendingCount() === 1 ? "y is" : "ies are"} marked "~" (rough estimate). Ollama will refine ${pendingCount() === 1 ? "it" : "them"} automatically next time this is open on the laptop with Ollama running. <button type="button" class="btn small" data-ml="refine" ${S.refining ? "disabled" : ""}>${S.refining ? "Refining…" : "Refine now"}</button></p>` : ""}`;
  }
  const unitSel = (u, attrs) => `<select ${attrs} aria-label="Unit">${[...new Set([...UNITS, u])].map(x => `<option${x === u ? " selected" : ""}>${esc(x)}</option>`).join("")}</select>`;
  const MAINK = [["k", "Calories"], ["p", "Protein (g)"], ["c", "Carbs (g)"], ["f", "Fat (g)"]];
  function rowHTML(r, i){
    return `<div class="ml-row${r.unknown ? " unk" : ""}" data-i="${i}">
      <input class="ml-nm" data-mlr="name" value="${esc(r.name)}" aria-label="Food name" placeholder="food">
      <span class="ml-qu"><input type="number" step="any" min="0" inputmode="decimal" data-mlr="qty" value="${esc(r.qty)}" aria-label="Amount">${unitSel(r.unit, 'data-mlr="unit"')}</span>
      <span class="ml-nn">${MAINK.map(([k, l]) => `<label>${l}<input type="number" step="any" min="0" inputmode="decimal" data-mlr="n:${k}" value="${esc(r.nut[k])}" aria-label="${l}"></label>`).join("")}</span>
      <details class="ml-more"${S.moreOpen ? " open" : ""}><summary>More</summary><div class="ml-mg">${NUT.slice(4).map(([k, n, u]) => `<label>${n} (${u})<input type="number" step="any" min="0" inputmode="decimal" data-mlr="n:${k}" value="${r.nut[k]}"></label>`).join("")}</div></details>
      <button type="button" class="dl-x" data-ml="rowx" data-i="${i}" aria-label="Remove">×</button>
      ${r.unknown ? `<small class="ml-hint bad">I don't know this food yet. Type its numbers above (for the amount shown), then tap "Save as my food" and I'll remember it.</small>` : ""}
      ${(r.warn || []).map(w => `<small class="ml-hint">⚠ ${esc(w)}</small>`).join("")}
      ${!r.custom && String(r.name).trim() && +r.nut.k > 0 && (r.unknown === false || r.edited || !r.food) ? `<button type="button" class="linkb ml-sf2" data-ml="savefood" data-i="${i}">Save as my food</button>` : ""}</div>`;
  }
  function draftHTML(){
    const d = S.draft; if (!d) return "";
    const t = sum(d.rows.map(r => ({nut:r.nut})));
    return `<div class="ml-draft"><div class="ml-dh"><b>${S.editId ? "Edit" : "Check the estimate"}</b><span class="note">${esc(d.src)}. Fix anything that looks off.</span></div>
      ${d.sv ? `<form class="ml-tweak" data-ml-form="tweak"><label>What's different today?<input data-mltw placeholder="e.g. chicken 10 oz, no rice, add 1 banana" value="${esc(d.tw || "")}" autocomplete="off"></label><button type="submit" class="btn small">Apply</button></form>${d.twMsg ? `<p class="note">${esc(d.twMsg)}</p>` : ""}` : ""}
      ${d.rows.map(rowHTML).join("")}
      <div class="ml-dt"><span>Total: <b>${Math.round(t.k)} kcal</b> · Protein ${r1(t.p)} g · Carbs ${r1(t.c)} g · Fat ${r1(t.f)} g</span>
      <button type="button" class="btn small" data-ml="rowadd">+ Add food</button></div>
      <div class="ml-dact"><button type="button" class="btn primary" data-ml="commit">${S.editId ? "Save changes" : "Add to " + MEALS.find(m => m[0] === S.meal)[1]}</button><button type="button" class="btn ghost" data-ml="cancel">Cancel</button></div></div>`;
  }
  /* ---- Ollama status: always visible, always says what is wrong in plain words ---- */
  const S_LABEL = {unknown:["Ollama: not checked yet", "gray"], checking:["Ollama: checking…", "gray"], loading:["Ollama: connected, loading the AI (first time takes a minute)…", "amber"], ok:["Ollama: ready ✓", "green"], slow:["Ollama: working but slow", "amber"], off:["Ollama: not reachable", "red"], nomodel:["Ollama: model missing", "red"], disabled:["Ollama: turned off (using built-in list)", "gray"]};
  function statusHTML(){
    const st = cfg().useAI ? (S.ol && S.ol.state) || "unknown" : "disabled", [l, c] = S_LABEL[st] || S_LABEL.unknown;
    return `<p class="ml-stat ${c}"><i></i><span>${esc(l)}</span><button type="button" class="linkb" data-ml="test">Test</button>${S.ol && S.ol.msg && st !== "ok" && st !== "disabled" ? `<small>${esc(S.ol.msg)}</small>` : ""}</p>`;
  }
  const progText = () => (S.el || 0) < 8 ? "Asking Ollama…" : (S.el || 0) < 30 ? `Still working (${S.el}s). Normal if the AI is loading for the first time.` : `Still waiting (${S.el}s). Ollama is slow on this computer. It will give up soon and use the built-in list; press Stop to skip the wait.`;
  function addHTML(){
    const nm = MEALS.find(m => m[0] === S.meal)[1];
    return `<div class="tile ml-add"><div class="ml-seg" role="group" aria-label="Meal">${MEALS.map(([k, n]) => `<button type="button" data-ml="meal" data-v="${k}" aria-pressed="${S.meal === k}">${n}</button>`).join("")}</div>
      <form data-ml-form="est" class="ml-form"><textarea data-mlt rows="2" placeholder="What did you eat? e.g. 4 eggs with 1/2 cup cheese, a medium banana, a large handful of almonds" aria-label="What did you eat?">${esc(S.text)}</textarea>
      <div class="ml-fb"><button type="submit" class="btn primary" ${S.busy ? "disabled" : ""}>${S.busy ? "Estimating… " + (S.el || 0) + "s" : "Estimate " + nm.toLowerCase()}</button>${S.busy ? `<button type="button" class="btn" data-ml="stop">Stop</button>` : ""}
      <button type="button" class="btn" data-ml="manual">Type numbers myself</button>
      <span class="note">${cfg().useAI ? "Reads it instantly. Asks Ollama only if a food isn't understood." : "Using the built-in food database."}</span></div></form>
      ${statusHTML()}${S.busy ? `<p class="ml-msg ml-prog">${esc(progText())}</p>` : ""}${S.msg ? `<p class="ml-msg">${esc(S.msg)}</p>` : ""}${draftHTML()}</div>`;
  }
  function repeatHTML(){
    const y = addDays(S.date, -1), ye = entries(y), ym = ye.filter(e => e.meal === S.meal), nm = MEALS.find(m => m[0] === S.meal)[1].toLowerCase();
    const rec = []; const seen = new Set();
    for (let i = 0; i < 14 && rec.length < 8; i++) for (const e of [...entries(addDays(S.date, -i))].reverse()){ const k = e.name.toLowerCase() + e.qty + e.unit; if (!seen.has(k) && rec.length < 8){ seen.add(k); rec.push(e); } }
    const sv = saved();
    return `<div class="tile ml-rep"><h2>Repeat a meal</h2>
      <div class="ml-chips"><button type="button" class="btn small" data-ml="cp-meal" ${ym.length ? "" : "disabled"}>Copy yesterday's ${nm}${ym.length ? ` (${Math.round(sum(ym).k)} kcal)` : ""}</button>
      <button type="button" class="btn small" data-ml="cp-day" ${ye.length ? "" : "disabled"}>Copy all of yesterday${ye.length ? ` (${Math.round(sum(ye).k)} kcal)` : ""}</button></div>
      <div class="ml-sub">Saved meals <small class="note">(tap a name to change it first, or + to add as is)</small></div>${sv.length ? `<div class="ml-chips">${sv.map(m => `<span class="ml-sv"><button type="button" class="btn small" data-ml="usesv" data-id="${esc(m.id)}" title="Tap to review or change, then add">${esc(m.name)} · ${Math.round(sum(m.items).k)} kcal</button><button type="button" class="dl-x ml-quick" data-ml="addsv" data-id="${esc(m.id)}" aria-label="Add ${esc(m.name)} as is" title="Add as is">+</button><button type="button" class="dl-x" data-ml="delsv" data-id="${esc(m.id)}" aria-label="Delete saved meal ${esc(m.name)}">×</button></span>`).join("")}</div>` : `<p class="note">None yet. Use "Save as a meal" on any meal below.</p>`}
      ${customList().length ? `<div class="ml-sub">My foods (counted per ${"serving or saved unit"}; tap × to remove)</div><div class="ml-chips">${customList().map(c => `<span class="ml-sv"><span class="btn small" title="per 1 ${esc(c.unit)}">${esc(c.name)} · ${Math.round(c.per.k)} kcal/${esc(c.unit)}</span><button type="button" class="dl-x" data-ml="delfood" data-id="${esc(c.id)}" aria-label="Remove ${esc(c.name)}">×</button></span>`).join("")}</div>` : ""}
      ${rec.length ? `<div class="ml-sub">Recent foods (tap to add to ${nm})</div><div class="ml-chips">${rec.map((e, i) => `<button type="button" class="btn small" data-ml="recent" data-k="${esc(e.id)}" data-d="${esc(e.name)}|${esc(e.qty)}|${esc(e.unit)}">${esc(e.name)}</button>`).join("")}</div>` : ""}</div>`;
  }
  function entryHTML(e, d){
    const n = entryNut(e), m = mac(n), da = d ? ` data-d="${d}"` : "";
    return `<li><button type="button" class="ml-en" data-ml="${d ? "hedit" : "edit"}" data-id="${esc(e.id)}"${da} title="Tap to edit"><span>${esc(e.name)}<small>${fmtN(e.qty)} ${esc(e.unit)}${e.pend ? " · rough, waiting for Ollama" : ""}</small><small class="ml-mm">${m.p}P · ${m.c}C · ${m.f}F</small></span><b>${e.pend ? "~" : ""}${Math.round(n.k || 0)}</b></button><button type="button" class="dl-x" data-ml="${d ? "hdel" : "del"}" data-id="${esc(e.id)}"${da} aria-label="Remove ${esc(e.name)}">×</button></li>`;
  }
  const dateLbl = s => parseYmd(s).toLocaleDateString(undefined, {weekday:"short", month:"short", day:"numeric"});
  function historyTab(){
    const g = cfg(), days = []; for (let i = 13; i >= 0; i--){ const s = addDays(todayS(), -i); days.push({s, t:dayTotals(s)}); }
    const mx = Math.max(g.kcal * 1.15, ...days.map(d => d.t.k), 1);
    const all = []; for (let i = 0; i < 60; i++){ const s = addDays(todayS(), -i), l = entries(s); if (l.length) all.push({s, l, t:sum(l)}); }
    const cmp = S.cmp.filter(x => all.some(d => d.s === x));
    return `<div class="ml-hist"><h3>Last 14 days</h3><div class="ml-bars">${days.map(d => `<button type="button" class="ml-hb${d.s === S.date ? " on" : ""}" data-ml="goto" data-d="${d.s}" title="${d.s}: ${Math.round(d.t.k)} kcal"><i style="height:${d.t.k ? Math.max(3, 100 * d.t.k / mx) : 0}%;background:${d.t.k > g.kcal ? "#F87171" : COL.k}"></i><span>${+d.s.slice(8)}</span></button>`).join("")}<u style="bottom:${100 * g.kcal / mx}%" title="Goal"></u></div>
      <h3>Every day you logged <small class="note">tap a day to see and edit its foods; tick two or three to compare</small></h3>
      ${cmp.length > 1 ? compareHTML(cmp.map(s => all.find(d => d.s === s))) : ""}
      <div class="ml-days">${all.length ? all.map(d => `<div class="ml-day"><div class="ml-dr"><label class="ml-ck" title="Compare"><input type="checkbox" data-ml-cmp="${d.s}" ${cmp.includes(d.s) ? "checked" : ""}></label>
        <button type="button" class="ml-dbtn" data-ml="hopen" data-d="${d.s}"><b>${dayName(d.s) === "Today" || dayName(d.s) === "Yesterday" ? dayName(d.s) : dateLbl(d.s)}</b><span class="ml-dk">${Math.round(d.t.k)} kcal</span><span class="m">${Math.round(d.t.p)}P · ${Math.round(d.t.c)}C · ${Math.round(d.t.f)}F · ${Math.round(d.t.fi)} fiber</span><i>${S.hopen[d.s] ? "▾" : "▸"}</i></button></div>
        ${S.hopen[d.s] ? `<div class="ml-db">${MEALS.map(([k, n]) => { const l = d.l.filter(e => e.meal === k); return l.length ? `<div class="ml-sub">${n} · ${Math.round(sum(l).k)} kcal</div><ul class="ml-list">${l.map(e => entryHTML(e, d.s)).join("")}</ul>` : ""; }).join("")}<button type="button" class="btn small" data-ml="goto" data-d="${d.s}">Open this day to add or copy foods</button></div>` : ""}</div>`).join("") : `<p class="note">No meals logged yet.</p>`}</div></div>`;
  }
  function compareHTML(ds){
    const rows = NUT.filter(n => ["k", "p", "c", "f", "fi", "su", "min", "vit"].includes(n[4] || "k") || !n[4]);
    const two = ds.length === 2;
    return `<div class="ml-cmpw"><table class="ml-tb ml-cmp"><thead><tr><th></th>${ds.map(d => `<th>${esc(dateLbl(d.s))}</th>`).join("")}${two ? "<th>Difference</th>" : ""}</tr></thead><tbody>${rows.map(([k, n, u]) => { const v = ds.map(d => d.t[k] || 0), df = two ? v[1] - v[0] : 0;
      return `<tr><td>${n} <span class="m">${u}</span></td>${v.map(x => `<td>${fmtN(r1(x))}</td>`).join("")}${two ? `<td class="${df > 0 ? "up" : df < 0 ? "dn" : ""}">${df > 0 ? "+" : ""}${fmtN(r1(df))}</td>` : ""}</tr>`; }).join("")}</tbody></table></div>`;
  }
  /* ---- All foods: fix anything in the food list ---- */
  const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const per = (fd, k) => fd.custom ? (fd.per[k] || 0) : (fd.n[FoodLib.KEYS.indexOf(k)] || 0);
  function foodsTab(){
    const q = S.fq.trim().toLowerCase(), seen = new Set(), list = [];
    for (const fd of [...customList().map(c => FoodLib.byKey("c:" + c.id)), ...FoodLib.FOODS]){ if (!fd) continue; const key = fd.key || fd.names[0]; if (seen.has(key)) continue; seen.add(key); if (!q || fd.names.some(n => n.includes(q))) list.push(fd); }
    list.sort(S.fsort === "kcal" ? (a, b) => per(b, "k") - per(a, "k") : S.fsort === "pro" ? (a, b) => per(b, "p") - per(a, "p") : S.fsort === "edit" ? (a, b) => (b.edited ? 1 : 0) - (a.edited ? 1 : 0) || a.names[0].localeCompare(b.names[0]) : (a, b) => a.names[0].localeCompare(b.names[0]));
    const shown = list.slice(0, 60);
    return `<div class="ml-pane"><h3>All foods <small class="note">fix a food and every day you logged with it updates</small></h3>
      <div class="ml-fb"><input data-mlfq type="search" placeholder="Search foods (egg, rice, chicken…)" value="${esc(S.fq)}" aria-label="Search foods" style="flex:1;min-width:180px">
      <select data-mlfs aria-label="Sort">${[["az", "A to Z"], ["kcal", "Most calories"], ["pro", "Most protein"], ["edit", "Edited first"]].map(([v, n]) => `<option value="${v}"${S.fsort === v ? " selected" : ""}>${n}</option>`).join("")}</select></div>
      <p class="note">Built-in foods are listed per 100 g (about 3.5 oz). Your own foods ("My foods") are per saved unit. ${list.length} found${list.length > 60 ? ", showing the first 60. Search to narrow." : "."}</p>
      <div class="ml-fl">${shown.map(fd => { const key = fd.key || fd.names[0];
        return S.foodEdit === key ? foodEditHTML(fd, key) : `<div class="ml-fr"><div class="ml-fn"><b>${esc(fd.names[0])}</b>${fd.edited ? ` <span class="ml-bdg">edited</span>` : ""}${fd.custom ? ` <span class="ml-bdg">mine</span>` : ""}</div><span class="m">${Math.round(per(fd, "k"))} kcal · ${r1(per(fd, "p"))}P · ${r1(per(fd, "c"))}C · ${r1(per(fd, "f"))}F${fd.custom ? " per " + esc(fd.unit) : ""}</span><button type="button" class="btn small" data-ml="foodedit" data-key="${esc(key)}">Edit</button></div>`; }).join("") || `<p class="note">No food matches that.</p>`}</div></div>`;
  }
  function foodEditHTML(fd, key){
    const hint = fd.custom ? `Numbers for 1 ${esc(fd.unit)}.` : `Numbers per 100 g.${fd.i ? ` One item or slice weighs about ${fd.i} g.` : ""}${fd.c ? ` One cup weighs about ${fd.c} g.` : ""}`;
    return `<form class="ml-fe" data-ml-form="food" data-key="${esc(key)}"><div class="ml-dh"><b>${esc(fd.names[0])}</b><span class="note">${hint} Leave a box at 0 if you don't know it.</span></div>
      <div class="ml-mg">${NUT.map(([k, n, u]) => `<label>${n} (${u})<input type="number" step="any" min="0" inputmode="decimal" data-mlf="${k}" value="${r1(per(fd, k))}"></label>`).join("")}</div>
      <div class="ml-dact"><button type="submit" class="btn primary">Save food</button><button type="button" class="btn ghost" data-ml="fcancel">Cancel</button>${fd.edited ? `<button type="button" class="btn ghost" data-ml="freset" data-key="${esc(key)}">Back to original numbers</button>` : ""}</div></form>`;
  }
  function macroTab(t, g){
    const kc = t.p * 4 + t.c * 4 + t.f * 9 || 1, days = []; for (let i = 6; i >= 0; i--) days.push(dayTotals(addDays(S.date, -i)));
    const logged = days.filter(d => d.k), avg = k => logged.length ? logged.reduce((a, d) => a + d[k], 0) / logged.length : 0;
    return `<div class="ml-pane"><h3>${dayName(S.date)}</h3>${bar(t.p, g.p, COL.p, "Protein", "g")}${bar(t.c, g.c, COL.c, "Carbs", "g")}${bar(t.f, g.f, COL.f, "Fat", "g")}${bar(t.fi, goalOf("fi"), COL.fi, "Fiber", "g")}${bar(t.su, goalOf("su"), "#A78BFA", "Sugar (50 g is a common limit)", "g")}
      <div class="ml-split"><i style="width:${100 * t.p * 4 / kc}%;background:${COL.p}"></i><i style="width:${100 * t.c * 4 / kc}%;background:${COL.c}"></i><i style="width:${100 * t.f * 9 / kc}%;background:${COL.f}"></i></div>
      <p class="note">Share of calories from macros: protein ${Math.round(100 * t.p * 4 / kc)}% · carbs ${Math.round(100 * t.c * 4 / kc)}% · fat ${Math.round(100 * t.f * 9 / kc)}%</p>
      <h3>Average of the last 7 days (days you logged: ${logged.length})</h3><div class="ml-avg">${[["k", "kcal"], ["p", "Protein g"], ["c", "Carbs g"], ["f", "Fat g"], ["fi", "Fiber g"]].map(([k, n]) => `<div><small>${n}</small><b>${Math.round(avg(k))}</b></div>`).join("")}</div></div>`;
  }
  const mcol = (p, k) => k === "na" ? (p > 100 ? "#C98B7B" : "#7BC99A") : p >= 100 ? "#7BC99A" : p >= 60 ? "#C9B26B" : "#C98B7B";
  function microRow([k, n, u], t, avg){
    const v = t[k], goal = goalOf(k), p = goal > 0 ? Math.round(100 * v / goal) : 0, c = mcol(p, k);
    return `<div class="ml-mr" title="7-day average: ${fmtN(r1(avg[k] || 0))} ${u}${k === "na" ? ". Lower is better; under the limit is green." : ""}"><div class="ml-mrh"><span>${n}</span><span><b style="color:${c}">${p}%</b> <span class="m">${fmtN(r1(v))} /</span> ${S.goalEdit === k ? `<input type="number" min="0" step="any" inputmode="decimal" class="ml-gi" data-mlg="${gKey(k)}" value="${goal}" aria-label="Goal for ${esc(n)}">` : `<button type="button" class="ml-gb" data-ml="goaledit" data-v="${k}" title="Tap to change this goal">${fmtN(goal)} ${u}</button>`}</span></div><div class="ml-bt thin"><i style="width:${Math.min(100, p)}%;background:${c}"></i></div></div>`;
  }
  function microTab(t){
    const days = []; for (let i = 6; i >= 0; i--) days.push(dayTotals(addDays(S.date, -i)));
    const logged = days.filter(d => d.k), avg = {}; for (const k of KEYS) avg[k] = logged.length ? logged.reduce((a, d) => a + d[k], 0) / logged.length : 0;
    const grp = g => NUT.filter(n => n[4] === g);
    return `<div class="ml-pane"><h3>${dayName(S.date)}: % of your daily goal <small class="note">green = reached, gold = getting there, rust = low. Tap a goal to change it.</small></h3>
      <div class="ml-two"><div class="ml-mcol"><h4>Minerals</h4>${grp("min").map(n => microRow(n, t, avg)).join("")}</div><div class="ml-mcol"><h4>Vitamins</h4>${grp("vit").map(n => microRow(n, t, avg)).join("")}</div></div>
      <details class="ml-ext"><summary>Extended: B vitamins, folate and trace minerals</summary><div class="ml-two ml-mcol">${grp("ext").map(n => microRow(n, t, avg)).join("")}</div></details>
      <p class="note">Numbers come from the built-in food database. Some foods are missing a few vitamins or minerals and count 0 for those; open "All foods" to fix any food. Foods you added yourself only count what you typed. Goals are common adult daily values, rough guides rather than medical advice.</p></div>`;
  }
    const GUIDE = `<details class="tile ml-guide"><summary>Set up Ollama so meals are estimated by AI (Windows, free, about 10 minutes)</summary>
    <p class="note">Ollama is a free program that runs an AI on your own computer. Nothing is sent online. You only do this once. <b>Skip it any time:</b> the built-in parser and food database work without it. Ollama only helps when you word things in an unusual way, and it never makes up the nutrition numbers.</p>
    <ol>
      <li><b>Install it.</b> Go to <b>ollama.com/download</b>, download the Windows installer, run it and click Install. A little llama icon appears near the clock when it is running.</li>
      <li><b>Download a small model.</b> Press the Windows key, type <b>PowerShell</b>, press Enter, then paste this and press Enter (about 1.3 GB, wait for "success"):<pre>ollama pull llama3.2:1b</pre></li>
      <li><b>Let this website talk to it.</b> In the same PowerShell window paste this and press Enter:<pre>setx OLLAMA_ORIGINS "https://rjelsner06.github.io"</pre>Then quit Ollama (right-click the llama icon near the clock → Quit) and open it again from the Start menu. If you run Homebase from Live Server instead, use <b>http://127.0.0.1:5500</b> in place of the address above.</li>
      <li><b>Test it.</b> Keep Ollama running and press the button below. If your browser asks to allow access to devices on your network, click <b>Allow</b>.</li>
    </ol>
    <div class="ml-fb"><button type="button" class="btn small primary" data-ml="test">Test Ollama</button><label class="ml-ai"><input type="checkbox" data-mlc="useAI" ${cfg().useAI ? "checked" : ""}> Ask Ollama when a food isn't understood</label><label class="ml-ai">Model <input data-mlc="model" value="${esc(cfg().model)}" style="width:130px"></label></div>
    ${S.test ? `<p class="ml-msg">${esc(S.test)}</p>` : ""}
    <p class="note">Good to know: it works on the Windows laptop only (an iPhone can't reach it, so the phone uses the built-in list or you can add meals on the laptop and they sync). Ollama must be open when you press Estimate. Slower computers may take 10 to 30 seconds. You can change the model name above if you pulled a different one.</p></details>`;
  function render(force){
    const el = host(); if (!el || typeof page === "undefined" || page !== "meals") return;
    const a = document.activeElement; if (!force && a && el.contains(a) && a.matches("input,textarea,select")) return;
    const nowS = todayS();   // left open past midnight: a page that was on "today" moves to the new today (unless a food is being typed)
    if (!S.date || (S.date === S.lastToday && S.lastToday !== nowS && !S.draft)) S.date = nowS;
    S.lastToday = nowS;
    document.body.style.setProperty("--pc", COL.k);
    const g = cfg(), list = entries(S.date), t = sum(list), top = document.scrollingElement.scrollTop;
    el.innerHTML = `<div class="tr-top"><a class="btn small ml-back" href="#track">← Track</a><h2 class="tr-h">Meals <em>tracker</em></h2>
      <div class="ml-dn"><button type="button" class="btn small" data-ml="prev" aria-label="Previous day">‹</button><button type="button" class="btn small" data-ml="today">${esc(dayName(S.date))}</button><button type="button" class="btn small" data-ml="next" aria-label="Next day" ${S.date >= todayS() ? "disabled" : ""}>›</button></div></div>
      ${summaryHTML(t, g, list)}<div class="ml-cols">${addHTML()}${repeatHTML()}</div>
      <div class="ml-tabs ml-seg" role="tablist">${[["hist", "History"], ["macro", "Macros"], ["micro", "Micronutrients"], ["foods", "All foods"]].map(([k, n]) => `<button type="button" role="tab" data-ml="tab" data-v="${k}" aria-pressed="${S.tab === k}">${n}</button>`).join("")}</div>
      <div class="tile ml-tabbody">${S.tab === "hist" ? historyTab() : S.tab === "macro" ? macroTab(t, g) : S.tab === "foods" ? foodsTab() : microTab(t)}</div>${GUIDE}`;
    document.scrollingElement.scrollTop = top;
  }

  /* ---------------- actions ---------------- */
  const rowNut = r => Object.fromEntries(KEYS.map(k => [k, +r.nut[k] || 0]));
  function setDraft(rows, src){ S.draft = {rows, src}; S.msg = ""; }
  async function estimate(){
    const text = (host().querySelector("[data-mlt]") || {}).value || S.text; S.text = text;
    if (!text.trim()){ S.msg = "Type what you ate first."; return render(true); }
    syncCustom();
    let rows = FoodLib.parse(text), src = "Read by the built-in parser, numbers from the food database", note = "", aiFailed = false;
    if (cfg().useAI && (!rows.length || unknownCount(rows))){   // only bother Ollama when the instant parser couldn't place every food
      S.busy = true; S.msg = ""; S.draft = null; render(true);
      const ctl = new AbortController(); S.ctl = ctl; const warm = S.ol && S.ol.state === "ok", to = setTimeout(() => ctl.abort(), warm ? 45000 : 120000);
      S.el = 0; S.tick = setInterval(() => { S.el++; const b = host() && host().querySelector(".ml-prog"), f = host() && host().querySelector("[data-ml-form] button[type=submit]"); if (b) b.textContent = progText(); if (f) f.textContent = "Estimating… " + S.el + "s"; }, 1000);
      try {
        const ai = await askOllama(text, ctl.signal);
        if (ai.length && unknownCount(ai) < unknownCount(rows) || !rows.length){ rows = ai; src = `Split up by Ollama (${cfg().model}), numbers from the food database`; }
      }
      catch(e){ aiFailed = true; if (e.name === "AbortError"){ note = S.stopped ? "Stopped." : `Ollama took too long (over ${warm ? 45 : 120} seconds). `; if (!S.stopped) S.ol = {state:"slow", msg:'Too slow on this computer. Try a smaller model: run "ollama pull llama3.2:1b" and type llama3.2:1b in the Model box.'}; } else note = e.message + " "; }
      clearTimeout(to); clearInterval(S.tick);
    }
    S.ctl = null; S.busy = false;
    if (S.stopped){ S.stopped = false; S.msg = "Stopped."; return render(true); }
    if (!rows.length){ S.msg = note + "Couldn't find any foods in that. Try 'Type numbers myself'."; return render(true); }
    const unk = unknownCount(rows);
    setDraft(rows, src); S.draft.text = text; S.draft.builtin = aiFailed && unk > 0;
    S.msg = note + (unk ? `${unk} food${unk === 1 ? " isn't" : "s aren't"} in my food list (marked in orange). Type ${unk === 1 ? "its" : "their"} numbers once, then tap "Save as my food" so ${unk === 1 ? "it's" : "they're"} remembered next time.` : "") + (S.draft.builtin ? " Saved this way, Homebase will let Ollama retry it later when the laptop has it running." : ""); render(true);
  }
  /* "chicken 10 oz, no rice, add 1 banana": change amounts of foods in the saved meal, drop ones marked "no", add new ones */
  function applyTweak(text){
    const d = S.draft; if (!d) return; d.tw = text; const notes = [];
    const words = n => String(n).toLowerCase().split(/[^a-z]+/).filter(w => w.length > 2);
    const find = n => { const w = words(n); return d.rows.find(r => words(r.name).some(x => w.some(y => x === y || x.startsWith(y) || y.startsWith(x)))); };
    const setQty = (r, q, u) => { const old = +r.qty || 0, fd = r.food && FoodLib.byKey(r.food); r.qty = q; if (u) r.unit = u; r.edited = true;
      if (fd){ const o = FoodLib.nutFor(fd, q, r.unit, r.size); r.nut = o.nut; r.grams = o.grams; } else if (old > 0) KEYS.forEach(x => { r.nut[x] = r1(r.nut[x] * q / old); }); };
    for (let part of text.split(/,|;|\band\b|\n/i).map(x => x.trim()).filter(Boolean)){
      const no = part.match(/^(?:no|without|skip|remove|drop)\s+(.+)/i);
      if (no){ const r = find(no[1]); if (r){ d.rows.splice(d.rows.indexOf(r), 1); notes.push("removed " + r.name); } else notes.push(`couldn't find "${no[1]}"`); continue; }
      const add = /^(?:add|plus|extra|\+)\s*/i.test(part); part = part.replace(/^(?:add|plus|extra|\+)\s*/i, "");
      const rv = part.match(/^([a-z][a-z \-']*?)\s+(\d+(?:\.\d+)?(?:\/\d+)?)\s*([a-z]+)?$/i);   // "chicken 10 oz" -> "10 oz chicken"
      if (rv) part = `${rv[2]} ${rv[3] || ""} ${rv[1]}`.replace(/\s+/g, " ");
      const got = FoodLib.parse(part); if (!got.length){ notes.push(`couldn't read "${part}"`); continue; }
      for (const g of got){ const r = add ? null : find(g.name);
        if (r && !g.unknown){ setQty(r, +g.qty || r.qty, g.unit); notes.push(`${r.name} now ${r.qty} ${r.unit}`); }
        else { d.rows.push(g); notes.push("added " + g.name); } }
    }
    d.twMsg = notes.join("; "); d.tw = ""; render(true);
  }
  function commit(){
    const d = S.draft; if (!d) return;
    const rows = d.rows.filter(r => String(r.name).trim() || +r.nut.k), id0 = S.editId;
    if (!rows.length){ S.msg = "Nothing to add."; return render(true); }
    let list = entries(S.date).slice();
    const gid = d.builtin && !id0 && !rows.some(r => r.edited) ? uid2() : null;
    const mk = r => ({id:uid2(), meal:S.meal, name:String(r.name).trim() || "Food", qty:+r.qty || 1, unit:r.unit || "serving", nut:rowNut(r), t:Date.now(), ...(r.food ? {food:r.food, grams:r.grams || 0, size:r.size || ""} : {}), ...(r.pinned ? {pin:1} : {}), ...(gid ? {pend:{gid, text:d.text}} : {})});
    if (id0){ const i = list.findIndex(e => e.id === id0); const neu = rows.map(mk); neu[0].id = id0; list.splice(i < 0 ? list.length : i, 1, ...neu); }
    else list.push(...rows.map(mk));
    putEntries(S.date, list); S.draft = null; S.editId = null; S.text = ""; S.msg = ""; render(true);
    toast(`Added ${Math.round(sum(rows.map(r => ({nut:r.nut}))).k)} kcal`);
  }
  function addEntries(items, meal){   // copy items into the selected day/meal
    const list = entries(S.date).concat(items.map(e => ({id:uid2(), meal:meal || S.meal, name:e.name, qty:e.qty, unit:e.unit, nut:{...entryNut(e)}, ...(e.food ? {food:e.food, grams:e.grams || 0, size:e.size || ""} : {}), ...(e.pin ? {pin:1} : {}), t:Date.now()})));
    putEntries(S.date, list); render(true);
  }
  function rowChange(el){
    const row = el.closest("[data-i]"), r = S.draft.rows[+row.dataset.i], k = el.dataset.mlr;
    r.edited = true;
    if (k === "name"){ r.name = el.value; return; }
    if (k.startsWith("n:")){ r.pinned = true; r.nut[k.slice(2)] = Math.max(0, parseFloat(el.value) || 0); const was = r.unknown; r.unknown = false; refreshTotal(); if (was || !r.food) render(true); return; }
    const fd = r.food && FoodLib.byKey(r.food), redo = () => { const o = FoodLib.nutFor(fd, +r.qty || 0, r.unit, r.size); r.nut = o.nut; r.grams = o.grams; r.warn = [...(o.guess ? [`I'm guessing how much one ${r.unit} of this weighs. Check the amount.`] : []), ...FoodLib.check(r)]; };
    if (k === "qty"){ const q = Math.max(0, parseFloat(el.value) || 0), old = +r.qty || 0; r.qty = q;
      if (fd) redo(); else if (old > 0) KEYS.forEach(x => { r.nut[x] = r1(r.nut[x] * q / old); }); }
    else if (k === "unit"){ r.unit = el.value; if (fd) redo(); }
    render(true);
  }
  function refreshTotal(){
    const t = sum(S.draft.rows.map(r => ({nut:r.nut}))), el = host().querySelector(".ml-dt span"); if (el) el.innerHTML = `Total: <b>${Math.round(t.k)} kcal</b> · Protein ${r1(t.p)} g · Carbs ${r1(t.c)} g · Fat ${r1(t.f)} g`;
  }
  /* Phone entries that only got the built-in estimate are marked pend:{gid, text}. On a device where Ollama works,
     redo them with Ollama and swap in the better numbers. Fails quietly when Ollama isn't there (e.g. on the phone). */
  async function refine(manual){
    if (S.refining || !cfg().useAI || (!manual && Date.now() - (S.lastRefine || 0) < 60000)) return;
    const groups = new Map();
    for (const o of MealDays.all()) for (const e of ((o.d && o.d.entries) || [])) if (e.pend) groups.set(e.pend.gid, {day:o.id, text:e.pend.text});
    if (!groups.size) return;
    S.lastRefine = Date.now(); S.refining = true; if (manual) render(true);
    let done = 0, failed = "";
    try {
      for (const [gid, g] of groups){
        let rows; try { rows = await askOllama(g.text, tmo(120000)); } catch(e){ failed = e.message; break; }
        if (rows.every(r => r.unknown)) continue;
        const cur = entries(g.day), first = cur.findIndex(e => e.pend && e.pend.gid === gid); if (first < 0) continue;
        const old = cur[first], neu = rows.map((r, i) => ({id:i ? uid2() : old.id, meal:old.meal, name:r.name, qty:r.qty, unit:r.unit, nut:r.nut, ...(r.food ? {food:r.food, grams:r.grams || 0, size:r.size || ""} : {}), t:old.t}));
        putEntries(g.day, [...cur.slice(0, first), ...neu, ...cur.slice(first + 1).filter(e => !(e.pend && e.pend.gid === gid))]); done++;
      }
    } finally { S.refining = false; }
    if (done) toast(`Ollama refined ${done} meal ${done === 1 ? "entry" : "entries"}`);
    else if (manual && failed) S.msg = failed;
    render(true);
  }
  setTimeout(() => refine(), 9000); setInterval(() => refine(), 600000);
  const tmo = ms => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };
  /* Check = is it running, is the model downloaded. Then warm = load the model into memory so the first real estimate is quick. */
  async function checkOllama(full){
    const want = cfg().model, t0 = Date.now(); S.ol = {state:"checking"}; S.test = ""; render(true);
    let names;
    try {
      const r = await fetch(ollamaUrl() + "/api/tags", {signal:tmo(5000)}); if (!r.ok) throw new Error("status " + r.status);
      names = ((await r.json()).models || []).map(m => m.name);
    } catch(e){ S.ol = {state:"off", msg:"Can't reach Ollama. Check that it is running (llama icon near the clock), that you did step 3 of the guide and restarted Ollama, and that you're on the Windows laptop. An iPhone can't reach it."}; if (full) S.test = S.ol.msg; return render(true); }
    if (!names.some(n => n === want || n.split(":")[0] === want.split(":")[0])){ S.ol = {state:"nomodel", msg: names.length ? `"${want}" isn't downloaded. You have: ${names.join(", ")}. Type one of those in the Model box, or run: ollama pull ${want}` : `No models downloaded yet. Run: ollama pull ${want}`}; if (full) S.test = S.ol.msg; return render(true); }
    S.ol = {state:"loading", msg:"Ollama is running. Loading the model into memory…"}; render(true);
    try {
      const r = await fetch(ollamaUrl() + "/api/chat", {method:"POST", signal:tmo(150000), headers:{"content-type":"application/json"}, body:JSON.stringify({model:want, stream:false, keep_alive:"30m", messages:[{role:"user", content:"Say OK"}], options:{num_predict:5}})});
      if (r.status === 403) throw new Error("Ollama blocked this website. Set OLLAMA_ORIGINS (step 3), then restart Ollama.");
      if (!r.ok) throw new Error("Ollama answered with error " + r.status + ".");
      const sec = Math.round((Date.now() - t0) / 1000);
      if (sec > 40) S.ol = {state:"slow", msg:`It works but took ${sec}s just to say hello, so meals will be slow. Try a smaller model: run "ollama pull llama3.2:1b" and put llama3.2:1b in the Model box.`};
      else S.ol = {state:"ok", msg:"Ready"};
      if (full) S.test = sec > 40 ? S.ol.msg : `Works ✓ Ollama loaded "${want}" and answered in ${sec} second${sec === 1 ? "" : "s"}. It's now kept warm for 30 minutes, so meal estimates should be quick.`;
    } catch(e){
      const slow = e.name === "AbortError";
      S.ol = {state: slow ? "slow" : "off", msg: slow ? `Ollama is running but didn't answer in 2.5 minutes. "${want}" is probably too big for this computer. Try: ollama pull llama3.2:1b, then type llama3.2:1b in the Model box.` : e.message};
      if (full) S.test = S.ol.msg;
    }
    render(true);
  }
  const testOllama = () => checkOllama(true);
  let warmed = false;
  function warmUp(){ if (warmed || !cfg().useAI) return; warmed = true; checkOllama(false); }
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-ml]"), h = host(); if (!b || !h || !h.contains(b)) return;
    const k = b.dataset.ml, v = b.dataset.v;
    switch (k){
      case "meal": S.meal = v; break;
      case "tab": S.tab = v; break;
      case "prev": S.date = addDays(S.date, -1); S.draft = null; S.editId = null; break;
      case "next": if (S.date < todayS()) S.date = addDays(S.date, 1); S.draft = null; S.editId = null; break;
      case "today": S.date = todayS(); break;
      case "goto": S.date = b.dataset.d; S.draft = null; S.editId = null; document.scrollingElement.scrollTop = 0; break;
      case "goaledit": S.goalEdit = v; break;
      case "mealtog": S.open[v] = !S.open[v]; break;
      case "hopen": S.hopen[b.dataset.d] = !S.hopen[b.dataset.d]; break;
      case "hedit": case "hdel": { const d = b.dataset.d, list = entries(d), x = list.find(q => q.id === b.dataset.id); if (!x) return;
        if (k === "hdel"){ putEntries(d, list.filter(q => q.id !== x.id)); render(true); toast(`Removed ${x.name}`, () => { putEntries(d, [...entries(d), x]); render(true); }); return; }
        S.date = d; S.meal = x.meal; S.editId = x.id; setDraft([{name:x.name, qty:x.qty, unit:x.unit, size:x.size || "", food:x.food, grams:x.grams || 0, pinned:!!x.pin, nut:{...blankNut(), ...entryNut(x)}}], "Editing a saved entry"); document.scrollingElement.scrollTop = 0; break; }
      case "foodedit": S.foodEdit = b.dataset.key; break;
      case "fcancel": S.foodEdit = null; break;
      case "freset": { const o = MealFoods.all().find(q => q.d && q.d.ov && q.d.key === b.dataset.key); if (o) MealFoods.del(o.id); syncCustom(); S.foodEdit = null; toast("Back to the original numbers"); break; }
      case "manual": S.editId = null; setDraft([{name:"", qty:1, unit:"serving", nut:blankNut()}], "Typed by you"); break;
      case "rowadd": S.draft.rows.push({name:"", qty:1, unit:"serving", nut:blankNut()}); break;
      case "rowx": S.draft.rows.splice(+b.dataset.i, 1); if (!S.draft.rows.length){ S.draft = null; S.editId = null; } break;
      case "cancel": S.draft = null; S.editId = null; break;
      case "commit": return commit();
      case "stop": S.stopped = true; if (S.ctl) S.ctl.abort(); return;
      case "del": { const day = S.date, list = entries(day), x = list.find(q => q.id === b.dataset.id); putEntries(day, list.filter(q => q.id !== b.dataset.id)); render(true);
        if (x) toast(`Removed ${x.name}`, () => { putEntries(day, [...entries(day), x]); render(true); }); return; }
      case "edit": { const x = entries(S.date).find(q => q.id === b.dataset.id); if (!x) return; S.meal = x.meal; S.editId = x.id; setDraft([{name:x.name, qty:x.qty, unit:x.unit, size:x.size || "", food:x.food, grams:x.grams || 0, pinned:!!x.pin, nut:{...blankNut(), ...entryNut(x)}}], "Editing a saved entry"); S.tab = S.tab; break; }
      case "cp-meal": { const l = entries(addDays(S.date, -1)).filter(x => x.meal === S.meal); return addEntries(l); }
      case "cp-day": { const l = entries(addDays(S.date, -1)); const list = entries(S.date).concat(l.map(x => ({...x, id:uid2(), t:Date.now()}))); putEntries(S.date, list); break; }
      case "usesv": { const m = saved().find(x => x.id === b.dataset.id); if (!m) return; S.editId = null; setDraft(m.items.map(e => ({name:e.name, qty:e.qty, unit:e.unit, size:e.size || "", food:e.food, grams:e.grams || 0, pinned:!!e.pin, nut:{...blankNut(), ...entryNut(e)}})), `Saved meal "${m.name}"`); S.draft.sv = m.id; S.msg = ""; break; }
      case "addsv": { const m = saved().find(x => x.id === b.dataset.id); if (m) addEntries(m.items); return; }
      case "delsv": { const m = saved().find(x => x.id === b.dataset.id); MealSaved.del(b.dataset.id); render(true); if (m) toast(`Deleted saved meal ${m.name}`, () => { MealSaved.put(m.id, {v:1, name:m.name, meal:m.meal, items:m.items}); render(true); }); return; }
      case "recent": { const [n, q, u] = b.dataset.d.split("|"); const src = [...Array(14)].flatMap((_, i) => entries(addDays(S.date, -i))).find(x => x.name === n && String(x.qty) === q && x.unit === u); if (src) return addEntries([src]); return; }
      case "save": S.saveFor = v; S.saveName = ""; break;
      case "savex": S.saveFor = null; break;
      case "savefood": { const r = S.draft && S.draft.rows[+b.dataset.i], q = r && (+r.qty || 0), nm = r && String(r.name).trim().toLowerCase();
        if (!r || !nm || q <= 0){ S.msg = "Give it a name and an amount first."; break; }
        const per = {}; KEYS.forEach(x => { per[x] = r1((+r.nut[x] || 0) / q); }); const id = nm.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || uid2();
        MealFoods.put(id, {v:1, name:nm, unit:r.unit, per}); syncCustom(); r.food = "c:" + id; r.custom = true; r.pinned = false; r.unknown = false; r.warn = [];
        toast(`Saved "${nm}" to My foods`); break; }
      case "delfood": { const o = MealFoods.all().find(x => x.id === b.dataset.id); MealFoods.del(b.dataset.id); syncCustom(); render(true); if (o && o.d) toast(`Removed ${o.d.name} from My foods`, () => { MealFoods.put(o.id, o.d); syncCustom(); render(true); }); return; }
      case "test": return testOllama();
      case "refine": S.lastRefine = 0; refine(true); return;
    }
    render(true);
    if ((k === "edit" || k === "usesv" || k === "manual") && S.draft){ const a = host().querySelector(".ml-add"); if (a && a.getBoundingClientRect().top < 0) a.scrollIntoView({block:"start", behavior:"smooth"}); }
    if (k === "goaledit"){ const i = host().querySelector("[data-mlg]"); if (i){ i.focus(); i.select(); } }
    if (k === "save"){ const i = host().querySelector("[data-mlsn]"); if (i) i.focus(); }
  });
  document.addEventListener("submit", e => {
    const f = e.target.closest("[data-ml-form]"); if (!f || !host() || !host().contains(f)) return; e.preventDefault();
    if (f.dataset.mlForm === "est") return estimate();
    if (f.dataset.mlForm === "tweak"){ applyTweak((f.querySelector("[data-mltw]") || {}).value || ""); return; }
    if (f.dataset.mlForm === "food"){ const key = f.dataset.key, vals = {}; f.querySelectorAll("[data-mlf]").forEach(i => { vals[i.dataset.mlf] = Math.max(0, parseFloat(i.value) || 0); });
      if (key.startsWith("c:")){ const o = MealFoods.all().find(q => q.id === key.slice(2)); if (o && o.d) MealFoods.put(o.id, {...o.d, per:{...o.d.per, ...vals}}); }
      else { const n = FoodLib.KEYS.map(k => vals[k] || 0), old = MealFoods.all().find(q => q.d && q.d.ov && q.d.key === key); MealFoods.put(old ? old.id : "ov-" + slug(key), {v:1, ov:1, key, n}); }
      syncCustom(); S.foodEdit = null; render(true); toast("Saved. Past days using this food are updated too."); return; }
    const name = (f.querySelector("[data-mlsn]").value || "").trim(); if (!name) return;
    const items = entries(S.date).filter(x => x.meal === S.saveFor).map(x => ({name:x.name, qty:x.qty, unit:x.unit, nut:entryNut(x), ...(x.food ? {food:x.food, grams:x.grams || 0, size:x.size || ""} : {}), ...(x.pin ? {pin:1} : {})}));
    MealSaved.put(uid2(), {v:1, name, meal:S.saveFor, items}); S.saveFor = null; render(true); toast(`Saved "${name}"`);
  });
  document.addEventListener("change", e => {
    const h = host(); if (!h || !h.contains(e.target)) return; const t = e.target;
    if (t.dataset.mlr && S.draft) return rowChange(t);
    if (t.dataset.mlg){ const c = cfg(), k = t.dataset.mlg, v = Math.max(0, parseFloat(t.value) || 0), main = ["kcal", "p", "c", "f"].includes(k);
      MealCfg.put("cfg", main ? {...c, [k]:v} : {...c, g2:{...(c.g2 || {}), [k]:v}}); S.goalEdit = null; render(true); return; }
    if (t.dataset.mlfs){ S.fsort = t.value; render(true); return; }
    if (t.dataset.mlCmp){ const d = t.dataset.mlCmp; S.cmp = t.checked ? [...S.cmp.filter(x => x !== d), d].slice(-3) : S.cmp.filter(x => x !== d); render(true); return; }
    if (t.dataset.mlc){ const c = cfg(); MealCfg.put("cfg", {...c, [t.dataset.mlc]:t.type === "checkbox" ? t.checked : t.value.trim() || c.model}); render(true); }
  });
  document.addEventListener("toggle", e => { const t = e.target; if (t.classList && t.classList.contains("ml-more") && host() && host().contains(t)) S.moreOpen = t.open; }, true);
  document.addEventListener("input", e => { const t = e.target;
    if (t.matches && t.matches("[data-mlfq]") && host() && host().contains(t)){ S.fq = t.value; render(true); const i = host().querySelector("[data-mlfq]"); if (i){ i.focus(); i.setSelectionRange(i.value.length, i.value.length); } return; } if (t.matches && t.matches("[data-mlt]")) S.text = t.value; if (t.dataset && t.dataset.mlsn !== undefined) S.saveName = t.value;
    if (t.dataset && t.dataset.mlr && t.dataset.mlr.startsWith("n:") && S.draft){ const r = S.draft.rows[+t.closest("[data-i]").dataset.i]; r.nut[t.dataset.mlr.slice(2)] = Math.max(0, parseFloat(t.value) || 0); r.edited = true; r.pinned = true; refreshTotal(); } });
  document.addEventListener("focusout", e => { const t = e.target; if (t && t.dataset && t.dataset.mlg && S.goalEdit) setTimeout(() => { const a = document.activeElement; if (a && a.dataset && a.dataset.mlg) return; S.goalEdit = null; render(true); }, 150); });
  let subbed = false;
  function ensureSubs(){ if (subbed) return; subbed = true; for (const St of [MealDays, MealSaved, MealCfg, MealFoods]) St.subscribe(() => { syncCustom(); render(); refine(); }); }
  /* Tracker boxes: a day "lights up" when the calorie goal is hit (kcal), 80% of the priority vitamins are at their goal (vit),
     or 80% of the priority vitamins + minerals are (micro; sodium is a limit, not a target, so it is skipped; "Extended" nutrients are never counted).
     Tapping a box in Track sets a manual override stored on the day (mealOk / vitOk / microOk) so a day can be fixed by hand. */
  const GRP = {kcal:null, vit:["vit"], micro:["vit", "min"]};
  function metAuto(s, kind){
    const t = dayTotals(s); if (kind === "kcal") return cfg().kcal > 0 && t.k >= cfg().kcal;
    const ks = NUT.filter(n => GRP[kind].includes(n[4]) && n[0] !== "na").map(n => n[0]);
    const hit = ks.filter(k => goalOf(k) > 0 && t[k] >= goalOf(k)).length;   // counts as met once 80% of the main nutrients reach their goal
    return ks.length > 0 && hit >= Math.ceil(0.8 * ks.length);
  }
  const FLD = {kcal:"mealOk", vit:"vitOk", micro:"microOk"};
  const goalMet = (s, kind = "kcal") => { const o = (Daily.day(s) || {})[FLD[kind]]; return o === true || o === false ? o : metAuto(s, kind); };
  return {goalOf, goalMet, FLD, render: () => { ensureSubs(); syncCustom(); render(); refine(); warmUp(); }, parseBuiltIn, dayTotals, KEYS};
})();
