/* Homebase: STUDY page (#study). Quick log by class (one tap class + one tap time, or a timer), a 6-week heatmap,
   a weekly hours goal, hours per class, and a streak. Minutes also go onto the "Study Time" habit (made automatically,
   same numbers Today shows), so the streak matches Track. The Weekly review reads the same habit.
   Per-class entries: StudyLog, kind "study", id "e<time>" {date, course, min}. Weekly goal (hours): Daily cfg "studyWeek". */
"use strict";
const StudyLog = DocStore("homebase.study.log.v1", "study");
const Study = (() => {
  const st = {sel:null, cls:null, amt:60}, TKEY = "homebase.study.timer", AMTS = [[15, "+15m"], [30, "+30m"], [60, "+1h"], [120, "+2h"]];
  const habit = () => { const h = Daily.habits().find(x => x.id === "study");
    if (!h && !Habits.get("study")){ const L = Daily.habits(); Habits.put("study", {v:1, name:"Study Time", color:"#FACC15", days:[0,1,2,3,4,5,6], step:15, goal:30, order:L.length ? Math.max(...L.map(x => x.order || 0)) + 1 : 0, deleted:false}); }
    return h; };
  const mins = (h, s) => { const v = Daily.day(s).habits[h.id]; return typeof v === "number" ? v : v ? (h.step || 15) : 0; };
  function addMins(h, s, n){ const d = Daily.day(s), m = Math.max(0, mins(h, s) + n); d.habits = {...d.habits}; if (m) d.habits[h.id] = m; else delete d.habits[h.id]; Daily.putDay(s, d); }
  const entries = () => StudyLog.all().filter(o => o.d && o.d.min > 0).map(o => ({...o.d, id:o.id}));
  const courses = () => typeof Classes !== "undefined" && Classes.courses ? Classes.courses() : [];
  const colorOf = c => c && typeof courseColor === "function" ? courseColor(c) : "var(--muted)";
  const hrs = m => { const h = m / 60; return (Math.round(h * 10) / 10) + "h"; };
  const hm = m => m >= 60 ? Math.floor(m / 60) + "h" + (m % 60 ? " " + (m % 60) + "m" : "") : m + "m";
  const timer = () => +localStorage.getItem(TKEY) || 0;
  const clock = ms => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
  function log(h, date, course, m){
    const id = "e" + Date.now().toString(36) + Math.random().toString(36).slice(2, 4);
    StudyLog.put(id, {date, course:course || "", min:m, created:Date.now()}); addMins(h, date, m);
    toast(`Logged ${hm(m)}${course ? " for " + course : ""}.`, () => { StudyLog.del(id); addMins(h, date, -m); });
  }
  const weekDays = () => { const w = ymd(weekStart(new Date())); return Array.from({length:7}, (_, i) => addDays(w, i)); };

  function render(host){
    document.body.style.setProperty("--pc", "#4ADE80");
    const h = habit(), t = todayS(); if (!h){ host.innerHTML = `<div class="tile"><p class="note">Setting up your Study Time habit…</p></div>`; return; }
    st.sel = st.sel || t; const last = {}; entries().forEach(e => { if (e.course && e.date >= (last[e.course] || "")) last[e.course] = e.date; });
    const L = courses().map((c, i) => [c, i]).sort((a, b) => (last[b[0]] || "").localeCompare(last[a[0]] || "") || a[1] - b[1]).map(x => x[0]);
    if (st.cls == null || (st.cls && !L.includes(st.cls))) st.cls = L[0] || "";
    const wd = weekDays(), wk = wd.reduce((a, s) => a + mins(h, s), 0), goal = Daily.cfg().studyWeek || 20, pct = Math.min(100, Math.round(100 * wk / (goal * 60)));
    const left = Math.max(0, goal * 60 - wk), daysLeft = Math.max(1, wd.filter(s => s >= t).length);
    const E = entries().filter(e => wd.includes(e.date)), per = {}; E.forEach(e => per[e.course] = (per[e.course] || 0) + e.min);
    const other = wk - Object.values(per).reduce((a, b) => a + b, 0); if (other > 0) per[""] = (per[""] || 0) + other;
    const rows = Object.entries(per).sort((a, b) => b[1] - a[1]), top = rows.length ? rows[0][1] : 1;
    const cells = Array.from({length:42}, (_, i) => { const s = addDays(t, i - 41), m = mins(h, s), l = !m ? 0 : m >= 120 ? 3 : m >= 60 ? 2 : 1;
      return `<button type="button" class="st-c l${l}${s === st.sel ? " sel" : ""}" data-stday="${s}" title="${new Date(s + "T12:00:00").toLocaleDateString(undefined, {month:"short", day:"numeric"})}: ${m ? hm(m) : "no study"}" aria-label="${s}: ${m ? hm(m) : "no study"}"></button>`; }).join("");
    const sm = mins(h, st.sel), selLbl = st.sel === t ? "today" : new Date(st.sel + "T12:00:00").toLocaleDateString(undefined, {weekday:"short", month:"short", day:"numeric"});
    const chips = [...L, ""].map(c => `<button type="button" class="st-chip${c === st.cls ? " on" : ""}" data-stcls="${esc(c)}"${c ? ` style="--cc:${colorOf(c)}"` : ""}>${c ? esc(c) : "General"}</button>`).join("");
    const tm = timer(), sk = Daily.streak(h);
    host.innerHTML = `<div class="st-page"><div class="st-top"><h2 class="tr-h">Study</h2><span class="st-date">Counts toward your <b>Study Time</b> habit</span></div>
    <div class="st-r1"><div class="tile st-heat"><div class="st-hh"><b>Last 6 weeks</b><span class="mono">🔥 ${sk} day streak</span></div><div class="st-grid">${cells}</div>
      <div class="st-leg"><span>Tap a day to log on it</span><span>none <i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i> lots</span></div></div>
      <div class="tile st-goal"><b class="st-gl">Weekly goal</b><div class="st-big">${hrs(wk).replace("h", "")}<small>/<input type="number" class="st-wg" min="1" max="100" value="${+goal || 0}" data-stwg aria-label="Weekly goal in hours">h</small></div>
      <div class="st-meter"><i style="width:${pct}%"></i></div><small class="st-sub">${left ? `${hrs(left)} to go, about ${hm(Math.ceil(left / daysLeft / 5) * 5)} a day` : "Goal reached 🎉"}</small></div></div>
    <div class="st-r2"><div class="tile st-log"><div class="st-hh"><b>Quick log</b><small>${selLbl}: ${sm ? hm(sm) : "none yet"}</small></div><div class="st-chips">${chips}</div>
      <div class="st-chips">${AMTS.map(([v, l]) => `<button type="button" class="st-chip${v === st.amt ? " on" : ""}" data-stamt="${v}">${l}</button>`).join("")}</div>
      <div class="st-act"><button type="button" class="st-go" data-stlog>Log ${hm(st.amt)}${st.cls ? " " + esc(st.cls) : ""}</button>
      <form class="st-f" data-stform><input inputmode="numeric" placeholder="min" aria-label="Custom minutes"><button type="submit">Log</button></form></div>
      <div class="st-timer"><span class="st-clk" data-stclk>${tm ? clock(Date.now() - tm) : "0:00:00"}</span><button type="button" data-sttimer>${tm ? "Stop and log" : "▶ Start timer"}</button></div></div>
      <div class="tile st-cls"><div class="st-hh"><b>By class</b><a href="#classes" class="st-lk">Classes ›</a></div>${rows.length ? rows.map(([c, m]) => `<div class="st-row"><span class="st-n">${c ? esc(c) : "General"}</span><div class="st-bar"><i style="width:${Math.max(4, Math.round(100 * m / top))}%;background:${colorOf(c)}"></i></div><span class="st-v mono">${hrs(m)}</span></div>`).join("") : `<p class="note">Nothing logged this week yet.</p>`}</div></div>
    <div class="st-note">Your Weekly review shows study hours against this goal automatically.</div></div>`;
  }
  const host = () => { const x = $("#trk"); return x && x.querySelector(".st-page") ? x : null; };
  const ticker = () => { const e = document.querySelector("[data-stclk]"), t = timer(); if (e && t) e.textContent = clock(Date.now() - t); };
  function redraw(){ const x = host(); if (!x) return; const a = document.activeElement; if (a && x.contains(a) && a.matches("input")) return; render(x); }
  document.addEventListener("click", e => {
    const x = host(); if (!x || !x.contains(e.target)) return; const h = habit(), b = k => e.target.closest(k); let y;
    if ((y = b("[data-stday]"))){ st.sel = y.dataset.stday; render(x); }
    else if ((y = b("[data-stcls]"))){ st.cls = y.dataset.stcls; render(x); }
    else if ((y = b("[data-stamt]"))){ st.amt = +y.dataset.stamt; render(x); }
    else if (b("[data-stlog]") && h) log(h, st.sel, st.cls, st.amt);
    else if (b("[data-sttimer]") && h){ const t = timer();
      if (!t){ localStorage.setItem(TKEY, String(Date.now())); render(x); }
      else { const m = Math.round((Date.now() - t) / 60000); localStorage.removeItem(TKEY); if (m >= 1) log(h, todayS(), st.cls, m); else { toast("Under a minute, so nothing logged."); render(x); } } }
  });
  document.addEventListener("change", e => { if (host() && e.target.matches("[data-stwg]")){ Daily.setCfg({studyWeek:Math.max(1, Math.min(100, +e.target.value || 20))}); } });
  document.addEventListener("submit", e => { const x = host(); if (!x || !x.contains(e.target) || !e.target.matches("[data-stform]")) return; e.preventDefault();
    const i = e.target.querySelector("input"), v = Math.round(parseFloat(i.value)), h = habit(); if (h && v > 0){ i.value = ""; i.blur(); log(h, st.sel, st.cls, Math.min(v, 900)); } });
  setInterval(ticker, 1000);
  for (const S of [DayLogs, Habits, StudyLog]) S.subscribe(() => { if (typeof page !== "undefined" && page === "trk") redraw(); });
  return {render, minutesOn:(s, h = Daily.habits().find(x => x.id === "study")) => h ? mins(h, s) : 0};
})();
