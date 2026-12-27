/* Homebase: GOALS page (#goals). A weekly, monthly and yearly goal list in a gold "this matters" style.
   Goals are saved in the same store as the old This Week goals (WeekGoalStore): week goals keep week:"YYYY-MM-DD",
   month goals use week:"M:2026-12" and year goals use week:"Y:2026", so nothing old is touched. */
"use strict";
const Goals = (() => {
  const st = {tab:"day", adding:false};
  const keyOf = tab => tab === "day" ? "D:" + todayS() : tab === "week" ? ymd(weekStart(new Date())) : tab === "month" ? "M:" + todayS().slice(0, 7) : "Y:" + todayS().slice(0, 4);
  /* ---- Auto goals: a goal can be linked to a tracker (g.link = {k, id?, n?}). Its count is the number of days in the goal's
     period (up to today) on which the tracker rule was met, so it ticks by itself. Nothing is stored: it is worked out each time. ---- */
  const LINKS = [["workout", "Workouts done"], ["water", "Days water goal hit"], ["cal", "Days calorie goal hit"], ["protein", "Days protein goal hit"],
    ["sleep", "Days slept enough"], ["habit", "A habit"], ["nospend", "No-spend days"]];
  const mealCfg = () => (typeof MealCfg !== "undefined" && MealCfg.get("cfg")) || {};
  const dayMet = (l, s) => { try {
    const d = Daily.day(s);
    if (l.k === "workout") return Daily.workoutDone(s);
    if (l.k === "water") return d.water >= Daily.cfg().waterGoal;
    if (l.k === "cal") return typeof Meals !== "undefined" && Meals.goalMet(s, "kcal");
    if (l.k === "protein") return typeof Meals !== "undefined" && Meals.dayTotals(s).p >= (mealCfg().p || 140);
    if (l.k === "sleep") return d.sleep != null && d.sleep >= (+l.n || 7);
    if (l.k === "habit"){ const h = Daily.habits().find(x => x.id === l.id), v = d.habits[l.id]; return !!h && (h.step ? (+v || 0) >= Daily.habitGoal(h) : !!v); }
    if (l.k === "nospend") return !(d.spend || []).length;
  } catch(e){} return false; };
  function range(key){   // [first, last] day of a goal's period, last never later than today (nospend skips today: you may still spend)
    let a, b; const k = key.slice(0, 2);
    if (k === "D:") a = b = key.slice(2);
    else if (k === "M:"){ a = key.slice(2) + "-01"; b = ymd(new Date(+key.slice(2, 6), +key.slice(7, 9), 0)); }
    else if (k === "Y:"){ a = key.slice(2) + "-01-01"; b = key.slice(2) + "-12-31"; }
    else { a = key; b = addDays(key, 6); }
    return [a, b];
  }
  function autoCount(g){
    const [a, b] = range(g.week), t = todayS(); let n = 0;
    for (let s = a; s <= b && s <= t; s = addDays(s, 1)){ if (g.link.k === "nospend" && s === t) continue; if (dayMet(g.link, s)) n++; }
    return n;
  }
  const linkName = l => l.k === "habit" ? ((Daily.habits().find(h => h.id === l.id) || {}).name || "Habit") : l.k === "sleep" ? `Sleep ${+l.n || 7}h+` : (LINKS.find(x => x[0] === l.k) || [, "Auto"])[1];
  const withAuto = g => { if (!g.link) return g; const c = Math.min(tgt(g), autoCount(g)); return {...g, count:c, done:c >= tgt(g)}; };
  const list = tab => WeekGoalStore.all().filter(o => o.d && o.d.week === keyOf(tab) && !o.d.carried).map(o => withAuto({...o.d, id:o.id}))
    .sort((a, b) => (a.order || 0) - (b.order || 0) || (a.created || 0) - (b.created || 0));
  const tgt = g => Math.max(1, +g.target || 1), cnt = g => Math.min(tgt(g), g.count != null ? +g.count : g.done ? tgt(g) : 0);
  const NAME = {day:"Today", week:"My Goals", month:"This Month", year:"The Year"};
  const SUB = {day:"What has to happen today.", week:"What I'm here to get done this week.", month:"The month's targets. Check them often.", year:"The big ones. Look at these often."};
  function hero(tab, L){
    const done = L.filter(g => g.done).length, left = L.length - done, pct = L.length ? Math.round(100 * L.reduce((a, g) => a + cnt(g) / tgt(g), 0) / L.length) : 0, t = new Date();
    const msg = !L.length ? "Set your first goal." : !left ? "All done. Outstanding." : left === 1 ? "One to go. Finish it." : `${left} to go. Finish strong.`;
    let info;
    if (tab === "day") info = (h => h >= 21 ? "Day is almost over" : `${24 - h} hours left today`)(t.getHours());
    else if (tab === "week") info = (n => `${n} day${n === 1 ? "" : "s"} left in the week`)(6 - t.getDay());
    else if (tab === "month") info = `${new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate() - t.getDate()} days left in ${t.toLocaleDateString(undefined, {month:"long"})}`;
    else info = `${Math.ceil((new Date(t.getFullYear() + 1, 0, 1) - t) / 864e5)} days until ${t.getFullYear() + 1}`;
    return `<div class="gl-hero"><div class="gl-ring" style="--v:${pct}"><i>${done}/${L.length}</i></div><div><small>${tab === "day" ? "TODAY" : tab === "week" ? "THIS WEEK" : tab === "month" ? "THIS MONTH" : "THIS YEAR"}</small><b>${msg}</b><small>${info}</small></div></div>`;
  }
  let rowsOf;
  function render(host){
    document.body.style.setProperty("--pc", "#FF3B1F");
    const L = list(st.tab), t = new Date();
    rowsOf = (L, tab) => L.map((g, i) => `<div class="gl-row${g.done ? " done" : ""}${tab === "year" ? " big" : ""}">
      ${tab === "year" ? `<span class="gl-n">${i + 1}</span>` : ""}${g.link ? `<span class="gl-cb gl-auto" aria-hidden="true">${g.done ? "✓" : ""}</span>` : tgt(g) > 1
        ? `<button type="button" class="gl-cb gl-inc" data-glinc="${esc(g.id)}" aria-label="Add one: ${esc(g.text)}">${g.done ? "✓" : "+"}</button>`
        : `<button type="button" class="gl-cb" data-glt="${esc(g.id)}" aria-pressed="${!!g.done}" aria-label="${g.done ? "Mark not done" : "Mark done"}: ${esc(g.text)}">${g.done ? "✓" : ""}</button>`}
      <span class="gl-tx">${esc(g.text)}${g.link ? `<span class="gl-lk">Auto · ${esc(linkName(g.link))}</span>` : ""}${tgt(g) > 1 ? `<span class="gl-pg"><i style="width:${Math.round(100 * cnt(g) / tgt(g))}%"></i></span>` : ""}</span>${g.link ? `<span class="gl-ct"><b>${cnt(g)}/${tgt(g)}</b></span>` : tgt(g) > 1 ? `<span class="gl-ct"><button type="button" data-gldec="${esc(g.id)}" aria-label="Take one off">−</button><b>${cnt(g)}/${tgt(g)}</b></span>` : ""}<button type="button" class="gl-x" data-gld="${esc(g.id)}" aria-label="Delete goal">×</button></div>`).join("");
    const rows = rowsOf(L, st.tab);
    const add = st.adding ? `<form class="gl-add" data-glform><input maxlength="90" placeholder="${st.tab === "year" ? "A big goal for the year" : st.tab === "day" ? "Goal for today" : "New goal"}" aria-label="New goal" autofocus><select name="link" aria-label="Link to a tracker"><option value="">Manual (I tick it)</option>${LINKS.filter(x => x[0] !== "habit").map(x => `<option value="${x[0]}">Auto: ${x[1]}</option>`).join("")}${Daily.habits().map(h => `<option value="habit:${esc(h.id)}">Auto: habit ${esc(h.name)}</option>`).join("")}</select><label class="gl-times gl-hrs" hidden>hours <input type="number" name="n" min="1" max="14" step="0.5" value="7" aria-label="Hours of sleep"></label><label class="gl-times">times <input type="number" name="target" min="1" max="99" value="1" inputmode="numeric" aria-label="How many times"></label><button type="submit">Add</button></form>`
      : `<button type="button" class="gl-plus" data-glnew>＋ Add a goal</button>`;
    host.innerHTML = `<div class="gl-page"><div class="gl-k">${t.toLocaleDateString(undefined, {weekday:"short", month:"short", day:"numeric"})}</div>
      <h2 class="gl-h">${NAME[st.tab].replace(/^(\S+ )?(\S+)$/, (m, a, b) => (a || "") + "<em>" + b + "</em>")}</h2><div class="gl-sub">${SUB[st.tab]}</div>
      <div class="gl-seg" role="group" aria-label="Goal range">${["day", "week", "month", "year"].map(k => `<button type="button" data-glr="${k}" aria-pressed="${st.tab === k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join("")}</div>
      ${hero(st.tab, L)}<div class="gl-grid">${rows}</div>${add}</div>`;
    if (st.adding){ const i = host.querySelector(".gl-add input"); if (i) i.focus(); }
  }
  /* The week's goals as a big card for the Focus overview (same buttons, same data as the Goals page). */
  function overview(){
    if (!rowsOf) render(document.createElement("div"));
    const L = list("week"), done = L.filter(g => g.done).length, pct = L.length ? Math.round(100 * L.reduce((a, g) => a + cnt(g) / tgt(g), 0) / L.length) : 0;
    return `<div class="fc-goals"><div class="fc-gh"><div class="fc-gp"><b>${pct}<small>%</small></b><span>${done} of ${L.length} done this week</span></div><a href="#focus/goals">All goals ›</a></div>
      <div class="gl-seg-bar"><i style="width:${pct}%"></i></div>
      <div class="gl-grid fc-gl">${L.length ? rowsOf(L, "week") : '<div class="dl-empty">No goals this week. Add some in Goals.</div>'}</div></div>`;
  }
  document.addEventListener("click", e => {
    const host = $("#trk"); if (!host || !host.contains(e.target) || !host.querySelector(".gl-page, .fc-goals")) return;
    const inc = e.target.closest("[data-glinc]"), dec = e.target.closest("[data-gldec]"), r = e.target.closest("[data-glr]"), tg = e.target.closest("[data-glt]"), dl = e.target.closest("[data-gld]"), nw = e.target.closest("[data-glnew]");
    if (inc || dec){ const id = (inc || dec).dataset[inc ? "glinc" : "gldec"], d = WeekGoalStore.get(id); if (d){ const T = tgt(d), c = Math.max(0, Math.min(T, cnt(d) + (inc ? 1 : -1)));
      WeekGoalStore.put(id, {...d, count:c, done:c >= T, doneAt:c >= T ? Date.now() : null}); } }
    else if (r){ st.tab = r.dataset.glr; st.adding = false; render(host.querySelector(".gl-page").parentElement); }
    else if (nw){ st.adding = true; render(host.querySelector(".gl-page").parentElement); }
    else if (tg){ const d = WeekGoalStore.get(tg.dataset.glt); if (d) WeekGoalStore.put(tg.dataset.glt, {...d, done:!d.done, doneAt:d.done ? null : Date.now()}); }
    else if (dl){ const id = dl.dataset.gld, d = WeekGoalStore.get(id); if (d){ WeekGoalStore.put(id, {...d, carried:true}); toast("Goal removed.", () => WeekGoalStore.put(id, {...d})); } }
  });
  document.addEventListener("change", e => { const sl = e.target.closest("[name=link]"); if (sl){ const h = sl.form.querySelector(".gl-hrs"); if (h) h.hidden = sl.value !== "sleep"; } });
  document.addEventListener("submit", e => {
    const f = e.target.closest("[data-glform]"); if (!f) return; e.preventDefault();
    const text = f.querySelector("input").value.trim(), lv = f.querySelector("[name=link]").value, link = !lv ? null : lv.startsWith("habit:") ? {k:"habit", id:lv.slice(6)} : lv === "sleep" ? {k:"sleep", n:+f.querySelector("[name=n]").value || 7} : {k:lv}, target = Math.max(1, Math.min(99, parseInt(f.querySelector("[name=target]").value) || 1)); if (!text) return;
    const L = list(st.tab), id = "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    WeekGoalStore.put(id, {week:keyOf(st.tab), text, target, ...(link ? {link} : {}), count:0, done:false, order:L.length ? Math.max(...L.map(g => g.order || 0)) + 1 : 0, created:Date.now()});
    st.adding = true;   // stay open so several goals can be typed in a row
  });
  if (typeof WeekGoalStore !== "undefined") WeekGoalStore.subscribe(() => { const h = $("#trk"), g = h && h.querySelector(".gl-page"); if (g && typeof page !== "undefined" && page === "trk") render(g.parentElement); else if (g === null && h && h.querySelector(".fc-goals") && typeof Focus !== "undefined") Focus.render(); });
  return {render, overview, status:g => { const x = withAuto(g); return {count:cnt(x), target:tgt(x), done:x.done}; }};
})();
