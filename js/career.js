/* Homebase: CAREER page (#career). Internship / job applications with status and deadlines, contacts, a to-do list and a goal.
   Everything lives in one synced store (kind "career"). Each record has d.t: "app" | "contact" | "todo" | "goal". */
"use strict";
const Career = (() => {
  const Store = DocStore("homebase.career.v1", "career");
  const st = {tab:"applied", form:null, msg:""};   // form: "app" | "contact" | "import" | null
  const STAT = {todo:["To apply", "#94A3B8"], applied:["Applied", "#38BDF8"], interview:["Interview", "#FACC15"], offer:["Offer", "#4ADE80"], rejected:["Rejected", "#F87171"], declined:["Declined", "#F87171"]};
  const ORDER = ["todo", "applied", "interview", "offer", "rejected", "declined"];
  const TABS = {applied:["Applied", s => ["applied", "interview", "offer"].includes(s)], todo:["Yet to apply", s => s === "todo"], closed:["Closed", s => ["rejected", "declined"].includes(s)]};
  const recs = t => Store.all().filter(o => o.d && o.d.t === t).map(o => ({id:o.id, ...o.d}));
  const apps = () => recs("app").sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
  const daysTo = ds => ds ? Math.round((new Date(ds + "T00:00:00") - new Date(todayS() + "T00:00:00")) / 864e5) : null;
  const when = ds => { const n = daysTo(ds); return n == null ? "" : n < 0 ? `${-n}d overdue` : n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`; };
  const goal = () => recs("goal")[0] || {id:"goal", target:10};
  const put = (id, d) => Store.put(id, d);
  const patch = (id, p) => { const d = Store.get(id); if (d) put(id, {...d, ...p}); };

  // Import companies: lines like "Duke Energy — Lafayette, IN — 0 mi". Each becomes a "To apply" entry.
  function parseCos(text, A){
    const have = new Set(A.map(a => (a.company || "").trim().toLowerCase())), out = [];
    let dup = 0, bad = 0;
    String(text || "").replace(/&amp;/g, "&").split(/\r?\n/).forEach(line => {
      line = line.trim(); if (!line) return;
      const p = line.split(/\s+[\u2014\u2013-]\s+/).map(x => x.trim());
      const m = p.length >= 3 && /^([\d,.]+)\s*mi/i.exec(p[p.length - 1]);
      if (!p[0] || !m){ bad++; return; }
      const key = p[0].toLowerCase();
      if (have.has(key)){ dup++; return; }
      have.add(key);
      out.push({company:p[0].slice(0, 60), loc:p.slice(1, -1).join(" — ").slice(0, 60), dist:Math.round(parseFloat(m[1].replace(/,/g, "")))});
    });
    return {out, dup, bad};
  }
  const impMsg = (r, done) => `${done ? "Added" : "Ready to add"} ${r.out.length} ${r.out.length === 1 ? "company" : "companies"}` + (r.dup ? ` · ${r.dup} already in list` : "") + (r.bad ? ` · ${r.bad} skipped (not in the right format)` : "");
  function nextUp(A){
    const open = A.filter(a => a.date && ["todo", "applied", "interview", "offer"].includes(a.status) && daysTo(a.date) >= -3);
    const pri = {offer:0, interview:1, todo:2, applied:3};
    const all = open.slice().sort((a, b) => daysTo(a.date) - daysTo(b.date) || pri[a.status] - pri[b.status]);
    const top = all[0];
    if (!top) return `<div class="cr-next"><div><small>NEXT UP</small><b class="cr-empty">Nothing due yet. Add an application with a deadline.</b></div></div>`;
    const n = daysTo(top.date), lab = {offer:"Reply to offer", interview:"Interview", todo:"Apply by", applied:"Follow up"}[top.status];
    const side = all.slice(1, 4).map(a => `<div class="cr-srow"><span class="cr-chip" style="--k:${STAT[a.status][1]}">${STAT[a.status][0]}</span><b>${esc(a.company)}</b><i></i><span class="cr-due">${esc(when(a.date))}</span></div>`).join("");
    return `<div class="cr-next"><div class="cr-count"><small>NEXT UP</small><div class="cr-big">${Math.abs(n)}<span>${Math.abs(n) === 1 ? "day" : "days"}${n < 0 ? " ago" : ""}</span></div></div>
      <div class="cr-nmain"><b>${esc(lab)}: ${esc(top.company)}</b><small>${esc(top.role || "")} · ${esc(top.date)}</small>
        <div><button class="cr-btn f" data-cr-adv="${esc(top.id)}">${top.status === "todo" ? "Mark applied" : top.status === "offer" ? "Accept" : top.status === "applied" ? "Got interview" : "Got offer"}</button></div></div>
      <div class="cr-side">${side}</div></div>`;
  }
  function appRows(A){
    const f = TABS[st.tab][1], L = A.filter(a => f(a.status));
    if (!L.length) return `<p class="cr-note">${st.tab === "todo" ? "Nothing waiting. Add places you want to apply to." : st.tab === "closed" ? "No closed applications." : "No applications yet."}</p>`;
    return L.map(a => { const k = STAT[a.status];
      return `<div class="cr-row"><div class="cr-dot">${esc((a.company || "?")[0].toUpperCase())}</div><div class="cr-who"><b>${esc(a.company)}</b><small>${esc(a.role || (a.loc ? a.loc + (a.dist != null ? " · " + a.dist + " mi" : "") : ""))}</small></div>
        ${a.date ? `<span class="cr-due${daysTo(a.date) <= 3 ? " hot" : ""}">${esc(a.date.slice(5))} · ${esc(when(a.date))}</span>` : ""}
        <select class="cr-chip" style="--k:${k[1]}" data-cr-st="${esc(a.id)}" aria-label="Status of ${esc(a.company)}">${ORDER.map(s => `<option value="${s}"${s === a.status ? " selected" : ""}>${STAT[s][0]}</option>`).join("")}</select>
        <button class="cr-x" data-cr-del="${esc(a.id)}" aria-label="Delete">×</button></div>`; }).join("");
  }
  function render(host){
    document.body.style.setProperty("--pc", "#2DD4BF");
    const A = apps(), C = recs("contact"), T = recs("todo").sort((a, b) => (a.created || 0) - (b.created || 0)), g = goal();
    const applied = A.filter(a => a.status !== "todo").length, tg = Math.max(1, +g.target || 10);
    const cnt = k => A.filter(a => TABS[k][1](a.status)).length;
    const form = st.form === "app" ? `<form class="cr-form" data-cr-form="app"><input name="company" placeholder="Company" maxlength="60" required><input name="role" placeholder="Role" maxlength="80"><input name="date" type="date" aria-label="Deadline or date"><select name="status">${ORDER.map(s => `<option value="${s}"${s === (st.tab === "todo" ? "todo" : "applied") ? " selected" : ""}>${STAT[s][0]}</option>`).join("")}</select><button class="cr-btn f">Add</button></form>`
      : st.form === "import" ? `<form class="cr-form cr-imp" data-cr-form="import"><label class="cr-k" for="cr-imp-t">IMPORT COMPANIES</label><textarea id="cr-imp-t" name="text" rows="6" placeholder="Paste one per line:&#10;Duke Energy — Lafayette, IN — 0 mi">${esc(st.imp || "")}</textarea><div class="cr-impbar"><small class="cr-note" data-cr-impmsg>${esc(st.msg || "Format: company — city, state — distance mi")}</small><button class="cr-btn f">Import</button></div></form>`
      : st.form === "contact" ? `<form class="cr-form" data-cr-form="contact"><input name="name" placeholder="Name" maxlength="60" required><input name="info" placeholder="Role / company" maxlength="80"><input name="note" placeholder="Next step (optional)" maxlength="80"><button class="cr-btn f">Add</button></form>` : "";
    host.innerHTML = `<div class="cr-page"><div class="cr-top"><h2 class="cr-h">Career <em>tracker</em></h2><div class="cr-acts"><button class="cr-btn" data-cr-new="import">Import companies</button><button class="cr-btn" data-cr-new="contact">+ Contact</button><button class="cr-btn f" data-cr-new="app">+ Application</button></div></div>
      ${form}${st.form ? "" : st.msg ? `<p class="cr-note cr-ok">${esc(st.msg)}</p>` : ""}${nextUp(A)}
      <div class="cr-mid"><div class="cr-card"><small class="cr-k">GOAL</small><div class="cr-num">${applied}<span> of ${tg} applied</span></div><div class="cr-bar"><i style="width:${Math.min(100, Math.round(100 * applied / tg))}%"></i></div><button class="cr-link" data-cr-goal>Change goal (${tg})</button></div>
        <div class="cr-card cr-wide"><small class="cr-k">TO DO</small><div class="cr-todo">${T.map(t => `<label class="cr-t${t.done ? " done" : ""}"><input type="checkbox" data-cr-tt="${esc(t.id)}"${t.done ? " checked" : ""}><span>${esc(t.text)}</span><button class="cr-x" data-cr-del="${esc(t.id)}" aria-label="Delete">×</button></label>`).join("")}</div>
          <form data-cr-form="todo" class="cr-tadd"><input name="text" maxlength="90" placeholder="Add a to-do (email a recruiter, update resume…)" aria-label="New to-do"></form></div></div>
      <div class="cr-low"><div class="cr-card"><div class="cr-tabs">${Object.keys(TABS).map(k => `<button data-cr-tab="${k}" aria-pressed="${st.tab === k}">${TABS[k][0]} ${cnt(k)}</button>`).join("")}</div>${appRows(A)}</div>
        <div class="cr-card"><small class="cr-k">CONTACTS</small>${C.length ? C.map(c => `<div class="cr-row"><div class="cr-dot p">${esc((c.name || "?")[0].toUpperCase())}</div><div class="cr-who"><b>${esc(c.name)}</b><small>${esc(c.info || "")}</small></div><small class="cr-note">${esc(c.note || "")}</small><button class="cr-x" data-cr-del="${esc(c.id)}" aria-label="Delete">×</button></div>`).join("") : `<p class="cr-note">Add recruiters, professors and alumni you talk to.</p>`}</div></div></div>`;
  }
  const host = () => { const h = $("#trk"); return h && h.querySelector(".cr-page") ? h : null; };
  document.addEventListener("click", e => {
    const h = host(); if (!h || !h.contains(e.target)) return; const q = s => e.target.closest(s);
    let el;
    if (el = q("[data-cr-tab]")){ st.tab = el.dataset.crTab; render(h); }
    else if (el = q("[data-cr-new]")){ st.form = st.form === el.dataset.crNew ? null : el.dataset.crNew; st.msg = ""; st.imp = ""; render(h); const i = h.querySelector(".cr-form input, .cr-form textarea"); if (i) i.focus(); }
    else if (el = q("[data-cr-adv]")){ const d = Store.get(el.dataset.crAdv); if (d) patch(el.dataset.crAdv, {status:{todo:"applied", applied:"interview", interview:"offer", offer:"offer"}[d.status]}); }
    else if (el = q("[data-cr-del]")){ const id = el.dataset.crDel, d = Store.get(id); if (d){ Store.del(id); toast("Removed.", () => Store.put(id, d)); } }
    else if (q("[data-cr-goal]")){ const n = parseInt(prompt("How many applications is your goal?", goal().target || 10)); if (n > 0) put("goal", {t:"goal", target:n}); }
  });
  document.addEventListener("change", e => {
    const h = host(); if (!h || !h.contains(e.target)) return;
    if (e.target.dataset.crSt) patch(e.target.dataset.crSt, {status:e.target.value});
    else if (e.target.dataset.crTt) patch(e.target.dataset.crTt, {done:e.target.checked});
  });
  document.addEventListener("input", e => {
    const h = host(); if (!h || !h.contains(e.target) || e.target.name !== "text" || !e.target.closest(".cr-imp")) return;
    st.imp = e.target.value; const m = h.querySelector("[data-cr-impmsg]");
    if (m) m.textContent = st.imp.trim() ? impMsg(parseCos(st.imp, apps()), false) : "Format: company — city, state — distance mi";
  });
  document.addEventListener("submit", e => {
    const f = e.target.closest("[data-cr-form]"); if (!f || !host()) return; e.preventDefault();
    const v = n => (f.elements[n] ? f.elements[n].value.trim() : ""), k = f.dataset.crForm, id = "c" + uid();
    if (k === "import"){
      const r = parseCos(v("text"), apps()), now = Date.now();
      r.out.forEach((c, i) => put("c" + uid(), {t:"app", company:c.company, loc:c.loc, dist:c.dist, role:"", date:"", status:"todo", created:now + i}));
      st.msg = impMsg(r, true); st.form = null; st.imp = ""; if (r.out.length) st.tab = "todo";
    }
    else if (k === "app"){ if (!v("company")) return; put(id, {t:"app", company:v("company"), role:v("role"), date:v("date"), status:v("status") || "applied", created:Date.now()}); st.form = null; }
    else if (k === "contact"){ if (!v("name")) return; put(id, {t:"contact", name:v("name"), info:v("info"), note:v("note"), created:Date.now()}); st.form = null; }
    else if (k === "todo"){ if (!v("text")) return; put(id, {t:"todo", text:v("text"), done:false, created:Date.now()}); }
    const h = host(); if (h){ render(h); if (k === "todo"){ const i = h.querySelector(".cr-tadd input"); if (i) i.focus(); } }
  });
  Store.subscribe(() => { const h = host(); if (h && typeof page !== "undefined" && page === "trk" && !(document.activeElement && h.contains(document.activeElement) && document.activeElement.matches("input"))) render(h); });
  return {render};
})();
