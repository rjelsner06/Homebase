/* Homebase: DASHBOARD (#dash), the new home screen. Plain script (no modules). Shares one global scope with the
   other js/ files; load order is set in index.html (after daily.js, which it reuses).

   What's on it (top to bottom)
   ----------------------------
   Banner      clock with a tick dial that fills from 7 AM to 11 PM, date, weather (ui.js), today's timed items as a
               schedule strip with a "now" line, and what's next.
   Summary     a few plain sentences written from your own data (schedule, due today, training, sleep, check-in).
   Due soon    to-dos in tabs: Today (with overdue) / Tomorrow / This week. Checking one takes it off this list;
               it stays in To-do for 24 hours (core.js isActive) and the toast has Undo.
   Check-in    habits by time of day (set "Morning/Afternoon/Evening" in Today → Edit habits), meals, water bar.
   Sleep       Bed and Wake tiles start on last week's average (5-minute steps); Save turns it into a dial.
   Weight      latest weight and a 30-day line.   Training: today's Lifts day, each exercise's target and last sets.
   Big deadlines (exams and projects), weekly goals (js/week.js records), piano minutes.

   Data: Store (items), DayLogs/Habits/DailyCfg (js/daily.js; DayLogs gets new fields meals, bed, wake),
   Workouts/LiftSessions (js/links.js), WeekGoalStore (js/week.js). Nothing new is synced; no new kinds.
   Wide screens get a left menu (closable, remembered in localStorage) instead of the top bar. */
"use strict";

