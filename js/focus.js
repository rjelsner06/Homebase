/* Homebase: FOCUS page (#focus). One tab for everything with a goal or a due date.
   Sub-tabs: Overview (big deadlines, due soon, this week's goals), Goals, Deadlines, To-do.
   Goals and Deadlines are the existing pages, shown inside Focus; To-do is the existing To-do page with the
   same sub-tab bar on top. Everything reads the same items, so a check-off here shows on the Dashboard too. */
"use strict";
const Focus = (() => {
  const TABS = [["focus", "Overview", "#focus"], ["goals", "Goals", "#focus/goals"], ["deadlines", "Deadlines", "#focus/deadlines"], ["todo", "To-do", "#todo"]];
  const cur = () => {
    if (typeof page !== "undefined" && page === "todo") return "todo";
    if (typeof trkId !== "undefined" && (trkId === "goals" || trkId === "deadlines")) return trkId;
    const sub = location.hash.slice(1).split("/")[1];
    return sub === "goals" || sub === "deadlines" ? sub : "focus";
  };
  const tabsHTML = () => { const c = cur(); return TABS.map(([k, n, h]) => `<a href="${h}"${k === c ? ' aria-current="page"' : ""}>${n}</a>`).join(""); };
  function paintTabs(){ $$("[data-fctabs]").forEach(el => { el.innerHTML = tabsHTML(); }); }

  function overview(){
    const t = todayS(), all = Deadlines.open(), BIG = Deadlines.BIG, big = all.filter(r => BIG.has(r.type)), small = all.filter(r => !BIG.has(r.type) && r.date <= addDays(t, 7));
    const first = big[0], rest = big.slice(1, 7), n = r => Deadlines.diff(r.date, t);
    const hero = first ? (k => `<div class="fc-hero${n(first) < 0 ? " late" : ""}" data-open="${first.id}" style="--k:${k}" tabindex="0">
        <input type="checkbox" class="dl-cb" data-dldone="${first.id}" aria-label="Mark ${esc(first.title)} done">
        <div class="fc-k">Up next · ${esc(first.type)}${first.course ? " · " + esc(first.course) : ""}</div>
        <div class="fc-num">${n(first) === 0 ? "Today" : n(first) < 0 ? "−" + -n(first) : n(first)}${n(first) ? `<small>${Math.abs(n(first)) === 1 ? "day" : "days"}${n(first) < 0 ? " late" : ""}</small>` : ""}</div>
        <b>${esc(first.title)}</b><span>${fmtDate(first.date, {weekday:"long", month:"short", day:"numeric"})}${first.time ? " · " + fmtTime(first.time) : ""}</span></div>`)(first.type === "Exam" ? "#F87171" : "#C084FC")
      : `<div class="fc-hero none"><div class="fc-k">Big deadlines</div><b>No exams or projects coming up.</b><span>Add one in Deadlines.</span></div>`;
    const more = rest.map(r => { const k = r.type === "Exam" ? "#F87171" : "#C084FC", d = n(r);
      return `<div class="fc-bd${d < 0 ? " late" : ""}" data-open="${r.id}" style="--k:${k}" tabindex="0"><input type="checkbox" class="dl-cb" data-dldone="${r.id}" aria-label="Mark ${esc(r.title)} done">
        <div class="fc-k">${esc(r.type)}${r.course ? " · " + esc(r.course) : ""}</div><div class="fc-n2">${d === 0 ? "Today" : d < 0 ? "−" + -d : d}${d ? `<small>${Math.abs(d) === 1 ? "day" : "days"}</small>` : ""}</div><b>${esc(r.title)}</b><span>${fmtDate(r.date, {weekday:"short", month:"short", day:"numeric"})}</span></div>`; }).join("");
    const due = small.slice(0, 8).map(r => { const d = n(r), cls = d < 0 ? "late" : d <= 1 ? "soon" : "";
      return `<div class="fc-dr" data-open="${r.id}" data-rid="${r.id}" style="--k:${itemColor(r)}" tabindex="0"><input type="checkbox" class="dl-cb" data-dldone="${r.id}" aria-label="Mark ${esc(r.title)} done">
        <div class="dl-tx"><b>${esc(r.title)}</b><small>${esc(catLabel(r))} · ${esc(r.type)}${r.time ? " · " + fmtTime(r.time) : ""}</small></div><span class="fc-dd ${cls}">${Deadlines.days(d)}</span></div>`; }).join("");
    return `<div class="fc-over"><div class="fc-bigs">${hero}${rest.length ? `<div class="fc-more">${more}</div>` : ""}</div>
      <div class="fc-two"><section class="fc-card" style="--k:#F472B6"><h3>Due soon<em>${small.length}</em></h3>${due || '<div class="dl-empty">Nothing due this week. Nice.</div>'}${small.length > 8 ? `<a class="fc-all" href="#focus/deadlines">See all ${small.length} ›</a>` : ""}</section>
      <section class="fc-card" style="--k:#4ADE80"><h3>Goals</h3>${Goals.overview()}</section></div></div>`;
  }
  function render(){
    const host = $("#trk"); if (!host || typeof page === "undefined" || page !== "trk") return;
    const c = cur(), a = document.activeElement; if (a && host.contains(a) && a.matches("input,select") && !a.classList.contains("dl-cb")) return;
    document.body.style.setProperty("--pc", "#FACC15");
    let body = host.querySelector(".fc-body");
    if (!body || host.dataset.fc !== c){ host.innerHTML = `<div class="fc-page"><div class="fc-top"><h2 class="tr-h">Fo<em>cus</em></h2></div><nav class="fc-tabs" data-fctabs aria-label="Focus"></nav><div class="fc-body"></div></div>`; host.dataset.fc = c; body = host.querySelector(".fc-body"); }
    else host.dataset.fc = c;
    paintTabs();
    if (c === "goals") Goals.render(body); else if (c === "deadlines") Deadlines.render(body); else body.innerHTML = overview();
  }
  const live = () => { const h = $("#trk"); return h && typeof page !== "undefined" && page === "trk" && h.querySelector(".fc-over") ? h : null; };
  Store.subscribe(() => { if (live() && !live().contains(document.activeElement)) render(); });
  addEventListener("hashchange", paintTabs);
  return {render, paintTabs};
})();
