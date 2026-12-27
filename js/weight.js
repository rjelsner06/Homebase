/* Homebase: WEIGHT page (#weight). Goal progress, this week's change next to calories from Meals, and a chart with
   each day's weigh-in (jagged on purpose), a dotted 7-day average and calorie bars. Reads/writes the same day logs
   as the Today page and Quick log (d.weight, d.wunit). Goal + start weight live in DailyCfg ("wgoal", "wstart").
   Drawn into the Trends page host by Trends.render() when the page id is "weight". */
const Weight = (() => {
  const S = {range:7, draft:null, msg:""};
  const f1 = n => (Math.round(n * 10) / 10).toLocaleString(undefined, {minimumFractionDigits:1, maximumFractionDigits:1});
  const unit = () => Daily.day(todayS()).wunit === "kg" ? "kg" : "lb";
  const w = s => { const v = Daily.day(s).weight; return v != null ? v : null; };
  const kcal = s => { const k = typeof Meals !== "undefined" ? Meals.dayTotals(s).k : 0; return k ? Math.round(k) : null; };
  const kGoal = () => typeof Meals !== "undefined" ? Meals.goalOf("k") : 0;
  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  function latest(){ const t = todayS(); for (let i = 0; i < 365; i++){ const s = addDays(t, -i), v = w(s); if (v != null) return {s, v}; } return null; }
  function first(){ for (let i = 364; i >= 0; i--){ const s = addDays(todayS(), -i), v = w(s); if (v != null) return {s, v}; } return null; }
  /* average of the weigh-ins in the 7 days ending on s */
  const avgAt = s => mean(Array.from({length:7}, (_, i) => w(addDays(s, -i))).filter(v => v != null));
  /* change in lb per week: straight-line fit through the last 28 days of weigh-ins (needs 5+ weigh-ins over 10+ days) */
  function slope(){
    const t = todayS(), P = []; for (let i = 27; i >= 0; i--){ const v = w(addDays(t, -i)); if (v != null) P.push([27 - i, v]); }
    if (P.length < 5 || P[P.length - 1][0] - P[0][0] < 10) return null;
    const mx = mean(P.map(p => p[0])), my = mean(P.map(p => p[1]));
    const d = P.reduce((a, p) => a + (p[0] - mx) ** 2, 0); return d ? 7 * P.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / d : null;
  }
  const cfg = () => Daily.cfg();
  function chart(n){
    const t = todayS(), days = Array.from({length:n}, (_, i) => addDays(t, i - n + 1)), vals = days.map(w), av = days.map(avgAt);
    const vs = vals.filter(v => v != null);
    if (!vs.length) return `<div class="tr-empty">No weigh-ins in this range yet. Log one below or type "weight 172" in Quick log.</div>`;
    const g = cfg().wgoal, W = 840, H = 190, lo0 = Math.min(...vs), hi0 = Math.max(...vs), pad = Math.max(.6, (hi0 - lo0) * .15), lo = lo0 - pad, hi = hi0 + pad;
    const x = i => 20 + i * (W - 40) / Math.max(1, n - 1), y = v => H - 14 - (v - lo) / (hi - lo) * (H - 28);
    const path = a => { let s = "", pen = false; a.forEach((v, i) => { if (v == null){ pen = false; return; } s += (pen ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1); pen = true; }); return s; };
    const r = n > 20 ? 2.5 : 4.5;
    const kc = days.map(kcal), kg = kGoal(), kmax = Math.max(kg * 1.3, ...kc.filter(Boolean)), bw = (W - 40) / n, gap = n > 20 ? .3 : .45, BH = 64;
    const bars = kc.map((c, i) => c ? `<rect x="${(20 + i * bw + bw * gap / 2).toFixed(1)}" y="${72 - c / kmax * BH}" width="${(bw * (1 - gap)).toFixed(1)}" height="${c / kmax * BH}" rx="3" fill="#F472B6" opacity="${c > kg ? 1 : .35}"><title>${days[i]}: ${c.toLocaleString()} kcal</title></rect>` : "").join("");
    return `<svg class="wt-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Weight chart">
      <path d="${path(vals)}" fill="none" stroke="#F472B6" stroke-width="2.5" stroke-linejoin="round" style="filter:drop-shadow(0 0 4px #F472B6)"/>
      ${n > 1 ? `<path d="${path(av)}" fill="none" stroke="#F472B6" stroke-width="2" stroke-dasharray="2 6" stroke-linecap="round" opacity=".75"/>` : ""}
      ${vals.map((v, i) => v == null ? "" : `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${r}" fill="#F472B6"><title>${days[i]}: ${f1(v)} ${unit()}</title></circle>${n <= 14 ? `<text x="${x(i).toFixed(1)}" y="${(y(v) - 10).toFixed(1)}" text-anchor="middle" font-size="11" fill="var(--muted)">${f1(v)}</text>` : ""}`).join("")}</svg>
      <div class="tr-ax"><span>${days[0].slice(5)}</span><span>${t.slice(5)}</span></div>
      <svg class="wt-bars" viewBox="0 0 ${W} 80" preserveAspectRatio="none" role="img" aria-label="Calories per day">${bars}${kg ? `<line x1="10" x2="${W - 10}" y1="${72 - kg / kmax * BH}" y2="${72 - kg / kmax * BH}" stroke="#8A8A8A" stroke-dasharray="4 4"/>` : ""}</svg>`;
  }
  function render(host){
    document.body.style.setProperty("--pc", "#F472B6");
    const a = document.activeElement; if (a && host.contains(a) && a.matches(".wt-in")) return;
    const u = unit(), L = latest(), F = first(), c = cfg(), goal = c.wgoal, start = c.wstart != null ? c.wstart : (F ? F.v : null), now = L ? L.v : null, t = todayS();
    /* goal progress + pace */
    let pct = null, eta = "";
    if (goal != null && start != null && now != null && start !== goal) pct = Math.max(0, Math.min(100, Math.round(100 * (start - now) / (start - goal))));
    const sl = slope();
    if (goal != null && now != null && sl != null){
      const need = goal - now;
      if (Math.abs(need) < .3) eta = "You're at your goal.";
      else if (sl !== 0 && need / sl > 0 && need / sl < 260){ const d = new Date(); d.setDate(d.getDate() + Math.round(need / sl * 7)); eta = d.toLocaleDateString(undefined, {month:"short", day:"numeric", year:"numeric"}); }
      else eta = "Not heading toward the goal yet.";
    }
    /* this week vs calories */
    const a7 = avgAt(t), aPrev = avgAt(addDays(t, -7)), wk = a7 != null && aPrev != null ? a7 - aPrev : null;
    const k7 = Array.from({length:7}, (_, i) => kcal(addDays(t, -i))).filter(Boolean), kAvg = mean(k7), kg = kGoal();
    const k28 = Array.from({length:28}, (_, i) => kcal(addDays(t, -i))).filter(Boolean);
    const burn = sl != null && k28.length >= 14 ? Math.round(mean(k28) - sl * 3500 / 7) : null;
    const note = kAvg == null ? "Log meals on the Meals page and your calories show up here." :
      `Daily goal ${Number(kg).toLocaleString()} · you averaged ${Math.round(Math.abs(kAvg - kg)).toLocaleString()} ${kAvg >= kg ? "over" : "under"}` + (wk != null ? (wk < -.05 ? ", and weight is falling." : wk > .05 ? ", and weight is rising." : ", and weight is steady.") : ".") +
      (burn ? ` Estimated burn about ${burn.toLocaleString()}/day.` : " Estimated burn appears after about 2 weeks of weigh-ins and meals.");
    const wDays = Array.from({length:7}, (_, i) => w(addDays(t, -i))).filter(v => v != null).length, mDays = k7.length;
    const draft = S.draft != null ? S.draft : (L ? L.v : null), tdy = w(t);
    const gEdit = (key, val, ph) => `<input class="wt-in" type="number" step="any" inputmode="decimal" data-wt="${key}" value="${val != null ? esc(val) : ""}" placeholder="${ph}" aria-label="${ph}">`;
    host.innerHTML = `<div class="wt-wrap"><div class="tr-top"><a class="btn small tr-back" href="#track">← Track</a><h2 class="tr-h">Body <em>weight</em></h2></div>
      <div class="wt-top"><div class="tile wt-card"><small>${goal != null ? `Progress to ${f1(goal)} ${u}` : "Set a goal weight"}</small>
        ${pct != null ? `<div class="wt-big">${pct}%</div><div class="wt-bar"><i style="width:${pct}%"></i></div><div class="wt-ends"><small>Start ${f1(start)}</small><small>Now ${f1(now)}</small><small>Goal ${f1(goal)}</small></div>
          ${eta ? `<br><small>${/^\w{3} /.test(eta) ? "At this pace you reach your goal around" : ""}</small><div class="wt-mid">${eta}</div>` : `<br><small>The goal date shows up after a couple of weeks of weigh-ins.</small>`}`
          : `<div class="wt-mid" style="margin:10px 0">${now != null ? "Now " + f1(now) + " " + u : "No weigh-ins yet"}</div>`}
        <div class="wt-set"><label>Goal ${gEdit("wgoal", goal, "Goal weight")}</label><label>Start ${gEdit("wstart", c.wstart != null ? c.wstart : "", start != null ? "auto " + f1(start) : "Start weight")}</label></div></div>
      <div class="tile wt-card"><small>This week vs calories (from Meals)</small>
        <div class="wt-pair"><div class="wt-big">${wk != null ? (wk > 0 ? "+" : "−") + f1(Math.abs(wk)) : "—"}<small> ${u}</small></div><div class="wt-big">${kAvg != null ? Math.round(kAvg).toLocaleString() : "—"}<small> kcal/day</small></div></div>
        <div class="wt-st"><small>${note}</small></div>
        <div class="wt-two"><div class="wt-st"><small>Weigh-ins</small><div class="wt-mid">${wDays} / 7</div></div><div class="wt-st"><small>Meals logged</small><div class="wt-mid">${mDays} / 7</div></div></div></div></div>
      <div class="tile wt-card"><div class="tr-top"><b class="wt-mid">Weight vs calories</b><div class="seg" role="group" aria-label="Range">${[7, 30, 90].map(n => `<button type="button" data-wtr="${n}" aria-pressed="${n === S.range}">${n === 90 ? "90d" : n + "d"}</button>`).join("")}</div></div>
        ${chart(S.range)}<small>Solid line: each day's weigh-in. Dotted line: 7-day average. Bars: calories per day (bright = over goal, faded = under).</small></div>
      <div class="tile wt-log"><b>Quick log</b>${L ? `<button type="button" class="btn small" data-wtq="same">${f1(L.v)} (${L.s === t ? "today" : L.s === addDays(t, -1) ? "same as yesterday" : "last weigh-in"})</button>` : ""}
        <button type="button" class="btn small" data-wtq="-.2">−0.2</button><button type="button" class="btn small" data-wtq="+.2">+0.2</button>
        <input class="wt-in wt-num" type="number" step="any" inputmode="decimal" data-wt="draft" value="${draft != null ? f1(draft) : ""}" placeholder="${u}" aria-label="Weight to log">
        <button type="button" class="btn small primary" data-wtq="save">${tdy != null ? "Update today" : "Log"}</button><span class="note" data-wtmsg>${esc(S.msg)}</span></div></div>`;
  }
  const saveDraft = () => { const n = S.draft; if (!(n > 0)) { S.msg = "Type a weight first."; return; }
    const d = Daily.day(todayS()); d.weight = Math.round(n * 10) / 10; d.wunit = d.wunit || "lb"; Daily.putDay(todayS(), d); S.msg = "Saved ✓"; S.draft = null; };
  document.addEventListener("click", e => {
    const host = $("#trk"); if (!host || !host.contains(e.target) || !host.querySelector(".wt-wrap")) return;
    const r = e.target.closest("[data-wtr]"), q = e.target.closest("[data-wtq]");
    if (r){ S.range = +r.dataset.wtr; Trends.render(); return; }
    if (!q) return;
    const L = latest(), cur = S.draft != null ? S.draft : (L ? L.v : null), k = q.dataset.wtq; S.msg = "";
    if (k === "same"){ if (L) S.draft = L.v; saveDraft(); }
    else if (k === "save"){ const el = host.querySelector('[data-wt="draft"]'); if (el && el.value !== "") S.draft = parseFloat(el.value); else if (S.draft == null) S.draft = cur; saveDraft(); }
    else if (cur != null){ S.draft = Math.round((cur + parseFloat(k)) * 10) / 10; }
    Trends.render();
  });
  document.addEventListener("change", e => {
    const el = e.target.closest("[data-wt]"); const host = $("#trk"); if (!el || !host || !host.contains(el)) return;
    const k = el.dataset.wt, n = parseFloat(el.value);
    if (k === "draft"){ S.draft = n > 0 ? n : null; return; }
    Daily.setCfg({[k]: n > 0 ? n : null});
  });
  return {render};
})();