const Dash = (() => {
  const root = $("#dash"), box = $("#pg-dash");
  const st = {tab:0, sleepEdit:false, sw:null, hiding:new Set(), goalAdd:false};
  const NAV_KEY = "homebase.dash.nav-closed";
  const pad = n => String(n).padStart(2, "0");
  const DAY0 = 7 * 60, DAYLEN = 16 * 60;                  // the strip and the dial run 7 AM → 11 PM
  const wdOf = s => parseYmd(s).getDay();
  const short = s => fmtDate(s, {weekday:"short", month:"short", day:"numeric"});
  const nowMin = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
  const hm = x => { const h = Math.floor(x + 1e-6), m = Math.round((x - h) * 60); return m === 60 ? `${h + 1}h 00m` : `${h}h ${pad(m)}m`; };
  const durTxt = mins => mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h${mins % 60 ? ` ${mins % 60}m` : ""}`;

  /* ---------- tick dial (an upper half circle of small lines; the first `frac` of them glow) ---------- */
  function ticks(n, frac, color){
    const r = 200, c = 210; let s = "";
    for (let i = 0; i <= n; i++){
      const a = Math.PI + Math.PI * i / n, on = i / n <= frac && frac > 0, big = i % 6 === 0, r1 = r - (big ? 16 : 9);
      s += `<line x1="${(c + r1 * Math.cos(a)).toFixed(1)}" y1="${(c + r1 * Math.sin(a)).toFixed(1)}" x2="${(c + r * Math.cos(a)).toFixed(1)}" y2="${(c + r * Math.sin(a)).toFixed(1)}" stroke="${on ? color : "rgba(255,255,255,.14)"}" stroke-width="${big ? 2.4 : 1.5}" stroke-linecap="round"${on ? ` style="filter:drop-shadow(0 0 4px ${color})"` : ""}/>`;
    }
    return s;
  }
  const card = (area, color, title, right, body, cls = "") =>
    `<section class="ds-card ${cls}" style="grid-area:${area};--c:${color}"><h3>${title}${right ? `<span class="ds-hr">${right}</span>` : ""}</h3>${body}</section>`;

  /* =====================================================================
     BANNER: clock + dial, weather, schedule strip, next up
     ===================================================================== */
  const timed = t => Store.all().filter(r => r.date === t && r.time && r.type !== "No Class").sort(listSort);
  function endOf(r){ return r.endTime ? toMin(r.endTime) : toMin(r.time) + 60; }
  function weatherHTML(){
    const W = window.HB_WX; if (!W || !W.d || !W.d.current) return "";
    const d = W.d, [desc, ic] = wmo(d.current.weather_code), hi = d.daily && d.daily.temperature_2m_max ? Math.round(d.daily.temperature_2m_max[0]) : null;
    return `<div class="ds-wx"><span class="ds-wxi">${ICONS[ic] || ""}</span><b>${Math.round(d.current.temperature_2m)}°</b><span>${esc(desc)}${hi != null ? ` · High ${hi}°` : ""}</span></div>`;
  }
  function stripHTML(t){
    const L = timed(t), now = nowMin(), lanes = [];
    const blocks = L.map(r => {
      const a = Math.max(DAY0, toMin(r.time)), b = Math.min(DAY0 + DAYLEN, Math.max(a + 15, endOf(r)));
      if (b <= DAY0 || a >= DAY0 + DAYLEN) return null;
      let lane = lanes.findIndex(end => end <= a); if (lane < 0){ lane = lanes.length; lanes.push(0); } lanes[lane] = b;
      return {r, a, b, lane};
    }).filter(Boolean);
    const n = Math.min(2, Math.max(1, lanes.length));
    const h = blocks.map(({r, a, b, lane}) => {
      const left = (a - DAY0) / DAYLEN * 100, w = (b - a) / DAYLEN * 100, top = n === 1 ? "" : `top:${lane % 2 ? "50%" : "6px"};bottom:${lane % 2 ? "6px" : "50%"};`;
      return `<div class="ds-blk${b <= now ? " done" : ""}" data-open="${r.id}" style="left:${left.toFixed(2)}%;width:${w.toFixed(2)}%;${top}--k:${itemColor(r)}" title="${esc(r.title)} · ${fmtTime(r.time)}${r.endTime ? "–" + fmtTime(r.endTime) : ""}">${esc(r.course && isSchedType(r.type) ? r.course : r.title)}${n === 1 ? `<small>${fmtTime(r.time)}${r.endTime ? "–" + fmtTime(r.endTime) : ""}</small>` : ""}</div>`;
    }).join("");
    const nowL = now >= DAY0 && now <= DAY0 + DAYLEN ? `<div class="ds-now" style="left:${((now - DAY0) / DAYLEN * 100).toFixed(2)}%" data-t="${fmtTime(pad(Math.floor(now / 60)) + ":" + pad(now % 60)).replace(/ ?[AP]M/i, "")}"></div>` : "";
    return `<div class="ds-hours">${h || `<div class="ds-hempty">Nothing scheduled with a time today</div>`}${nowL}</div>
      <div class="ds-ticks"><span>7a</span><span>9a</span><span>11a</span><span>1p</span><span>3p</span><span>5p</span><span>7p</span><span>9p</span><span>11p</span></div>`;
  }
  function nextHTML(t){
    const now = nowMin(), nx = timed(t).find(r => toMin(r.time) > now);
    if (!nx) return `<div class="ds-next"><i></i><div><b>Nothing else scheduled today</b></div></div>`;
    const inM = toMin(nx.time) - now;
    return `<div class="ds-next" data-open="${nx.id}" style="--k:${itemColor(nx)}"><i></i><div><b>Next: ${esc(nx.course && isSchedType(nx.type) ? `${nx.course} ${nx.type.toLowerCase()}` : nx.title)}</b> <span class="ds-mut">· ${fmtTime(nx.time)}${nx.location ? " · " + esc(nx.location) : ""} · in ${durTxt(inM)}</span></div></div>`;
  }
  function bannerHTML(t){
    const n = new Date(), h = n.getHours(), f = Math.min(1, Math.max(0, (h + n.getMinutes() / 60 - 7) / 16));
    return `<section class="ds-card ds-banner" style="grid-area:banner;--c:#FB923C">
      <div class="ds-clock"><svg class="ds-dial" viewBox="0 0 420 420" aria-hidden="true">${ticks(64, f, "#FB923C")}</svg>
        <div class="ds-t">${(h % 12) || 12}:${pad(n.getMinutes())}<small>${h < 12 ? "AM" : "PM"}</small></div>
        <div class="ds-d">${n.toLocaleDateString(undefined, {weekday:"long", month:"long", day:"numeric"})}</div></div>
      <div class="ds-bright"><div class="ds-brow"><h3>Today</h3>${weatherHTML()}</div>${stripHTML(t)}${nextHTML(t)}</div>
    </section>`;
  }

  /* =====================================================================
     DUE SOON (tabs) and BIG DEADLINES
     ===================================================================== */
  const BIG = new Set(["Exam", "Project"]);
  function dueLists(t){
    const open = Store.all().filter(r => isTodo(r) && !r.completed && !st.hiding.has(r.id)).sort(listSort);
    const t1 = addDays(t, 1), t7 = addDays(t, 7);
    return [open.filter(r => r.date <= t), open.filter(r => r.date === t1), open.filter(r => r.date > t1 && r.date <= t7), open.filter(r => r.date > t7)];
  }
  function dueRow(r, t){
    const late = r.date < t, n = late ? Math.round((parseYmd(t) - parseYmd(r.date)) / MS_DAY) : 0;
    const sub = late ? `Late · ${plural(n, "day")}` : catLabel(r) + (r.date > addDays(t, 7) ? ` · ${fmtDate(r.date, {month:"short", day:"numeric"})}` : r.date > addDays(t, 1) ? ` · ${fmtDate(r.date, {weekday:"short"})}` : "");
    const hot = r.date === t && r.time && toMin(r.time) - nowMin() < 6 * 60;
    return `<div class="ds-r${late ? " late" : ""}" data-open="${r.id}" data-rid="${r.id}" style="--k:${late ? "#F87171" : itemColor(r)}" tabindex="0">
      <input type="checkbox" class="ds-cb" data-dsdone="${r.id}" aria-label="Mark ${esc(r.title)} done">
      <div class="ds-tx"><b>${esc(r.title)}</b><span class="ds-chip">${esc(sub)}</span></div>${r.time ? `<span class="ds-tm${hot ? " hot" : ""}">${fmtTime(r.time)}</span>` : ""}</div>`;
  }
  function dueHTML(t){
    const L = dueLists(t), names = ["Today", "Tomorrow", "This week", "Later"], cur = L[st.tab];
    const wk = ymd(weekStart(new Date())), wend = addDays(wk, 6), inWeek = Store.all().filter(r => isTodo(r) && !BIG.has(r.type) && r.date >= wk && r.date <= wend);
    const done = inWeek.filter(r => r.completed).length, total = inWeek.length;
    return card("due", "#F472B6", "Due soon", `<a href="#focus">See all</a>`, `<div class="ds-due">
      <div class="ds-tabs" role="tablist">${names.map((x, i) => `<button type="button" role="tab" aria-selected="${i === st.tab}" class="${i === st.tab ? "on" : ""}" data-dstab="${i}">${x}<i>${L[i].length}</i></button>`).join("")}</div>
      <div class="ds-list">${cur.length ? cur.map(r => dueRow(r, t)).join("") : `<div class="ds-empty">Nothing left here 🎉</div>`}</div>
      <div class="ds-foot"><span>This week</span><div class="ds-bar" style="--v:${total ? Math.round(done / total * 100) : 0};--c:#4ADE80"><i></i></div><span>${done} of ${total} done</span></div></div>`);
  }
  function bigHTML(t){
    const L = Store.all().filter(r => BIG.has(r.type) && !r.completed && r.date >= t).sort(listSort).slice(0, 4);
    const body = L.length ? L.map(r => { const n = Math.round((parseYmd(r.date) - parseYmd(t)) / MS_DAY);
      return `<div class="ds-bd" data-open="${r.id}" style="--k:${itemColor(r)}"><div class="ds-n">${n}<small>${n === 1 ? "DAY" : "DAYS"}</small></div><div><b>${esc(r.title)}</b><small>${esc(catLabel(r))} · ${fmtDate(r.date, {weekday:"short", month:"short", day:"numeric"})}${r.time ? " " + fmtTime(r.time) : ""}</small></div></div>`; }).join("")
      : `<div class="ds-empty">No exams or projects coming up</div>`;
    return card("big", "#FB923C", "Big deadlines", `<a href="#focus">All</a>`, `<div class="ds-bds">${body}</div>`);
  }

  /* =====================================================================
     DAILY CHECK-IN: habits by part of the day, meals, water
     ===================================================================== */
  const PARTS = [["morning", "☀️ Morning", "#FACC15"], ["afternoon", "🌤️ Afternoon", "#FB923C"], ["evening", "🌙 Evening", "#A78BFA"], ["", "◌ Any time", "#4ADE80"]];
  const MEALS = [["breakfast", "Breakfast"], ["lunch", "Lunch"], ["dinner", "Dinner"], ["snack", "Snack"]];
  const habitDue = (h, s) => !h.days || !h.days.length || h.days.includes(wdOf(s));
  const habMins = (h, v) => typeof v === "number" ? v : v && h.step ? h.step : 0;
  function checkHTML(t){
    const d = Daily.day(t), H = Daily.habits().filter(h => habitDue(h, t)), c = Daily.cfg();
    const parts = PARTS.map(([k, name, col]) => {
      const L = H.filter(h => (h.part || "") === k); if (!L.length) return "";
      const on = L.filter(h => d.habits[h.id] && (!h.step || habMins(h, d.habits[h.id]) >= Daily.habitGoal(h))).length;
      return `<div class="ds-part" style="--k:${col}"><h4>${name}<span class="ds-pb"><i style="width:${on / L.length * 100}%"></i></span><em>${on}/${L.length}</em></h4>
        <div class="ds-chips">${L.map(h => { const v = d.habits[h.id], m = habMins(h, v), full = h.step ? m >= Daily.habitGoal(h) : !!v;
          return `<button type="button" class="ds-c3${full ? " on" : v ? " part" : ""}" data-dshab="${esc(h.id)}" aria-pressed="${full}">${esc(h.name)}${h.step ? ` <small>${m}/${Daily.habitGoal(h)}m</small>` : ""}</button>`; }).join("")}</div></div>`;
    }).join("");
    const meals = d.meals || {}, nm = MEALS.filter(([k]) => meals[k]).length;
    const oz = ml => Math.round(ml / 29.5735), unit = c.wunit === "oz", show = ml => unit ? `${oz(ml)} oz` : `${Math.round(ml)} mL`;
    const goal = c.waterGoal, w = d.water || 0, nGl = Math.max(1, Math.round(goal / c.glass));
    const seps = [...Array(nGl)].map((_, i) => i && i * c.glass < goal ? `<s style="left:${(i * c.glass / goal * 100).toFixed(2)}%"></s>` : "").join("");
    return card("check", "#4ADE80", "Daily check-in", `<a href="#today" data-dsedithab>Edit in Habits</a>`,
      `${parts || `<p class="ds-empty">No habits yet. Add them in Today → Edit.</p>`}
      <div class="ds-allday"><div class="ds-lbl"><span>🍽️ MEALS</span><span>${nm} of 4</span></div>
        <div class="ds-meals">${MEALS.map(([k, n]) => `<button type="button" class="${meals[k] ? "on" : ""}" data-dsmeal="${k}" aria-pressed="${!!meals[k]}">${n}</button>`).join("")}</div>
        <div class="ds-lbl"><span>💧 WATER</span><span>${show(w)} of ${show(goal)}</span></div>
        <div class="ds-h2o"><div class="ds-trk" data-dswater role="slider" aria-label="Water today" aria-valuemin="0" aria-valuemax="${Math.round(goal)}" aria-valuenow="${Math.round(w)}" tabindex="0"><i style="width:${Math.min(100, w / goal * 100).toFixed(1)}%"></i>${seps}</div>
          <button type="button" data-dsglass aria-label="Add a glass (${show(c.glass)})" title="Add a glass (${show(c.glass)})">+</button></div></div>`);
  }

  /* =====================================================================
     SLEEP: tiles (usual = last week's average, 5-minute steps) until saved, then the dial
     Bed and wake are hours on one scale: 23.5 = 11:30 PM, 24.25 = 12:15 AM, 31 = 7:00 AM.
     ===================================================================== */
  const tval = x => { x = ((x % 24) + 24) % 24; let h = Math.floor(x + 1e-6), m = Math.round((x - h) * 60); if (m === 60){ h = (h + 1) % 24; m = 0; } return pad(h) + ":" + pad(m); };
  const tparts = x => { x = ((x % 24) + 24) % 24; let h = Math.floor(x + 1e-6), m = Math.round((x - h) * 60); if (m === 60){ h = (h + 1) % 24; m = 0; } return {h:(h % 12) || 12, m, pm:h >= 12}; };
  const tbox = (x, k) => { const p = tparts(x); return `<div class="ds-tin" data-sw="${k}"><input class="ds-hh" inputmode="numeric" maxlength="2" data-swh="${k}" aria-label="Hour" value="${p.h}">:<input class="ds-mm" inputmode="numeric" maxlength="2" data-swm="${k}" aria-label="Minutes" value="${pad(p.m)}"><button type="button" class="ds-ap" data-swap="${k}" aria-label="AM or PM">${p.pm ? "PM" : "AM"}</button></div>`; };
  const r5 = x => Math.round(x * 12) / 12;
  function usual(t){
    const B = [], W = [];
    for (let i = 1; i <= 7; i++){ const d = Daily.day(addDays(t, -i)); if (typeof d.bed === "number" && typeof d.wake === "number"){ B.push(d.bed); W.push(d.wake); } }
    if (!B.length) return {bed:24, wake:32};
    const avg = L => L.reduce((a, x) => a + x, 0) / L.length;
    return {bed:r5(avg(B)), wake:r5(avg(W))};
  }
  const clock = (x, ap) => { x = ((x % 24) + 24) % 24; let h = Math.floor(x + 1e-6), m = Math.round((x - h) * 60); if (m === 60){ h = (h + 1) % 24; m = 0; } return `${(h % 12) || 12}:${pad(m)}${ap ? (h < 12 ? " AM" : " PM") : ""}`; };
  function sleepHTML(t){
    const d = Daily.day(t), saved = d.sleep != null && !st.sleepEdit;
    if (saved){
      const hasT = typeof d.bed === "number" && typeof d.wake === "number";
      return card("sleep", "#818CF8", "Sleep", `<button type="button" class="ds-link" data-dssleep="edit">Edit</button>`,
        `<div class="ds-sdial"><svg viewBox="0 -4 420 216" aria-hidden="true">${ticks(40, Math.min(1, d.sleep / 8), "#818CF8")}</svg>
          <div class="ds-sdt"><span class="ds-big">${hm(d.sleep)}</span><div class="ds-mut">${hasT ? `${clock(d.bed, 1)} → ${clock(d.wake, 1)}` : "slept last night"}</div></div></div>`);
    }
    if (!st.sw) st.sw = typeof d.bed === "number" && typeof d.wake === "number" ? {bed:d.bed, wake:d.wake} : usual(t);
    const o = st.sw;
    return card("sleep", "#818CF8", "Sleep", st.sleepEdit ? `<button type="button" class="ds-link" data-dssleep="cancel">Cancel</button>` : "",
      `<div class="ds-tt"><div class="bed"><small>🌙 Bed</small>${tbox(o.bed, "bed")}<span><button type="button" data-swk="bed" data-swd="-1" aria-label="Bedtime 5 minutes earlier">−</button><button type="button" data-swk="bed" data-swd="1" aria-label="Bedtime 5 minutes later">+</button></span></div>
        <div class="wake"><small>☀️ Wake</small>${tbox(o.wake, "wake")}<span><button type="button" data-swk="wake" data-swd="-1" aria-label="Wake time 5 minutes earlier">−</button><button type="button" data-swk="wake" data-swd="1" aria-label="Wake time 5 minutes later">+</button></span></div></div>
      <div class="ds-snote">Usual = last week's average</div>
      <div class="ds-srow"><span class="ds-dur" data-sw="dur">${hm(o.wake - o.bed)}</span><button type="button" class="ds-save" data-dssleep="save">Save ✓</button></div>`);
  }
  function swStep(k, dir){
    const o = st.sw; if (!o) return;
    const s = dir / 12; o[k] = r5(o[k] + s); if (o.wake - o.bed < .5 || o.wake - o.bed > 16) o[k] = r5(o[k] - s);
    swPaint();
  }

  /* =====================================================================
     WEIGHT: latest + a hairline 30-day line
     ===================================================================== */
  function weightHTML(t){
    let last = null;
    for (let i = 0; i < 365 && !last; i++){ const s = addDays(t, -i), d = Daily.day(s); if (d.weight != null) last = {s, w:d.weight, u:d.wunit === "kg" ? "kg" : "lb"}; }
    const P = []; for (let i = 29; i >= 0; i--){ const d = Daily.day(addDays(t, -i)); if (d.weight != null) P.push({x:29 - i, w:d.weight}); }
    let chart = "";
    if (P.length >= 2){
      const lo = Math.min(...P.map(p => p.w)), hi = Math.max(...P.map(p => p.w)), span = Math.max(1, hi - lo);
      const X = x => (x / 29 * 300).toFixed(1), Y = w => (12 + (hi - w) / span * 70).toFixed(1);
      const line = P.map((p, i) => `${i ? "L" : "M"}${X(p.x)} ${Y(p.w)}`).join(" "), e = P[P.length - 1], ch = Math.round((e.w - P[0].w) * 10) / 10;
      chart = `<div class="ds-chart"><svg viewBox="0 0 300 96" preserveAspectRatio="none" aria-hidden="true">
        <g stroke="rgba(255,255,255,.07)" stroke-dasharray="2 4"><line x1="0" y1="20" x2="300" y2="20"/><line x1="0" y1="48" x2="300" y2="48"/><line x1="0" y1="76" x2="300" y2="76"/></g>
        <defs><linearGradient id="ds-wf" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#2DD4BF" stop-opacity=".25"/><stop offset="1" stop-color="#2DD4BF" stop-opacity="0"/></linearGradient></defs>
        <path d="${line} L${X(e.x)} 96 L${X(P[0].x)} 96Z" fill="url(#ds-wf)"/><path d="${line}" fill="none" stroke="#2DD4BF" stroke-width="1.6" vector-effect="non-scaling-stroke"/>
        <circle cx="${X(e.x)}" cy="${Y(e.w)}" r="4" fill="#0E0E0E" stroke="#FB923C" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>
        <span class="ds-tip">${ch > 0 ? "+" : ch < 0 ? "−" : "±"}${Math.abs(ch)} ${e.w === last.w ? last.u : "lb"} · 30 days</span></div>`;
    } else chart = `<p class="ds-mut ds-small">${P.length ? "Log a few more days to see the line." : "Type \"weight 172\" in Quick log."}</p>`;
    return card("weight", "#2DD4BF", "Weight", `<button type="button" class="ds-link" data-dslog="weight ">Log</button>`,
      last ? `<div class="ds-stat"><span class="ds-big">${Math.round(last.w * 10) / 10}</span><span class="ds-mut">${last.u}${last.s !== t ? ` · ${short(last.s)}` : " · today"}</span></div>${chart}`
        : `<div class="ds-empty">No weight logged yet</div>${chart}`);
  }

  /* =====================================================================
     TRAINING: today's Lifts day (A/B alternate), each exercise's target and last sets
     The plan itself lives in Apps/lifts.html (var PLAN); we read it from the loaded template.
     ===================================================================== */
  let PLAN = null;
  function loadPlan(){
    const tpl = document.getElementById("tpl-lifts"); if (!tpl) return null;
    const m = tpl.innerHTML.match(/var PLAN = (\{[\s\S]*?\n\});/); if (!m) return null;
    try { /* plain-data object in lifts.html: quote the keys and read it as JSON (no eval, so the page can forbid it) */
      PLAN = JSON.parse(m[1].replace(/("(?:[^"\\]|\\.)*")|([A-Za-z_]\w*)(?=\s*:)/g, (x, str, key) => str ? str : '"' + key + '"').replace(/,(\s*[}\]])/g, "$1")); } catch(e){ console.warn("Dashboard: couldn't read the Lifts plan", e); }
    return PLAN;
  }
  if (typeof liftTemplate !== "undefined") liftTemplate.then(() => { loadPlan(); render(); }).catch(() => {});
  function sessions(){
    const map = new Map();
    const add = (id, base, sets) => { const s = map.get(id) || {id, date:base.date, day:base.day || "A", at:+base.startedAt || 0, sets:{}};
      for (const x of sets) if (x && x.e && !x.x){ (s.sets[x.e] = Array.isArray(s.sets[x.e]) ? s.sets[x.e] : []).push({w:+x.w || 0, r:+x.r || 0, t:+x.t || 0}); }
      map.set(id, s); };
    if (typeof LiftSessions !== "undefined") for (const o of LiftSessions.all()){ const d = o.d || {}; if (!d.date || d.gone) continue;
      add(o.id, d, Object.entries(d.sets || {}).flatMap(([e, L]) => (L || []).map(x => ({...x, e})))); }
    if (typeof Workouts !== "undefined") for (const o of Workouts.all()){ const d = o.d || {}; if (!d.date || d.gone) continue;
      add(o.id, d, Object.values(d.log || {})); const s = map.get(o.id); if (d.day) s.day = d.day; }
    const out = [...map.values()];
    for (const s of out) for (const k in s.sets){ const seen = new Set(); s.sets[k] = s.sets[k].filter(x => { const key = x.t + ":" + x.w + ":" + x.r; if (seen.has(key)) return false; seen.add(key); return true; }).sort((a, b) => a.t - b.t); }
    return out.sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);
  }
  function trainingHTML(t){
    const c = Daily.cfg(), T = c.trainDays || [], S = sessions(), L = Daily.liftDates(), wk = ymd(weekStart(new Date()));
    const todayS_ = S.find(s => s.date === t), prev = S.find(s => s.date < t), isTrain = T.includes(wdOf(t));
    const dayK = todayS_ ? todayS_.day : prev ? (prev.day === "A" ? "B" : "A") : "A";
    const plan = PLAN || loadPlan();
    let tiles = `<div class="ds-empty">Loading the Lifts plan…</div>`;
    if (plan && plan[dayK]){
      tiles = `<div class="ds-ex">${plan[dayK].map(slot => {
        const opts = [slot, ...(slot.opts || [])];
        const ex = opts.map(o => ({o, s:S.find(s => (s.sets[o.id] || []).length)})).sort((a, b) => (b.s ? b.s.date + b.s.at : "").localeCompare(a.s ? a.s.date + a.s.at : ""))[0].o;
        const lastS = S.find(s => s.date <= t && s !== todayS_ && (s.sets[ex.id] || []).length) || (todayS_ && (todayS_.sets[ex.id] || []).length ? todayS_ : null);
        const sets = lastS ? lastS.sets[ex.id] : [], top = sets.reduce((a, x) => !a || x.w > a.w || (x.w === a.w && x.r > a.r) ? x : a, null);
        const up = sets.length >= ex.sets && sets.slice(0, ex.sets).every(x => x.r >= ex.hi && x.w === sets[0].w) && !(ex.bw && sets[0].w === 0);
        const tgt = top ? (up ? sets[0].w + ex.inc : sets[0].w) : null, wtxt = w => w === 0 && ex.bw ? "BW" : String(w);
        return `<div title="${esc(ex.name)}"><small>${esc(ex.name)}</small><b>${tgt == null ? "—" : wtxt(tgt)}<em>${ex.sets}×${ex.lo}–${ex.hi}</em>${up ? `<i title="Target went up">▲</i>` : ""}</b><small class="last">${top ? `Last: ${wtxt(top.w)} × ${top.r}` : "No sets logged yet"}</small></div>`;
      }).join("")}</div>`;
    }
    const lastSame = S.find(s => s.date < t && s.day === dayK);
    let nextTrain = null; for (let i = 1; i <= 7 && !nextTrain; i++){ const s = addDays(t, i); if (T.includes(wdOf(s))) nextTrain = s; }
    const sub = isTrain || todayS_ ? `Today: Day ${dayK}${lastSame ? ` · last Day ${dayK} was ${short(lastSame.date)}` : ""}${Daily.workoutDone(t, L) ? " · done ✓" : ""}`
      : `Rest day${nextTrain ? ` · next: ${fmtDate(nextTrain, {weekday:"long"})} (Day ${dayK})` : ""}`;
    const doneWk = [...Array(7)].map((_, i) => addDays(wk, i)).filter(s => s <= t && Daily.workoutDone(s, L)).length, streak = Daily.weekStreak();
    const strip = [...Array(7)].map((_, i) => { const s = addDays(wk, i), w = wdOf(s), done = s <= t && Daily.workoutDone(s, L), plan = T.includes(w);
      const cls = done ? "done" : s === t && plan ? "today" : s > t && plan ? "plan" : "", sym = done ? "✓" : s === t && plan ? "●" : plan && s > t ? "○" : "–";
      return `<span>${"SMTWTFS"[w]}<i class="${cls}">${sym}</i></span>`; }).join("");
    return card("train", "#F87171", "Training", `<a href="#today" data-dsedithab="wo">Edit plan</a><a href="#lifts">Open Lifts</a>`,
      `<p class="ds-sub">${sub}</p><div class="ds-tr">${tiles}<div class="ds-trs"><div class="ds-strk"><span class="ds-streakn">${streak}</span><span class="ds-mut">${streak === 1 ? "week" : "week"} streak<br>${doneWk} of ${T.length} sessions done</span></div><div class="ds-wk">${strip}</div></div></div>`);
  }

  /* =====================================================================
     WEEKLY GOALS (same records as This Week on the old Home) and PIANO
     ===================================================================== */
  const GOAL_COL = ["#F87171", "#38BDF8", "#818CF8", "#F472B6", "#FACC15", "#2DD4BF"];
  function goalsHTML(){
    const wk = ymd(weekStart(new Date())), L = WeekGoalStore.all().filter(o => o.d && o.d.week === wk && !o.d.carried).map(o => ({...o.d, id:o.id, ...(o.d.link ? {done:Goals.status({...o.d, id:o.id}).done} : {})}))
      .sort((a, b) => (a.order || 0) - (b.order || 0) || (a.created || 0) - (b.created || 0));
    const done = L.filter(g => g.done).length;
    const tiles = L.map((g, i) => `<button type="button" class="ds-gt${g.done ? " done" : ""}" style="--c:${GOAL_COL[i % GOAL_COL.length]}" data-dsgoal="${esc(g.id)}" aria-pressed="${!!g.done}">
        <span class="ds-ring" style="--v:${g.done ? 100 : 0}"><b>${g.done ? "✓" : ""}</b></span><span><b>${esc(g.text)}</b><small>${g.done ? "Done" : "Tap when done"}</small></span></button>`).join("");
    const add = st.goalAdd ? `<form class="ds-gt ds-gadd" data-dsgoalform><input maxlength="80" placeholder="New goal for this week" aria-label="New weekly goal"><button type="submit">Add</button></form>`
      : `<button type="button" class="ds-gt ds-gplus" data-dsgoalnew>+ Goal</button>`;
    const a = parseYmd(wk), b = parseYmd(addDays(wk, 6)), rng = `${fmtDate(wk, {month:"short", day:"numeric"})} – ${a.getMonth() === b.getMonth() ? b.getDate() : fmtDate(addDays(wk, 6), {month:"short", day:"numeric"})}`;
    return card("goals", "#4ADE80", "Weekly goals", `${rng} · ${done} of ${L.length} done`, `<div class="ds-goals">${tiles}${add}</div>`);
  }
  function pianoHTML(t){
    const h = Daily.habits().find(x => /piano/i.test(x.name));
    if (!h) return card("piano", "#818CF8", "Piano", "", `<div class="ds-empty">Add a habit named Piano (Today → Edit) to track practice here.</div>`);
    const d = Daily.day(t), m = habMins(h, d.habits[h.id]), goal = Daily.habitGoal(h) || 30, sk = Daily.streak(h);
    return card("piano", "#818CF8", "Piano", sk ? `🔥 ${sk} day streak` : "",
      `<div class="ds-stat"><span class="ds-big ds-xl">${m}</span><span class="ds-mut">of ${goal} min today</span></div>
      <div class="ds-bar" style="--v:${Math.min(100, Math.round(m / goal * 100))};--c:#818CF8;margin:14px 0 16px"><i></i></div>
      <div class="ds-pbtns"><button type="button" data-dspiano="10">+10 min</button><button type="button" data-dspiano="20">+20 min</button>${m ? `<button type="button" class="ds-ghost" data-dspiano="-10" aria-label="Take 10 minutes off">−10</button>` : ""}</div>`);
  }

  /* =====================================================================
     DAILY SUMMARY: plain sentences from your data (no AI yet)
     ===================================================================== */
  function summaryHTML(t){
    const now = nowMin(), items = timed(t), cls = items.filter(r => isSchedType(r.type)), left = items.filter(r => toMin(r.time) > now);
    const due = dueLists(t)[0], late = due.filter(r => r.date < t), dToday = due.filter(r => r.date === t);
    const d = Daily.day(t), H = Daily.habits().filter(h => habitDue(h, t)), hDone = H.filter(h => d.habits[h.id]).length;
    const T = Daily.cfg().trainDays || [], trainToday = T.includes(wdOf(t)), wo = Daily.workoutDone(t);
    const S = [], chips = [];
    if (cls.length) S.push(`You have <b style="color:#38BDF8">${plural(cls.length, "class")}</b> today${left.length ? `, next up <b>${esc(left[0].course || left[0].title)}</b> at ${fmtTime(left[0].time)}` : ", all done"}.`.replace("classs", "classes"));
    else if (items.length) S.push(`${plural(items.length, "thing")} on the schedule today${left.length ? `, next is <b>${esc(left[0].title)}</b> at ${fmtTime(left[0].time)}` : ""}.`);
    else S.push("Nothing on the schedule with a time today.");
    if (dToday.length){ const lastT = dToday.filter(r => r.time).map(r => r.time).sort().pop();
      S.push(`<b style="color:#F472B6">${plural(dToday.length, "thing")} due today</b>${lastT ? `, the last at ${fmtTime(lastT)}` : ""}.`); chips.push([`${dToday.length} due today`, "#F472B6"]); }
    else S.push("Nothing else is due today.");
    if (late.length){ S.push(`${plural(late.length, "item")} overdue.`); chips.push([`${late.length} overdue`, "#F87171"]); }
    if (wo){ S.push("Workout done ✓."); chips.push(["Workout done", "#F87171"]); }
    else if (trainToday){ S.push(`It's a <b style="color:#F87171">training day</b>.`); chips.push(["Training day", "#F87171"]); }
    if (d.sleep != null){ const u = usual(t), avg = u.wake - u.bed, diff = d.sleep - avg;
      S.push(`You slept ${hm(d.sleep)}${Math.abs(diff) >= .5 ? `, ${diff < 0 ? "under" : "over"} your usual ${hm(avg)}` : ""}.`); chips.push([`Sleep ${hm(d.sleep)}`, "#818CF8"]); }
    if (H.length) chips.push([`${hDone} of ${H.length} checked in`, "#4ADE80"]);
    return card("ai", "#A78BFA", "✦ Daily summary", "", `<p class="ds-sum">${S.join(" ")}</p><div class="ds-schips">${chips.map(([x, c]) => `<span class="ds-pill" style="--k:${c}">${esc(x)}</span>`).join("")}</div>`);
  }

  /* =====================================================================
     PAGE: left menu, top bar (with the quick log), grid
     ===================================================================== */
  const GROUP = {dash:"Daily", cal:"", today:"", todo:"", track:"Track", piano:"", study:"", meals:"", lifts:"",
    focus:"Plan", classes:"", grocery:"", readlist:"", wishlist:"", notes:"More", money:"", career:"", items:"", deleted:""};
  { let g = ""; for (const k of Object.keys(GROUP)){ if (GROUP[k]) g = GROUP[k]; else GROUP[k] = g; } }
  const ORD = Object.keys(GROUP), CORE = ["dash", "cal", "today", "focus", "track", "grocery", "notes"];   // always in the menu, even if hidden in Settings
  const FOCUSP = ["focus", "goals", "deadlines", "todo"];
  const isCur = h => { if (h === "#focus") return FOCUSP.includes((location.hash || "#dash").slice(1).split("/")[0]); const c = (location.hash || "#dash").split("/").slice(0, h.startsWith("#s/") ? 2 : 1).join("/"); return c === h; };
  function navHTML(){
    const L = Sections.list().filter(s => (s.place !== "hidden" || CORE.includes(s.id)) && !["todo", "goals", "deadlines"].includes(s.id)).sort((a, b) => (ORD.indexOf(a.id) + 1 || 999) - (ORD.indexOf(b.id) + 1 || 999)); let lastG = "";
    return `<div class="ds-brand"><i></i>Homebase</div>
      ${L.map(s => ((GROUP[s.id] || "Yours") !== lastG ? (lastG = GROUP[s.id] || "Yours", `<div class="ds-grp">${lastG}</div>`) : "") + `<a href="${esc(s.href)}" class="${isCur(s.href) ? "on" : ""}" style="--k:var(--${s.color || "c1"}, #888)">${Sections.iconHTML(s)}<span>${esc(s.name)}</span>${Sections.count(s.id) ? `<em>${Sections.count(s.id)}</em>` : ""}</a>`).join("")}
      <div class="ds-navb"><button type="button" data-dsnav="add">+ Add item</button><button type="button" data-dsnav="import">Import schedule</button><button type="button" data-dsnav="settings">Settings</button><button type="button" data-dsnav="mode">${document.documentElement.classList.contains("hb-light") ? "🌙 Dark mode" : "☀️ Light mode"}</button></div>`;
  }
  function build(){
    document.body.insertAdjacentHTML("afterbegin", `<button type="button" class="ds-tog" data-dsnav="toggle" aria-label="Open or close the menu" title="Menu"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/></svg></button><nav class="ds-nav" aria-label="Sections"></nav>`);
    root.innerHTML = `<div class="ds-top"><h1 class="ds-h1"></h1><div class="ds-ql" data-daily="qbar">${Daily.html("qbar")}</div><button type="button" class="ds-add" data-dsnav="add">+ Add</button></div><div class="ds-grid"></div>`;
    try { if (localStorage.getItem(NAV_KEY) === "1") document.documentElement.classList.add("ds-closed"); } catch(e){}
  }
  let queued = false;
  function drawNav(){ const n = document.querySelector(".ds-nav"); if (n) n.innerHTML = navHTML(); document.documentElement.classList.remove("ds-open"); }
  addEventListener("hashchange", drawNav);
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-dsnav]"); if (!b || box.contains(b)) return;
    const k = b.dataset.dsnav;
    if (k === "toggle"){ const wide = matchMedia("(min-width:1020px)").matches; if (wide){ const c = document.documentElement.classList.toggle("ds-closed"); try { localStorage.setItem(NAV_KEY, c ? "1" : "0"); } catch(e){} } else document.documentElement.classList.toggle("ds-open"); }
    else if (k === "add") $("#btn-add").click();
    else if (k === "settings") $("#btn-settings").click();
    else if (k === "import") $("#btn-import-top").click();
    else if (k === "mode"){   // light mode: manual only, remembered on this device (css/light.css)
      const on = document.documentElement.classList.toggle("hb-light");
      try { localStorage.setItem("homebase.light.v1", on ? "1" : "0"); } catch(e){}
      b.textContent = on ? "🌙 Dark mode" : "☀️ Light mode";
    }
  });
  function render(){
    drawNav();
    const ts = document.getElementById("today-summary"); if (ts && typeof page !== "undefined" && page === "today") ts.innerHTML = summaryHTML(todayS()).replace("grid-area:ai;", "");
    if (typeof page === "undefined" || page !== "dash"){ return; }
    const a = document.activeElement;
    if (a && root.querySelector(".ds-grid").contains(a) && a.matches("input")){ queued = true; return; }
    const t = todayS(), wd = new Date().toLocaleDateString(undefined, {weekday:"long"});
    root.querySelector(".ds-h1").innerHTML = `${wd} <em>plan</em>`;
    root.querySelector(".ds-grid").innerHTML = bannerHTML(t) + summaryHTML(t) + dueHTML(t) + checkHTML(t) + sleepHTML(t) + weightHTML(t) + trainingHTML(t) + bigHTML(t) + goalsHTML() + pianoHTML(t);
    const f = root.querySelector("[data-dsgoalform] input"); if (f) f.focus();
  }
  let raf = 0;
  const soon = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; render(); }); };

  build();
  for (const S of [Store, DayLogs, Habits, DailyCfg, WeekGoalStore, Sections, typeof Workouts !== "undefined" && Workouts, typeof LiftSessions !== "undefined" && LiftSessions]) if (S && S.subscribe) S.subscribe(soon);
  document.addEventListener("hb:weather", soon);
  document.addEventListener("focusout", () => { if (queued){ queued = false; setTimeout(render, 0); } });
  let lastDay = todayS();
  setInterval(() => { if (todayS() !== lastDay){ lastDay = todayS(); st.sw = null; st.sleepEdit = false; st.tab = 0; } soon(); }, 30000);   // clock, now line, new day

  /* ---------- events ---------- */
  const putDay = (s, d) => Daily.putDay(s, d);
  function swRead(k){
    const hh = root.querySelector(`[data-swh="${k}"]`), mm = root.querySelector(`[data-swm="${k}"]`), ap = root.querySelector(`[data-swap="${k}"]`), o = st.sw;
    const h = parseInt(hh.value, 10), m = parseInt(mm.value, 10);
    if (!(h >= 1 && h <= 12) || !(m >= 0 && m <= 59)){ swPaint(); return; }
    const tod = ((h % 12) + (ap.textContent === "PM" ? 12 : 0) + m / 60), wtod = ((o.wake % 24) + 24) % 24, btod = ((o.bed % 24) + 24) % 24;
    if (k === "bed"){ o.bed = r5(tod >= 12 ? tod : tod + 24); const gap = ((wtod - r5(tod) + 24) % 24) || 24; o.wake = r5(o.bed + gap); }
    else { const gap = ((tod - btod + 24) % 24) || 24; o.wake = r5(o.bed + gap); }
    swPaint();
  }
  function swPaint(){   // update the fields in place (never replace them, so focus and typing survive)
    const o = st.sw; if (!o || !root.querySelector('[data-sw="bed"]')) return;
    for (const k of ["bed", "wake"]){
      const p = tparts(o[k]), set = (sel, v) => { const el = root.querySelector(sel); if (el && el !== document.activeElement) el.value = v; };
      set(`[data-swh="${k}"]`, String(p.h)); set(`[data-swm="${k}"]`, pad(p.m)); root.querySelector(`[data-swap="${k}"]`).textContent = p.pm ? "PM" : "AM";
    }
    root.querySelector('[data-sw="dur"]').textContent = hm(o.wake - o.bed);
  }
  box.addEventListener("change", e => { const i = e.target.closest("[data-swh],[data-swm]"); if (i && st.sw) swRead(i.dataset.swh || i.dataset.swm); });
  box.addEventListener("focusin", e => { if (e.target.matches(".ds-hh,.ds-mm")) e.target.select(); });
  box.addEventListener("click", e => { const b = e.target.closest("[data-swap]"); if (!b || !st.sw) return; b.textContent = b.textContent === "PM" ? "AM" : "PM"; swRead(b.dataset.swap); });
  box.addEventListener("click", e => {
    const q = sel => e.target.closest(sel);
    let b;
    if ((b = q("[data-dsnav]"))){
      const k = b.dataset.dsnav;
      if (k === "toggle"){ const c = document.documentElement.classList.toggle("ds-closed"); try { localStorage.setItem(NAV_KEY, c ? "1" : "0"); } catch(e){} }
      else if (k === "add") $("#btn-add").click();
      else if (k === "settings") $("#btn-settings").click();
      return;
    }
    if ((b = q("[data-dstab]"))){ st.tab = +b.dataset.dstab; render(); return; }
    if ((b = q("[data-dsedithab]"))){ if (b.dataset.dsedithab !== "wo") Daily.editHabits(); return; }
    if ((b = q("[data-dshab]"))){
      const t = todayS(), d = Daily.day(t), h = Daily.habits().find(x => x.id === b.dataset.dshab); if (!h) return;
      const old = DayLogs.get(t), v = d.habits[h.id]; d.habits = {...d.habits};
      if (h.step){ const m = habMins(h, v); if (m >= Daily.habitGoal(h)){ delete d.habits[h.id]; toast(`${h.name} cleared.`, () => old ? putDay(t, old) : DayLogs.del(t)); } else d.habits[h.id] = m + h.step; }
      else if (v) delete d.habits[h.id]; else d.habits[h.id] = true;
      putDay(t, d); return;
    }
    if ((b = q("[data-dsmeal]"))){ const t = todayS(), d = Daily.day(t), k = b.dataset.dsmeal; d.meals = {...(d.meals || {}), [k]:!(d.meals || {})[k]}; putDay(t, d); return; }
    if ((b = q("[data-dsglass]"))){ const t = todayS(), d = Daily.day(t); d.water = Math.round((d.water || 0) + Daily.cfg().glass); putDay(t, d); return; }
    if ((b = q("[data-dswater]"))){
      const c = Daily.cfg(), r = b.getBoundingClientRect(), frac = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), t = todayS(), d = Daily.day(t);
      d.water = Math.round(Math.round(frac * c.waterGoal / c.glass) * c.glass); putDay(t, d); return;
    }
    if ((b = q("[data-dssleep]"))){
      const k = b.dataset.dssleep, t = todayS();
      if (k === "save"){ const o = st.sw, d = Daily.day(t); d.bed = o.bed; d.wake = o.wake; d.sleep = Math.round((o.wake - o.bed) * 100) / 100; st.sleepEdit = false; putDay(t, d); }
      else if (k === "edit"){ const d = Daily.day(t); st.sleepEdit = true; st.sw = typeof d.bed === "number" && typeof d.wake === "number" ? {bed:d.bed, wake:d.wake} : usual(t); render(); }
      else if (k === "cancel"){ st.sleepEdit = false; render(); }
      return;
    }
    if ((b = q("[data-dslog]"))){ const i = root.querySelector(".ds-ql .dl-qin"); i.value = b.dataset.dslog; i.focus(); return; }
    if ((b = q("[data-dsgoalnew]"))){ st.goalAdd = true; render(); return; }
    if ((b = q("[data-dsgoal]"))){ const id = b.dataset.dsgoal, g = WeekGoalStore.get(id); if (g && !g.link) WeekGoalStore.put(id, {...g, done:!g.done, doneAt:!g.done ? Date.now() : null}); return; }
    if ((b = q("[data-dspiano]"))){
      const h = Daily.habits().find(x => /piano/i.test(x.name)); if (!h) return;
      const t = todayS(), d = Daily.day(t), m = Math.max(0, habMins(h, d.habits[h.id]) + +b.dataset.dspiano); d.habits = {...d.habits};
      if (m) d.habits[h.id] = m; else delete d.habits[h.id]; putDay(t, d); return;
    }
  });
  /* −/+ on the sleep tiles: one step per press, hold to keep going */
  let holdT = null;
  const stopHold = () => { clearInterval(holdT); holdT = null; };
  box.addEventListener("pointerdown", e => {
    const b = e.target.closest("[data-swk]"); if (!b) return;
    e.preventDefault(); const k = b.dataset.swk, dir = +b.dataset.swd; swStep(k, dir);
    let n = 0; stopHold(); holdT = setInterval(() => { if (++n > 3) swStep(k, dir); }, 110);
  });
  ["pointerup", "pointerleave", "pointercancel"].forEach(ev => box.addEventListener(ev, stopHold));
  box.addEventListener("keydown", e => {
    const b = e.target.closest("[data-swk]"); if (b && (e.key === "Enter" || e.key === " ")){ e.preventDefault(); swStep(b.dataset.swk, +b.dataset.swd); }
    const w = e.target.closest("[data-dswater]");
    if (w && (e.key === "ArrowRight" || e.key === "ArrowLeft")){ const t = todayS(), d = Daily.day(t), c = Daily.cfg(); d.water = Math.max(0, Math.round((d.water || 0) + (e.key === "ArrowRight" ? 1 : -1) * c.glass)); putDay(t, d); }
  });
  /* checking a due item: it slides away, then it's marked done (Undo on the toast) */
  box.addEventListener("change", e => {
    const c = e.target.closest("[data-dsdone]"); if (!c) return;
    const id = c.dataset.dsdone, row = c.closest(".ds-r"); st.hiding.add(id); row.classList.add("bye");
    setTimeout(() => { st.hiding.delete(id); Store.update(id, {completed:true}); toast("Done. Kept in To-do for 24 hours.", () => Store.update(id, {completed:false})); }, 420);
  });
  box.addEventListener("submit", e => {
    const f = e.target.closest("[data-dsgoalform]"); if (!f) return;
    e.preventDefault(); const inp = f.querySelector("input"), text = inp.value.trim(); st.goalAdd = false; inp.blur();
    if (text){ const wk = ymd(weekStart(new Date())), L = WeekGoalStore.all().filter(o => o.d && o.d.week === wk);
      WeekGoalStore.put(uid(), {week:wk, text, done:false, doneAt:null, order:L.length ? Math.max(...L.map(o => +o.d.order || 0)) + 1 : 0, created:Date.now()}); }
    else render();
  });
  box.addEventListener("focusout", e => { if (e.target.closest("[data-dsgoalform]") && !e.target.value.trim()) setTimeout(() => { if (st.goalAdd){ st.goalAdd = false; render(); } }, 150); });
  /* "/" jumps to the quick log, like in the mockup */
  document.addEventListener("keydown", e => {
    if (e.key !== "/" || page !== "dash" || e.target.closest("input,textarea,select,[contenteditable]")) return;
    const i = root.querySelector(".ds-ql .dl-qin"); if (i){ e.preventDefault(); i.focus(); }
  });

  return {render};
})();
