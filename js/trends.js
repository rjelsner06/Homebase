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
  const SOON = {goals:["Weekly goals","#F472B6"], wishlist:["Wishlist","#F87171"], money:["Money","#4ADE80"], career:["Career","#38BDF8"], deadlines:["Deadlines","#F87171"], readlist:["Reading list","#FB923C"]};
  const IDS = ["track", ...Object.keys(M), ...Object.keys(SOON)];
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
    return `<div class="tile tr-log"><b>Log or fix a past day</b>
      <select data-lf="k" aria-label="What to log">${kinds().map(([k, n]) => `<option value="${esc(k)}"${k === lf.k ? " selected" : ""}>${esc(n)}</option>`).join("")}</select>
      <input type="date" data-lf="date" max="${todayS()}" value="${lf.date}" aria-label="Date">
      <span data-lfval>${isChk ? `<label class="tr-chk"><input type="checkbox" data-lf="chk"${curVal(lf.k, lf.date) ? " checked" : ""}> Done that day</label>` : `<input type="number" step="any" inputmode="decimal" data-lf="v" placeholder="value" value="${esc(curVal(lf.k, lf.date))}" aria-label="Value">`}</span>
      <button type="button" class="btn small primary" data-lfsave>Save</button><button type="button" class="btn small" data-lfclear>Clear that day</button><span class="note" data-lfmsg></span><a class="btn small" href="#today" style="margin-left:auto">Add or edit habits</a></div>`;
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
  function renderTrack(host){
    document.body.style.setProperty("--pc", "#FB923C");
    const cards = Object.keys(M).filter(id => !["habits", "piano", "reading"].includes(id)).map(id => { const m = M[id], pts = series(m, range), vs = pts.filter(p => p.v != null).map(p => p.v), n = vs.length;
      const unit = id === "weight" ? (Daily.day(todayS()).wunit || "lb") : m.unit, tot = vs.reduce((a, b) => a + b, 0);
      const big = !n ? "none" : (m.agg === "sum" ? f1(tot) + " " + unit + " total" : f1(tot / n) + " " + unit + " avg");
      return miniCard(id, m, pts, big, n + " of " + range + " days"); });
    const HC = ["#A3E635", "#FACC15", "#22D3EE", "#C084FC", "#FB7185", "#34D399", "#F59E0B", "#60A5FA"];
    Daily.habits().forEach((h, i) => {
      const m = {name:h.name, color:HC[i % HC.length], unit:h.step ? "min" : "days", agg:h.step ? "sum" : "sum", val:d => { const v = d.habits && d.habits[h.id]; return h.step ? (Number(v) || 0) : (v ? 1 : 0); }};
      const pts = series(m, range), tot = pts.reduce((a, p) => a + (p.v || 0), 0);
      cards.push(miniCard("habit-" + h.id, m, pts, h.step ? tot + " min total" : tot + " of " + range + " days", "habit", "#today"));
    });
    const wp = weekSeries(range), wm = {name:"Workouts", color:"#F87171"}, wt = wp.reduce((a, p) => a + p.v, 0);
    cards.push(miniCard("lifts", wm, wp, wt + " in " + range + " days", "per week · open Lifts", "#lifts"));
    host.innerHTML = `<div class="tr-top"><h2 class="tr-h">Track <em>everything</em></h2><div class="seg" role="group" aria-label="Range">${[7, 30, 90].map(n => `<button type="button" data-trr="${n}" aria-pressed="${n === range}">${n} days</button>`).join("")}</div></div>${logPanel()}<div class="tr-grid">${cards.join("")}</div>`;
  }
  function stat(label, val, color){ return `<div class="tr-stat" style="--k:${color}"><small>${label}</small><b>${val}</b></div>`; }
  function render(){
    ensureSubs();
    const host = $("#trk"); if (!host || typeof page === "undefined" || page !== "trk") return;
    const a = document.activeElement; if (a && host.contains(a) && a.closest(".tr-log") && a.matches("input,select")) return;
    const id = trkId, m = M[id], soon = SOON[id];
    if (id === "track") return renderTrack(host);
    document.body.style.setProperty("--pc", m ? m.color : soon ? soon[1] : "#FB923C");
    if (!m){ const [n] = soon || [id];
      host.innerHTML = `<div class="tile"><div class="tr-top"><a class="btn small tr-back" href="#track">← Track</a><h2 class="tr-h">${esc(n)}</h2></div><p class="note">This page is a placeholder. It's in the menu so it's ready to be built next.</p></div>`; return; }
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
