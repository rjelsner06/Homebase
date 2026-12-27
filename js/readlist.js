/* Homebase: READING LIST page (#readlist). "Now reading" cards with one-tap page buttons, a to-read / finished list,
   star ratings and notes, a yearly book goal, pages this year and a reading streak.
   Books are one record each in a synced DocStore: {title, author, tag, status:"to"|"reading"|"done", pages, page, rating, note, added, started, finished}.
   Pages read per day are in ReadLog ({pages}, keyed by date) and drive the streak. The yearly goal is in ReadCfg ("goal"). */
"use strict";
const ReadList = (() => {
  const Books = DocStore("homebase.readlist.books.v1", "book");
  const ReadLog = DocStore("homebase.readlist.log.v1", "readlog");
  const ReadCfg = DocStore("homebase.readlist.cfg.v1", "readcfg");
  const st = {tab:"to", open:null, rate:null, when:"", date:""};   // when: "" = today, "pick" = a chosen date, "none" = no date (never counts toward the streak)
  /* Which day new pages count for: a "YYYY-MM-DD", null (no date), or undefined (asked for a date but none picked yet). */
  const logDate = () => st.when === "none" ? null : st.when === "pick" ? (st.date || undefined) : todayS();
  const books = () => Books.all().map(o => ({...o.d, id:o.id}));
  const goal = () => Math.max(1, Math.min(999, Math.round(+(ReadCfg.get("goal") || {}).n) || 12));
  const pct = b => b.pages ? Math.max(0, Math.min(100, Math.round(100 * (b.page || 0) / b.pages))) : 0;
  const stars = (n, id) => [1, 2, 3, 4, 5].map(i => `<button type="button" class="rl-s${i <= (n || 0) ? " on" : ""}" data-rls="${esc(id)},${i}" aria-label="${i} star${i > 1 ? "s" : ""}">★</button>`).join("");
  const tint = t => { let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) % 360; return `linear-gradient(135deg,hsl(${h} 70% 55%),hsl(${(h + 50) % 360} 65% 42%))`; };
  const cover = (b, s) => `<span class="rl-cv ${s || ""}" style="background:${tint(b.title)}"></span>`;
  function addPages(id, n){
    const b = Books.get(id); if (!b) return;
    const d = logDate(); if (d === undefined){ toast("Pick a date first, or choose No date."); return; }
    const page = Math.max(0, b.pages ? Math.min(b.pages, (b.page || 0) + n) : (b.page || 0) + n), gained = page - (b.page || 0);
    Books.put(id, {...b, page});
    if (gained > 0 && d){ const l = ReadLog.get(d) || {pages:0}; ReadLog.put(d, {pages:l.pages + gained}); }
  }
  function streak(){
    let n = 0; const d = new Date(); if (!ReadLog.get(ymd(d))) d.setDate(d.getDate() - 1);   // today not logged yet doesn't break it
    while (ReadLog.get(ymd(d))){ n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  function nowCard(b, big){
    const rate = st.rate === b.id;
    return `<div class="rl-now${big ? " big" : ""}">${cover(b, big ? "lg" : "")}<div class="rl-nb">
      <h3>${esc(b.title)}</h3><div class="note">${esc([b.author, b.pages ? `p. ${b.page || 0} of ${b.pages}` : (b.page ? `p. ${b.page}` : "")].filter(Boolean).join(" · "))}</div>
      ${b.pages ? `<div class="rl-bar"><i style="width:${pct(b)}%"></i></div>` : ""}
      <div class="rl-btns"><button type="button" class="btn small" data-rlp="${esc(b.id)},10">+10${big ? " pages" : ""}</button><button type="button" class="btn small" data-rlp="${esc(b.id)},25">+25</button>
        <form class="rl-set" data-rlset="${esc(b.id)}"><input type="number" min="0" inputmode="numeric" placeholder="page" aria-label="Set current page"><button class="btn small" type="submit">Set</button></form>
        <button type="button" class="btn small primary" data-rlfin="${esc(b.id)}">Finish</button><button type="button" class="btn small ghost" data-rlx="${esc(b.id)}" aria-label="Remove ${esc(b.title)}">×</button></div></div>
      ${big && b.pages ? `<div class="rl-ring" style="--v:${pct(b)}"><span>${pct(b)}%</span></div>` : ""}</div>`;
  }
  function row(b){
    const open = st.open === b.id, id = esc(b.id);
    const right = b.status === "to" ? `<button type="button" class="btn small" data-rlst="${id}">Start</button>`
      : `<span class="rl-stars">${stars(b.rating, b.id)}</span>`;
    return `<div class="rl-li"><div class="rl-lr" data-rlo="${id}" role="button" tabindex="0" aria-expanded="${open}">${cover(b, "sm")}<b>${esc(b.title)}${b.author ? ` <span class="note">· ${esc(b.author)}</span>` : ""}</b>${b.tag ? `<span class="rl-chip">${esc(b.tag)}</span>` : ""}${right}</div>
      ${open ? `<div class="rl-det"><div class="rl-f"><input data-rlf="author,${id}" value="${esc(b.author || "")}" placeholder="Author" aria-label="Author"><input data-rlf="tag,${id}" value="${esc(b.tag || "")}" placeholder="Tag (Class, Energy…)" aria-label="Tag"><input data-rlf="pages,${id}" type="number" min="0" value="${+b.pages || ""}" placeholder="Pages" aria-label="Total pages"></div>
        <textarea data-rlf="note,${id}" rows="3" placeholder="Notes: what you learned, favorite quotes…" aria-label="Notes">${esc(b.note || "")}</textarea>
        <div class="rl-btns">${b.status === "done" ? `<button type="button" class="btn small" data-rlre="${id}">Read again</button>` : ""}<button type="button" class="btn small danger" data-rlx="${id}">Delete</button></div></div>` : (b.note ? `<div class="note rl-q">“${esc(b.note)}”</div>` : "")}</div>`;
  }
  function render(host){
    document.body.style.setProperty("--pc", "#4ADE80");
    const all = books(), reading = all.filter(b => b.status === "reading").sort((a, b) => (b.started || 0) - (a.started || 0));
    const to = all.filter(b => b.status === "to").sort((a, b) => (a.added || 0) - (b.added || 0));
    const yr = String(new Date().getFullYear()), done = all.filter(b => b.status === "done").sort((a, b) => (b.finished || 0) - (a.finished || 0));
    const doneYr = done.filter(b => b.finished && new Date(b.finished).getFullYear() === +yr), g = goal(), pg = doneYr.reduce((a, b) => a + (+b.pages || 0), 0);
    const shown = st.tab === "to" ? to : st.tab === "done" ? done : [...to, ...done];
    const days = Array.from({length:14}, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 13 + i); return !!ReadLog.get(ymd(d)); });
    const rec = done.slice(0, 3), n = streak();
    host.innerHTML = `<div class="rl-page"><div class="tr-top"><div><h2 class="tr-h">Reading <em>list</em></h2><div class="note">Type a title, press Enter. Add the author after a dash: Dune - Frank Herbert.</div></div>
      <form class="rl-add" data-rladd autocomplete="off"><input maxlength="120" placeholder="+ Add a book" aria-label="Add a book"><button class="btn small primary" type="submit">Add</button></form></div>
      <div class="rl-grid"><div class="rl-col">
        <div class="tile"><h2 class="rl-h">Now reading</h2><div class="rl-when"><label>Pages and finishes count for <select data-rlwhen aria-label="Which day pages count for"><option value=""${st.when === "" ? " selected" : ""}>Today</option><option value="pick"${st.when === "pick" ? " selected" : ""}>A date I pick</option><option value="none"${st.when === "none" ? " selected" : ""}>No date (not in streak)</option></select></label>${st.when === "pick" ? `<input type="date" data-rldate value="${esc(st.date)}" max="${todayS()}" aria-label="Date read">` : ""}</div>${reading.length ? reading.map((b, i) => nowCard(b, i === 0)).join("") : `<p class="note">Nothing in progress. Tap Start on a book below.</p>`}</div>
        <div class="tile"><div class="rl-tabs" role="group" aria-label="List">${[["to", "To read", to.length], ["done", "Finished", done.length], ["all", "All", to.length + done.length]].map(([k, n2, c]) => `<button type="button" class="btn small${st.tab === k ? " on" : ""}" data-rlt="${k}" aria-pressed="${st.tab === k}">${n2} ${c}</button>`).join("")}</div>
          ${shown.length ? shown.map(row).join("") : `<p class="note">${st.tab === "done" ? "No finished books yet." : "Nothing here. Add a book above."}</p>`}</div></div>
      <div class="rl-col"><div class="tile"><h2 class="rl-h">This year</h2><div class="rl-big"><div><b>${doneYr.length}</b><span class="note"><button type="button" class="rl-goal" data-rlg title="Change yearly goal">of ${g} books ✎</button></span></div><div><b>${pg.toLocaleString()}</b><span class="note">pages</span></div></div>
          <div class="rl-bar"><i style="width:${Math.min(100, Math.round(100 * doneYr.length / g))}%"></i></div>
          <h2 class="rl-h" style="margin-top:16px">Streak</h2><div class="note">${n ? `🔥 ${n} day${n > 1 ? "s" : ""} in a row` : "Add pages today to start one"} · last 14 days</div><div class="rl-days">${days.map(x => `<i class="${x ? "on" : ""}"></i>`).join("")}</div></div>
        <div class="tile"><h2 class="rl-h">Recently finished</h2>${rec.length ? rec.map(b => `<div class="rl-rf"><b>${esc(b.title)}</b><span class="rl-stars">${stars(b.rating, b.id)}</span></div>${b.note ? `<div class="note rl-q">“${esc(b.note)}”</div>` : ""}`).join("") : `<p class="note">Finished books show up here.</p>`}</div></div></div></div>`;
  }
  const mine = e => { const h = $("#trk"); return h && h.contains(e.target) && h.querySelector(".rl-page") ? h : null; };
  const redraw = () => { const h = $("#trk"); if (h) render(h); };
  document.addEventListener("click", e => {
    const h = mine(e); if (!h) return; const T = e.target, c = s => T.closest(s);
    let m;
    if ((m = c("[data-rlp]"))){ const [id, n] = m.dataset.rlp.split(","); addPages(id, +n); }
    else if ((m = c("[data-rlfin]"))){ const b = Books.get(m.dataset.rlfin); if (b){ const d = logDate(); if (d === undefined){ toast("Pick a date first, or choose No date."); return; }
        const fin = b.pages || b.page || 0, gained = Math.max(0, fin - (b.page || 0));
        if (d && gained){ const l = ReadLog.get(d) || {pages:0}; ReadLog.put(d, {pages:l.pages + gained}); }
        Books.put(m.dataset.rlfin, {...b, status:"done", finished:d ? parseYmd(d).getTime() + 43200000 : Date.now(), page:fin}); st.tab = "done"; st.open = m.dataset.rlfin; toast("Finished! Tap the stars to rate it."); } }
    else if ((m = c("[data-rlst]"))){ const b = Books.get(m.dataset.rlst); if (b) Books.put(m.dataset.rlst, {...b, status:"reading", started:Date.now(), page:b.page || 0}); }
    else if ((m = c("[data-rlre]"))){ const b = Books.get(m.dataset.rlre); if (b) Books.put(m.dataset.rlre, {...b, status:"reading", started:Date.now(), page:0, finished:null}); }
    else if ((m = c("[data-rls]"))){ const [id, n] = m.dataset.rls.split(","), b = Books.get(id); if (b) Books.put(id, {...b, rating:b.rating === +n ? 0 : +n}); e.stopPropagation(); }
    else if ((m = c("[data-rlx]"))){ const id = m.dataset.rlx, b = Books.get(id); if (b){ Books.del(id); toast("Book removed.", () => Books.put(id, {...b})); } }
    else if ((m = c("[data-rlt]"))){ st.tab = m.dataset.rlt; redraw(); }
    else if (c("[data-rlg]")){ const v = parseInt(prompt("Books to read this year?", goal())); if (v > 0) ReadCfg.put("goal", {n:Math.min(999, v)}); }
    else if ((m = c("[data-rlo]")) && !c("button")){ st.open = st.open === m.dataset.rlo ? null : m.dataset.rlo; redraw(); }
  });
  document.addEventListener("keydown", e => { const h = mine(e), m = e.target.closest && e.target.closest("[data-rlo]"); if (h && m && (e.key === "Enter" || e.key === " ") && e.target === m){ e.preventDefault(); st.open = st.open === m.dataset.rlo ? null : m.dataset.rlo; redraw(); } });
  document.addEventListener("submit", e => {
    const h = mine(e); if (!h) return; const f = e.target.closest("[data-rladd],[data-rlset]"); if (!f) return; e.preventDefault();
    const v = f.querySelector("input").value.trim(); if (!v) return;
    if (f.matches("[data-rladd]")){
      const [t, ...a] = v.split(/\s+[-–—]\s+/), id = "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      Books.put(id, {title:t.trim(), author:a.join(" - ").trim(), tag:"", status:"to", pages:0, page:0, rating:0, note:"", added:Date.now()}); st.tab = "to";
    } else { const id = f.dataset.rlset, b = Books.get(id); if (b) addPages(id, Math.max(0, +v - (b.page || 0))); if (b && +v < (b.page || 0)) Books.put(id, {...Books.get(id), page:+v}); }
  });
  document.addEventListener("change", e => {
    const w = e.target.closest && e.target.closest("[data-rlwhen],[data-rldate]");
    if (w && mine(e)){ if (w.matches("[data-rlwhen]")) st.when = w.value; else st.date = w.value; redraw(); return; }
    const h = mine(e), i = e.target.closest && e.target.closest("[data-rlf]"); if (!h || !i) return;
    const [k, id] = i.dataset.rlf.split(","), b = Books.get(id); if (b) Books.put(id, {...b, [k]:k === "pages" ? Math.max(0, +i.value || 0) : i.value.trim()});
  });
  for (const S of [Books, ReadLog, ReadCfg]) S.subscribe(() => { const h = $("#trk"); if (!h || typeof page === "undefined" || page !== "trk" || !h.querySelector(".rl-page")) return;
    const a = document.activeElement; if (a && h.contains(a) && a.matches("input,textarea") && !a.closest("[data-rladd],[data-rlset]")) return; render(h); });
  return {render};
})();
