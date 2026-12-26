/* Homebase: PIANO page (#piano). Practice calendar, streak, weekly minutes goal, quick log, a practice timer,
   and the pieces being learned (each with a "how much of it is learned" slider).
   Minutes are saved on the Piano habit (same numbers Today and the Dashboard show). Pieces: PianoPieces, kind "pianopiece". */
"use strict";
const PianoPieces = DocStore("homebase.piano.pieces.v1", "pianopiece");
const Piano = (() => {
  const st = {month:null, sel:null, adding:null}, TKEY = "homebase.piano.timer";
  const habit = () => Daily.habits().find(h => /piano/i.test(h.name));
  const mins = (h, s) => { const v = Daily.day(s).habits[h.id]; return typeof v === "number" ? v : v ? (h.step || 10) : 0; };
  function addMins(h, s, n){
    const d = Daily.day(s), m = Math.max(0, mins(h, s) + n); d.habits = {...d.habits};
    if (m) d.habits[h.id] = m; else delete d.habits[h.id]; Daily.putDay(s, d);
  }
  const weekMins = h => { const w = ymd(weekStart(new Date())); let n = 0; for (let i = 0; i < 7; i++) n += mins(h, addDays(w, i)); return n; };
  const pieces = () => PianoPieces.all().filter(o => o.d && !o.d.gone).map(o => ({...o.d, id:o.id}))
    .sort((a, b) => (a.order || 0) - (b.order || 0));
  const stat = p => p.status || (p.pct >= 100 ? "done" : "current");
  const SEC = {current:["Learning now", "drag the bar to how much you've learned"], future:["Want to learn", "your to-learn list"], done:["Completed", "pieces you've finished"]};
  const move = (id, status) => { const d = PianoPieces.get(id); if (!d) return; const n = {...d, status}; if (status === "done"){ n.pct = 100; n.doneOn = todayS(); } else if (d.pct >= 100) n.pct = status === "current" ? 90 : 0; PianoPieces.put(id, n); };
  const pieceRow = p => { const s = stat(p), x = `<button type="button" class="pn-x" data-pndel="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">×</button>`, nm = `<div class="pn-pn"><b>${esc(p.name)}</b><small>${esc(p.composer || "")}${s === "done" && p.doneOn ? (p.composer ? " · " : "") + "finished " + esc(p.doneOn) : ""}</small></div>`;
    const mv = (to, l) => `<button type="button" class="pn-mv" data-pnmove="${esc(p.id)}" data-to="${to}">${l}</button>`;
    if (s === "current") return `<div class="pn-p">${nm}<div class="pn-bar"><input type="range" min="0" max="100" step="5" value="${+p.pct || 0}" data-pnpct="${esc(p.id)}" aria-label="How much of ${esc(p.name)} is learned" style="--v:${+p.pct || 0}"></div><span class="pn-tag">${+p.pct || 0}%</span>${mv("done", "Done ✓")}${mv("future", "Later")}${x}</div>`;
    if (s === "future") return `<div class="pn-p">${nm}<span class="pn-sp"></span>${mv("current", "Start")}${x}</div>`;
    return `<div class="pn-p done">${nm}<span class="pn-sp"></span><span class="pn-tag">Learned</span>${mv("current", "Relearn")}${x}</div>`; };
  const secHtml = k => { const L = pieces().filter(p => stat(p) === k);
    return `<div class="tile pn-pieces"><div class="pn-lh"><b>${SEC[k][0]} <em>${L.length}</em></b><small>${SEC[k][1]}</small></div>${L.map(pieceRow).join("") || `<p class="note">${k === "done" ? "Nothing finished yet." : "Nothing here yet."}</p>`}
      ${st.adding === k ? `<form class="pn-f pn-add" data-pnnew="${k}"><input name="n" maxlength="60" placeholder="Piece name" aria-label="Piece name"><input name="c" maxlength="40" placeholder="Composer (optional)" aria-label="Composer">${k === "done" ? `<label class="pn-dt">Finished <input type="date" name="d" max="${todayS()}" aria-label="Date finished (optional)"></label>` : ""}<button type="submit">Add</button></form>` : `<button type="button" class="pn-plus" data-pnplus="${k}">＋ Add ${k === "done" ? "a completed piece" : "a piece"}</button>`}</div>`; };
  const timer = () => { const v = +localStorage.getItem(TKEY); return v || 0; };
  const clock = ms => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

  function render(host){
    document.body.style.setProperty("--pc", "#818CF8");
    const h = habit(), t = todayS();
    if (!h){ host.innerHTML = `<div class="tile"><div class="tr-top"><h2 class="tr-h">Piano</h2></div><p class="note">Add a habit named Piano on the Today page (Edit) and this page will use it.</p></div>`; return; }
    st.sel = st.sel || t; const cur = new Date((st.month || t) + "T12:00:00"); st.month = cur.getFullYear() + "-" + String(cur.getMonth() + 1).padStart(2, "0") + "-01";
    const y = cur.getFullYear(), mo = cur.getMonth(), first = new Date(y, mo, 1).getDay(), n = new Date(y, mo + 1, 0).getDate(), goal = Daily.habitGoal(h) || 30;
    let cells = "<i></i>".repeat(first);
    for (let i = 1; i <= n; i++){ const s = `${y}-${String(mo + 1).padStart(2, "0")}-${String(i).padStart(2, "0")}`, m = mins(h, s), lvl = !m ? 0 : m >= goal ? 3 : m >= goal / 2 ? 2 : 1;
      cells += `<button type="button" class="pn-d l${lvl}${s === t ? " today" : ""}${s === st.sel ? " sel" : ""}${s > t ? " fut" : ""}" data-pnday="${s}" title="${m ? m + " min" : "no practice"}"><span>${i}</span>${m ? `<small>${m}</small>` : ""}</button>`; }
    const sk = Daily.streak(h), wk = weekMins(h), wg = Daily.cfg().pianoWeek || 150, pct = Math.min(100, Math.round(100 * wk / wg)), sm = mins(h, st.sel);
    const selLbl = st.sel === t ? "today" : new Date(st.sel + "T12:00:00").toLocaleDateString(undefined, {weekday:"short", month:"short", day:"numeric"});
    const tm = timer();
    host.innerHTML = `<div class="pn-page"><div class="pn-top"><h2 class="tr-h">Piano</h2><span class="pn-date">${new Date().toLocaleDateString(undefined, {weekday:"long", month:"long", day:"numeric"})}</span></div>
    <div class="pn-cols"><div class="tile pn-cal"><div class="pn-ch"><button type="button" data-pnmo="-1" aria-label="Previous month">‹</button><b>${cur.toLocaleDateString(undefined, {month:"long", year:"numeric"})}</b><button type="button" data-pnmo="1" aria-label="Next month">›</button></div>
      <div class="pn-wd">${"SMTWTFS".split("").map(c => `<span>${c}</span>`).join("")}</div><div class="pn-grid">${cells}</div><div class="pn-hint">Tap a day to log on it. Numbers are minutes.</div></div>
    <div class="pn-side"><div class="tile pn-stat"><div class="pn-row"><div><b class="pn-big">${sk}</b><small>day streak</small></div><div><b class="pn-big">${wk}</b><small>of <input type="number" class="pn-wg" min="10" max="2000" value="${+wg || 0}" data-pnwg aria-label="Weekly goal in minutes"> min this week</small></div></div>
      <div class="pn-meter"><i style="width:${pct}%"></i></div></div>
    <div class="tile pn-log"><div class="pn-lh"><b>Log practice</b><small>${selLbl}: ${sm} min</small></div>
      <div class="pn-btns">${[10, 20, 30].map(v => `<button type="button" data-pnadd="${v}">+${v}</button>`).join("")}<button type="button" class="g" data-pnadd="-10" ${sm ? "" : "disabled"}>−10</button></div>
      <form class="pn-f" data-pnform><input inputmode="numeric" placeholder="or type minutes" aria-label="Minutes practiced"><button type="submit">Log</button></form>
      <div class="pn-timer"><span class="pn-clk" data-pnclk>${tm ? clock(Date.now() - tm) : "0:00"}</span><button type="button" data-pntimer>${tm ? "Stop and log" : "Start timer"}</button></div>
      <small class="pn-hint">The timer adds its minutes to your Piano habit.</small></div></div></div>
    ${secHtml("current")}${secHtml("future")}${secHtml("done")}</div>`;
    if (st.adding){ const i = host.querySelector("[name=n]"); if (i) i.focus(); }
  }
  let tick = null;
  const ticker = () => { const e = document.querySelector("[data-pnclk]"), t = timer(); if (e && t) e.textContent = clock(Date.now() - t); };
  const host = () => { const h = $("#trk"); return h && h.querySelector(".pn-page") ? h : null; };
  function redraw(){ const h = host(); if (!h) return; const a = document.activeElement; if (a && h.contains(a) && a.matches("input")) return; render(h); }
  document.addEventListener("click", e => {
    const h = host(); if (!h || !h.contains(e.target)) return; const ph = habit(); const b = k => e.target.closest(k);
    let x;
    if ((x = b("[data-pnday]"))){ st.sel = x.dataset.pnday; render(h); }
    else if ((x = b("[data-pnmo]"))){ const d = new Date(st.month + "T12:00:00"); d.setMonth(d.getMonth() + +x.dataset.pnmo); st.month = ymd(d); render(h); }
    else if ((x = b("[data-pnadd]")) && ph){ addMins(ph, st.sel, +x.dataset.pnadd); }
    else if ((x = b("[data-pntimer]")) && ph){
      const t = timer();
      if (!t){ localStorage.setItem(TKEY, String(Date.now())); render(h); }
      else { const m = Math.round((Date.now() - t) / 60000); localStorage.removeItem(TKEY);
        if (m >= 1){ addMins(ph, todayS(), m); toast(`Logged ${m} min of piano.`); } else { toast("Under a minute, so nothing logged."); render(h); } }
    }
    else if ((x = b("[data-pnplus]"))){ st.adding = x.dataset.pnplus; render(h); }
    else if ((x = b("[data-pnmove]"))){ move(x.dataset.pnmove, x.dataset.to); }
    else if ((x = b("[data-pndel]"))){ const id = x.dataset.pndel, d = PianoPieces.get(id); if (d){ PianoPieces.put(id, {...d, gone:true}); toast("Piece removed.", () => PianoPieces.put(id, {...d})); } }
  });
  document.addEventListener("change", e => {
    const h = host(); if (!h || !h.contains(e.target)) return; const r = e.target.closest("[data-pnpct]");
    if (r){ const d = PianoPieces.get(r.dataset.pnpct); if (d){ const v = +r.value; PianoPieces.put(r.dataset.pnpct, {...d, pct:v, status:"current"}); if (v >= 100) move(r.dataset.pnpct, "done"); } }
    else if (e.target.matches("[data-pnwg]")){ const v = Math.max(10, Math.min(2000, +e.target.value || 150)); Daily.setCfg({pianoWeek:v}); }
  });
  document.addEventListener("input", e => { const r = e.target.closest && e.target.closest("[data-pnpct]"); if (r){ r.style.setProperty("--v", r.value); const t = r.closest(".pn-p").querySelector(".pn-tag"); if (t) t.textContent = r.value + "%"; } });
  document.addEventListener("submit", e => {
    const h = host(); if (!h || !h.contains(e.target)) return;
    if (e.target.matches("[data-pnform]")){ e.preventDefault(); const ph = habit(), v = Math.round(parseFloat(e.target.querySelector("input").value)); if (ph && v > 0){ e.target.querySelector("input").value = ""; e.target.querySelector("input").blur(); addMins(ph, st.sel, Math.min(v, 600)); } }
    else if (e.target.matches("[data-pnnew]")){ e.preventDefault(); const f = e.target, name = f.n.value.trim(); if (!name) return;
      const L = pieces(); PianoPieces.put("p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), {name, composer:f.c.value.trim(), pct:f.dataset.pnnew === "done" ? 100 : 0, status:f.dataset.pnnew, ...(f.dataset.pnnew === "done" && f.d && f.d.value ? {doneOn:f.d.value} : {}), order:L.length ? Math.max(...L.map(p => p.order || 0)) + 1 : 0, created:Date.now()}); st.adding = null; }
  });
  setInterval(ticker, 1000);
  for (const S of [DayLogs, Habits, PianoPieces]) S.subscribe(() => { if (typeof page !== "undefined" && page === "trk") redraw(); });
  return {render};
})();
