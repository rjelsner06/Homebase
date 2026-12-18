/* Homebase: GOALS page (#goals). A weekly, monthly and yearly goal list in a gold "this matters" style.
   Goals are saved in the same store as the old This Week goals (WeekGoalStore): week goals keep week:"YYYY-MM-DD",
   month goals use week:"M:2026-12" and year goals use week:"Y:2026", so nothing old is touched. */
"use strict";
const Goals = (() => {
  const st = {tab:"day", adding:false};
  const keyOf = tab => tab === "day" ? "D:" + todayS() : tab === "week" ? ymd(weekStart(new Date())) : tab === "month" ? "M:" + todayS().slice(0, 7) : "Y:" + todayS().slice(0, 4);
  const list = tab => WeekGoalStore.all().filter(o => o.d && o.d.week === keyOf(tab) && !o.d.carried).map(o => ({id:o.id, ...o.d}))
    .sort((a, b) => (a.order || 0) - (b.order || 0) || (a.created || 0) - (b.created || 0));
  const NAME = {day:"Today", week:"My Goals", month:"This Month", year:"The Year"};
  const SUB = {day:"What has to happen today.", week:"What I'm here to get done this week.", month:"The month's targets. Check them often.", year:"The big ones. Look at these often."};
  function hero(tab, L){
    const done = L.filter(g => g.done).length, left = L.length - done, pct = L.length ? Math.round(100 * done / L.length) : 0, t = new Date();
    const msg = !L.length ? "Set your first goal." : !left ? "All done. Outstanding." : left === 1 ? "One to go. Finish it." : `${left} to go. Finish strong.`;
    let info;
    if (tab === "day") info = (h => h >= 21 ? "Day is almost over" : `${24 - h} hours left today`)(t.getHours());
    else if (tab === "week") info = (n => `${n} day${n === 1 ? "" : "s"} left in the week`)(6 - t.getDay());
    else if (tab === "month") info = `${new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate() - t.getDate()} days left in ${t.toLocaleDateString(undefined, {month:"long"})}`;
    else info = `${Math.ceil((new Date(t.getFullYear() + 1, 0, 1) - t) / 864e5)} days until ${t.getFullYear() + 1}`;
    return `<div class="gl-hero"><div class="gl-ring" style="--v:${pct}"><i>${done}/${L.length}</i></div><div><small>${tab === "day" ? "TODAY" : tab === "week" ? "THIS WEEK" : tab === "month" ? "THIS MONTH" : "THIS YEAR"}</small><b>${msg}</b><small>${info}</small></div></div>`;
  }
  function render(host){
    document.body.style.setProperty("--pc", "#FF3EA5");
    const L = list(st.tab), t = new Date();
    const rows = L.map((g, i) => `<div class="gl-row${g.done ? " done" : ""}${st.tab === "year" ? " big" : ""}">
      ${st.tab === "year" ? `<span class="gl-n">${i + 1}</span>` : ""}<button type="button" class="gl-cb" data-glt="${esc(g.id)}" aria-pressed="${!!g.done}" aria-label="${g.done ? "Mark not done" : "Mark done"}: ${esc(g.text)}">${g.done ? "✓" : ""}</button>
      <span class="gl-tx">${esc(g.text)}</span><button type="button" class="gl-x" data-gld="${esc(g.id)}" aria-label="Delete goal">×</button></div>`).join("");
    const add = st.adding ? `<form class="gl-add" data-glform><input maxlength="90" placeholder="${st.tab === "year" ? "A big goal for the year" : st.tab === "day" ? "Goal for today" : "New goal"}" aria-label="New goal" autofocus><button type="submit">Add</button></form>`
      : `<button type="button" class="gl-plus" data-glnew>＋ Add a goal</button>`;
    host.innerHTML = `<div class="gl-page"><div class="gl-k">${t.toLocaleDateString(undefined, {weekday:"short", month:"short", day:"numeric"})}</div>
      <h2 class="gl-h">${NAME[st.tab].replace(/^(\S+ )?(\S+)$/, (m, a, b) => (a || "") + "<em>" + b + "</em>")}</h2><div class="gl-sub">${SUB[st.tab]}</div>
      <div class="gl-seg" role="group" aria-label="Goal range">${["day", "week", "month", "year"].map(k => `<button type="button" data-glr="${k}" aria-pressed="${st.tab === k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join("")}</div>
      ${hero(st.tab, L)}<div class="gl-grid">${rows}</div>${add}</div>`;
    if (st.adding){ const i = host.querySelector(".gl-add input"); if (i) i.focus(); }
  }
  document.addEventListener("click", e => {
    const host = $("#trk"); if (!host || !host.contains(e.target) || !host.querySelector(".gl-page")) return;
    const r = e.target.closest("[data-glr]"), tg = e.target.closest("[data-glt]"), dl = e.target.closest("[data-gld]"), nw = e.target.closest("[data-glnew]");
    if (r){ st.tab = r.dataset.glr; st.adding = false; render(host); }
    else if (nw){ st.adding = true; render(host); }
    else if (tg){ const d = WeekGoalStore.get(tg.dataset.glt); if (d) WeekGoalStore.put(tg.dataset.glt, {...d, done:!d.done, doneAt:d.done ? null : Date.now()}); }
    else if (dl){ const id = dl.dataset.gld, d = WeekGoalStore.get(id); if (d){ WeekGoalStore.put(id, {...d, carried:true}); toast("Goal removed.", () => WeekGoalStore.put(id, {...d})); } }
  });
  document.addEventListener("submit", e => {
    const f = e.target.closest("[data-glform]"); if (!f) return; e.preventDefault();
    const text = f.querySelector("input").value.trim(); if (!text) return;
    const L = list(st.tab), id = "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    WeekGoalStore.put(id, {week:keyOf(st.tab), text, done:false, order:L.length ? Math.max(...L.map(g => g.order || 0)) + 1 : 0, created:Date.now()});
    st.adding = true;   // stay open so several goals can be typed in a row
  });
  if (typeof WeekGoalStore !== "undefined") WeekGoalStore.subscribe(() => { const h = $("#trk"); if (h && typeof page !== "undefined" && page === "trk" && h.querySelector(".gl-page")) render(h); });
  return {render};
})();
