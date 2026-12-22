/* Homebase: WEEKLY REVIEW (#review). Looks at the last 7 days (or the 7 before) across workouts, sleep, protein, water,
   spending and habits, compares each with your target, and writes plain findings and suggestions.
   All numbers and sentences are worked out here by simple rules (instant, no AI needed). The optional "Friendlier wording"
   button asks Ollama only to reword the finished text. Targets are saved in the Daily settings record as cfg.rv. */
"use strict";
const Review = (() => {
  const OZ = 29.5735, st = {off:0, ai:"", busy:false, edit:false};
  const rv = () => ({sleep:7.5, spend:200, ...((Daily.cfg().rv) || {})});
  const T = () => { const c = Daily.cfg(), r = rv(); return {workouts:r.workouts || c.trainDays.length || 4, sleep:r.sleep, protein:(typeof Meals !== "undefined" && Meals.goalOf) ? Meals.goalOf("p") : 140, water:c.waterGoal / OZ, spend:r.spend, habits:r.habits || 0}; };
  const DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], wd = s => parseYmd(s).getDay();
  const h1 = n => { const m = Math.round(n * 60); return Math.floor(m / 60) + "h " + String(m % 60).padStart(2, "0") + "m"; };
  const r0 = n => Math.round(n).toLocaleString();
  function days(off){ const e = addDays(todayS(), -7 * off); return Array.from({length:7}, (_, i) => addDays(e, i - 6)); }
  function stats(ds){
    const L = Daily.liftDates(), H = Daily.habits(), g = T(), sh = H.find(x => x.id === "study"), o = {ds, lift:[], sl:[], pr:[], wa:[], sp:[], hb:[], st:[]};
    for (const s of ds){
      const d = Daily.day(s), p = typeof Meals !== "undefined" ? Meals.dayTotals(s).p : 0;
      o.lift.push(Daily.workoutDone(s, L)); o.sl.push(d.sleep != null ? d.sleep : null); o.pr.push(p || null);
      o.wa.push(d.water ? d.water / OZ : null); o.sp.push((d.spend || []).reduce((a, x) => a + (+x.amt || 0), 0) + (typeof MoneyTx !== "undefined" ? MoneyTx.all().filter(m => m.d.date === s && m.d.cat !== "college").reduce((a, m) => a + (+m.d.amt || 0), 0) : 0));
      o.st.push(sh ? (typeof d.habits[sh.id] === "number" ? d.habits[sh.id] : d.habits[sh.id] ? (sh.step || 15) : 0) : 0); o.hb.push(H.length ? H.filter(h => d.habits && d.habits[h.id]).length : 0);
    }
    const av = a => { const v = a.filter(x => x != null); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; };
    o.workouts = o.lift.filter(Boolean).length; o.sleep = av(o.sl); o.protDays = o.pr.filter(p => p && p >= g.protein * .9).length; o.protAvg = av(o.pr);
    o.water = av(o.wa); o.spend = o.sp.reduce((a, b) => a + b, 0); o.hDone = o.hb.reduce((a, b) => a + b, 0); o.hMax = H.length * 7; o.study = o.st.reduce((x, y) => x + y, 0) / 60; o.hasStudy = !!sh;
    return o;
  }
  function insights(a, g){
    const out = [], H = Daily.habits().length;
    const short = a.ds.map((s, i) => i < 6 && a.sl[i] != null && a.sl[i] < g.sleep - .75 ? i : -1).filter(i => i >= 0);
    if (short.length >= 2 && H){ const after = short.map(i => a.hb[i + 1] / H), rest = a.hb.slice(1).reduce((x, y) => x + y, 0) / (6 * H), m = after.reduce((x, y) => x + y, 0) / after.length;
      if (m < rest - .05) out.push(`After your ${short.length} short nights you finished fewer habits the next day (${Math.round(m * 100)}% vs ${Math.round(rest * 100)}% on other days).`); }
    const lp = a.pr.filter((p, i) => p && a.lift[i]), rp = a.pr.filter((p, i) => p && !a.lift[i]), av = x => x.reduce((p, q) => p + q, 0) / x.length;
    if (lp.length >= 2 && rp.length >= 2){ const A = av(lp), B = av(rp); if (Math.abs(A - B) > 12) out.push(`Protein is ${A > B ? "higher" : "lower"} on workout days (${r0(A)}g) than rest days (${r0(B)}g).`); }
    if (a.spend > 0){ const wk = a.ds.reduce((x, s, i) => x + ([5, 6, 0].includes(wd(s)) ? a.sp[i] : 0), 0); if (wk / a.spend >= .5 && a.spend > 20) out.push(`${Math.round(100 * wk / a.spend)}% of your spending landed Friday to Sunday.`); }
    const miss = a.ds.filter((s, i) => !(a.pr[i] && a.pr[i] >= g.protein * .9)).map(wd), cnt = {}; miss.forEach(d => cnt[d] = (cnt[d] || 0) + 1);
    const top = Object.entries(cnt).sort((x, y) => y[1] - x[1])[0]; if (top && miss.length >= 2 && top[1] >= 1 && a.protDays < 7 && a.pr.some(Boolean)) out.push(`You most often missed protein on ${DAY[top[0]]}s.`);
    if (!out.length) out.push("Not enough logged days for patterns yet. Log a few more days and this fills in.");
    return out.slice(0, 4);
  }
  function suggest(a, g){
    const s = [];
    if (a.sleep != null && a.sleep < g.sleep - .25){ const bad = a.ds.map((d, i) => [a.sl[i], d]).filter(x => x[0] != null && x[0] < g.sleep - .75).map(x => DAY[wd(x[1])]); s.push(`Aim for bed 30 to 45 minutes earlier${bad.length ? ", especially before " + [...new Set(bad)].slice(0, 2).join(" and ") : ""}.`); }
    if (a.pr.some(Boolean) && a.protDays < 5) s.push(`Add a protein snack on the days you fall short (${a.protDays} of 7 hit ${g.protein}g).`);
    if (a.spend > g.spend) s.push(`Spending was $${r0(a.spend - g.spend)} over your $${r0(g.spend)} target. Try a cap on eating out.`);
    if (a.workouts < g.workouts) s.push(`Plan the ${g.workouts - a.workouts} missed workout${g.workouts - a.workouts > 1 ? "s" : ""} on your calendar for next week.`);
    if (a.water != null && a.water < g.water * .85) s.push(`Water averaged ${r0(a.water)} oz, goal ${r0(g.water)}. Refill a bottle at lunch.`);
    if (!s.length) s.push("Everything is on target. Keep the same routine, or raise one target.");
    return s.slice(0, 3);
  }
  function tile(t, v, goalTxt, cur, prev, good, pct, fmt){
    const dl = cur != null && prev != null ? cur - prev : null, up = dl == null || Math.abs(dl) < 1e-9 ? "" : (dl > 0) === good ? "up" : "dn";
    const arrow = dl == null || Math.abs(dl) < 1e-9 ? "" : `<small class="${up}">${dl > 0 ? "▲" : "▼"} ${fmt(Math.abs(dl))}</small>`;
    return `<div class="rv-card"><div class="rv-m">${t}</div><div class="rv-big">${v} ${arrow}</div><div class="rv-sub">${goalTxt}</div><div class="rv-bar"><i style="width:${Math.max(0, Math.min(100, pct))}%"></i></div></div>`;
  }
  function targets(g){
    const f = (k, l, v, step) => `<label>${l} <input type="number" min="0" step="${step}" data-rvt="${k}" value="${v}"></label>`;
    return `<div class="rv-card rv-tg"><div class="rv-m">My weekly targets</div>
      <div class="rv-sub">Reviews compare you against these. Protein and water come from Meals and Today.</div>
      <div class="rv-tf">${f("workouts", "Workouts / week", g.workouts, 1)}${f("sleep", "Sleep (hours)", g.sleep, .25)}${f("spend", "Spending limit ($)", g.spend, 5)}</div></div>`;
  }
  function render(host){
    document.body.style.setProperty("--pc", "#FB923C");
    const g = T(), a = stats(days(st.off)), b = stats(days(st.off + 1)), ds = a.ds, fd = s => parseYmd(s).toLocaleDateString(undefined, {month:"short", day:"numeric"});
    const pc = (x, y) => y ? 100 * x / y : 0, H = Daily.habits().length;
    const tiles = [
      tile("Workouts", `${a.workouts} / ${g.workouts}`, "Target per week", a.workouts, b.workouts, true, pc(a.workouts, g.workouts), n => n),
      tile("Sleep", a.sleep != null ? h1(a.sleep) : "none", `Target ${h1(g.sleep)}`, a.sleep, b.sleep, true, pc(a.sleep || 0, g.sleep), n => h1(n)),
      tile("Protein", `${a.protDays} / 7 days`, `Avg ${a.protAvg ? r0(a.protAvg) : 0}g, goal ${r0(g.protein)}g`, a.protDays, b.protDays, true, pc(a.protDays, 7), n => n),
      tile("Water", a.water != null ? r0(a.water) + " oz" : "none", `Avg per day, goal ${r0(g.water)}`, a.water, b.water, true, pc(a.water || 0, g.water), n => r0(n) + " oz"),
      tile("Spending", "$" + r0(a.spend), a.spend > g.spend ? `$${r0(a.spend - g.spend)} over $${r0(g.spend)} limit` : `Under $${r0(g.spend)} limit`, a.spend, b.spend, false, pc(a.spend, g.spend), n => "$" + r0(n)),
      ...(a.hasStudy ? [tile("Study", h1(a.study), `Goal ${Daily.cfg().studyWeek || 20}h a week`, a.study, b.study, true, pc(a.study, Daily.cfg().studyWeek || 20), n => h1(n))] : []),
      tile("Habits", H ? `${a.hDone} / ${a.hMax}` : "none", H ? "Check-ins this week" : "Add habits on Today", a.hDone, b.hDone, true, pc(a.hDone, a.hMax), n => n)].join("");
    const ins = insights(a, g).map(t => `<div class="rv-li"><span class="rv-n">↔</span><span>${esc(t)}</span></div>`).join("");
    const sg = suggest(a, g).map((t, i) => `<div class="rv-li"><span class="rv-n">${i + 1}</span><span>${esc(t)}</span></div>`).join("");
    host.innerHTML = `<div class="rv-page"><div class="rv-hd"><div><div class="rv-k">Weekly review · ${fd(ds[0])} – ${fd(ds[6])}</div><h2 class="rv-h">Your week <em>in review</em></h2></div>
      <div class="rv-seg"><button type="button" data-rvo="1" aria-pressed="${st.off === 1}">◀ Week before</button><button type="button" data-rvo="0" aria-pressed="${st.off === 0}">Last 7 days</button><button type="button" data-rvedit aria-pressed="${st.edit}">Targets</button></div></div>
      ${st.edit ? targets(g) : ""}<div class="rv-grid">${tiles}</div>
      <div class="rv-two"><div class="rv-card"><h3>Patterns I noticed</h3>${ins}</div><div class="rv-card"><h3>Try next week</h3>${sg}
      ${st.ai ? `<p class="rv-ai"><span>✦ AI wording</span> ${esc(st.ai)}</p>` : ""}<button type="button" class="btn small" data-rvai ${st.busy ? "disabled" : ""}>${st.busy ? "Asking Ollama… (can take a minute)" : "✦ Friendlier wording"}</button></div></div>
      <p class="rv-k" style="margin-top:14px">Numbers counted by Homebase · AI only rewords</p></div>`;
  }
  async function ai(){
    const g = T(), a = stats(days(st.off)), txt = [...insights(a, g), ...suggest(a, g)].join(" ");
    st.busy = true; rerender();
    try {
      const url = String((Settings.get().ai || {}).localUrl || "http://localhost:11434").replace(/\/+$/, ""), ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 120000);
      const r = await fetch(url + "/api/chat", {method:"POST", signal:ctl.signal, headers:{"content-type":"application/json"}, body:JSON.stringify({model:(MealCfg.get("cfg") || {}).model || "llama3.2:1b", stream:false, keep_alive:"30m", options:{temperature:.5, num_predict:160}, messages:[{role:"user", content:"Rewrite these weekly-review notes as 2 or 3 warm, plain sentences for the person. Keep every number exactly. No lists, no new facts.\n\n" + txt}]})});
      clearTimeout(t); const j = await r.json(); st.ai = ((j.message || {}).content || "").trim();
    } catch (e){ st.ai = ""; toast("Couldn't reach Ollama. The review above still works without it."); }
    st.busy = false; rerender();
  }
  const rerender = () => { const h = $("#trk"); if (h && h.querySelector(".rv-page")) render(h); };
  document.addEventListener("click", e => {
    const h = $("#trk"); if (!h || !h.contains(e.target) || !h.querySelector(".rv-page")) return;
    const o = e.target.closest("[data-rvo]");
    if (o){ st.off = +o.dataset.rvo; st.ai = ""; render(h); } else if (e.target.closest("[data-rvedit]")){ st.edit = !st.edit; render(h); } else if (e.target.closest("[data-rvai]")) ai();
  });
  document.addEventListener("change", e => {
    const i = e.target.closest("[data-rvt]"); if (!i) return; const v = parseFloat(i.value); if (!(v >= 0)) return;
    Daily.setCfg({rv:{...rv(), [i.dataset.rvt]:v}}); rerender();
  });
  return {render};
})();
