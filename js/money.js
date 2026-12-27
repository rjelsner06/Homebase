/* Homebase: MONEY page (#money). Quick spending log (tap pad or keyboard), month total vs budget, comparison with past months,
   categories, college spending that gets paid back later, subscriptions (personal / college), planned purchases and savings goals.
   Saved with DocStore (synced): moneytx, moneysub, moneyplan, moneygoal, moneycfg. */
"use strict";
const MoneyTx = DocStore("homebase.money.tx.v1", "moneytx");        // {date, amt, cat, note, paid}
const MoneySubs = DocStore("homebase.money.subs.v1", "moneysub");    // {name, amt, day, kind:"personal"|"college"}
const MoneyPlans = DocStore("homebase.money.plans.v1", "moneyplan"); // {name, amt, month:"YYYY-MM"|"", on}
const MoneyGoals = DocStore("homebase.money.goals.v1", "moneygoal"); // {name, target, saved}
const MoneyCfg = DocStore("homebase.money.cfg.v1", "moneycfg");      // id "cfg": {budget, cats:{food:200}}
const Money = (() => {
  const CATS = [["food", "Food", "🍔", "#FB923C"], ["car", "Car", "🚗", "#38BDF8"], ["shop", "Shopping", "🛍", "#F472B6"], ["fun", "Fun", "🎮", "#A78BFA"], ["other", "Other", "•", "#94A3B8"], ["college", "College", "🎓", "#2DD4BF"]];
  const CAT = Object.fromEntries(CATS.map(c => [c[0], c]));
  const st = {amt:"", cat:"food", recent:"recent", subs:"all", add:"", pad:false, edit:"", date:""};
  const $$m = n => "$" + (Math.round(n * 100) / 100).toLocaleString(undefined, {minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits:2});
  const cfg = () => MoneyCfg.get("cfg") || {budget:600, cats:{}};
  const mk = s => s.slice(0, 7);
  const txs = () => MoneyTx.all().map(o => ({...o.d, id:o.id})).sort((a, b) => b.date.localeCompare(a.date) || (b.t || 0) - (a.t || 0));
  const sum = l => l.reduce((a, t) => a + t.amt, 0);
  const monthName = (m, long) => new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).toLocaleDateString(undefined, {month: long ? "long" : "short"});
  const lastMonths = n => { const t = new Date(), r = []; for (let i = n - 1; i >= 0; i--){ const d = new Date(t.getFullYear(), t.getMonth() - i, 1); r.push(d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0")); } return r; };
  const nextDue = day => { const t = new Date(), y = t.getFullYear(), m = t.getMonth(), d = Math.min(day, new Date(y, m + 1, 0).getDate());
    let dt = new Date(y, m, d); if (dt < new Date(y, m, t.getDate())) dt = new Date(y, m + 1, Math.min(day, new Date(y, m + 2, 0).getDate())); return dt; };

  function log(note){
    const a = parseFloat(st.amt); if (!(a > 0)){ toast("Type an amount first."); return; }
    MoneyTx.put("t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), {date:st.date || todayS(), amt:Math.round(a * 100) / 100, cat:st.cat, note:(note || "").trim(), paid:false, t:Date.now()});
    st.amt = ""; st.date = ""; toast(`Logged ${$$m(a)} · ${CAT[st.cat][1]}`);
  }
  const tabs = (key, opts) => `<div class="mo-ut" role="tablist">${opts.map(([k, n]) => `<button type="button" role="tab" data-motab="${key}:${k}" aria-selected="${st[key] === k}">${n}</button>`).join("")}</div>`;

  function render(host){
    document.body.style.setProperty("--pc", "#4ADE80");
    const all = txs(), cm = mk(todayS()), mine = all.filter(t => mk(t.date) === cm), c = cfg(), now = new Date();
    const personal = mine.filter(t => t.cat !== "college"), spent = sum(personal);
    const col = all.filter(t => t.cat === "college"), owed = sum(col.filter(t => !t.paid));
    const plans = MoneyPlans.all().map(o => ({...o.d, id:o.id})), planned = sum(plans.filter(p => p.on && p.month === cm));
    const left = c.budget - spent - planned, dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(), dleft = dim - now.getDate();
    const months = lastMonths(6), mt = months.map(m => sum(all.filter(t => mk(t.date) === m && t.cat !== "college")));
    const prev = mt[4], mx = Math.max(c.budget, ...mt, 1), chg = prev ? Math.round(100 * (spent - prev) / prev) : null;
    const bars = months.map((m, i) => `<div class="mo-bar"><i style="height:${Math.round(100 * mt[i] / mx)}%" class="${i === 5 ? "now" : ""}"></i><b>${monthName(m)}</b><small>${mt[i] ? $$m(mt[i]) : ""}</small></div>`).join("");
    const catRows = CATS.filter(x => x[0] !== "college").map(x => ({x, v:sum(personal.filter(t => t.cat === x[0]))})).filter(r => r.v || (c.cats || {})[r.x[0]]).sort((a, b) => b.v - a.v);
    const top = Math.max(1, ...catRows.map(r => Math.max(r.v, (c.cats || {})[r.x[0]] || 0)));
    const cats = catRows.map(({x, v}) => { const b = (c.cats || {})[x[0]]; return `<div class="mo-row"><i class="mo-dot" style="background:${x[3]}"></i><span class="n">${x[1]}</span><span class="mo-pb"><i style="width:${Math.round(100 * v / top)}%;background:${x[3]}"></i></span><b class="${b && v > b ? "over" : ""}">${$$m(v)}${b ? `<small> / ${$$m(b)}</small>` : ""}</b></div>`; }).join("") || `<p class="mo-mu">Nothing logged this month yet.</p>`;
    const txRow = t => { const x = CAT[t.cat] || CAT.other, d = new Date(t.date + "T12:00:00");
      if (st.edit === t.id) return `<form class="mo-form mo-edit" data-moform="edit" data-id="${esc(t.id)}"><input name="note" maxlength="60" placeholder="Name" value="${esc(t.note || "")}" aria-label="Name"><input name="amt" type="number" step="0.01" min="0" value="${+t.amt || 0}" required aria-label="Amount"><input name="date" type="date" value="${esc(t.date)}" required aria-label="Date"><select name="cat" aria-label="Category">${CATS.map(c => `<option value="${c[0]}"${c[0] === t.cat ? " selected" : ""}>${c[1]}</option>`).join("")}</select><button>Save</button><button type="button" data-moedit="">Cancel</button></form>`;
      return `<div class="mo-row"><i class="mo-dot" style="background:${x[3]}"></i><span class="n">${esc(t.note || x[1])}</span>${t.cat === "college" ? `<button type="button" class="mo-tag col" data-mopaid="${esc(t.id)}" aria-pressed="${!!t.paid}">${t.paid ? "College ✓ paid back" : "College · mark paid"}</button>` : ""}<span class="mo-mu">${t.date === todayS() ? "Today" : d.toLocaleDateString(undefined, {month:"short", day:"numeric"})}</span><b>−${$$m(t.amt)}</b><button type="button" class="mo-x" data-moedit="${esc(t.id)}" aria-label="Edit">✎</button><button type="button" class="mo-x" data-model="moneytx:${esc(t.id)}" aria-label="Delete">×</button></div>`; };
    const list = st.recent === "college" ? col : st.recent === "month" ? mine : st.recent === "all" ? all : all.slice(0, 8);
    const subs = MoneySubs.all().map(o => ({...o.d, id:o.id})).filter(s => st.subs === "all" || s.kind === st.subs).sort((a, b) => nextDue(a.day) - nextDue(b.day));
    const subAll = MoneySubs.all().map(o => o.d), per = sum(subAll.filter(s => s.kind !== "college").map(s => ({amt:s.amt}))), cs = sum(subAll.filter(s => s.kind === "college").map(s => ({amt:s.amt})));
    const goals = MoneyGoals.all().map(o => ({...o.d, id:o.id}));
    const pad = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"].map(k => `<button type="button" data-mokey="${k}">${k}</button>`).join("");
    host.innerHTML = `<div class="mo-page"><div class="tr-top"><h2 class="tr-h">Money <em>·</em> ${monthName(cm, true)}</h2></div><div class="mo-cols">
    <div class="mo-col"><div class="tile mo-pad" tabindex="0" data-mopad aria-label="Spending pad. Type digits, Tab to change category, Enter to log."><h2>Log <span class="mo-kb"><kbd>0-9</kbd> <kbd>Tab</kbd> <kbd>Enter</kbd></span></h2>
      <div class="mo-amt">$${st.amt || "0"}<i></i></div>
      <div class="mo-chips">${CATS.map(x => `<button type="button" class="mo-chip${x[0] === "college" ? " col" : ""}" data-mocat="${x[0]}" aria-pressed="${st.cat === x[0]}">${x[2]} ${x[1]}</button>`).join("")}</div>
      <div class="mo-keys">${pad}<button type="button" class="go" data-mogo>Log expense</button></div>
      <input class="mo-note" maxlength="60" placeholder="Note (optional)" aria-label="Note"><label class="mo-row"><span class="n">Date</span><input class="mo-note" type="date" data-modate max="${todayS()}" value="${esc(st.date || todayS())}" aria-label="Purchase date"></label></div></div>
    <div class="mo-col"><div class="tile"><h2>${monthName(cm, true)} spending <span class="mo-badge">of ${$$m(c.budget)} budget</span></h2>
      <div class="mo-big">${$$m(spent)}</div><div class="mo-pb big"><i style="width:${Math.min(100, Math.round(100 * (spent + planned) / Math.max(1, c.budget)))}%" class="${left < 0 ? "over" : ""}"></i></div>
      <p class="mo-mu">${left >= 0 ? $$m(left) + " left" : $$m(-left) + " over"} · ${dleft ? $$m(Math.max(0, left) / dleft) + "/day for " + dleft + " days" : "last day"}${planned ? " · " + $$m(planned) + " planned" : ""}${chg != null ? ` · ${chg > 0 ? "+" : ""}${chg}% vs ${monthName(months[4])}` : ""}</p>
      <div class="mo-row col"><span class="n">🎓 College, to be paid back</span><b>${$$m(owed)} owed to you</b></div></div>
    <div class="tile"><h2>Vs previous months <span class="mo-mu">personal</span></h2><div class="mo-bars">${bars}</div></div>
    <div class="tile"><h2>Categories <span class="mo-mu">personal</span></h2>${cats}</div>
    <div class="tile"><h2>Spending</h2>${tabs("recent", [["recent", "Recent"], ["month", "This month"], ["all", "All"], ["college", "College"]])}${list.map(txRow).join("") || `<p class="mo-mu">Nothing here yet.</p>`}${st.recent === "college" ? `<p class="mo-mu">${$$m(owed)} still to be paid back.</p>` : ""}</div></div>
    <div class="mo-col"><div class="tile"><h2>Subscriptions</h2>${tabs("subs", [["all", "All"], ["personal", "Personal"], ["college", "College"]])}
      ${subs.map(s => `<div class="mo-row"><span class="n">${esc(s.name)}</span><span class="mo-mu">${nextDue(s.day).toLocaleDateString(undefined, {month:"short", day:"numeric"})}</span><span class="mo-tag${s.kind === "college" ? " col" : ""}">${s.kind === "college" ? "College" : "Personal"}</span><b>${$$m(s.amt)}</b><button type="button" class="mo-x" data-model="moneysub:${esc(s.id)}" aria-label="Delete">×</button></div>`).join("") || `<p class="mo-mu">None yet.</p>`}
      <p class="mo-mu">Personal ${$$m(per)} · College ${$$m(cs)} per month</p>
      <form class="mo-form" data-moform="sub"><input name="name" placeholder="Name" required><input name="amt" type="number" step="0.01" min="0" placeholder="$" required><input name="day" type="number" min="1" max="31" placeholder="Day" required><select name="kind"><option value="personal">Personal</option><option value="college">College</option></select><button>Add</button></form></div>
    <div class="tile"><h2>Future purchases</h2>
      ${plans.map(p => `<div class="mo-row"><input type="checkbox" data-moplan="${esc(p.id)}" ${p.on ? "checked" : ""} aria-label="Count in budget"><span class="n">${esc(p.name)}</span><span class="mo-mu">${p.month ? monthName(p.month) : "someday"}</span><b>${$$m(p.amt)}</b><button type="button" class="mo-x" data-model="moneyplan:${esc(p.id)}" aria-label="Delete">×</button></div>`).join("") || `<p class="mo-mu">Add things you plan to buy.</p>`}
      <p class="mo-mu">Checked ones count in their month's budget.</p>
      <form class="mo-form" data-moform="plan"><input name="name" placeholder="What" required><input name="amt" type="number" step="0.01" min="0" placeholder="$" required><input name="month" type="month" aria-label="Month"><button>Add</button></form></div>
    <div class="tile"><h2>Budget</h2>
      <label class="mo-row"><span class="n">Monthly total</span><input class="mo-bin" data-mobud="" type="number" min="0" value="${esc(c.budget)}"></label>
      ${CATS.filter(x => x[0] !== "college").map(x => `<label class="mo-row"><i class="mo-dot" style="background:${x[3]}"></i><span class="n">${x[1]}</span><input class="mo-bin" data-mobud="${x[0]}" type="number" min="0" placeholder="none" value="${+(c.cats || {})[x[0]] || ""}"></label>`).join("")}</div>
    <div class="tile"><h2>Savings goals</h2>
      ${goals.map(g => { const p = Math.min(100, Math.round(100 * g.saved / Math.max(1, g.target))); return `<div class="mo-row"><span class="mo-ring" style="--v:${p}"><i>${p}%</i></span><span class="n">${esc(g.name)}<br><small class="mo-mu">${$$m(g.saved)} / ${$$m(g.target)}</small></span><button type="button" class="mo-chip" data-moadd="${esc(g.id)}">+ $10</button><button type="button" class="mo-x" data-model="moneygoal:${esc(g.id)}" aria-label="Delete">×</button></div>`; }).join("") || `<p class="mo-mu">Save toward something.</p>`}
      <form class="mo-form" data-moform="goal"><input name="name" placeholder="Goal" required><input name="target" type="number" min="1" step="1" placeholder="Target $" required><button>Add</button></form></div></div>
    </div></div>`;
    if (st.pad){ const p = host.querySelector("[data-mopad]"); if (p) p.focus(); }
  }
  const STORES = {moneytx:MoneyTx, moneysub:MoneySubs, moneyplan:MoneyPlans, moneygoal:MoneyGoals};
  const host = () => { const h = $("#trk"); return h && h.querySelector(".mo-page") ? h : null; };
  const redraw = () => { const h = host(); if (h) render(h); };
  function key(k){
    if (k === "⌫" || k === "Backspace") st.amt = st.amt.slice(0, -1);
    else if (k === "." && !st.amt.includes(".")) st.amt = (st.amt || "0") + ".";
    else if (/^\d$/.test(k) && !/\.\d\d$/.test(st.amt) && st.amt.length < 8) st.amt = (st.amt === "0" ? "" : st.amt) + k;
    redraw();
  }
  document.addEventListener("click", e => { const h = host(); if (!h || !h.contains(e.target)) return;
    const t = s => e.target.closest(s);
    if (t("[data-mokey]")){ st.pad = true; key(t("[data-mokey]").dataset.mokey); }
    else if (t("[data-mocat]")){ st.cat = t("[data-mocat]").dataset.mocat; redraw(); }
    else if (t("[data-mogo]")){ log(h.querySelector(".mo-note").value); redraw(); }
    else if (t("[data-motab]")){ const [k, v] = t("[data-motab]").dataset.motab.split(":"); st[k] = v; redraw(); }
    else if (t("[data-moedit]")){ st.edit = t("[data-moedit]").dataset.moedit; redraw(); }
    else if (t("[data-mopaid]")){ const id = t("[data-mopaid]").dataset.mopaid, d = MoneyTx.get(id); if (d) MoneyTx.put(id, {...d, paid:!d.paid}); }
    else if (t("[data-model]")){ const [k, id] = t("[data-model]").dataset.model.split(":"), S = STORES[k], d = S.get(id); if (d){ S.del(id); toast("Deleted.", () => S.put(id, d)); } }
    else if (t("[data-moadd]")){ const id = t("[data-moadd]").dataset.moadd, d = MoneyGoals.get(id); if (d) MoneyGoals.put(id, {...d, saved:d.saved + 10}); }
  });
  document.addEventListener("focusin", e => { const h = host(); if (h) st.pad = !!e.target.closest("[data-mopad]") && !e.target.matches("input"); });
  document.addEventListener("keydown", e => { const h = host(); if (!h || !e.target.closest("[data-mopad]")) return;
    if (e.target.matches("input")){ if (e.key === "Enter"){ e.preventDefault(); log(e.target.value); redraw(); } return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Tab"){ const i = CATS.findIndex(x => x[0] === st.cat), n = CATS[(i + (e.shiftKey ? CATS.length - 1 : 1)) % CATS.length][0];
      if ((e.shiftKey && i === 0) || (!e.shiftKey && i === CATS.length - 1 && false)) return; e.preventDefault(); st.cat = n; redraw(); }
    else if (e.key === "Enter" && !e.target.matches("button")){ e.preventDefault(); log(h.querySelector(".mo-note").value); redraw(); }
    else if (/^[\d.]$/.test(e.key) || e.key === "Backspace"){ e.preventDefault(); key(e.key); } });
  document.addEventListener("change", e => { const h = host(); if (!h || !h.contains(e.target)) return; const el = e.target;
    if (el.dataset.modate !== undefined){ st.date = el.value === todayS() ? "" : el.value; }
    else if (el.dataset.moplan){ const d = MoneyPlans.get(el.dataset.moplan); if (d) MoneyPlans.put(el.dataset.moplan, {...d, on:el.checked}); }
    else if (el.dataset.mobud !== undefined){ const c = cfg(), v = Math.max(0, parseFloat(el.value) || 0);
      MoneyCfg.put("cfg", el.dataset.mobud ? {...c, cats:{...(c.cats || {}), [el.dataset.mobud]:v}} : {...c, budget:v || c.budget}); } });
  document.addEventListener("submit", e => { const f = e.target.closest("[data-moform]"); if (!f) return; e.preventDefault();
    const v = Object.fromEntries(new FormData(f)), id = "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), k = f.dataset.moform;
    if (k === "edit"){ const o = MoneyTx.get(f.dataset.id), a = Math.round(parseFloat(v.amt) * 100) / 100; if (o && a > 0 && v.date) MoneyTx.put(f.dataset.id, {...o, amt:a, date:v.date, cat:v.cat, note:(v.note || "").trim()}); st.edit = ""; redraw(); return; }
    if (k === "sub") MoneySubs.put(id, {name:v.name.trim(), amt:+v.amt, day:Math.max(1, Math.min(31, +v.day || 1)), kind:v.kind});
    else if (k === "plan") MoneyPlans.put(id, {name:v.name.trim(), amt:+v.amt, month:v.month || "", on:!!v.month});
    else MoneyGoals.put(id, {name:v.name.trim(), target:+v.target, saved:0}); });
  for (const S of Object.values(STORES).concat(MoneyCfg)) S.subscribe(() => { const h = host(); if (h && !(document.activeElement && document.activeElement.matches(".mo-form input,.mo-bin,.mo-note,.mo-form select"))) render(h); });
  return {render};
})();
