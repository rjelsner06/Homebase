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
  const customList = () => MealFoods.all().filter(o => o.d && !o.d.ov).map(o => ({...o.d, id:o.id}));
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
  const saved = () => MealSaved.all().filter(o => o.d).map(o => ({...o.d, id:o.id})).sort((a, b) => a.name.localeCompare(b.name));
  const uid2 = () => Math.random().toString(36).slice(2, 10);
  const pct = (v, goal) => goal > 0 ? Math.min(100, Math.round(100 * v / goal)) : 0;

  /* ---------------- page state ---------------- */
  const defMeal = () => { const h = new Date().getHours(); return h < 11 ? "breakfast" : h < 15 ? "lunch" : h < 21 ? "dinner" : "snack"; };
  const S = {date:null, meal:defMeal(), tab:"hist", mealUser:false, mult:{}, copyOpen:false, copyDate:"", text:"", draft:null, busy:false, msg:"", editId:null, saveFor:null, test:"", ctl:null, goalEdit:null, open:{}, moreOpen:false, myOpen:false, hopen:{}, cmp:[], fq:"", fsort:"az", foodEdit:null, folder:""};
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
  /* =====================================================================================================
     LOG-FIRST LAYOUT (Dec 25). Left: the logger (type a sentence, foods appear live, one tap to log) + today's meals.
     Right: calories ring + macros, vitamins, micronutrients, "still low" food ideas.
     ===================================================================================================== */
  /* Vitamins in order: A, B1-B12, C, D, E, K, then choline. Micronutrients (minerals) in alphabetical order. */
  const VITS = ["va", "b1", "b2", "b3", "b5", "b6", "b7", "b9", "b12", "vc", "vd", "e", "vk", "ch"];
  const MINS = ["ca", "cl", "cr", "cu", "io", "fe", "mg", "mn", "mo", "ph", "K", "se", "na", "zn"];
  const nutOf = k => NUT.find(n => n[0] === k);
  /* The nutrients that count: 7 vitamins and 7 minerals. Each one contributes min(100%, eaten / goal), so going over a goal never adds extra.
     The group percentage is the plain average of those 7. A day is "complete" at 80% or more (this is also what the Track tab records). */
  const MAINV = ["va", "b12", "vc", "vd", "e", "vk", "ch"], MAINM = ["ca", "io", "fe", "mg", "ph", "K", "zn"];
  const isMain = k => MAINV.includes(k) || MAINM.includes(k);
  /* Field order for entering a food: main vitamins, then main minerals, then everything else under "Other nutrients". */
  const mainKeys = () => [...MAINV, ...MAINM], otherKeys = () => KEYS.slice(4).filter(k => !isMain(k));
  const keyGrid = (keys, cell) => `<div class="ml-mg">${keys.map(k => cell(nutOf(k))).join("")}</div>`;
  const orderedGrids = cell => keyGrid(mainKeys(), cell) + `<h5 class="ml-oh">Other nutrients</h5>` + keyGrid(otherKeys(), cell);
  const grpPct = (t, keys) => { const ms = keys.filter(isMain); return ms.length ? ms.reduce((a, k) => a + (goalOf(k) > 0 ? Math.min(1, (t[k] || 0) / goalOf(k)) : 0), 0) / ms.length : 0; };
  const grpStat = (t, keys) => { const ms = keys.filter(isMain), hit = ms.filter(k => goalOf(k) > 0 && t[k] >= goalOf(k)).length, pc = Math.round(100 * grpPct(t, keys)); return {hit, n:ms.length, pc, ok:ms.length > 0 && pc >= 80}; };
  const goalTxt = k => S.goalEdit === k
    ? `<input type="number" min="0" step="any" inputmode="decimal" class="ml-gi" data-mlg="${gKey(k)}" value="${esc(goalOf(k))}" aria-label="Goal for ${k}">`
    : `<button type="button" class="ml-gb" data-ml="goaledit" data-v="${k}" title="Tap to change this goal">${fmtN(goalOf(k))} ${nutU(k)}</button>`;
  const mrow = (k, t) => `<div class="ml-mh2"><div class="t"><span>${nutOf(k)[1]}</span><span><b style="color:${COL[k]}">${fmtN(r1(t[k]))}</b> / ${goalTxt(k)}</span></div><div class="ml-bt"><i style="width:${pct(t[k], goalOf(k))}%;background:${COL[k]}"></i></div></div>`;
  function ringHTML(t, g){
    const left = g.kcal - t.k;
    return `<div class="ml-ring${left < 0 ? " over" : ""}" style="--v:${pct(t.k, g.kcal)}" role="img" aria-label="${Math.abs(Math.round(left))} calories ${left >= 0 ? "left" : "over"}"><div><b>${Math.abs(Math.round(left)).toLocaleString()}</b><span>kcal ${left >= 0 ? "left" : "over"}</span></div></div>`;
  }
  function metricsHTML(t, g){
    const pend = pendingCount();
    return `<div class="ml-card ml-metrics"><div class="ml-rm">${ringHTML(t, g)}<div class="ml-bars4">${["p", "c", "f", "fi"].map(k => mrow(k, t)).join("")}</div></div>
      <div class="ml-foot">${Math.round(t.k).toLocaleString()} of ${goalTxt("k")} eaten</div>
      ${pend ? `<p class="ml-msg">${pend} entr${pend === 1 ? "y is" : "ies are"} marked "~" (rough estimate). Ollama will refine ${pend === 1 ? "it" : "them"} when this is open on the laptop with Ollama running. <button type="button" class="btn small" data-ml="refine" ${S.refining ? "disabled" : ""}>${S.refining ? "Refining…" : "Refine now"}</button></p>` : ""}</div>`;
  }
  function microCard(t){
    const days = []; for (let i = 6; i >= 0; i--) days.push(dayTotals(addDays(S.date, -i)));
    const logged = days.filter(d => d.k), avg = {}; for (const k of KEYS) avg[k] = logged.length ? logged.reduce((a, d) => a + d[k], 0) / logged.length : 0;
    const col = (title, keys) => { const s = grpStat(t, keys); return `<div class="ml-mcol"><div class="ml-ch"><h4>${title}</h4><span class="ml-sc ${s.ok ? "ok" : ""}">${s.ok ? "✓ " : ""}${s.pc}% · ${s.hit} of ${s.n} at goal</span></div>${keys.map(k => microRow(nutOf(k), t, avg).replace('class="ml-mr"', `class="ml-mr${isMain(k) ? "" : " ext"}"`)).join("")}</div>`; };
    return `<div class="ml-card ml-micro"><div class="ml-two">${col("Vitamins", VITS)}${col("Micronutrients", MINS)}</div>
      <p class="note">${dayName(S.date)}: % of your daily goal. The percentage at the top of each column is the average of its 7 main nutrients (vitamins: A, B12, C, D, E, K, choline; micronutrients: calcium, iodine, iron, magnesium, phosphorus, potassium, zinc), each capped at 100%. 80% or more completes the day in Track. Dimmed rows are shown but not counted. Tap a goal to change it.</p></div>`;
  }
  /* "Still low today": common foods that would help the lowest nutrients. */
  const CAND = ["1/4 cup almonds", "1 cup spinach", "1 medium banana", "2 eggs", "1 cup milk", "1 cup greek yogurt", "4 oz beef", "1 cup broccoli", "1 medium orange", "2 tbsp peanut butter", "1/2 cup oats", "1/2 cup black beans", "1 oz cheese", "1 medium potato", "1/2 avocado", "1/2 cup lentils", "1 cup strawberries", "1 cup orange juice"];
  let candRows = null;
  const cands = () => candRows || (candRows = CAND.map(c => { try { return FoodLib.parse(c)[0]; } catch(e){ return null; } }).filter(r => r && !r.unknown && r.nut && r.nut.k > 0));
  /* foods R logs consistently: 3+ times in the last 30 days, at their usual amount */
  function consistentFoods(){
    const m = new Map();
    for (let i = 0; i < 30; i++) for (const e of entries(addDays(S.date, -i))){
      if (e.name === "Quick add" || e.pin) continue;
      const key = (e.food || String(e.name).toLowerCase()) + "|" + e.unit; let o = m.get(key); if (!o){ o = {e, n:0, q:{}}; m.set(key, o); }
      o.n++; o.q[e.qty] = (o.q[e.qty] || 0) + 1;
    }
    return [...m.values()].filter(o => o.n >= 3).map(o => { const q = +Object.entries(o.q).sort((a, b) => b[1] - a[1])[0][0], it = scaleItem(o.e, q / (+o.e.qty || 1)); return {name:it.name, qty:it.qty, unit:it.unit, food:it.food, grams:it.grams, size:it.size, nut:entryNut(it), n:o.n}; }).filter(r => r.nut.k > 0);
  }
  function gapList(t){
    if (!entries(S.date).length) return [];
    const low = [...VITS, ...MINS].filter(k => isMain(k) && goalOf(k) > 0).map(k => [k, t[k] / goalOf(k)]).filter(x => x[1] < 0.8).sort((a, b) => a[1] - b[1]).slice(0, 4), used = new Set(), out = [];
    const mine = consistentFoods(), mineNames = new Set(mine.map(r => String(r.name).toLowerCase()));
    const pick = (pool, k) => pool.filter(r => !used.has(r)).map(r => [r, (r.nut[k] || 0) / goalOf(k)]).sort((a, b) => b[1] - a[1])[0];
    for (const [k] of low){   // your usual foods first; other foods only when none of them gives a useful amount
      let best = pick(mine, k), mineOk = best && best[1] >= 0.12;
      if (!mineOk) best = pick(cands(), k);
      if (best && best[1] >= 0.12){ used.add(best[0]); out.push({r:best[0], k, p:Math.round(100 * best[1]), mine:mineOk}); }
    }
    const vk = low.length ? low[0][0] : null;   // one clearly labeled variety idea from outside your usual foods
    if (vk){ const v = pick(cands().filter(r => !mineNames.has(String(r.name).toLowerCase())), vk); if (v && v[1] >= 0.12) out.push({r:v[0], k:vk, p:Math.round(100 * v[1]), variety:true}); }
    return out;
  }
  function gapHTML(t){
    S.gapCache = gapList(t); if (!S.gapCache.length) return "";
    return `<div class="ml-card ml-gap"><div class="ml-gh2"><b>Still low today</b><span class="note">tap to add to ${MEALS.find(m => m[0] === S.meal)[1].toLowerCase()}</span></div><div class="ml-chips">${S.gapCache.map((g, i) => `<button type="button" class="btn small" data-ml="gap" data-i="${i}">${g.variety ? "<em>Variety</em> " : ""}${fmtN(g.r.qty)} ${esc(g.r.unit)} ${esc(g.r.name)} · +${esc(nutOf(g.k)[1].replace("Vitamin ", "Vit "))} ${g.p}%</button>`).join("")}</div></div>`;
  }
  /* streak: days in a row with something logged (today may still be empty) */
  function streak(){ let n = 0, d = todayS(); if (!entries(d).length) d = addDays(d, -1); while (entries(d).length && n < 400){ n++; d = addDays(d, -1); } return n; }
  /* frequent foods: ranked by how often + how often at this meal; uses your most common amount */
  function freqList(){
    const m = new Map();
    for (let i = 0; i < 30; i++) for (const e of entries(addDays(S.date, -i))){
      if (e.name === "Quick add") continue;
      const key = (e.food || String(e.name).toLowerCase()) + "|" + e.unit; let o = m.get(key); if (!o){ o = {e, n:0, nm:0, q:{}}; m.set(key, o); }
      o.n++; if (e.meal === S.meal) o.nm++; o.q[e.qty] = (o.q[e.qty] || 0) + 1;
    }
    return [...m.values()].map(o => { const q = +Object.entries(o.q).sort((a, b) => b[1] - a[1])[0][0]; return {...o, src:scaleItem(o.e, q / (+o.e.qty || 1)), score:o.nm * 2 + o.n}; }).sort((a, b) => b.score - a.score).slice(0, 6);
  }
  function scaleItem(e, f){
    const n = entryNut(e), nut = {}; KEYS.forEach(k => { nut[k] = r1((+n[k] || 0) * f); });
    return {...e, qty:r1((+e.qty || 1) * f), grams:e.grams ? r1(e.grams * f) : e.grams, nut};
  }
  const MULTS = [0.5, 0.75, 1, 1.5, 2];
  const multOf = id => S.mult[id] || 1;
  function quickHTML(){
    const nm = MEALS.find(m => m[0] === S.meal)[1].toLowerCase(), fr = S.freq = freqList(), sv = saved(), ye = entries(addDays(S.date, -1)).filter(e => e.meal === S.meal);
    return `<div class="ml-sub">Frequent at ${nm} <small class="note">one tap</small></div>
      ${fr.length ? `<div class="ml-qk">${fr.map((f, i) => `<button type="button" class="ml-qb" data-ml="freq" data-i="${i}" aria-label="Add ${esc(f.src.name)}"><span class="plus">+</span><span class="ml-qn"><b>${esc(f.src.name)}</b><small>${fmtN(f.src.qty)} ${esc(f.src.unit)}${f.n > 1 ? ` · ${f.n}× lately` : ""}</small></span><span class="ml-qk2">${Math.round(entryNut(f.src).k || 0)}</span></button>`).join("")}</div>` : `<p class="note">Foods you log will show up here, ranked by how often you eat them.</p>`}
      ${sv.length ? `<div class="ml-sub">Saved meals <small class="note">tap + to add, tap the name to change an item first</small></div><div class="ml-qk">${sv.map(m => { const mu = multOf(m.id), tot = Math.round(sum(m.items.map(x => scaleItem(x, mu))).k);
        return `<div class="ml-qb sv"><button type="button" class="plus" data-ml="addsv" data-id="${esc(m.id)}" aria-label="Add ${esc(m.name)}">+</button><button type="button" class="ml-qn" data-ml="usesv" data-id="${esc(m.id)}"><b>${esc(m.name)}</b><small>${m.items.length} item${m.items.length === 1 ? "" : "s"}</small></button>
        <span class="ml-st sm"><button type="button" data-ml="mult" data-id="${esc(m.id)}" data-d="-1" aria-label="Smaller">−</button><span>${mu}×</span><button type="button" data-ml="mult" data-id="${esc(m.id)}" data-d="1" aria-label="Bigger">+</button></span><span class="ml-qk2">${tot}</span><button type="button" class="dl-x" data-ml="delsv" data-id="${esc(m.id)}" aria-label="Delete saved meal ${esc(m.name)}">×</button></div>`; }).join("")}</div>` : ""}
      <div class="ml-chips"><button type="button" class="btn small" data-ml="cp-meal" ${ye.length ? "" : "disabled"}>Copy yesterday's ${nm}${ye.length ? ` (${Math.round(sum(ye).k)} kcal)` : ""}</button><button type="button" class="btn small" data-ml="copyopen" aria-expanded="${!!S.copyOpen}">Copy from another date…</button></div>
      ${S.copyOpen ? `<div class="ml-copy"><input type="date" data-mlcd value="${esc(S.copyDate || addDays(S.date, -1))}" max="${todayS()}" aria-label="Date to copy from"><button type="button" class="btn small" data-ml="cp-from" data-v="meal">Copy its ${nm}</button><button type="button" class="btn small" data-ml="cp-from" data-v="day">Copy the whole day</button></div>` : ""}`;
  }
  /* quick add: "600", "lunch 600", "600 kcal" -> one calories-only row */
  function quickAdd(t){
    const m = t.match(/^(?:(breakfast|lunch|dinner|snack)\s+)?(\d{2,4})\s*(?:kcal|cal|calories)?$/i); if (!m) return null;
    if (m[1]){ S.meal = m[1].toLowerCase(); S.mealUser = true; }
    return {name:"Quick add", qty:1, unit:"serving", nut:{...blankNut(), k:+m[2]}, pinned:true, edited:true, unknown:false, warn:[]};
  }
  const STEP = {each:1, slice:1, serving:1, scoop:1, handful:1, cup:.25, tbsp:.5, tsp:.5, oz:1, g:25, ml:25, lb:.25};
  function qtyTo(r, q){
    const old = +r.qty || 0, fd = r.food && FoodLib.byKey(r.food); r.qty = q; r.edited = true;
    if (fd){ const o = FoodLib.nutFor(fd, q, r.unit, r.size); r.nut = o.nut; r.grams = o.grams; r.warn = [...(o.guess ? [`I'm guessing how much one ${r.unit} of this weighs. Check the amount.`] : []), ...FoodLib.check(r)]; }
    else if (old > 0) KEYS.forEach(x => { r.nut[x] = r1(r.nut[x] * q / old); });
  }
  function trayRow(r, i){
    if (r.unknown || r.full) return rowHTML(r, i);
    const guess = (r.warn || []).length > 0, lbl = r.custom ? `<span class="ver">mine</span>` : r.food && !guess ? `<span class="ver">✓ food list</span>` : `<span class="ver e">~ estimate</span>`;
    return `<div class="ml-lr" data-i="${i}"><span class="dot ${guess || !r.food && !r.custom ? "a" : "g"}"></span><div class="ml-ln"><b>${esc(r.name)}</b><small>${r.grams ? Math.round(r.grams) + " g · " : ""}${lbl} · <button type="button" class="linkb" data-ml="rowfull" data-i="${i}">edit numbers</button></small></div>
      <span class="ml-st"><button type="button" data-ml="qdn" data-i="${i}" aria-label="Less">−</button><input type="number" step="any" min="0" inputmode="decimal" data-mlr="qty" value="${esc(r.qty)}" aria-label="Amount"><button type="button" data-ml="qup" data-i="${i}" aria-label="More">+</button></span>
      ${unitSel(r.unit, 'data-mlr="unit"')}<b class="ml-lk">${Math.round(r.nut.k || 0)}</b><button type="button" class="dl-x" data-ml="rowx" data-i="${i}" aria-label="Remove ${esc(r.name)}">×</button>
      ${(r.warn || []).map(w => `<small class="ml-hint">⚠ ${esc(w)}</small>`).join("")}</div>`;
  }
  function liveHTML(){
    const d = S.draft; if (!d) return S.msg ? `<p class="ml-msg">${esc(S.msg)}</p>` : "";
    const t = sum(d.rows.map(r => ({nut:r.nut}))), nm = MEALS.find(m => m[0] === S.meal)[1], unk = d.rows.filter(r => r.unknown).length;
    return `<div class="ml-tray"><div class="ml-dh"><b>${d.quick ? "Edit entry" : S.editId ? "Edit entry" : d.live ? "Reads as you type" : "Check the estimate"}</b><span class="note">${esc(d.src)}. Use − + to change an amount.</span></div>
      ${d.sv ? `<form class="ml-tweak" data-ml-form="tweak"><label>What's different today?<input data-mltw placeholder="e.g. chicken 10 oz, no rice, add 1 banana" value="${esc(d.tw || "")}" autocomplete="off"></label><button type="submit" class="btn small">Apply</button></form>${d.twMsg ? `<p class="note">${esc(d.twMsg)}</p>` : ""}` : ""}
      ${d.rows.map(trayRow).join("")}
      ${unk ? `<p class="ml-msg">${unk} food${unk === 1 ? " isn't" : "s aren't"} in my list. Type ${unk === 1 ? "its" : "their"} numbers, or ${cfg().useAI ? `<button type="button" class="linkb" data-ml="askai">ask the AI to read it</button>` : "tap Log anyway"}.</p>` : ""}
      ${S.msg ? `<p class="ml-msg">${esc(S.msg)}</p>` : ""}
      <button type="button" class="ml-go" data-ml="commit">${d.quick ? "✓ Confirm amount" : S.editId ? "Save changes" : `Log ${Math.round(t.k)} kcal to ${nm}${S.date === todayS() ? "" : " · " + dateLbl(S.date)}`}</button>
      <div class="ml-dt"><span class="note">P ${r1(t.p)} g · C ${r1(t.c)} g · F ${r1(t.f)} g · Fiber ${r1(t.fi)} g</span><span><button type="button" class="linkb" data-ml="rowadd">+ Add food</button> <button type="button" class="linkb" data-ml="cancel">${d.quick ? "Keep as is" : "Cancel"}</button></span></div></div>`;
  }
  const pillsHTML = () => MEALS.map(([k, n]) => `<button type="button" data-ml="meal" data-v="${k}" aria-pressed="${S.meal === k}">${n}</button>`).join("") + (S.mealUser ? "" : `<small class="ml-auto">auto by time</small>`);

  /* "Add new food": name + what the numbers are for (1 cup, 1 each, 100 g...) + calories/macros, vitamins and minerals optional. Saved to My foods. */
  function newFoodHTML(where){
    if (!S.nf || S.nf.where !== where) return `<button type="button" class="btn small primary ml-nfb" data-ml="nfopen" data-v="${where}">+ Add new food</button>`;
    const num = (k, l) => `<label>${l}<input type="number" step="any" min="0" inputmode="decimal" data-nf="${k}" placeholder="0"></label>`;
    return `<form class="ml-nf" data-ml-form="newfood"><div class="ml-dh"><b>Add a new food</b><span class="note">Type the numbers for ONE serving (e.g. 1 cup, 1 each, 100 g, from the label). Leave unknown boxes empty.</span></div>
      <label>Food name<input data-nf="name" placeholder="e.g. greek yogurt vanilla" autocomplete="off" required></label>
      <div class="ml-nfr"><label>Numbers are for 1<select data-nf="unit">${UNITS.map(u => `<option${u === "serving" ? " selected" : ""}>${u}</option>`).join("")}</select></label></div>
      <div class="ml-nn">${num("k", "Calories")}${num("p", "Protein (g)")}${num("c", "Carbs (g)")}${num("f", "Fat (g)")}</div>
      <details class="ml-more"><summary>Vitamins and minerals (optional)</summary>${orderedGrids(([k, n, u]) => num(k, `${n} (${u})`))}</details>
      ${S.nf.msg ? `<p class="ml-msg">${esc(S.nf.msg)}</p>` : ""}
      <div class="ml-fb"><button class="btn small primary" type="submit">Save food</button><button type="button" class="btn small ghost" data-ml="nfclose">Cancel</button></div></form>`;
  }
  function loggerHTML(){
    return `<div class="ml-card ml-add"><div class="ml-seg ml-pills" role="group" aria-label="Meal">${pillsHTML()}</div>
      <div class="ml-nfrow">${newFoodHTML("logger")}</div><form data-ml-form="est" class="ml-form"><div class="ml-ta">${micOK() ? `<button type="button" class="ml-mic${S.listening ? " on" : ""}" data-ml="mic" aria-pressed="${!!S.listening}" aria-label="${S.listening ? "Stop listening" : "Speak what you ate"}" title="${S.listening ? "Tap to stop" : "Speak what you ate"}">${S.listening ? "■" : "🎤"}</button>` : ""}<textarea data-mlt rows="2" placeholder="What did you eat? e.g. 3 eggs, 2 toast with butter, large banana. Or just “lunch 600”." aria-label="What did you eat?" enterkeyhint="done">${esc(S.text)}</textarea></div>${S.listening ? `<p class="note ml-tiny">Listening… say it like “two eggs and a banana”. The words appear above so you can fix them before logging.</p>` : S.micMsg ? `<p class="note ml-tiny">${esc(S.micMsg)}</p>` : ""}
      ${S.busy ? `<div class="ml-fb"><span class="ml-msg ml-prog">${esc(progText())}</span><button type="button" class="btn small" data-ml="stop">Stop</button></div>` : ""}</form>
      <div class="ml-live">${liveHTML()}</div>
      ${quickHTML()}<p class="note ml-tiny">${cfg().useAI ? "Reads it instantly. Asks Ollama only if a food isn't understood." : "Using the built-in food list."} <button type="button" class="linkb" data-ml="manual">Enter calories, macros and vitamins myself (no food needed)</button></p></div>`;
  }
  function paint(){
    const h = host(); if (!h) return; const a = h.querySelector(".ml-live"), p = h.querySelector(".ml-pills");
    if (a) a.innerHTML = liveHTML(); if (p) p.innerHTML = pillsHTML();
  }
  function liveParse(text){
    S.text = text; if (S.editId) return; const t = text.trim();
    if (!t){ if (S.draft && S.draft.live) S.draft = null; S.msg = ""; return paint(); }
    if (S.draft && S.draft.live && S.draft.text === t) return;
    syncCustom(); const qa = quickAdd(t), rows = qa ? [qa] : FoodLib.parse(t);
    if (!rows.length){ if (S.draft && S.draft.live) S.draft = null; S.msg = ""; return paint(); }
    S.draft = {rows, src:qa ? "Quick add, calories only" : "Numbers from the food list", live:true, text:t}; S.msg = ""; paint();
  }
  function todayCard(list){ return `<div class="ml-card ml-day"><div class="ml-sub" style="margin:0 0 4px">${dayName(S.date)}</div><div class="ml-meals">${mealRowsHTML(list)}</div></div>`; }
  function myFoodsHTML(){
    const cl = customList(); if (!cl.length) return "";
    return `<details class="tile ml-guide ml-mine"${S.myOpen ? " open" : ""}><summary>My foods (${cl.length})</summary><div class="ml-chips" style="margin-top:8px">${cl.map(c => `<span class="ml-sv"><span class="btn small" title="per 1 ${esc(c.unit)}">${esc(c.name)} · ${Math.round(c.per.k)} kcal/${esc(c.unit)}</span><button type="button" class="dl-x" data-ml="delfood" data-id="${esc(c.id)}" aria-label="Remove ${esc(c.name)}">×</button></span>`).join("")}</div></details>`;
  }
  function stripHTML(t){
    const v = grpStat(t, VITS), m = grpStat(t, MINS), bar = s => `<div class="ml-bt"><i style="width:${s.pc}%;background:${s.ok ? "var(--ok)" : "#FB923C"}"></i></div>`;
    return `<div class="ml-card ml-strip"><div><div class="ml-sh"><span>Vitamins</span><b class="${v.ok ? "ok" : ""}">${v.ok ? "✓ " : ""}${v.pc}%</b></div>${bar(v)}</div><div><div class="ml-sh"><span>Micronutrients</span><b class="${m.ok ? "ok" : ""}">${m.ok ? "✓ " : ""}${m.pc}%</b></div>${bar(m)}</div></div>`;
  }
  const unitSel = (u, attrs) => `<select ${attrs} aria-label="Unit">${[...new Set([...UNITS, u])].map(x => `<option${x === u ? " selected" : ""}>${esc(x)}</option>`).join("")}</select>`;
  const MAINK = [["k", "Calories"], ["p", "Protein (g)"], ["c", "Carbs (g)"], ["f", "Fat (g)"]];
  function rowHTML(r, i){
    return `<div class="ml-row${r.unknown ? " unk" : ""}" data-i="${i}">
      <input class="ml-nm" data-mlr="name" value="${esc(r.name)}" aria-label="Food name" placeholder="name (optional)">
      <span class="ml-qu"><input type="number" step="any" min="0" inputmode="decimal" data-mlr="qty" value="${esc(r.qty)}" aria-label="Amount">${unitSel(r.unit, 'data-mlr="unit"')}</span>
      <span class="ml-nn">${MAINK.map(([k, l]) => `<label>${l}<input type="number" step="any" min="0" inputmode="decimal" data-mlr="n:${k}" value="${esc(r.nut[k])}" aria-label="${l}"></label>`).join("")}</span>
      <details class="ml-more"${S.moreOpen ? " open" : ""}><summary>More</summary>${orderedGrids(([k, n, u]) => `<label>${n} (${u})<input type="number" step="any" min="0" inputmode="decimal" data-mlr="n:${k}" value="${esc(r.nut[k])}"></label>`)}</details>
      <button type="button" class="dl-x" data-ml="rowx" data-i="${i}" aria-label="Remove">×</button>
      ${r.unknown ? `<small class="ml-hint bad">I don't know this food yet. Type its numbers above (for the amount shown), then tap "Save as my food" and I'll remember it.</small>` : ""}
      ${(r.warn || []).map(w => `<small class="ml-hint">⚠ ${esc(w)}</small>`).join("")}
      ${!r.custom && String(r.name).trim() && +r.nut.k > 0 && (r.unknown === false || r.edited || !r.food) ? `<button type="button" class="linkb ml-sf2" data-ml="savefood" data-i="${i}">Save as my food</button>` : ""}</div>`;
  }
  /* ---- Ollama status: always visible, always says what is wrong in plain words ---- */
  const S_LABEL = {unknown:["Ollama: not checked yet", "gray"], checking:["Ollama: checking…", "gray"], loading:["Ollama: connected, loading the AI (first time takes a minute)…", "amber"], ok:["Ollama: ready ✓", "green"], slow:["Ollama: working but slow", "amber"], off:["Ollama: not reachable", "red"], nomodel:["Ollama: model missing", "red"], disabled:["Ollama: turned off (using built-in list)", "gray"]};
  function statusHTML(){
    const st = cfg().useAI ? (S.ol && S.ol.state) || "unknown" : "disabled", [l, c] = S_LABEL[st] || S_LABEL.unknown;
    return `<p class="ml-stat ${c}"><i></i><span>${esc(l)}</span><button type="button" class="linkb" data-ml="test">Test</button>${S.ol && S.ol.msg && st !== "ok" && st !== "disabled" ? `<small>${esc(S.ol.msg)}</small>` : ""}</p>`;
  }
  const progText = () => (S.el || 0) < 8 ? "Asking Ollama…" : (S.el || 0) < 30 ? `Still working (${S.el}s). Normal if the AI is loading for the first time.` : `Still waiting (${S.el}s). Ollama is slow on this computer. It will give up soon and use the built-in list; press Stop to skip the wait.`;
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
    for (const fd of [...customList().map(c => FoodLib.byKey("c:" + c.id)), ...FoodLib.FOODS]){ if (!fd) continue; const key = fd.key || fd.names[0]; if (seen.has(key)) continue; seen.add(key); if (q ? fd.names.some(n => n.includes(q)) || (fd.folder && fd.folder.toLowerCase().includes(q)) : S.folder ? fd.folder === S.folder : !fd.folder) list.push(fd); }
    list.sort(S.fsort === "kcal" ? (a, b) => per(b, "k") - per(a, "k") : S.fsort === "pro" ? (a, b) => per(b, "p") - per(a, "p") : S.fsort === "edit" ? (a, b) => (b.edited ? 1 : 0) - (a.edited ? 1 : 0) || a.names[0].localeCompare(b.names[0]) : (a, b) => a.names[0].localeCompare(b.names[0]));
    const shown = list;
    const folders = [...new Set(FoodLib.FOODS.map(fd => fd.folder).filter(Boolean))].sort();
    const folderRows = q || S.folder ? "" : folders.map(fo => `<div class="ml-fr ml-fold"><div class="ml-fn"><b>${esc(fo)}</b> <span class="ml-bdg">folder</span></div><span class="m">${FoodLib.FOODS.filter(fd => fd.folder === fo).length} foods, vitamins and minerals estimated</span><button type="button" class="btn small" data-ml="openfolder" data-folder="${esc(fo)}">Open</button></div>`).join("");
    const folderBack = S.folder && !q ? `<div class="ml-fr ml-fold"><button type="button" class="btn small" data-ml="openfolder" data-folder="">Back to all foods</button><div class="ml-fn"><b>${esc(S.folder)}</b> <span class="ml-bdg">folder</span></div></div>` : "";
    return `<div class="ml-pane">${newFoodHTML("foods")}<h3>All foods <small class="note">fix a food and every day you logged with it updates</small></h3>
      <div class="ml-fb"><input data-mlfq type="search" placeholder="Search foods (egg, rice, chicken…)" value="${esc(S.fq)}" aria-label="Search foods" style="flex:1;min-width:180px">
      <select data-mlfs aria-label="Sort">${[["az", "A to Z"], ["kcal", "Most calories"], ["pro", "Most protein"], ["edit", "Edited first"]].map(([v, n]) => `<option value="${v}"${S.fsort === v ? " selected" : ""}>${n}</option>`).join("")}</select></div>
      <p class="note">Built-in foods are listed per 100 g (about 3.5 oz). Your own foods ("My foods") are per saved unit. ${list.length} found.</p>
      <div class="ml-fl">${folderBack}${folderRows}${shown.map(fd => { const key = fd.key || fd.names[0];
        return S.foodEdit === key ? foodEditHTML(fd, key) : `<div class="ml-fr"><div class="ml-fn"><b>${esc(fd.names[0])}</b>${fd.edited ? ` <span class="ml-bdg">edited</span>` : ""}${fd.custom ? ` <span class="ml-bdg">mine</span>` : ""}${fd.folder && q ? ` <span class="ml-bdg">${esc(fd.folder)}</span>` : ""}${fd.reg ? ` <span class="ml-bdg" title="${esc(fd.src)}">${fd.est ? "estimate" : "sourced"}</span>` : ""}</div><span class="m">${Math.round(per(fd, "k"))} kcal · ${r1(per(fd, "p"))}P · ${r1(per(fd, "c"))}C · ${r1(per(fd, "f"))}F${fd.custom ? " per " + esc(fd.unit) : ""}</span><button type="button" class="btn small" data-ml="foodedit" data-key="${esc(key)}">Edit</button></div>`; }).join("") || `<p class="note">No food matches that.</p>`}</div></div>`;
  }
  function foodEditHTML(fd, key){
    const hint = fd.custom ? `Numbers for 1 ${esc(fd.unit)}.` : `Numbers per 100 g.${fd.i ? ` One item or slice weighs about ${fd.i} g.` : ""}${fd.c ? ` One cup weighs about ${fd.c} g.` : ""}`;
    return `<form class="ml-fe" data-ml-form="food" data-key="${esc(key)}"><div class="ml-dh"><b>${esc(fd.names[0])}</b><span class="note">${hint} Leave a box at 0 if you don't know it.</span>${fd.reg ? `<span class="note"><b>Source${fd.est ? " (estimate)" : ""}:</b> ${esc(fd.src)}${fd.unk && fd.unk.length ? ` Unknown, counted as 0: ${fd.unk.map(k => (nutOf(k) || [0, k])[1]).join(", ")}.` : ""}</span>` : ""}</div>
      ${keyGrid(KEYS.slice(0, 4), ([k, n, u]) => `<label>${n} (${u})<input type="number" step="any" min="0" inputmode="decimal" data-mlf="${k}" value="${r1(per(fd, k))}"></label>`)}${orderedGrids(([k, n, u]) => `<label>${n} (${u})<input type="number" step="any" min="0" inputmode="decimal" data-mlf="${k}" value="${r1(per(fd, k))}"></label>`)}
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
    return `<div class="ml-mr" title="7-day average: ${fmtN(r1(avg[k] || 0))} ${u}${k === "na" ? ". Lower is better; under the limit is green." : ""}"><div class="ml-mrh"><button type="button" class="ml-nb" data-ml="nutdrop" data-v="${k}" aria-expanded="${!!(S.nutOpen || {})[k]}" title="Tap to see which foods gave you this">${(S.nutOpen || {})[k] ? "▾" : "▸"} ${n}</button><span><b style="color:${c}">${p}%</b> <span class="m">${fmtN(r1(v))} /</span> ${S.goalEdit === k ? `<input type="number" min="0" step="any" inputmode="decimal" class="ml-gi" data-mlg="${gKey(k)}" value="${esc(goal)}" aria-label="Goal for ${esc(n)}">` : `<button type="button" class="ml-gb" data-ml="goaledit" data-v="${k}" title="Tap to change this goal">${fmtN(goal)} ${u}</button>`}</span></div><div class="ml-bt thin"><i style="width:${Math.min(100, p)}%;background:${c}"></i></div>${(S.nutOpen || {})[k] ? sourcesHTML(k, u, goal) : ""}</div>`;
  }
  /* which of the day's foods supplied this nutrient: highest first, same food logged twice is merged */
  function sourcesHTML(k, u, goal){
    const m = new Map(); for (const e of entries(S.date)){ const a = +entryNut(e)[k] || 0; if (a <= 0) continue; const key = String(e.name).toLowerCase(); m.set(key, {name:e.name, a:(m.get(key) || {a:0}).a + a}); }
    const l = [...m.values()].sort((x, y) => y.a - x.a);
    return `<ul class="ml-src">${l.length ? l.map(x => `<li><span>${esc(x.name)}</span><span><b>${fmtN(r1(x.a))} ${u}</b>${goal > 0 ? ` · ${Math.round(100 * x.a / goal)}%` : ""}</span></li>`).join("") : `<li class="m">Nothing logged today has any of this.</li>`}</ul>`;
  }
    const GUIDE = `<details class="tile ml-guide"><summary>Set up Ollama so meals are estimated by AI (Windows, free, about 10 minutes)</summary>
    <p class="note">Ollama is a free program that runs an AI on your own computer. Nothing is sent online. You only do this once. <b>Skip it any time:</b> the built-in parser and food database work without it. Ollama only helps when you word things in an unusual way, and it never makes up the nutrition numbers.</p>
    <ol>
      <li><b>Install it.</b> Go to <b>ollama.com/download</b>, download the Windows installer, run it and click Install. A little llama icon appears near the clock when it is running.</li>
      <li><b>Download a small model.</b> Press the Windows key, type <b>PowerShell</b>, press Enter, then paste this and press Enter (about 1.3 GB, wait for "success"):<pre>ollama pull llama3.2:1b</pre></li>
      <li><b>Let this website talk to it.</b> In the same PowerShell window paste this and press Enter:<pre>setx OLLAMA_ORIGINS "https://rjelsner06.github.io"</pre>Then quit Ollama (right-click the llama icon near the clock → Quit) and open it again from the Start menu. If you run Homebase from Live Server instead, use <b>http://127.0.0.1:5500</b> in place of the address above.</li>
      <li><b>Test it.</b> Keep Ollama running and press the button below. If your browser asks to allow access to devices on your network, click <b>Allow</b>.</li>
    </ol>
    ${statusHTML()}<div class="ml-fb"><button type="button" class="btn small primary" data-ml="test">Test Ollama</button><label class="ml-ai"><input type="checkbox" data-mlc="useAI" ${cfg().useAI ? "checked" : ""}> Ask Ollama when a food isn't understood</label><label class="ml-ai">Model <input data-mlc="model" value="${esc(cfg().model)}" style="width:130px"></label></div>
    ${S.test ? `<p class="ml-msg">${esc(S.test)}</p>` : ""}
    <p class="note">Good to know: it works on the Windows laptop only (an iPhone can't reach it, so the phone uses the built-in list or you can add meals on the laptop and they sync). Ollama must be open when you press Estimate. Slower computers may take 10 to 30 seconds. You can change the model name above if you pulled a different one.</p></details>`;
  function render(force){
    const el = host(); if (!el || typeof page === "undefined" || page !== "meals") return;
    const a = document.activeElement; if (!force && a && el.contains(a) && a.matches("input,textarea,select")) return;
    const nowS = todayS();   // left open past midnight: a page that was on "today" moves to the new today (unless a food is being typed)
    if (!S.date || (S.date === S.lastToday && S.lastToday !== nowS && !S.draft)) S.date = nowS;
    S.lastToday = nowS; if (!S.mealUser) S.meal = defMeal();
    document.body.style.setProperty("--pc", COL.k);
    const g = cfg(), list = entries(S.date), t = sum(list), top = document.scrollingElement.scrollTop;
    el.innerHTML = `<div class="tr-top"><a class="btn small ml-back" href="#track">← Track</a><h2 class="tr-h">Meals <em>tracker</em></h2>${streak() ? `<span class="ml-streak" title="Days in a row with food logged">🔥 ${streak()}</span>` : ""}
      <div class="ml-dn"><button type="button" class="btn small" data-ml="prev" aria-label="Previous day">‹</button><button type="button" class="btn small" data-ml="today">${esc(dayName(S.date))}</button><button type="button" class="btn small" data-ml="next" aria-label="Next day" ${S.date >= todayS() ? "disabled" : ""}>›</button></div></div>
      ${stripHTML(t)}
      <div class="ml-main"><div class="ml-l">${loggerHTML()}${todayCard(list)}</div><div class="ml-r">${metricsHTML(t, g)}${gapHTML(t)}</div>${microCard(t)}</div>
      <div class="ml-tabs ml-seg" role="tablist">${[["hist", "History"], ["macro", "Macros"], ["foods", "All foods"]].map(([k, n]) => `<button type="button" role="tab" data-ml="tab" data-v="${k}" aria-pressed="${S.tab === k}">${n}</button>`).join("")}</div>
      <div class="tile ml-tabbody">${S.tab === "macro" ? macroTab(t, g) : S.tab === "foods" ? foodsTab() : historyTab()}</div>${myFoodsHTML()}${GUIDE}`;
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
    const typed = !!d.live; putEntries(S.date, list); S.draft = null; S.editId = null; S.text = ""; S.msg = ""; render(true);
    if (typed){ const ta = host().querySelector("[data-mlt]"); if (ta) ta.focus(); }
    toast(`Added ${Math.round(sum(rows.map(r => ({nut:r.nut}))).k)} kcal`);
  }
  function addEntries(items, meal, label){   // copy items into the selected day/meal, with Undo
    const day = S.date, add = items.map(e => ({id:uid2(), meal:meal || e.meal || S.meal, name:e.name, qty:e.qty, unit:e.unit, nut:{...entryNut(e)}, ...(e.food ? {food:e.food, grams:e.grams || 0, size:e.size || ""} : {}), ...(e.pin ? {pin:1} : {}), t:Date.now()}));
    putEntries(day, entries(day).concat(add)); render(true);
    toast(label || `Added ${Math.round(sum(add).k)} kcal`, () => { const ids = new Set(add.map(x => x.id)); putEntries(day, entries(day).filter(x => !ids.has(x.id))); render(true); });
  }
  const mkEntry = (r, meal) => ({id:uid2(), meal, name:String(r.name).trim() || "Food", qty:+r.qty || 1, unit:r.unit || "serving", nut:rowNut(r), t:Date.now(), ...(r.food ? {food:r.food, grams:r.grams || 0, size:r.size || ""} : {}), ...(r.pinned ? {pin:1} : {})});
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
    const go = host().querySelector(".ml-go"); if (go) go.textContent = go.textContent.replace(/Log \d+ kcal/, `Log ${Math.round(t.k)} kcal`);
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

  /* ---- Voice: the browser's own speech-to-text (Web Speech API) fills the box; nothing is logged until you review it ---- */
  const SR = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
  const micOK = () => !!SR;
  const NUMW = {zero:0, one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10, eleven:11, twelve:12, thirteen:13, fourteen:14, fifteen:15, sixteen:16, seventeen:17, eighteen:18, nineteen:19, twenty:20, thirty:30, forty:40, fifty:50, sixty:60, seventy:70, eighty:80, ninety:90};
  /* Spoken words to what the parser reads: fillers removed, "two" -> 2, "a half cup" -> 1/2 cup, "two and a half" -> 2.5 */
  function cleanSpeech(t){
    t = " " + String(t).toLowerCase().replace(/[.!?]+/g, " ").replace(/\s+/g, " ") + " ";
    t = t.replace(/\b(?:um+|uh+|uhm|er+|erm|hmm+|ah+|you know|i mean|i guess|basically|actually|i had|i ate|i have had|i just had|for breakfast i had|for lunch i had|for dinner i had)\b/g, " ");
    t = t.replace(/\b(?:like|so|well|okay|ok)\b(?= (?:\d|a |an |one|two|three|four|five|six|seven|eight|nine|ten|half|some))/g, " ");
    const nw = Object.keys(NUMW).join("|");
    t = t.replace(new RegExp(`\\b(${nw})[ -](one|two|three|four|five|six|seven|eight|nine)\\b`, "g"), (m, a, b) => NUMW[a] >= 20 && NUMW[a] % 10 === 0 ? NUMW[a] + NUMW[b] : m);
    t = t.replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+) and (?:a )?half\b/g, (m, a) => (NUMW[a] != null ? NUMW[a] : +a) + .5);
    t = t.replace(/\b(?:a|one) half\b|\bhalf an?\b|\bhalf of an?\b|\bhalf\b/g, "1/2").replace(/\b(?:a|one) quarter\b|\bquarter\b/g, "1/4").replace(/\bthree quarters?\b/g, "3/4").replace(/\ba third\b/g, "1/3").replace(/\ba couple of\b|\bcouple of\b|\ba couple\b/g, "2");
    t = t.replace(new RegExp(`\\b(${nw})\\b`, "g"), m => NUMW[m]);
    t = t.replace(/\b(\d+) (\d)\b/g, (m, a, b) => +a >= 20 && +a % 10 === 0 && +b < 10 ? String(+a + +b) : m);
    t = t.replace(/(\d)\s*(?:and a half)\b/g, "$1.5").replace(/\b(\d+(?:\.\d+)?)\s+point\s+(\d+)\b/g, "$1.$2").replace(/\bfor\s+(?=\d)/g, ", ");
    t = t.replace(/(^|[ ,])(?:like|so|well|okay|ok)(?= (?:\d|1\/|a |an |some))/g, "$1");
    return t.replace(/\s+,/g, ",").replace(/\s+/g, " ").replace(/^[\s,]+|[\s,]+$/g, "");
  }
  let rec = null;
  function stopMic(){ if (rec){ try { rec.stop(); } catch(e){} } }
  function startMic(){
    if (!SR) return;
    if (S.listening) return stopMic();
    S.micMsg = ""; let heard = "";
    try { rec = new SR(); } catch(e){ S.micMsg = "Voice isn't available in this browser."; return render(true); }
    rec.lang = navigator.language || "en-US"; rec.interimResults = false; rec.continuous = false; rec.maxAlternatives = 1;
    rec.onresult = ev => { for (let i = ev.resultIndex; i < ev.results.length; i++) if (ev.results[i].isFinal) heard += " " + ev.results[i][0].transcript; };
    rec.onerror = ev => { S.micMsg = ev.error === "not-allowed" || ev.error === "service-not-allowed" ? "Microphone is blocked. Allow it for this site in your browser settings, then try again." : ev.error === "no-speech" ? "I didn't hear anything. Tap the mic and try again." : ev.error === "network" ? "Voice needs an internet connection." : ev.error === "aborted" ? "" : "Voice didn't work (" + ev.error + "). You can still type."; };
    rec.onend = () => {
      S.listening = false; rec = null; const c = cleanSpeech(heard);
      if (c){ const base = (S.text || "").trim(); S.text = base ? base + ", " + c : c; S.micMsg = ""; render(true); liveParse(S.text); const ta = host() && host().querySelector("[data-mlt]"); if (ta) ta.value = S.text; }
      else render(true);
    };
    try { rec.start(); S.listening = true; } catch(e){ S.micMsg = "Couldn't start the microphone."; rec = null; }
    render(true);
  }
  /* open the edit view for a just-logged frequent food; closes by itself after 30 s if left alone (the entry stays) */
  function quickEdit(x){
    S.meal = x.meal; S.editId = x.id; setDraft([{name:x.name, qty:x.qty, unit:x.unit, size:x.size || "", food:x.food, grams:x.grams || 0, pinned:!!x.pin, nut:{...blankNut(), ...entryNut(x)}}], "Added. Change the amount if today was different, then tap ✓");
    S.draft.quick = true; clearTimeout(S.quickT);
    S.quickT = setTimeout(() => { if (S.editId === x.id && S.draft && S.draft.quick && !S.draft.rows.some(r => r.edited)){ S.draft = null; S.editId = null; render(true); } }, 30000);
    render(true);
  }
  let warmed = false;
  function warmUp(){ if (warmed || !cfg().useAI) return; warmed = true; checkOllama(false); }
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-ml]"), h = host(); if (!b || !h || !h.contains(b)) return;
    const k = b.dataset.ml, v = b.dataset.v;
    switch (k){
      case "meal": S.meal = v; S.mealUser = true; break;
      case "tab": S.tab = v; break;
      case "freq": { const f = (S.freq || [])[+b.dataset.i]; if (f){ addEntries([f.src], S.meal); const l = entries(S.date), x = l[l.length - 1]; if (x) quickEdit(x); } return; }
      case "mic": return startMic();
      case "nutdrop": S.nutOpen = {...(S.nutOpen || {}), [v]: !(S.nutOpen || {})[v]}; break;
      case "gap": { const g = (S.gapCache || [])[+b.dataset.i]; if (g){ const e = mkEntry(g.r, S.meal); addEntries([e], S.meal, `Added ${g.r.name} · ${Math.round(e.nut.k)} kcal`); } return; }
      case "mult": { const id = b.dataset.id, i = MULTS.indexOf(multOf(id)); S.mult[id] = MULTS[Math.max(0, Math.min(MULTS.length - 1, i + +b.dataset.d))]; break; }
      case "copyopen": S.copyOpen = !S.copyOpen; break;
      case "cp-from": { const inp = host().querySelector("[data-mlcd]"), d = inp && inp.value; if (!d || d === S.date){ toast("Pick a different date first"); return; } S.copyDate = d;
        const all = entries(d), l = b.dataset.v === "meal" ? all.filter(x => x.meal === S.meal) : all; if (!l.length){ toast("Nothing was logged then"); return; }
        S.copyOpen = false; return addEntries(l, b.dataset.v === "meal" ? S.meal : null); }
      case "qdn": case "qup": { const r = S.draft && S.draft.rows[+b.dataset.i]; if (!r) return; const st = STEP[r.unit] || 1, q = Math.max(st / 2, r1((+r.qty || 0) + (k === "qup" ? st : -st))); qtyTo(r, q); break; }
      case "rowfull": { const r = S.draft && S.draft.rows[+b.dataset.i]; if (r) r.full = true; break; }
      case "askai": return estimate();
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
      case "nfopen": S.nf = {where:v}; break;
      case "nfclose": S.nf = null; break;
      case "foodedit": S.foodEdit = b.dataset.key; break;
      case "openfolder": S.folder = b.dataset.folder || ""; S.fq = ""; S.foodEdit = null; break;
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
      case "usesv": { const m = saved().find(x => x.id === b.dataset.id); if (!m) return; S.editId = null; const mu = multOf(m.id); setDraft(m.items.map(x => mu === 1 ? x : scaleItem(x, mu)).map(e => ({name:e.name, qty:e.qty, unit:e.unit, size:e.size || "", food:e.food, grams:e.grams || 0, pinned:!!e.pin, nut:{...blankNut(), ...entryNut(e)}})), `Saved meal "${m.name}"`); S.draft.sv = m.id; S.msg = ""; break; }
      case "addsv": { const m = saved().find(x => x.id === b.dataset.id); if (m){ const mu = multOf(m.id); addEntries(m.items.map(x => mu === 1 ? x : scaleItem(x, mu)), S.meal, `Added ${m.name}${mu === 1 ? "" : " " + mu + "×"} · ${Math.round(sum(m.items.map(x => scaleItem(x, mu))).k)} kcal`); } return; }
      case "delsv": { const m = saved().find(x => x.id === b.dataset.id); MealSaved.del(b.dataset.id); render(true); if (m) toast(`Deleted saved meal ${m.name}`, () => { MealSaved.put(m.id, {v:1, name:m.name, meal:m.meal, items:m.items}); render(true); }); return; }
      case "recent-old": { const [n, q, u] = b.dataset.d.split("|"); const src = [...Array(14)].flatMap((_, i) => entries(addDays(S.date, -i))).find(x => x.name === n && String(x.qty) === q && x.unit === u); if (src) return addEntries([src]); return; }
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
    if (f.dataset.mlForm === "newfood"){
      const g = k => (f.querySelector(`[data-nf="${k}"]`) || {}).value, name = String(g("name") || "").trim().toLowerCase(), unit = g("unit") || "serving", per = {};
      if (!name){ S.nf.msg = "Give the food a name."; return render(true); }
      KEYS.forEach(k => { per[k] = Math.max(0, parseFloat(g(k)) || 0); });
      if (!KEYS.some(k => per[k] > 0)){ S.nf.msg = "Add at least one number (calories, a macro, a vitamin or a mineral)."; return render(true); }
      if (!(per.k > 0)) per.k = Math.round(per.p * 4 + per.c * 4 + per.f * 9);
      const id = slug(name) || uid2(); MealFoods.put(id, {v:1, name, unit, per}); syncCustom(); S.nf = null; S.fq = name; S.myOpen = true; render(true); const mine = host() && host().querySelector(".ml-mine"); if (mine && mine.scrollIntoView) mine.scrollIntoView({block:"nearest", behavior:"smooth"}); toast(`Saved "${name}" to My foods (open at the bottom of the page). Type it in the food box to log it.`); return; }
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
    if (t.dataset.mlfs !== undefined){ S.fsort = t.value; render(true); return; }
    if (t.dataset.mlCmp){ const d = t.dataset.mlCmp; S.cmp = t.checked ? [...S.cmp.filter(x => x !== d), d].slice(-3) : S.cmp.filter(x => x !== d); render(true); return; }
    if (t.dataset.mlc){ const c = cfg(); MealCfg.put("cfg", {...c, [t.dataset.mlc]:t.type === "checkbox" ? t.checked : t.value.trim() || c.model}); render(true); }
  });
  document.addEventListener("toggle", e => { const t = e.target; if (t.classList && t.classList.contains("ml-more") && host() && host().contains(t)) S.moreOpen = t.open; if (t.classList && t.classList.contains("ml-mine") && host() && host().contains(t)) S.myOpen = t.open; }, true);
  document.addEventListener("input", e => { const t = e.target;
    if (t.matches && t.matches("[data-mlfq]") && host() && host().contains(t)){ S.fq = t.value; render(true); const i = host().querySelector("[data-mlfq]"); if (i){ i.focus(); i.setSelectionRange(i.value.length, i.value.length); } return; } if (t.matches && t.matches("[data-mlt]") && host() && host().contains(t)) liveParse(t.value); if (t.dataset && t.dataset.mlsn !== undefined) S.saveName = t.value;
    if (t.dataset && t.dataset.mlr && t.dataset.mlr.startsWith("n:") && S.draft){ const r = S.draft.rows[+t.closest("[data-i]").dataset.i]; r.nut[t.dataset.mlr.slice(2)] = Math.max(0, parseFloat(t.value) || 0); r.edited = true; r.pinned = true; refreshTotal(); } });
  document.addEventListener("keydown", e => {   // Enter in the food box: log it (or ask the AI first if a food isn't in the list)
    const t = e.target; if (!(t && t.matches && t.matches("[data-mlt]")) || e.key !== "Enter" || e.shiftKey || e.isComposing || !host() || !host().contains(t)) return;
    e.preventDefault(); liveParse(t.value);
    if (S.draft && S.draft.rows.length && !S.draft.rows.some(r => r.unknown)) commit(); else if (t.value.trim()) estimate();
  });
  document.addEventListener("focusout", e => { const t = e.target; if (t && t.dataset && t.dataset.mlg && S.goalEdit) setTimeout(() => { const a = document.activeElement; if (a && a.dataset && a.dataset.mlg) return; S.goalEdit = null; render(true); }, 150); });
  let subbed = false;
  function ensureSubs(){ if (subbed) return; subbed = true; for (const St of [MealDays, MealSaved, MealCfg, MealFoods]) St.subscribe(() => { syncCustom(); render(); refine(); }); }
  /* Tracker boxes: a day "lights up" when the calorie goal is hit (kcal), the average of the 7 main vitamins (each capped at 100%) reaches 80% (vit), or the same for the 7 main minerals (micro).
     Tapping a box in Track sets a manual override stored on the day (mealOk / vitOk / microOk) so a day can be fixed by hand. */
  const GRP = {vit:MAINV, micro:MAINM};
  const pctOf = (s, kind) => { const t = dayTotals(s); return t.k > 0 && GRP[kind] ? Math.round(100 * grpPct(t, GRP[kind])) : null; };   // null = nothing logged that day
  function metAuto(s, kind){
    const t = dayTotals(s); if (kind === "kcal") return cfg().kcal > 0 && t.k >= cfg().kcal;
    const p = pctOf(s, kind); return p != null && p >= 80;
  }
  const FLD = {kcal:"mealOk", vit:"vitOk", micro:"microOk"};
  const goalMet = (s, kind = "kcal") => { const o = (Daily.day(s) || {})[FLD[kind]]; return o === true || o === false ? o : metAuto(s, kind); };
  return {goalOf, goalMet, pctOf, FLD, render: () => { ensureSubs(); syncCustom(); render(); refine(); warmUp(); }, parseBuiltIn, dayTotals, KEYS};
})();
