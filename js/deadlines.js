/* Homebase: DEADLINES page (#deadlines). Exams and projects get big countdown cards; everything else due
   (homework, quizzes, labs, tasks) is a grouped list below. Uses the normal items (Store), so checking
   something off here also checks it off in To-do and the dashboard. The add bar understands plain text
   like "phys 2 exam fri 2pm" (type words, a weekday / tomorrow / "dec 20" / "12/20", and a time). */
"use strict";
const Deadlines = (() => {
  const st = {f:"all", hiding:new Set()};
  const BIG = new Set(["Exam", "Project"]);
  const FILT = [["all", "All"], ["exam", "Exams"], ["project", "Projects"], ["work", "Assignments"]];
  const MON = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"], WD = ["sun","mon","tue","wed","thu","fri","sat"];
  const TYPEWORDS = {exam:"Exam", midterm:"Exam", final:"Exam", test:"Exam", project:"Project", proposal:"Project", report:"Project", quiz:"Quiz", lab:"Lab", hw:"Homework", homework:"Homework", reading:"Reading", assignment:"Homework"};
  const diff = (d, t) => Math.round((parseYmd(d) - parseYmd(t)) / MS_DAY);
  const days = n => n === 0 ? "Today" : n === 1 ? "Tomorrow" : n === -1 ? "−1 day" : n < 0 ? `−${-n} days` : `${n} days`;
  function open(){ return Store.all().filter(r => isTodo(r) && !r.completed && !st.hiding.has(r.id)).sort(listSort); }
  const fits = r => st.f === "all" || (st.f === "exam" && r.type === "Exam") || (st.f === "project" && r.type === "Project") || (st.f === "work" && !BIG.has(r.type));
  function parse(txt){
    let s = " " + txt.trim() + " ", type = "", time = "", date = "", t = todayS();
    const tm = s.match(/\s(\d{1,2})(?::(\d{2}))?\s?(am|pm)\s/i);
    if (tm){ let h = +tm[1] % 12 + (/pm/i.test(tm[3]) ? 12 : 0); time = pad(h) + ":" + (tm[2] || "00"); s = s.replace(tm[0], " "); }
    let m;
    if ((m = s.match(/\s(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s/))){ const y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : +t.slice(0, 4); date = `${y}-${pad(+m[1])}-${pad(+m[2])}`; if (!m[3] && date < t) date = `${y + 1}-${pad(+m[1])}-${pad(+m[2])}`; s = s.replace(m[0], " "); }
    else if ((m = s.match(new RegExp(`\\s(${MON.join("|")})[a-z]*\\.?\\s(\\d{1,2})\\s`, "i")))){ const mo = MON.indexOf(m[1].toLowerCase()) + 1; let y = +t.slice(0, 4); date = `${y}-${pad(mo)}-${pad(+m[2])}`; if (date < t) date = `${y + 1}-${pad(mo)}-${pad(+m[2])}`; s = s.replace(m[0], " "); }
    else if ((m = s.match(/\s(today|tomorrow|tmrw|tom)\s/i))){ date = addDays(t, /^to(day)$/i.test(m[1]) ? 0 : 1); s = s.replace(m[0], " "); }
    else if ((m = s.match(new RegExp(`\\s(?:next\\s)?(${WD.join("|")})[a-z]*\\s`, "i")))){ const w = WD.indexOf(m[1].toLowerCase()); let n = (w - new Date().getDay() + 7) % 7; if (!n) n = 7; date = addDays(t, n); s = s.replace(m[0], " "); }
    for (const w of s.toLowerCase().split(/\W+/)) if (TYPEWORDS[w]){ type = TYPEWORDS[w]; break; }
    const title = s.replace(/\s+/g, " ").trim();
    return {title, type, time, date};
  }
  function row(r, t){
    const n = diff(r.date, t), cls = n < 0 ? "late" : n <= 1 ? "soon" : "";
    return `<div class="dl-r" data-open="${r.id}" data-rid="${r.id}" style="--k:${itemColor(r)}" tabindex="0">
      <input type="checkbox" class="dl-cb" data-dldone="${r.id}" aria-label="Mark ${esc(r.title)} done"><i class="dl-dot"></i>
      <div class="dl-tx"><b>${esc(r.title)}</b><small>${esc(catLabel(r))} · ${esc(r.type)} · ${fmtDate(r.date)}${r.time ? " · " + fmtTime(r.time) : ""}</small></div>
      <span class="dl-d ${cls}">${days(n)}</span></div>`;
  }
  function card(r, t){
    const n = diff(r.date, t), k = r.type === "Exam" ? "#F87171" : "#C084FC", span = 30, pct = Math.max(4, Math.min(100, 100 - n / span * 100));
    return `<div class="dl-big${n < 0 ? " late" : ""}" data-open="${r.id}" style="--k:${k}" tabindex="0">
      <input type="checkbox" class="dl-cb" data-dldone="${r.id}" aria-label="Mark ${esc(r.title)} done">
      <div class="dl-kind">${esc(r.type)}${r.course ? " · " + esc(r.course) : ""}</div>
      <div class="dl-num">${n === 0 ? "Today" : n === 1 ? "1" : n < 0 ? "−" + -n : n}${Math.abs(n) > 0 ? `<small>${Math.abs(n) === 1 ? "day" : "days"}${n < 0 ? " late" : ""}</small>` : ""}</div>
      <b>${esc(r.title)}</b><span class="dl-when">${fmtDate(r.date, {weekday:"short", month:"short", day:"numeric"})}${r.time ? " · " + fmtTime(r.time) : ""}</span>
      <div class="dl-bar"><i style="width:${pct}%"></i></div></div>`;
  }
  function group(name, L, t, cls){ return L.length ? `<div class="dl-gh ${cls || ""}"><span>${name}</span><em>${L.length}</em></div>${L.map(r => row(r, t)).join("")}` : ""; }
  function render(host){
    document.body.style.setProperty("--pc", "#F87171");
    const t = todayS(), all = open(), big = all.filter(r => BIG.has(r.type) && fits(r)), small = all.filter(r => !BIG.has(r.type) && fits(r));
    const late = small.filter(r => r.date < t), wk = small.filter(r => r.date >= t && r.date <= addDays(t, 7)), later = small.filter(r => r.date > addDays(t, 7));
    const cnt = k => all.filter(r => k === "all" || (k === "exam" && r.type === "Exam") || (k === "project" && r.type === "Project") || (k === "work" && !BIG.has(r.type))).length;
    const nLate = all.filter(r => r.date < t).length;
    host.innerHTML = `<div class="dl-page"><h2 class="tr-h">Dead<em>lines</em></h2><div class="dl-sub">${all.length} coming up${nLate ? ` · <b class="bad">${nLate} late</b>` : ""}</div>
      <form class="dl-add" data-dladd><input maxlength="90" placeholder="Add one: “phys 2 exam fri 2pm”, “hw 9 tomorrow”, “dec 20 lab report”" aria-label="Add a deadline" autocomplete="off"><button type="submit">Add</button></form>
      <div class="dl-chips" role="group" aria-label="Show">${FILT.map(([k, n]) => `<button type="button" data-dlf="${k}" aria-pressed="${st.f === k}">${n}<i>${cnt(k)}</i></button>`).join("")}</div>
      ${big.length ? `<div class="dl-bigs">${big.map(r => card(r, t)).join("")}</div>` : ""}
      <div class="dl-list">${group("Late", late, t, "bad") + group("This week", wk, t) + group("Later", later, t) || `<div class="dl-empty">${all.length ? "Nothing here." : "Nothing due. Add one above."}</div>`}</div></div>`;
  }
  const host = () => { const h = $("#trk"), d = h && h.querySelector(".dl-page, .fc-over"); return d && typeof page !== "undefined" && page === "trk" ? (d.classList.contains("dl-page") ? d.parentElement : h) : null; };
  document.addEventListener("submit", e => {
    const f = e.target.closest("[data-dladd]"); if (!f) return; e.preventDefault();
    const inp = f.querySelector("input"), p = parse(inp.value); if (!p.title) return;
    const date = p.date || addDays(todayS(), 1), type = p.type || "Homework";
    Store.create({title:p.title, category:"School", course:"", type, date, time:p.time});
    inp.value = ""; toast(`Added for ${fmtDate(date)}. Tap it to set the class or details.`);
  });
  document.addEventListener("click", e => {
    const h = host(); if (!h || !h.contains(e.target)) return;
    const f = e.target.closest("[data-dlf]"); if (f && h.querySelector(".dl-page")){ st.f = f.dataset.dlf; render(h); }
  });
  document.addEventListener("change", e => {
    const c = e.target.closest("[data-dldone]"); if (!c || !host()) return;
    const id = c.dataset.dldone, el = c.closest(".dl-r,.dl-big,.fc-hero,.fc-bd"); st.hiding.add(id); el.classList.add("bye");
    setTimeout(() => { st.hiding.delete(id); Store.update(id, {completed:true}); toast("Done. Kept in To-do for 24 hours.", () => Store.update(id, {completed:false})); }, 380);
  });
  document.addEventListener("click", e => { if (e.target.closest(".dl-cb")) e.stopPropagation(); }, true);
  Store.subscribe(() => { const h = host(); if (h && h.querySelector(".dl-page") && !h.contains(document.activeElement)) render(h); });
  return {render, open, BIG, diff, days, row, card};
})();
