/* Homebase: CLASSES page (#classes). A grades hub: one card per class, and inside a class the grade split
   (homework / quizzes / exams / final ...), upcoming work, scores and a "what do I need on the final" calculator.
   Assignments and exams are the normal to-do items (same course name), so they already show in the to-do list and
   calendar. Logging a score also checks the item off. Only two things are new and saved (Sync kind "grade"):
   - a class record  id "c:<course>"   {k:"class", course, cats:[{id,name,weight,types[],final?}]}
   - a score record  id "s:<itemId>" or "m:<id>"  {k:"score", course, cat?, item?, name?, pts, of}
   Percent per category = total points / total possible. Overall = category percents x weights, counting only graded categories. */
"use strict";
const GradeStore = DocStore("homebase.grades.v1", "grade");
const Classes = (() => {
  const st = {cls:null, edit:false, add:false, oldOpen:false};
  const GT = ["Homework","Quiz","Exam","Lab","Project","Reading"];   // item types that can be graded
  const DEF_CATS = () => [
    {id:"hw", name:"Homework", weight:20, types:["Homework"]}, {id:"qz", name:"Quizzes", weight:10, types:["Quiz"]},
    {id:"ex", name:"Exams", weight:40, types:["Exam"]}, {id:"fn", name:"Final exam", weight:30, types:["Exam"], final:true}];
  const LETTERS = [[93, "A"], [90, "A-"], [87, "B+"], [83, "B"], [80, "B-"], [77, "C+"], [73, "C"], [70, "C-"], [67, "D+"], [60, "D"], [0, "F"]];
  const letter = p => (LETTERS.find(l => p >= l[0]) || [0, "F"])[1];
  const colorOf = c => typeof courseColor === "function" ? courseColor(c) : "var(--accent)";
  const fmt = n => (Math.round(n * 10) / 10).toString();
  const all = () => GradeStore.all().map(o => ({...o.d, id:o.id}));
  const cfgOf = c => { const d = GradeStore.get("c:" + c); return d && d.k === "class" ? d : null; };
  const catsOf = c => (cfgOf(c) || {}).cats || DEF_CATS();
  const items = c => Store.all().filter(r => r.course === c && GT.includes(r.type));
  const scoreOf = id => { const d = GradeStore.get("s:" + id); return d && d.k === "score" ? d : null; };
  const isOld = c => !!(cfgOf(c) || {}).old;
  function allCourses(){
    const set = new Set(all().filter(o => o.k === "class" && !o.hidden).map(o => o.course));
    for (const r of Store.all()) if (r.course && ["Homework","Exam","Quiz"].includes(r.type) && !(cfgOf(r.course) || {}).hidden) set.add(r.course);
    return [...set].sort();
  }
  const courses = () => allCourses().filter(c => !isOld(c));
  const oldCourses = () => allCourses().filter(isOld);
  /* which category does an item belong to: "final" in the title -> the final category, else the first one that takes its type */
  function catFor(it, cats){
    const f = cats.find(x => x.final), n = cats.filter(x => !x.final && (x.types || []).includes(it.type));
    if (f && (f.types || []).includes(it.type) && /final/i.test(it.title)) return f;
    return n[0] || (f && (f.types || []).includes(it.type) && !n.length ? f : null);
  }
  /* every graded entry for a class: [{key, name, cat, pts, of, date}] */
  function entries(c){
    const cats = catsOf(c), out = [];
    for (const it of items(c)){ const s = scoreOf(it.id); if (!s) continue; const k = (s.cat && cats.find(x => x.id === s.cat)) || catFor(it, cats); if (k) out.push({key:"s:" + it.id, name:it.title, cat:k.id, pts:+s.pts, of:+s.of, date:it.date}); }
    for (const o of all()) if (o.k === "score" && o.course === c && o.id.startsWith("m:") && cats.some(x => x.id === o.cat)) out.push({key:o.id, name:o.name || "Score", cat:o.cat, pts:+o.pts, of:+o.of, date:o.date || ""});
    return out;
  }
  function calc(c){
    const cats = catsOf(c), E = entries(c), rows = cats.map(k => {
      const L = E.filter(e => e.cat === k.id), of = L.reduce((a, e) => a + e.of, 0), pts = L.reduce((a, e) => a + e.pts, 0);
      return {...k, n:L.length, pct:of > 0 ? 100 * pts / of : null};
    });
    const g = rows.filter(r => r.pct != null), gw = g.reduce((a, r) => a + r.weight, 0), tw = rows.reduce((a, r) => a + r.weight, 0) || 100;
    return {rows, E, overall:gw ? g.reduce((a, r) => a + r.weight * r.pct, 0) / gw : null, counted:100 * gw / tw, total:tw, cur:gw ? g.reduce((a, r) => a + r.weight * r.pct, 0) / gw : null};
  }
  /* needed average on category `k` to finish at `target`: other ungraded categories are assumed to score at the current average */
  function need(R, k, target){
    const others = R.rows.filter(r => r.id !== k.id), done = others.filter(r => r.pct != null), cur = R.cur == null ? 0 : R.cur;
    const have = done.reduce((a, r) => a + r.weight * r.pct, 0) + others.filter(r => r.pct == null).reduce((a, r) => a + r.weight * cur, 0);
    return k.weight ? (target * R.total - have) / k.weight : null;
  }
  function parseScore(s, dflt){
    s = String(s || "").trim().replace(/%$/, ""); if (!s) return null;
    const m = s.match(/^(\d+(?:\.\d+)?)\s*(?:\/|out of|of)\s*(\d+(?:\.\d+)?)$/i);
    if (m && +m[2] > 0) return {pts:+m[1], of:+m[2]};
    if (/^\d+(\.\d+)?$/.test(s)) return {pts:+s, of:dflt || 100};
    return null;
  }
  const cardsOfClass = c => { const R = calc(c), up = items(c).filter(r => !r.completed && !scoreOf(r.id)).sort((a, b) => a.date.localeCompare(b.date))[0];
    return {R, up}; };

  /* ---------- hub (design A) ---------- */
  function hub(host){
    const L = courses(), gp = L.map(c => calc(c).overall).filter(x => x != null);
    const cards = L.map(c => { const {R, up} = cardsOfClass(c), p = R.overall;
      return `<button type="button" class="cl-card" data-clo="${esc(c)}" style="--c:${colorOf(c)}"><small>${esc(c)}</small>
        <b class="cl-big">${p == null ? "—" : fmt(p) + "%"}</b><span class="cl-bar"><i style="width:${p == null ? 0 : Math.min(100, p)}%"></i></span>
        <span class="cl-foot"><span>${up ? "Next: " + esc(up.title) + " · " + esc(up.date.slice(5)) : "Nothing due"}</span>${p == null ? "" : `<em>${letter(p)}</em>`}</span></button>`; }).join("");
    const opts = L.map(c => `<option>${esc(c)}</option>`).join(""), O = oldCourses();
    const oldHTML = O.length ? `<details class="cl-old"${st.oldOpen ? " open" : ""}><summary>Old classes <small>${O.length}</small></summary><div class="cl-grid">${O.map(c => { const p = calc(c).overall;
      return `<div class="cl-card cl-oc" style="--c:${colorOf(c)}"><button type="button" class="cl-ocb" data-clo="${esc(c)}"><small>${esc(c)}</small><b class="cl-big">${p == null ? "—" : fmt(p) + "%"}</b>${p == null ? "" : `<em>${letter(p)}</em>`}</button><button type="button" class="cl-mv" data-clold="${esc(c)}" data-v="0">Move back</button></div>`; }).join("")}</div></details>` : "";
    host.innerHTML = `<div class="cl-page"><h2 class="tr-h">Your <em>classes</em></h2><div class="cl-sub">${L.length} class${L.length === 1 ? "" : "es"}${gp.length ? " · average " + fmt(gp.reduce((a, b) => a + b, 0) / gp.length) + "%" : ""}</div>
      <div class="cl-grid">${cards}<div class="cl-card cl-new">${st.add ? `<form data-clnew><input name="n" placeholder="Class name, e.g. ECE 20100" maxlength="40" required autofocus><button type="submit">Add</button></form>` : `<button type="button" data-clnewb>＋ Add class</button>`}
        <button type="button" class="cl-imp" data-climp>Import syllabus</button></div></div>
      ${L.length ? `<form class="tile cl-quick" data-clq><small>QUICK LOG A SCORE</small><div><select name="c" aria-label="Class">${opts}</select><input name="n" placeholder="Assignment (HW 6)" aria-label="Assignment" required><input name="s" placeholder="18/20" size="7" aria-label="Score" required><button type="submit">Log</button></div></form>` : `<p class="note">Add a class or import a schedule. Classes from imported schedules show up here by themselves.</p>`}${oldHTML}</div>`;
    if (st.add){ const i = host.querySelector("[data-clnew] input"); if (i) i.focus(); }
  }

  /* ---------- one class (design B) ---------- */
  function detail(host){
    const c = st.cls, R = calc(c), cats = R.rows, col = colorOf(c), p = R.overall;
    const up = items(c).filter(r => !r.completed && !scoreOf(r.id)).sort((a, b) => a.date.localeCompare(b.date));
    const brk = cats.map(k => `<div class="cl-r"><span>${esc(k.name)} <small>${+k.weight || 0}%</small></span><span class="cl-bar sm"><i style="width:${k.pct == null ? 0 : Math.min(100, k.pct)}%"></i></span><b class="mono">${k.pct == null ? "—" : fmt(k.pct) + "%"}</b></div>`).join("");
    const fin = cats.find(k => k.final && k.pct == null) || cats.find(k => k.pct == null);
    const targets = [["A",90],["B",80],["C",70]].map(([L, t]) => { const n = fin ? need(R, fin, t) : null; return `<div class="cl-r"><span>For ${L} (${t}%)</span><b class="mono">${n == null ? "—" : n <= 0 ? "Already safe" : n > 100 ? fmt(n) + "% (out of reach)" : fmt(n) + "%"}</b></div>`; }).join("");
    const nA = fin ? need(R, fin, 90) : null;
    const calcHTML = fin ? `<div class="cl-big">${nA == null ? "—" : nA <= 0 ? "Safe" : fmt(nA) + "%"}</div><div class="cl-mut">needed on ${esc(fin.name)} (${+fin.weight || 0}%) to finish with an A${R.cur != null ? ". Other ungraded parts are assumed at your current " + fmt(R.cur) + "%." : ""}</div>${targets}
      <form class="cl-what" data-clwhat="${esc(fin.id)}"><input name="g" placeholder="Try a final score, e.g. 85" inputmode="decimal" aria-label="Try a score"><b class="mono" data-clout>—</b></form>`
      : `<div class="cl-mut">Every part of the grade has a score. Final: <b>${p == null ? "—" : fmt(p) + "% (" + letter(p) + ")"}</b></div>`;
    const upHTML = up.map(r => { const k = catFor(r, cats); return `<form class="cl-up" data-clup="${esc(r.id)}"><span>${typeDot(r.type)} <b>${esc(r.title)}</b> <small>${esc(r.date.slice(5))}${k ? " · " + esc(k.name) : ""}</small></span><input name="s" placeholder="18/20" size="7" aria-label="Score for ${esc(r.title)}"><button type="submit">Log score</button></form>`; }).join("") || `<div class="cl-mut">Nothing upcoming. Add work below or import the syllabus.</div>`;
    const done = R.E.slice().sort((a, b) => (b.date || "").localeCompare(a.date || "")).map(e => `<div class="cl-r"><span>${esc(e.name)} <small>${esc((cats.find(k => k.id === e.cat) || {}).name || "")}</small></span><span class="cl-sc"><b class="mono">${fmt(e.pts)}/${fmt(e.of)}</b><button type="button" data-clx="${esc(e.key)}" aria-label="Remove score">×</button></span></div>`).join("");
    const opt = cats.map(k => `<option value="${esc(k.id)}">${esc(k.name)}</option>`).join("");
    const editor = st.edit ? `<form class="tile cl-ed" data-cled><small>GRADE SPLIT (should total 100%)</small>${cats.map(k => `<div class="cl-er" data-id="${esc(k.id)}"><input name="nm" value="${esc(k.name)}" aria-label="Name"><input name="w" type="number" min="0" max="100" value="${+k.weight || 0}" aria-label="Weight percent">%
        <select name="ty" aria-label="Takes">${["Homework","Quiz","Exam","Lab","Project","Reading",""].map(t => `<option value="${t}"${(k.types || [])[0] === t || (!(k.types || []).length && !t) ? " selected" : ""}>${t || "Manual only"}</option>`).join("")}</select>
        <label><input type="checkbox" name="fi"${k.final ? " checked" : ""}> final</label><button type="button" data-clrm="${esc(k.id)}" aria-label="Remove">×</button></div>`).join("")}
      <div class="cl-edb"><button type="button" data-cladd>＋ Part</button><button type="submit" class="pri">Save</button></div></form>` : "";
    host.innerHTML = `<div class="cl-page" style="--c:${col}"><a class="btn small tr-back" href="#classes" data-clback>← Classes</a>
      <div class="cl-head"><div><small>${esc(c)}</small><h2 class="tr-h">${esc(c)}</h2></div><span><button type="button" class="btn small" data-clold="${esc(c)}" data-v="${isOld(c) ? 0 : 1}">${isOld(c) ? "Move back to classes" : "Move to old classes"}</button> <button type="button" class="btn small" data-cledit>${st.edit ? "Close" : "Edit grade split"}</button> <button type="button" class="btn small" data-climp>Import syllabus</button></span></div>${editor}
      <div class="cl-two"><div class="tile cl-t" style="--c:${col}"><small>GRADED SO FAR</small><div class="cl-big">${p == null ? "—" : fmt(p) + "%"}</div><div class="cl-mut">${p == null ? "No scores yet" : letter(p) + " range · " + Math.round(R.counted) + "% of the grade counted"}</div>${brk}</div>
      <div class="tile cl-t" style="--c:#FB923C"><small>WHAT DO I NEED ON THE FINAL?</small>${calcHTML}</div></div>
      <div class="tile cl-t" style="--c:${col}"><small>UPCOMING</small>${upHTML}
        <form class="cl-add2" data-cladd2><input name="n" placeholder="Add work: HW 8" required><input name="d" type="date" value="${todayS()}" aria-label="Due"><select name="t" aria-label="Type">${GT.map(t => `<option>${t}</option>`).join("")}</select><button type="submit">Add</button></form></div>
      <div class="tile cl-t" style="--c:${col}"><small>SCORES</small>${done || `<div class="cl-mut">Scores you log show here.</div>`}
        <form class="cl-add2" data-clman><input name="n" placeholder="Other score (Attendance)" required><select name="k" aria-label="Part">${opt}</select><input name="s" placeholder="9/10" size="7" required><button type="submit">Log</button></form></div></div>`;
  }
  function render(host){
    document.body.style.setProperty("--pc", "#38BDF8");
    st.cls && courses().concat(st.cls).includes(st.cls) ? detail(host) : (st.cls = null, hub(host));
  }
  const ensureClass = c => { if (!cfgOf(c)) GradeStore.put("c:" + c, {k:"class", course:c, cats:DEF_CATS()}); };
  function logItem(id, text){
    const it = Store.get(id), r = it && parseScore(text, 100); if (!r){ toast("Type a score like 18/20 or 85."); return false; }
    GradeStore.put("s:" + id, {k:"score", course:it.course, pts:r.pts, of:r.of});
    if (!it.completed) Store.put([{...it, completed:true}]);
    return true;
  }
  const page$ = () => { const h = $("#trk"); return h && h.querySelector(".cl-page") ? h : null; };
  const redo = () => { const h = page$(); if (h) render(h); };
  document.addEventListener("click", e => {
    const h = page$(); if (!h || !h.contains(e.target)) return; const t = e.target, B = s => t.closest(s);
    let b;
    if ((b = B("[data-clo]"))){ st.cls = b.dataset.clo; st.edit = false; redo(); }
    else if ((b = B("[data-clold]"))){ const c = b.dataset.clold, v = b.dataset.v === "1"; ensureClass(c); const d = GradeStore.get("c:" + c);
      GradeStore.put("c:" + c, {...d, old:v}); if (v) st.oldOpen = true; if (st.cls) st.cls = null; toast(v ? c + " moved to Old classes." : c + " moved back to classes.", () => GradeStore.put("c:" + c, {...d, old:!v})); }
    else if (B("[data-clback]")){ e.preventDefault(); st.cls = null; redo(); }
    else if (B("[data-clnewb]")){ st.add = true; redo(); }
    else if (B("[data-climp]")){ const i = $("#btn-import-top"); if (i) i.click(); else toast("Open Import schedule from the Calendar page."); }
    else if (B("[data-cledit]")){ st.edit = !st.edit; ensureClass(st.cls); redo(); }
    else if ((b = B("[data-clx]"))){ const k = b.dataset.clx, d = GradeStore.get(k), it = k.startsWith("s:") ? Store.get(k.slice(2)) : null;
      GradeStore.del(k); toast("Score removed.", () => GradeStore.put(k, d)); }
    else if ((b = B("[data-clrm]"))){ b.closest(".cl-er").remove(); }
    else if (B("[data-cladd]")){ const f = B("[data-cled]"), d = document.createElement("div"); d.className = "cl-er"; d.dataset.id = "n" + Date.now().toString(36);
      d.innerHTML = `<input name="nm" placeholder="Name" aria-label="Name"><input name="w" type="number" min="0" max="100" value="10" aria-label="Weight percent">%<select name="ty">${["Homework","Quiz","Exam","Lab","Project","Reading",""].map(x => `<option value="${x}">${x || "Manual only"}</option>`).join("")}</select><label><input type="checkbox" name="fi"> final</label><button type="button" data-clrm="" aria-label="Remove">×</button>`;
      f.querySelector(".cl-edb").before(d); }
  });
  document.addEventListener("input", e => {
    const f = e.target.closest("[data-clwhat]"); if (!f || !page$()) return; const c = st.cls, R = calc(c), k = R.rows.find(r => r.id === f.dataset.clwhat), g = parseFloat(e.target.value), o = f.querySelector("[data-clout]");
    if (!k || isNaN(g)){ o.textContent = "—"; return; }
    const others = R.rows.filter(r => r.id !== k.id), cur = R.cur == null ? 0 : R.cur, sum = others.reduce((a, r) => a + r.weight * (r.pct == null ? cur : r.pct), 0) + k.weight * g;
    o.textContent = fmt(sum / R.total) + "% (" + letter(sum / R.total) + ")";
  });
  document.addEventListener("submit", e => {
    const f = e.target; if (!page$() || !f.closest(".cl-page")) return; e.preventDefault(); const fd = new FormData(f);
    if (f.matches("[data-clnew]")){ const n = String(fd.get("n")).trim(); if (n){ ensureClass(n); st.add = false; st.cls = n; } redo(); }
    else if (f.matches("[data-clq]")){ const c = fd.get("c"), r = parseScore(fd.get("s"), 100); if (!r) return toast("Type a score like 18/20 or 85.");
      const n = String(fd.get("n")).trim(), cats = catsOf(c), ty = /quiz/i.test(n) ? "Quiz" : /exam|midterm|final/i.test(n) ? "Exam" : /lab/i.test(n) ? "Lab" : "Homework";
      const ex = items(c).find(r2 => r2.title.toLowerCase() === n.toLowerCase());
      if (ex) logItem(ex.id, fd.get("s")); else { const id = uid(); Store.put([{id, title:n, course:c, type:ty, date:todayS(), completed:true, category:"School"}]); GradeStore.put("s:" + id, {k:"score", course:c, pts:r.pts, of:r.of}); }
      ensureClass(c); toast("Logged " + n + " " + fmt(r.pts) + "/" + fmt(r.of)); f.reset(); }
    else if (f.matches("[data-clup]")){ if (logItem(f.dataset.clup, fd.get("s"))) toast("Score logged. Item checked off."); }
    else if (f.matches("[data-cladd2]")){ const n = String(fd.get("n")).trim(); if (n){ Store.put([{id:uid(), title:n, course:st.cls, type:fd.get("t"), date:fd.get("d") || todayS(), category:"School"}]); toast("Added to your to-do list."); } f.reset(); }
    else if (f.matches("[data-clman]")){ const r = parseScore(fd.get("s"), 100); if (!r) return toast("Type a score like 9/10."); GradeStore.put("m:" + uid(), {k:"score", course:st.cls, cat:fd.get("k"), name:String(fd.get("n")).trim(), pts:r.pts, of:r.of, date:todayS()}); }
    else if (f.matches("[data-cled]")){ const cats = [...f.querySelectorAll(".cl-er")].map(r => { const ty = r.querySelector("[name=ty]").value; return {id:r.dataset.id, name:r.querySelector("[name=nm]").value.trim() || "Part", weight:Math.max(0, +r.querySelector("[name=w]").value || 0), types:ty ? [ty] : [], final:r.querySelector("[name=fi]").checked}; });
      const tot = cats.reduce((a, k) => a + k.weight, 0); GradeStore.put("c:" + st.cls, {k:"class", course:st.cls, cats}); st.edit = false; if (tot !== 100) toast("Heads up: the weights add up to " + tot + "%."); }
  });
  const sub = () => { const h = page$(); if (h && typeof page !== "undefined" && page === "trk" && !h.contains(document.activeElement && document.activeElement.closest("input,select") ? document.activeElement : null)) render(h); };
  GradeStore.subscribe(sub); Store.subscribe(sub);
  return {render, courses};
})();
