/* Homebase: SLEEP & RECOVERY (#sleep). Built only from the sleep log you already keep (hours, plus bed and wake times when saved
   from the Dashboard): sleep debt vs an 8h goal, bedtime consistency, hours per night for the last 14 nights, a catch-up tip,
   and which habit goes with longer sleep. Nothing is stored; everything is worked out each time the page opens. */
"use strict";
const SleepPage = (() => {
  const GOAL = 8, WD = ["S", "M", "T", "W", "T", "F", "S"];
  const hm = h => { const m = Math.round(h * 60); return Math.floor(m / 60) + "h " + String(m % 60).padStart(2, "0") + "m"; };
  const clk = h => { h = ((h % 24) + 24) % 24; let hh = Math.floor(h), mm = Math.round((h - hh) * 60); if (mm === 60){ hh = (hh + 1) % 24; mm = 0; } return ((hh + 11) % 12 + 1) + ":" + String(mm).padStart(2, "0") + (hh < 12 ? " AM" : " PM"); };
  const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  const nights = n => { const t = todayS(); return Array.from({length:n}, (_, i) => { const s = addDays(t, i - n + 1), d = Daily.day(s); return {s, h:d.sleep != null ? +d.sleep : null, bed:typeof d.bed === "number" ? d.bed : null, wake:typeof d.wake === "number" ? d.wake : null}; }); };
  const tile = (c, t, b, cls = "") => `<section class="sl-t ${cls}" style="--c:${c}"><h3>${t}</h3>${b}</section>`;
  const stat = (c, l, v, s) => `<div class="sl-t sl-st" style="--c:${c}"><h3>${l}</h3><b>${v}</b><span>${s}</span></div>`;
  function consistency(N){   // % of nights with bedtime within 40 min of your average bedtime
    const B = N.filter(n => n.bed != null).map(n => n.bed); if (B.length < 4) return null;
    const m = avg(B); return {pct:Math.round(100 * B.filter(b => Math.abs(b - m) <= 40 / 60).length / B.length), mean:m, n:B.length};
  }
  function weekendGap(N){
    const wk = [], we = []; for (const n of N) if (n.bed != null){ const d = parseYmd(n.s).getDay(); (d === 5 || d === 6 ? we : wk).push(n.bed); }
    return wk.length >= 3 && we.length >= 2 ? avg(we) - avg(wk) : null;
  }
  function pairing(){   // habit done the day before -> longer sleep that night, last 60 days; needs 3+ days on each side
    const t = todayS(); let best = null;
    for (const h of Daily.habits()){
      const on = [], off = [];
      for (let i = 0; i < 60; i++){ const s = addDays(t, -i), d = Daily.day(s); if (d.sleep == null) continue; const p = Daily.day(addDays(s, -1)), v = p.habits && p.habits[h.id];
        (h.step ? (+v || 0) >= Daily.habitGoal(h) : !!v) ? on.push(+d.sleep) : off.push(+d.sleep); }
      if (on.length < 3 || off.length < 3) continue;
      const diff = avg(on) - avg(off); if (!best || diff > best.diff) best = {name:h.name, diff, step:h.step};
    }
    return best;
  }
  function bars(N){
    const H = 150, max = 10, x0 = 30, W = 560, y = v => H - Math.min(v, max) / max * H;
    let s = `<svg viewBox="0 0 ${W} ${H + 22}" role="img" aria-label="Hours slept per night">
      <line x1="24" x2="${W - 5}" y1="${y(GOAL)}" y2="${y(GOAL)}" stroke="var(--muted)" stroke-dasharray="4 4"/><text x="0" y="${y(GOAL) + 4}" fill="var(--muted)" font-size="10">${GOAL}h</text>`;
    N.forEach((n, i) => { const bx = x0 + i * (W - 40) / N.length, wd = WD[parseYmd(n.s).getDay()];
      if (n.h != null) s += `<rect x="${bx}" y="${y(n.h)}" width="22" height="${H - y(n.h)}" rx="6" fill="#818CF8" opacity="${n.h >= GOAL ? 1 : .5}"><title>${n.s}: ${hm(n.h)}</title></rect>`;
      s += `<text x="${bx + 11}" y="${H + 15}" text-anchor="middle" fill="var(--muted)" font-size="10">${wd}</text>`; });
    return s + "</svg>";
  }
  function render(host){
    document.body.style.setProperty("--pc", "#818CF8");
    const N = nights(14), L = N.filter(n => n.h != null), W7 = N.slice(-7).filter(n => n.h != null);
    if (!L.length){ host.innerHTML = `<div class="sl-pg"><div class="sl-k">Sleep &amp; recovery</div><h2 class="sl-h">Sleep <em>&amp; recovery</em></h2><p class="sl-sub">Log last night's sleep on the Dashboard or Track page and this fills in.</p></div>`; return; }
    const debt = W7.reduce((a, n) => a + Math.max(0, GOAL - n.h), 0), a7 = W7.length ? avg(W7.map(n => n.h)) : null;
    const cs = consistency(N), gap = weekendGap(N), pr = pairing(), earlier = Math.max(5, Math.round(debt / 3 * 12) * 5);
    const hit = (() => { let k = 0; for (let i = L.length - 1; i >= 0 && L[i].h >= 7 && L[i].h <= 9; i--) k++; return k; })();
    host.innerHTML = `<div class="sl-pg"><div class="sl-k">Sleep &amp; recovery</div><h2 class="sl-h">Sleep <em>&amp; recovery</em></h2><p class="sl-sub">Hit ${GOAL}h and keep the same times.</p>
      <div class="sl-g3">${stat(debt > 0 ? "#FB923C" : "#4ADE80", "Sleep debt", hm(debt), "vs " + GOAL + "h goal, last 7 nights")}
        ${stat("#818CF8", "Consistency", cs ? cs.pct + "%" : "—", cs ? "bedtime within ±40 min of " + clk(cs.mean) : "save bed and wake times on the Dashboard")}
        ${stat("#4ADE80", "Average", a7 != null ? hm(a7) : "—", "last 7 nights")}</div>
      ${tile("#818CF8", "Hours per night, last 14 nights (bright = hit " + GOAL + "h)", bars(N))}
      <div class="sl-g2">${tile("#FB923C", "Catch-up plan", debt > .25 ? `<p class="sl-big">Go to bed <b>${earlier} min earlier</b> for 3 nights to clear your debt</p>` : `<p class="sl-big"><b>No debt to clear.</b> Keep your usual times.</p>`
          + (gap != null ? `<p class="sl-m">Weekend bedtime runs ${hm(Math.abs(gap))} ${gap >= 0 ? "later" : "earlier"}.</p>` : ""))}
        ${tile("#4ADE80", "Best habit pairing", pr && pr.diff >= 5 / 60 ? `<p class="sl-big">After days you do <b>${esc(pr.name)}</b>, you sleep <b>${Math.round(pr.diff * 60)} min</b> longer</p><p class="sl-m">${hit ? "Streak: " + hit + " night" + (hit === 1 ? "" : "s") + " in a row within 7–9 h" : "Based on the last 60 days"}</p>`
          : `<p class="sl-big">No clear pairing yet</p><p class="sl-m">Shows up once a habit clearly goes with longer sleep.</p>`)}</div></div>`;
  }
  const rerender = () => { const h = $("#trk"); if (h && typeof page !== "undefined" && page === "trk" && typeof trkId !== "undefined" && trkId === "sleep") render(h); };
  document.addEventListener("DOMContentLoaded", () => { if (typeof DayLogs !== "undefined" && DayLogs.subscribe) DayLogs.subscribe(rerender); });
  return {render};
})();
