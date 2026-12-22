/* Homebase: TRENDS. One page per tracked thing (water, sleep, weight, meals, piano, reading, habits) showing a glowing
   trend line, 7/30/90-day range and a few stats. Reads the same daily logs the Today page and Dashboard write.
   Pages that aren't built yet (goals, wishlist, money, career, deadlines) show a placeholder. */
const Trends = (() => {
  const OZ = 29.5735;
  const habitMin = (d, id) => { const v = d.habits && d.habits[id]; return v === true ? 1 : Number(v) || 0; };
  const hab = id => Daily.habits().find(h => h.id === id);
  const M = {
    water:  {name:"Water",  color:"#38BDF8", unit:"oz",  goal:() => Daily.cfg().waterGoal / OZ, val:d => d.water ? d.water / OZ : null, agg:"avg"},
    sleep:  {name:"Sleep",  color:"#818CF8", unit:"h",   goal:() => 8,  val:d => d.sleep != null ? d.sleep : null, agg:"avg"},
    weight: {name:"Weight", color:"#F472B6", unit:"",    val:d => d.weight != null ? d.weight : null, agg:"avg"},
    meals:  {name:"Meals",  color:"#FACC15", unit:"kcal", val:(d, s) => { const k = typeof Meals !== "undefined" ? Meals.dayTotals(s).k : 0; return k ? Math.round(k) : null; }, agg:"avg"},
    piano:  {name:"Piano",  color:"#4ADE80", unit:"min", val:d => habitMin(d, "piano") || null, agg:"sum", habit:"piano"},
    reading:{name:"Reading",color:"#FB923C", unit:"min", val:d => habitMin(d, "read") || null, agg:"sum", habit:"read"},
    habits: {name:"Habits", color:"#A3E635", unit:"done", val:d => { const n = Object.keys(d.habits || {}).filter(k => d.habits[k]).length; return n || null; }, agg:"avg"},
  };
  const SOON = {study:["Study","#4ADE80"], classes:["Classes","#38BDF8"], focus:["Focus","#FACC15"], goals:["Goals","#FF3B1F"], wishlist:["Wishlist","#F87171"], money:["Money","#4ADE80"], career:["Career","#38BDF8"], deadlines:["Deadlines","#F87171"], readlist:["Reading list","#FB923C"]};
  const IDS = ["track", "review", ...Object.keys(M), ...Object.keys(SOON)];
  let range = 30;
  const f1 = n => (Math.round(n * 10) / 10).toLocaleString();

  function series(m, n){
    const t = todayS(), pts = [];
    for (let i = n - 1; i >= 0; i--){ const s = addDays(t, -i), v = m.val(Daily.day(s), s); pts.push({s, v}); }
    return pts;
  }
  function chart(pts, color, goal){
    const W = 800, H = 220, P = 26, vs = pts.filter(p => p.v != null).map(p => p.v);
    if (!vs.length) return `<div class="tr-empty">No data in this range yet. Log it from Today or the quick log bar.</div>`;
    let lo = Math.min(...vs, goal ?? Infinity), hi = Math.max(...vs, goal ?? -Infinity); if (lo === hi){ lo -= 1; hi += 1; }
    const pad = (hi - lo) * .15; lo -= pad; hi += pad;
    const x = i => P + (W - 2 * P) * (pts.length === 1 ? .5 : i / (pts.length - 1)), y = v => H - P - (H - 2 * P) * (v - lo) / (hi - lo);
    const seg = []; let cur = [];
    pts.forEach((p, i) => { if (p.v == null){ if (cur.length) seg.push(cur); cur = []; } else cur.push([x(i), y(p.v), p]); }); if (cur.length) seg.push(cur);
    const path = c => c.map((q, i) => (i ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1)).join(" ");
    const id = "g" + color.slice(1);
    return `<svg class="tr-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Trend chart">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
      ${[0, .5, 1].map(k => `<line x1="${P}" x2="${W - P}" y1="${P + (H - 2 * P) * k}" y2="${P + (H - 2 * P) * k}" stroke="#222"/>`).join("")}
      ${goal != null ? `<line x1="${P}" x2="${W - P}" y1="${y(goal)}" y2="${y(goal)}" stroke="#555" stroke-dasharray="5 5"/>` : ""}
      ${seg.map(c => c.length > 1 ? `<path d="${path(c)} L${c[c.length - 1][0]} ${H - P} L${c[0][0]} ${H - P}Z" fill="url(#${id})"/><path d="${path(c)}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" style="filter:drop-shadow(0 0 6px ${color})"/>` : "").join("")}
      ${seg.flat().map(q => `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="${pts.length > 45 ? 2 : 3.5}" fill="#0E0E0E" stroke="${color}" stroke-width="2"><title>${q[2].s}: ${f1(q[2].v)}</title></circle>`).join("")}
    </svg><div class="tr-ax"><span>${pts[0].s.slice(5)}</span><span>${pts[pts.length - 1].s.slice(5)}</span></div>`;
  }
  function weekSeries(n){
    const L = Daily.liftDates(), ws0 = ymd(weekStart(new Date())), k = Math.max(2, Math.round(n / 7)), out = [];
    for (let i = k - 1; i >= 0; i--){ const w = addDays(ws0, -7 * i); let c = 0; for (let j = 0; j < 7; j++){ const s = addDays(w, j); if (s <= todayS() && Daily.workoutDone(s, L)) c++; } out.push({s:w, v:c}); }
    return out;
  }
  function miniCard(id, m, pts, big, sub, link){
    return `<a class="tile tr-mini" href="${link || "#" + id}" style="--k:${m.color}"><div class="tr-mh"><b>${m.name}</b><span>${sub}</span></div><div class="tr-big" style="color:${m.color}">${big}</div>${chart(pts, m.color, m.goal ? m.goal() : null)}</a>`;
  }
  /* ---- type in or fix any past day: pick what, pick a date, type the value ---- */
  const lf = {k:"weight", date:null, v:""};
  const kinds = () => [["weight", "Weight"], ["sleep", "Sleep (hours)"], ["water", "Water (" + Daily.cfg().wunit + ")"], ...Daily.habits().map(h => ["h:" + h.id, h.name + (h.step ? " (min)" : " (done?)")])];
  function curVal(k, s){
    const d = Daily.day(s);
    if (k === "weight") return d.weight != null ? String(d.weight) : "";
    if (k === "sleep") return d.sleep != null ? String(Math.round(d.sleep * 100) / 100) : "";
    if (k === "water") return d.water ? String(Math.round(Daily.cfg().wunit === "oz" ? d.water / OZ : d.water)) : "";
    const h = hab(k.slice(2)), v = d.habits && d.habits[h.id]; return h && h.step ? (typeof v === "number" ? String(v) : v ? String(h.step) : "") : (v ? "1" : "");
  }
  function logPanel(){
    if (!lf.date) lf.date = todayS();
    if (!kinds().some(([k]) => k === lf.k)) lf.k = "weight";
    const isChk = lf.k.startsWith("h:") && !(hab(lf.k.slice(2)) || {}).step;
    return `<div class="tile tr-log"><b>Fix a past day</b>
      <select data-lf="k" aria-label="What to log">${kinds().map(([k, n]) => `<option value="${esc(k)}"${k === lf.k ? " selected" : ""}>${esc(n)}</option>`).join("")}</select>
      <input type="date" data-lf="date" max="${todayS()}" value="${lf.date}" aria-label="Date">
      <span data-lfval>${isChk ? `<label class="tr-chk"><input type="checkbox" data-lf="chk"${curVal(lf.k, lf.date) ? " checked" : ""}> Done that day</label>` : `<input type="number" step="any" inputmode="decimal" data-lf="v" placeholder="value" value="${esc(curVal(lf.k, lf.date))}" aria-label="Value">`}</span>
      <button type="button" class="btn small primary" data-lfsave>Save</button><button type="button" class="btn small" data-lfclear>Clear that day</button><span class="note" data-lfmsg></span></div>`;
  }
  function lfWrite(clear){
    const s = lf.date, d = Daily.day(s), k = lf.k, box = $("#trk"), vEl = box.querySelector('[data-lf="v"]'), cEl = box.querySelector('[data-lf="chk"]');
    const raw = vEl ? vEl.value.trim() : "", n = parseFloat(raw), c = cEl ? cEl.checked : false;
    if (!clear && !cEl && !(n >= 0)) return "Type a number first.";
    d.habits = {...(d.habits || {})};
    if (k === "weight"){ if (clear) d.weight = null; else { d.weight = n; d.wunit = d.wunit || "lb"; } }
    else if (k === "sleep"){ if (clear){ d.sleep = null; delete d.bed; delete d.wake; } else { d.sleep = Math.round(Math.min(n, 24) * 100) / 100; delete d.bed; delete d.wake; } }
    else if (k === "water"){ d.water = clear ? 0 : Math.round(Daily.cfg().wunit === "oz" ? n * OZ : n); }
    else { const h = hab(k.slice(2)); if (!h) return "That habit is gone."; if (clear || (cEl ? !c : n === 0)) delete d.habits[h.id]; else d.habits[h.id] = h.step ? n : true; }
    Daily.putDay(s, d); return clear ? "Cleared." : "Saved ✓";
  }
  /* Changing the date or kind redraws ONLY the little log box, and never while a box in it is being typed in
     (redrawing the whole page used to knock the cursor out of the value box after the first digit). */
  function refreshLog(){
    const box = $("#trk").querySelector(".tr-log"); if (!box) return;
    const t = document.createElement("div"); t.innerHTML = logPanel();
    const n = t.querySelector("[data-lfval]"), o = box.querySelector("[data-lfval]");
    if (n && o) o.innerHTML = n.innerHTML;   // only the value box; the date box is never touched
    const k = box.querySelector('[data-lf="k"]'); if (k) k.value = lf.k;
  }
  document.addEventListener("change", e => {
    const f = e.target.closest("[data-lf]"); if (!f || !$("#trk").contains(f)) return;
    if (f.dataset.lf === "k") lf.k = f.value; else if (f.dataset.lf === "date" && f.value) lf.date = f.value; else return;
    refreshLog();
  });
  document.addEventListener("click", e => {
    const sv = e.target.closest("[data-lfsave],[data-lfclear]"); if (!sv || !$("#trk").contains(sv)) return;
    const msg = lfWrite(!!sv.hasAttribute("data-lfclear"));
    const m = $("#trk").querySelector("[data-lfmsg]"); if (m) m.textContent = msg;
  });
  /* ---- check-box grids (template B): 7 big boxes for a week, 5 rows of 7 for a month, a 13-week heatmap for 90 days ---- */
  const DOW = ["S", "M", "T", "W", "T", "F", "S"];
  const views = () => (Daily.cfg().views) || {};
  const viewOf = (key, dflt) => views()[key] || dflt;
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function gridHTML(doneFn, color, tapKey){
    const t = todayS(), n = range, dn = s => parseYmd(s).getDate(),
      cell = (s, txt) => `<${tapKey ? "button type=\"button\" data-gtap=\"" + tapKey + "|" + s + "\"" : "div"} class="gx${doneFn(s) ? " on" : ""}${s === t ? " now" : ""}" title="${s}" aria-label="${s}">${txt == null ? "" : txt}</${tapKey ? "button" : "div"}>`;
    /* every box says which day it is, so looking back you can spot patterns (weekday letter + day of month) */
    if (n <= 7){ const ds = Array.from({length:7}, (_, i) => addDays(t, i - 6));
      return `<div class="gx-g g7">${ds.map(s => cell(s, dn(s))).join("")}${ds.map(s => `<i class="gx-l">${DOW[wdOf(s)]}</i>`).join("")}</div>`; }
    /* month and 90 days: columns = weekdays / weeks, starting on a Sunday so the S M T W T F S header lines up */
    const back = n <= 30 ? 34 : 90, first = addDays(t, -back), start = addDays(first, -wdOf(first)), len = daysBetween(start, t) + 1, ds = Array.from({length:len}, (_, i) => addDays(start, i));
    if (n <= 30)
      return `<div class="gx-g g7 gm">${DOW.map(d => `<i class="gx-l">${d}</i>`).join("")}${ds.map(s => s < first ? `<i class="gx-e"></i>` : cell(s, dn(s))).join("")}</div>`;
    const weeks = Math.ceil(len / 7), mon = Array.from({length:weeks}, (_, w) => { const d1 = ds.slice(w * 7, w * 7 + 7).find(x => x >= first && dn(x) === 1); return d1 ? MON[parseYmd(d1).getMonth()] : ""; });
    return `<div class="gx-mo" style="grid-template-columns:repeat(${weeks},1fr)">${mon.map(m => `<i>${m}</i>`).join("")}</div><div class="gx-g gh">${ds.map(s => s < first ? `<i class="gx-e"></i>` : cell(s, null)).join("")}</div>`;
  }
  const daysBetween = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 86400000);
  const wdOf = s => parseYmd(s).getDay();
  function addTrackerForm(){
    const COL = ["#FB923C", "#38BDF8", "#4ADE80", "#F472B6", "#A78BFA", "#FACC15"];
    if (!lf.adding) return `<button type="button" class="tile tr-addbtn" data-tradd>＋ Add a tracker</button>`;
    return `<form class="tile tr-addf" data-trform><h3>Add a tracker</h3><input name="n" maxlength="30" placeholder="Name, e.g. Vitamins" aria-label="Tracker name" required>
      <div class="tr-opt"><small>WHAT DO YOU LOG?</small><label><input type="radio" name="t" value="yn" checked> Done / not done</label><label><input type="radio" name="t" value="min"> Minutes</label></div>
      <div class="tr-opt"><small>COLOR</small>${COL.map((c, i) => `<label class="tr-sw" style="background:${c}"><input type="radio" name="c" value="${c}"${i ? "" : " checked"}></label>`).join("")}</div>
      <div><button class="btn small primary" type="submit">Add tracker</button> <button class="btn small" type="button" data-tradd="0">Cancel</button></div></form>`;
  }
  document.addEventListener("click", e => {
    const host = $("#trk"); if (!host || !host.contains(e.target)) return;
    const pk = e.target.closest("[data-lfpick]"), gt = e.target.closest("[data-gtap]"), ad = e.target.closest("[data-tradd]"), tx = e.target.closest("[data-trx]"), td = e.target.closest("[data-trdel]");
    if (tx){ const k = tx.dataset.trx; openRows.has(k) ? openRows.delete(k) : openRows.add(k); render(); return; }
    if (td){ const h = Habits.get(td.dataset.trdel); if (h){ Habits.put(td.dataset.trdel, {...h, deleted:true}); toast(`Removed "${h.name}".`, () => Habits.put(td.dataset.trdel, {...h, deleted:false})); } return; }
    if (pk){ e.preventDefault(); const [pk1, pk2] = pk.dataset.lfpick.split("|"); lf.k = pk1; if (pk2) lf.date = pk2; render(); const lg = host.querySelector(".tr-log"); if (lg){ lg.scrollIntoView({behavior:"smooth", block:"center"}); const i = lg.querySelector('[data-lf="v"],[data-lf="chk"]'); if (i) i.focus({preventScroll:true}); } return; }
    if (ad){ lf.adding = ad.dataset.tradd !== "0"; render(); return; }
    if (vw){ e.preventDefault(); const [k, v] = vw.dataset.vw.split("|");
      if (k.startsWith("h:")){ const h = Habits.get(k.slice(2)); if (h) Habits.put(k.slice(2), {...h, view:v}); }
      else Daily.setCfg({views:{...views(), [k]:v}});
      render(); return; }
    if (gt){ const [k, s] = gt.dataset.gtap.split("|"), d = Daily.day(s); d.habits = {...(d.habits || {})};
      if (k === "water"){ const g = Daily.cfg().waterGoal; d.water = (d.water || 0) >= g * .999 ? 0 : g; }
      else if (k === "vit"){ const vh = vitHab(), was = Meals.goalMet(s, "vit") || !!(vh && d.habits[vh.id]); d.vitOk = !was; if (vh) delete d.habits[vh.id]; }
      else if (k === "meals" || k === "micro"){ const f = Meals.FLD[k === "meals" ? "kcal" : k]; d[f] = !Meals.goalMet(s, k === "meals" ? "kcal" : k); }
      else if (k === "workouts") d.workout = !Daily.workoutDone(s);
      else { const h = hab(k.slice(2)); if (!h) return; if (d.habits[h.id]) delete d.habits[h.id]; else d.habits[h.id] = h.step ? (Daily.habitGoal ? Daily.habitGoal(h) : h.goal || 30) : true; }
      Daily.putDay(s, d); }
  });
  document.addEventListener("submit", e => {
    const f = e.target.closest("[data-trform]"); if (!f) return; e.preventDefault();
    const fd = new FormData(f), name = String(fd.get("n") || "").trim(); if (!name) return;
    const L = Daily.habits(), id = "t" + Date.now().toString(36);
    Habits.put(id, {v:1, name, color:fd.get("c"), days:[0, 1, 2, 3, 4, 5, 6], ...(fd.get("t") === "min" ? {step:10, goal:30} : {}), view:fd.get("v"), order:L.length ? Math.max(...L.map(h => h.order || 0)) + 1 : 0, deleted:false});
    lf.adding = false; toast(`Added "${name}". It also shows on Today.`); render();
  });
  /* ---- Track page: one row per tracker (strip of days, count, streak, today check). Tap a row to open its numbers vs earlier days. ---- */
  const openRows = new Set();
  const vitHab = () => Daily.habits().find(h => /^\s*vitamins?\s*$/i.test(h.name));   // a hand-made "Vitamins" tracker is merged into the automatic one
  function trackers(){
    const g = Daily.cfg().waterGoal, lifts = Daily.liftDates(), L = [], vh = vitHab();
    const val = id => s => M[id].val(Daily.day(s), s);
    L.push({key:"water", name:"Water", color:M.water.color, unit:"oz", val:val("water"), done:s => (Daily.day(s).water || 0) >= g * .999, tap:"water", edit:"water", doneWord:"goal reached", goal:M.water.goal()});
    L.push({key:"sleep", name:"Sleep", color:M.sleep.color, unit:"h", val:val("sleep"), done:s => Daily.day(s).sleep != null, doneWord:"logged", goal:8, edit:"sleep"});
    L.push({key:"weight", name:"Weight", color:M.weight.color, unit:Daily.day(todayS()).wunit || "lb", val:val("weight"), done:s => Daily.day(s).weight != null, doneWord:"logged", edit:"weight"});
    if (typeof Meals !== "undefined"){
      L.push({key:"meals", name:"Meals", color:M.meals.color, unit:"kcal", val:val("meals"), done:s => Meals.goalMet(s), tap:"meals", doneWord:"calorie goal reached", goal:Meals.goalOf ? Meals.goalOf("kcal") : null});
      L.push({key:"vit", name:"Vitamins", color:"#F59E0B", done:s => Meals.goalMet(s, "vit") || !!(vh && (Daily.day(s).habits || {})[vh.id]), tap:"vit", doneWord:"80% of main vitamins reached", link:"#meals"});
      L.push({key:"micro", name:"Micronutrients", color:"#34D399", done:s => Meals.goalMet(s, "micro"), tap:"micro", doneWord:"80% of vitamins + minerals reached", link:"#meals"});
    }
    L.push({key:"workouts", name:"Workouts", color:"#F87171", done:s => Daily.workoutDone(s, lifts), tap:"workouts", doneWord:"workout done", link:"#lifts"});
    const HC = ["#A3E635", "#FACC15", "#22D3EE", "#C084FC", "#FB7185", "#34D399", "#F59E0B", "#60A5FA"];
    Daily.habits().forEach((h, i) => { if (vh && h.id === vh.id) return;
      const goal = h.step ? (Daily.habitGoal ? Daily.habitGoal(h) : h.goal || 30) : 1, hv = d => { const v = (d.habits || {})[h.id]; return h.step ? (Number(v) || (v === true ? goal : 0)) : (v ? 1 : 0); };
      L.push({key:"h:" + h.id, name:h.name, color:h.color || HC[i % HC.length], unit:h.step ? "min" : "", val:h.step ? s => hv(Daily.day(s)) || null : null, done:s => hv(Daily.day(s)) >= goal, tap:"h:" + h.id, edit:"h:" + h.id, doneWord:h.step ? "goal reached" : "done", goal:h.step ? goal : null, hid:h.id}); });
    return L;
  }
  const streakOf = t => { let s = todayS(), n = 0; if (!t.done(s)) s = addDays(s, -1); while (n < 400 && t.done(s)){ n++; s = addDays(s, -1); } return n; };
  const avgOf = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  function detail(t, n){
    const T0 = todayS(), cur = Array.from({length:n}, (_, i) => addDays(T0, i - n + 1)), prev = Array.from({length:n}, (_, i) => addDays(T0, i - 2 * n + 1));
    const dn = ds => ds.filter(s => t.done(s)).length, dc = dn(cur), dp = dn(prev);
    const dl = (a, b, unit, lowGood) => { if (a == null || b == null) return ""; const d = a - b, same = Math.abs(d) < .05; return `<em class="trx-d ${same ? "" : (d > 0) !== !!lowGood ? "up" : "dn"}">${same ? "same as before" : (d > 0 ? "+" : "") + f1(d) + " " + unit + " vs previous " + n + " days"}</em>`; };
    let html = "";
    if (t.val){
      const vc = cur.map(s => t.val(s)).filter(v => v != null), vp = prev.map(s => t.val(s)).filter(v => v != null), ac = avgOf(vc), ap = avgOf(vp);
      const pts = cur.map(s => ({s, v:t.val(s)}));
      html += `<div class="trx-stats"><div><small>Average</small><b>${ac == null ? "none" : f1(ac) + " " + t.unit}</b>${dl(ac, ap, t.unit, t.key === "weight")}</div>
        <div><small>Lowest · highest</small><b>${vc.length ? f1(Math.min(...vc)) + " · " + f1(Math.max(...vc)) : "none"}</b></div>
        <div><small>Days logged</small><b>${vc.length} of ${n}</b><em class="trx-d">${vp.length} in previous ${n}</em></div></div>${chart(pts, t.color, t.goal != null ? t.goal : null)}`;
      const rows = Array.from({length:7}, (_, i) => addDays(T0, -i)), base = ac;
      html += `<div class="trx-days">${rows.map(s => { const v = t.val(s), df = v != null && base != null ? v - base : null;
        return `<button type="button" class="trx-day" data-lfpick="${esc(t.edit || t.key)}|${s}" title="Tap to fix this day"><span>${wdName(s)} ${s.slice(5)}</span><b>${v == null ? "–" : f1(v) + " " + t.unit}</b><i class="${df == null || t.key === "weight" ? "" : df > 0 ? "up" : "dn"}">${df == null ? "" : (df > 0 ? "+" : "") + f1(df) + " vs avg"}</i></button>`; }).join("")}</div>`;
    } else {
      html += `<div class="trx-stats"><div><small>This period</small><b>${dc} of ${n} days</b></div><div><small>Previous ${n} days</small><b>${dp} of ${n} days</b>${dc === dp ? "" : `<em class="trx-d ${dc > dp ? "up" : "dn"}">${dc > dp ? "+" : ""}${dc - dp} days</em>`}</div><div><small>Current streak</small><b>${streakOf(t)} days</b></div></div>`;
    }
    const act = [];
    if (t.link) act.push(`<a class="btn small" href="${t.link}">Open ${t.link === "#meals" ? "Meals" : "Lifts"}</a>`);
    if (t.edit) act.push(`<button type="button" class="btn small" data-lfpick="${esc(t.edit || t.key)}">Fix a day</button>`);
    if (t.hid) act.push(`<button type="button" class="btn small" data-trdel="${esc(t.hid)}">Remove tracker</button>`);
    return `<div class="trx-detail">${html}<div class="trx-act">${act.join("")}</div></div>`;
  }
  const wdName = s => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][wdOf(s)];
  function renderTrack(host){
    document.body.style.setProperty("--pc", "#FB923C");
    const t0 = todayS(), n = range <= 7 ? 7 : range <= 30 ? 30 : 90, days = Array.from({length:n}, (_, i) => addDays(t0, i - n + 1));
    const rows = trackers().map(t => {
      const open = openRows.has(t.key), c = days.filter(s => t.done(s)).length, now = t.done(t0);
      const cells = days.map(s => `<${t.tap ? "button type=\"button\" data-gtap=\"" + t.tap + "|" + s + "\"" : "i"} class="trs${t.done(s) ? " on" : ""}${s === t0 ? " now" : ""}" title="${s}${t.done(s) ? " ✓" : ""}" aria-label="${s}"></${t.tap ? "button" : "i"}>`).join("");
      return `<div class="tile trr${open ? " open" : ""}" style="--k:${t.color}"><div class="trr-h"><button type="button" class="trr-nm" data-trx="${esc(t.key)}" aria-expanded="${open}"><i class="trr-dot"></i><span>${esc(t.name)}</span><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.5"/></svg></button>
        <div class="trr-strip" style="--n:${n}">${cells}</div><div class="trr-c"><b>${c}</b><small>of ${n}</small></div><div class="trr-s" title="Days in a row">${streakOf(t)}<small>day streak</small></div>
        ${t.tap ? `<button type="button" class="trr-t${now ? " on" : ""}" data-gtap="${t.tap}|${t0}" aria-pressed="${now}">${now ? "Done" : "Today"}</button>` : `<button type="button" class="trr-t${now ? " on" : ""}" data-lfpick="${esc(t.edit)}">${now ? "Logged" : "Log"}</button>`}</div>${open ? detail(t, n) : ""}</div>`; });
    host.innerHTML = `<div class="tr-top"><h2 class="tr-h">Track <em>everything</em></h2><div class="seg" role="group" aria-label="Range">${[7, 30, 90].map(k => `<button type="button" data-trr="${k}" aria-pressed="${k === range}">${k} days</button>`).join("")}</div></div>${logPanel()}<div class="trr-list">${rows.join("")}</div><div class="trr-add">${addTrackerForm()}</div>`;
  }
  function stat(label, val, color){ return `<div class="tr-stat" style="--k:${color}"><small>${label}</small><b>${val}</b></div>`; }
  function render(){
    ensureSubs();
    const host = $("#trk"); if (!host || typeof page === "undefined" || page !== "trk") return;
    const a = document.activeElement; if (a && host.contains(a) && a.closest(".tr-log,.tr-addf") && a.matches("input,select")) return;
    const id = trkId, soon = SOON[id]; let m = M[id];
    if (!m && id.startsWith("habit-")){ const hs = Daily.habits(), hi = hs.findIndex(x => x.id === id.slice(6)); if (hi >= 0){ const h = hs[hi];
      m = {name:h.name, color:h.color || "#A3E635", unit:h.step ? "min" : "days", agg:"sum", val:d => { const v = d.habits && d.habits[h.id]; const n = h.step ? (Number(v) || 0) : (v ? 1 : 0); return n || null; }}; } }
    if (id === "track") return renderTrack(host);
    if (id === "weight" && typeof Weight !== "undefined") return Weight.render(host);
    if (id === "study" && typeof Study !== "undefined") return Study.render(host);
    if (id === "piano" && typeof Piano !== "undefined") return Piano.render(host);
    if (id === "money" && typeof Money !== "undefined") return Money.render(host);
    if (id === "sleep" && typeof SleepPage !== "undefined") return SleepPage.render(host);
    if (id === "review" && typeof Review !== "undefined") return Review.render(host);
    if (id === "classes" && typeof Classes !== "undefined") return Classes.render(host);
    if (id === "career" && typeof Career !== "undefined") return Career.render(host);
    if (id === "wishlist" && typeof Wishlist !== "undefined") return Wishlist.render(host);
    if (id === "focus" || id === "goals" || id === "deadlines") return Focus.render();
    if (id === "readlist" && typeof ReadList !== "undefined") return ReadList.render(host);
    document.body.style.setProperty("--pc", m ? m.color : soon ? soon[1] : "#FB923C");
    if (!m){ const [n] = soon || [id];
      host.innerHTML = `<div class="tile"><div class="tr-top"><h2 class="tr-h">${esc(n)}</h2></div><p class="note">This page is a placeholder. It's in the menu so it's ready to be built next.</p></div>`; return; }
    const pts = series(m, range), vs = pts.filter(p => p.v != null).map(p => p.v), days = vs.length;
    const unit = id === "weight" ? (Daily.day(todayS()).wunit || "lb") : m.unit;
    const tot = vs.reduce((a, b) => a + b, 0), avg = days ? tot / days : 0;
    const last = [...pts].reverse().find(p => p.v != null);
    const first = pts.find(p => p.v != null), delta = first && last ? last.v - first.v : 0;
    const goal = m.goal ? m.goal() : null;
    host.innerHTML = `<div class="tile tr-card"><div class="tr-top"><a class="btn small tr-back" href="#track">← Track</a><h2 class="tr-h">${m.name} <em>trend</em></h2>
      <div class="seg" role="group" aria-label="Range">${[7, 30, 90].map(n => `<button type="button" data-trr="${n}" aria-pressed="${n === range}">${n} days</button>`).join("")}</div></div>
      <div class="tr-stats">${stat("Latest", last ? f1(last.v) + " " + unit : "none", m.color)}${stat("Average / day logged", days ? f1(avg) + " " + unit : "none", m.color)}
      ${m.agg === "sum" ? stat("Total", f1(tot) + " " + unit, m.color) : stat("Change", days > 1 ? (delta > 0 ? "+" : "") + f1(delta) + " " + unit : "none", m.color)}${stat("Days logged", days + " of " + range, m.color)}</div>
      ${chart(pts, m.color, goal)}</div>`;
  }
  document.addEventListener("click", e => { const b = e.target.closest("[data-trr]"); if (b){ range = +b.dataset.trr; render(); } });
  let subbed = false;
  function ensureSubs(){   // daily.js loads after this file, so hook up on first use
    if (subbed || typeof DayLogs === "undefined") return; subbed = true;
    for (const S of [DayLogs, Habits, DailyCfg]) if (S && S.subscribe) S.subscribe(() => render());
  }
  return {render, IDS, M, SOON};
})();
