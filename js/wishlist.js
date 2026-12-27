/* Homebase: WISHLIST page (#wishlist). Planned purchases as cards: price, priority, when, store, link.
   One synced record per item (Sync kind "wish"). Tapping Bought removes the item (with Undo).
   Quick add: type "AirPods 129 high https://..." and press Enter. Price, priority and link are picked out of the text. */
"use strict";
const WishStore = DocStore("homebase.wishlist.v1", "wish");
const Wishlist = (() => {
  const VKEY = "homebase.wishlist.view";
  const PRI = {H:{n:"High", o:0, c:"#F87171"}, M:{n:"Medium", o:1, c:"#FBBF24"}, L:{n:"Low", o:2, c:"#38BDF8"}};
  const WHEN = {soon:{n:"Need soon", o:0, c:"#F87171"}, sem:{n:"This semester", o:1, c:"#FBBF24"}, some:{n:"Someday", o:2, c:"#38BDF8"}};
  const SORTS = {lo:"Lowest price", hi:"Highest price", pri:"Priority", new:"Newest", name:"Name"};
  const GROUPS = {when:"When", pri:"Priority", store:"Store", none:"None"};
  const st = {group:"when", sort:"hi", edit:null};
  try { Object.assign(st, JSON.parse(localStorage.getItem(VKEY) || "{}")); } catch(e){}
  const money = n => "$" + (Math.round(n * 100) / 100).toLocaleString(undefined, {maximumFractionDigits:2});
  const items = () => WishStore.all().filter(o => o.d).map(o => ({...o.d, id:o.id}));
  const host0 = u => { try { return new URL(u).hostname.replace(/^www\./, "").split(".")[0].replace(/^./, c => c.toUpperCase()); } catch(e){ return ""; } };
  const fixUrl = u => { u = (u || "").trim(); if (!u) return ""; if (!/^https?:\/\//i.test(u)) u = "https://" + u; try { new URL(u); return u; } catch(e){ return ""; } };
  function parse(text){
    let url = "", price = 0, pri = "M"; const name = [];
    for (const w of text.trim().split(/\s+/)){
      if (/^https?:\/\//i.test(w) || /^www\./i.test(w)) url = fixUrl(w);
      else if (/^\$?\d+([.,]\d{1,2})?$/.test(w) && !price) price = parseFloat(w.replace("$", "").replace(",", "."));
      else if (/^(high|hi|h)$/i.test(w) && name.length) pri = "H";
      else if (/^(med|medium)$/i.test(w) && name.length) pri = "M";
      else if (/^(low|lo)$/i.test(w) && name.length) pri = "L";
      else name.push(w);
    }
    return {name:name.join(" "), url, price, pri};
  }
  const cmp = {
    lo:(a, b) => a.price - b.price, hi:(a, b) => b.price - a.price,
    pri:(a, b) => PRI[a.pri].o - PRI[b.pri].o || b.price - a.price,
    new:(a, b) => (b.created || 0) - (a.created || 0), name:(a, b) => a.name.localeCompare(b.name)};
  function card(g){
    const p = PRI[g.pri] || PRI.M;
    if (st.edit === g.id) return `<form class="wl-card wl-edit" style="--c:${p.c}" data-wlsave="${esc(g.id)}">
      <input name="name" value="${esc(g.name)}" aria-label="Name" required>
      <div class="wl-r2"><input name="price" type="number" min="0" step="0.01" value="${g.price || ""}" placeholder="Price" inputmode="decimal" aria-label="Price"><input name="store" value="${esc(g.store || "")}" placeholder="Store" aria-label="Store"></div>
      <input name="url" value="${esc(g.url || "")}" placeholder="Link (https://…)" aria-label="Link">
      <div class="wl-r2"><select name="pri" aria-label="Priority">${Object.entries(PRI).map(([k, v]) => `<option value="${k}"${k === g.pri ? " selected" : ""}>${v.n}</option>`).join("")}</select>
      <select name="when" aria-label="When">${Object.entries(WHEN).map(([k, v]) => `<option value="${k}"${k === g.when ? " selected" : ""}>${v.n}</option>`).join("")}</select></div>
      <div class="wl-r2"><button type="submit" class="wl-ok">Save</button><button type="button" data-wlcancel class="wl-ln">Cancel</button></div></form>`;
    return `<div class="wl-card" style="--c:${p.c}"><button type="button" class="wl-nm" data-wledit="${esc(g.id)}" aria-label="Edit ${esc(g.name)}">${esc(g.name)}</button>
      <div class="wl-p">${g.price ? money(g.price) : "No price"}</div>
      <div class="wl-f"><small>${esc(g.store || "")}</small><span class="wl-pri" style="background:${p.c}">${p.n}</span></div>
      <div class="wl-a">${g.url && /^https?:\/\//i.test(g.url) ? `<a href="${esc(g.url)}" target="_blank" rel="noopener noreferrer">Link ↗</a>` : `<button type="button" class="wl-ln" data-wledit="${esc(g.id)}">Add link</button>`}<button type="button" class="wl-b" data-wlbuy="${esc(g.id)}">✓ Bought</button></div></div>`;
  }
  function groups(L){
    if (st.group === "none") return [{t:"", c:"", L}];
    const key = g => st.group === "when" ? g.when : st.group === "pri" ? g.pri : (g.store || "No store");
    const m = new Map(); for (const g of L){ const k = key(g); (m.get(k) || m.set(k, []).get(k)).push(g); }
    const ks = [...m.keys()].sort((a, b) => st.group === "when" ? WHEN[a].o - WHEN[b].o : st.group === "pri" ? PRI[a].o - PRI[b].o : a.localeCompare(b));
    return ks.map(k => ({t:st.group === "when" ? WHEN[k].n : st.group === "pri" ? PRI[k].n + " priority" : k, c:st.group === "when" ? WHEN[k].c : st.group === "pri" ? PRI[k].c : "#F472B6", L:m.get(k)}));
  }
  function render(host){
    document.body.style.setProperty("--pc", "#F472B6");
    const L = items().map(g => ({price:0, pri:"M", when:"sem", name:"", ...g})).sort(cmp[st.sort] || cmp.hi), total = L.reduce((a, g) => a + (+g.price || 0), 0);
    const chips = (kind, obj) => Object.entries(obj).map(([k, v]) => `<button type="button" class="wl-chip" data-wl${kind}="${k}" aria-pressed="${st[kind] === k}">${v}</button>`).join("");
    const body = L.length ? groups(L).map(G => `${G.t ? `<div class="wl-sec" style="--c:${G.c}"><b>${esc(G.t)}</b><span>${money(G.L.reduce((a, g) => a + (+g.price || 0), 0))}</span></div>` : ""}<div class="wl-grid">${G.L.map(card).join("")}</div>`).join("")
      : `<p class="note">Nothing planned yet. Type an item above, like "AirPods 129 high".</p>`;
    host.innerHTML = `<div class="wl-page"><h2 class="wl-h">Wishlist</h2>
      <div class="wl-box"><div class="wl-top"><small>TOTAL PLANNED</small><b>${money(total)}</b><span>${L.length} item${L.length === 1 ? "" : "s"} · bought items disappear</span></div>
      <form class="wl-add" data-wladd><input placeholder='＋ Type "AirPods 129 high" and a link if you have one' aria-label="Add a wishlist item" maxlength="200"><button type="submit">Add</button></form>
      <div class="wl-ctl"><small>Group by</small>${chips("group", GROUPS)}<small class="wl-gap">Sort</small>${chips("sort", SORTS)}</div>${body}</div></div>`;
  }
  const rerender = () => { const h = $("#trk"); if (h && h.querySelector(".wl-page")) render(h); };
  document.addEventListener("click", e => {
    const host = $("#trk"); if (!host || !host.contains(e.target) || !host.querySelector(".wl-page")) return;
    const g = e.target.closest("[data-wlgroup]"), s = e.target.closest("[data-wlsort]"), b = e.target.closest("[data-wlbuy]"), ed = e.target.closest("[data-wledit]");
    if (g || s){ if (g) st.group = g.dataset.wlgroup; else st.sort = s.dataset.wlsort; try { localStorage.setItem(VKEY, JSON.stringify({group:st.group, sort:st.sort})); } catch(x){} render(host); }
    else if (b){ const id = b.dataset.wlbuy, d = WishStore.get(id); if (d){ WishStore.del(id); toast(`Removed "${d.name}" (bought).`, () => WishStore.put(id, d)); } }
    else if (ed){ st.edit = ed.dataset.wledit; render(host); }
    else if (e.target.closest("[data-wlcancel]")){ st.edit = null; render(host); }
  });
  document.addEventListener("submit", e => {
    const a = e.target.closest("[data-wladd]"), sv = e.target.closest("[data-wlsave]"); if (!a && !sv) return; e.preventDefault();
    if (a){ const inp = a.querySelector("input"), p = parse(inp.value); if (!p.name) return;
      WishStore.put(uid(), {name:p.name, price:p.price, pri:p.pri, when:p.pri === "H" ? "soon" : p.pri === "L" ? "some" : "sem", url:p.url, store:host0(p.url), created:Date.now()}); }
    else { const id = sv.dataset.wlsave, d = WishStore.get(id), f = new FormData(sv), url = fixUrl(f.get("url")); if (!d) return;
      WishStore.put(id, {...d, name:String(f.get("name")).trim() || d.name, price:Math.max(0, parseFloat(f.get("price")) || 0), store:String(f.get("store")).trim() || host0(url), url, pri:f.get("pri"), when:f.get("when")}); st.edit = null; }
  });
  WishStore.subscribe(rerender);
  return {render};
})();
