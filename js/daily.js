/* Homebase: TODAY: the quick-log bar, habit check-in, water tracker and workout check (page #today).
   Plain script (no modules). Shares one global scope with the other js/ files; load order is set in index.html.

   Each of the four blocks is self-contained: put <div data-daily="quicklog|habits|water|workout"></div> anywhere
   (a page, a Home tile, a section) and call Daily.render(). Clicks and typing are handled once for the whole
   document, so a block works wherever it is placed. */
"use strict";

/* =====================================================================
   DATA (three synced kinds, each a DocStore: newest edit wins)

   "daylog"   one record per day, id = "YYYY-MM-DD"
     {v:1, water (mL), sleep (hours or null), weight (number or null), wunit ("lb"/"kg"),
      habits:{habitId:true}, workout (true = done, false = skipped, null = not marked; Lifts counts on its own),
      spend:[{id, amt, what, t}], notes:[{id, text, t}]}
   "habit"    {v:1, name, color, days:[0..6] (weekdays it counts, 0 = Sunday), step (minutes per tap; 0/none = a plain checkbox), order, deleted}
              In a daylog, habits[id] is true (checked) or a number of minutes (timed habits).
              Habits are only marked deleted, never removed, so their history and the starter ones stay gone.
   "dailycfg" one record "cfg": {v:1, waterGoal (mL), glass (mL), wunit ("ml"/"oz"), trainDays:[0..6], recent:[text]}
   ===================================================================== */
const DL_COLORS = ["#22C55E", "#38BDF8", "#A78BFA", "#F472B6", "#F97316", "#FACC15", "#2DD4BF", "#F87171"];
const DayLogs = DocStore("homebase.daily.days.v1", "daylog");
const Habits = DocStore("homebase.daily.habits.v1", "habit", () => [
  ["piano", "Piano", 2, 10], ["read", "Reading", 1, 10],
].map(([id, name, c, step], i) => ({id, d:{v:1, name, color:DL_COLORS[c], days:[0,1,2,3,4,5,6], step, goal:30, order:i, deleted:false}, _m:0})));
const DailyCfg = DocStore("homebase.daily.cfg.v1", "dailycfg",
  () => [{id:"cfg", d:{v:1, waterGoal:2957, glass:710, wunit:"oz", trainDays:[1,3,5], recent:[]}, _m:0}]);

const Daily = (() => {
  const OZ = 29.5735, DAYS = ["S","M","T","W","T","F","S"], DAYN = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
  const cfg = () => ({waterGoal:2957, glass:710, wunit:"oz", trainDays:[1,3,5], recent:[], ...(DailyCfg.get("cfg") || {})});
  const setCfg = p => DailyCfg.put("cfg", {...cfg(), ...p});
  const blank = () => ({v:1, water:0, sleep:null, weight:null, wunit:"lb", habits:{}, workout:null, spend:[], notes:[]});
  const day = s => ({...blank(), ...(DayLogs.get(s) || {})});
  const putDay = (s, d) => DayLogs.put(s, d);
  const cleanHabit = h => { h.name = String(h.name ?? ""); if (h.color != null && !/^#[0-9a-fA-F]{3,8}$/.test(String(h.color))) h.color = ""; if (h.step != null) h.step = Math.max(0, Math.min(240, Math.round(+h.step) || 0)); if (h.goal != null) h.goal = Math.max(0, Math.min(600, Math.round(+h.goal) || 0)); return h; };
  const habits = () => Habits.all().filter(o => o.d && !o.d.deleted).map(o => cleanHabit({...o.d, id:o.id})).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const wd = s => parseYmd(s).getDay();
  const num = n => (Math.round(n * 10) / 10).toLocaleString();
  const money = n => "$" + (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, "");
  const vol = ml => cfg().wunit === "oz" ? `${num(ml / OZ)} oz` : `${Math.round(ml).toLocaleString()} mL`;
  const key = s => String(s || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

  /* ---------- workouts: a day counts as done if you marked it, or if Lifts has a workout that day ---------- */
  function liftDates(){
    const set = new Set();
    for (const S of [typeof Workouts !== "undefined" && Workouts, typeof LiftSessions !== "undefined" && LiftSessions]) if (S)
      for (const o of S.all()) if (o.d && o.d.date && !o.d.gone) set.add(o.d.date);
    return set;
  }
  function workoutDone(s, lifts = liftDates()){ const d = day(s); return d.workout === true || (d.workout !== false && lifts.has(s)); }

  /* Streak: due days in a row that were done, counting back from today. Today only counts once it is done,
     so an unfinished today never breaks the streak. Days it isn't due are skipped. */
  function streak(isDue, isDone){
    let n = 0, s = todayS();
    if (!isDone(s)) s = addDays(s, -1);
    for (let k = 0; k < 400; k++, s = addDays(s, -1)){
      if (isDone(s)) n++;
      else if (isDue(s)) break;
    }
    return n;
  }
  /* The day the Today page is showing: null = the real today. Days are always plain calendar days,
     12am to 12am, never moved by sleep times; the arrow only lets you look back and add data. */
  let viewD = null;
  const cur = () => viewD || todayS();
  const dayWord = s => s === todayS() ? "Today" : s === addDays(todayS(), -1) ? "Yesterday" : DAYN[wd(s)].slice(0, 3) + " " + s.slice(5).replace("-", "/");
  const habitDue = (h, s) => !h.days || !h.days.length || h.days.includes(wd(s));
  const habitStreak = h => streak(s => habitDue(h, s), s => !!day(s).habits[h.id]);

  /* =====================================================================
     QUICK LOG: "drank 500ml", "slept 7.5h", "weight 172", "lunch 12", "did piano", "worked out",
     several at once with commas, and "yesterday …" for the day before.
     ===================================================================== */
  const N = "(\\d+(?:[.,]\\d+)?)";
  function toMl(n, unit){
    const u = (unit || "").toLowerCase(), c = cfg();
    if (/^(ml|mls|milliliters?|millilitres?)$/.test(u)) return n;
    if (/^(l|liters?|litres?)$/.test(u)) return n * 1000;
    if (/^(oz|ounces?)$/.test(u)) return n * OZ;
    if (/^cups?$/.test(u)) return n * 237;
    if (/^bottles?$/.test(u)) return n * 500;
    if (/^glass(es)?$/.test(u)) return n * c.glass;
    return c.wunit === "oz" ? n * OZ : n;   // no unit: your water unit
  }
  function parseOne(raw){
    let s = String(raw || "").trim().replace(/\s+/g, " "), date = cur(), m;
    if ((m = s.match(/^(yesterday|yday)\b[:,]?\s*/i)) || (m = s.match(/\s+(yesterday|yday)$/i))){ date = addDays(cur(), -1); s = s.replace(m[0], "").trim(); }
    if (!s) return null;
    const lo = s.toLowerCase().replace(/,(?=\d)/g, ".");
    const base = {date, text:raw.trim()};
    // water
    const WU = "(ml|mls|milliliters?|millilitres?|l|liters?|litres?|oz|ounces?|cups?|glass(?:es)?|bottles?)";
    if ((m = lo.match(new RegExp(`^(?:drank|drink|had)?\\s*(?:water\\s*)?${N}\\s*${WU}?\\s*(?:of\\s+)?(?:water)?$`))) && (m[2] || /water|drank|drink/.test(lo)))
      return {...base, type:"water", ml:toMl(+m[1], m[2])};
    if ((m = lo.match(/^(?:drank |had )?(?:a |an |one )?(glass|bottle|cup)(?: of)?(?: water)?$/)) || /^(water|drank water|\+?1 water)$/.test(lo)) return {...base, type:"water", ml:toMl(1, m ? m[1] : "glass")};
    // sleep
    if ((m = lo.match(new RegExp(`^(?:slept|sleep|sleep:)\\s*${N}\\s*(?:h|hr|hrs|hours?)?(?:\\s*(\\d+)\\s*(?:m|min|mins|minutes)?)?$`))) ||
        (m = lo.match(new RegExp(`^${N}\\s*(?:h|hr|hrs|hours?)(?:\\s*(\\d+)\\s*(?:m|min|mins)?)?\\s*(?:of\\s+)?sleep$`))))
      return {...base, type:"sleep", h:+m[1] + (m[2] ? +m[2] / 60 : 0)};
    if ((m = lo.match(/^(?:slept|sleep)\s*(\d{1,2}):(\d{2})$/))) return {...base, type:"sleep", h:+m[1] + m[2] / 60};
    // weight
    if ((m = lo.match(new RegExp(`^(?:weight|weighed|weigh|wt|bw)\\s*(?:in\\s*)?(?:at\\s*)?:?\\s*${N}\\s*(lbs?|pounds?|kg|kgs)?$`))) ||
        (m = lo.match(new RegExp(`^${N}\\s*(lbs?|pounds?|kg|kgs)$`))))
      return {...base, type:"weight", w:+m[1], unit:/^kg/.test(m[2] || "") ? "kg" : "lb"};
    // workout
    if (/^(worked out|workout( done)?|work out|lifted|lift(ed)? done|gym|went to (the )?gym|trained|did (a |my )?(workout|lift)|exercised)$/.test(lo)) return {...base, type:"workout", done:true};
    if (/^(rest day|skip(ped)? (the )?(workout|gym)|no (workout|gym))$/.test(lo)) return {...base, type:"workout", done:false};
    // habit: its name, optionally after "did"/"done", optionally followed by a note ("piano 20 min")
    const k = key(lo.replace(/^(did|done|took|finished|✓)\s+(my\s+)?/, ""));
    for (const h of habits()){
      const hk = key(h.name), first = hk.split(" ")[0];
      if (k === hk || k.startsWith(hk + " ") || (first.length > 3 && (k === first || k.startsWith(first + " ")))) { const mm = lo.match(/(\d+(?:\.\d+)?)\s*(m|min|mins|minutes|h|hr|hrs|hours?)\b/), mins = mm ? Math.round(+mm[1] * (/^h/.test(mm[2]) ? 60 : 1)) : (h.step || 0);
        return {...base, type:"habit", id:h.id, name:h.name, mins}; }
    }
    // spending
    if ((m = lo.match(new RegExp(`^(?:spent|paid|bought)?\\s*\\$?${N}\\$?\\s+(?:on |for |at )?(.+)$`))) && isNaN(+m[2])) return {...base, type:"spend", amt:+m[1], what:s.replace(/^(spent|paid|bought)\s*/i, "").replace(/^\$?\d+(?:[.,]\d+)?\$?\s+(?:on |for |at )?/i, "")};
    if ((m = lo.match(new RegExp(`^(?:spent |paid |bought )?(.+?)\\s+\\$?${N}\\$?$`)))) return {...base, type:"spend", amt:+m[2], what:s.replace(/^(spent|paid|bought)\s+/i, "").replace(/\s+\$?\d+(?:[.,]\d+)?\$?$/, "")};
    return {...base, type:"note"};
  }
  const parse = raw => String(raw || "").split(/\s*[;,]\s*(?!\d)|\s+\+\s+/).map(parseOne).filter(Boolean);
  const TAG = {water:["Water","#3B82F6"], sleep:["Sleep","#A78BFA"], weight:["Weight","#2DD4BF"], workout:["Workout","#F43F5E"], habit:["Habit","#22C55E"], spend:["Spending","#FACC15"], note:["Note","#94A3B8"]};
  function describe(a){
    const when = a.date !== todayS() ? " · " + dayWord(a.date).toLowerCase() : "";
    const what = a.type === "water" ? `+${vol(a.ml)}` : a.type === "sleep" ? `${num(a.h)} h` : a.type === "weight" ? `${num(a.w)} ${a.unit}`
      : a.type === "workout" ? (a.done ? "done" : "rest day") : a.type === "habit" ? (a.mins ? `${a.name} +${a.mins} min` : `${a.name} ✓`) : a.type === "spend" ? `${money(a.amt)} · ${a.what}` : `"${a.text}"`;
    return {tag:TAG[a.type][0], color:TAG[a.type][1], text:what + when};
  }
  function apply(list){
    const before = new Map();
    for (const a of list){
      if (!before.has(a.date)) before.set(a.date, DayLogs.get(a.date));
      const d = day(a.date);
      if (a.type === "water") d.water = Math.max(0, Math.round((d.water || 0) + a.ml));
      else if (a.type === "sleep") d.sleep = Math.round(a.h * 100) / 100;
      else if (a.type === "weight"){ d.weight = a.w; d.wunit = a.unit; }
      else if (a.type === "workout") d.workout = a.done;
      else if (a.type === "habit") d.habits = {...d.habits, [a.id]:a.mins ? (+d.habits[a.id] || 0) + a.mins : true};
      else if (a.type === "spend") d.spend = [...d.spend, {id:uid(), amt:Math.round(a.amt * 100) / 100, what:a.what, t:Date.now()}];
      else d.notes = [...d.notes, {id:uid(), text:a.text, t:Date.now()}];
      putDay(a.date, d);
    }
    return () => { for (const [s, old] of before) old ? putDay(s, old) : DayLogs.del(s); };
  }
  function submitLog(input){
    const text = input.value.trim(); if (!text) return;
    const list = parse(text); if (!list.length) return;
    const undo = apply(list);
    const c = cfg(), recent = [text, ...c.recent.filter(r => r.toLowerCase() !== text.toLowerCase())].slice(0, 6);
    if (!/^(yesterday|yday)\b/i.test(text)) setCfg({recent});
    input.value = ""; preview(input);
    toast("Logged: " + list.map(a => { const x = describe(a); return `${x.tag} ${x.text}`; }).join(", "), undo);
  }
  function preview(input){
    const box = input.closest("[data-daily]").querySelector(".dl-qprev"); if (!box) return;
    const list = parse(input.value);
    box.innerHTML = list.map(a => { const x = describe(a); return `<span class="dl-chip" style="--acc:${x.color}"><i></i><b>${esc(x.tag)}</b> ${esc(x.text)}</span>`; }).join("");
    box.hidden = !list.length;
  }

  /* =====================================================================
     VOICE: the mic button listens once (the browser's own speech-to-text: Chrome, Edge, Safari),
     turns spoken words into quick-log text, and logs it. Undo is on the toast as usual.
     ===================================================================== */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const WORDN = {zero:0, one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10, eleven:11, twelve:12, thirteen:13, fourteen:14,
    fifteen:15, sixteen:16, seventeen:17, eighteen:18, nineteen:19, twenty:20, thirty:30, forty:40, fifty:50, sixty:60, seventy:70, eighty:80, ninety:90, hundred:100};
  function spoken(t){
    let s = " " + String(t || "").toLowerCase().replace(/[.?!]+$/, "") + " ";
    s = s.replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[ -](one|two|three|four|five|six|seven|eight|nine)\b/g, (_, a, b) => WORDN[a] + WORDN[b]);
    s = s.replace(/\ba hundred\b/g, "one hundred").replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b/g, w => WORDN[w]);
    s = s.replace(/\b(\d) hundred(?: and)?(?: (\d{1,2}))?\b/g, (_, h, n) => +h * 100 + (+n || 0));
    s = s.replace(/(\d+) and a half\b/g, (_, n) => n + ".5").replace(/\b(a|one) half\b/g, "0.5").replace(/(\d+) point (\d+)/g, "$1.$2");
    s = s.replace(/(\d+(?:\.\d+)?) dollars?(?: and (\d+) cents?)?/g, (_, d, c) => c ? `${d}.${c.padStart(2, "0")}` : d).replace(/\$\s*/g, "");
    s = s.replace(/\bpounds?\b/g, "lb").replace(/\bounces?\b/g, "oz").replace(/\bminutes?\b/g, "min").replace(/\bhours?\b/g, "h");
    s = s.replace(/\s+(?:and|then|also|plus)\s+(?=[a-z])/g, ", ");   // "drank 24 oz and slept 7 h" → two entries
    return s.replace(/\s+/g, " ").trim();
  }
  let rec = null;
  function listen(btn){
    if (rec){ rec.stop(); return; }
    const input = btn.closest("[data-daily]").querySelector(".dl-qin");
    rec = new SR(); rec.lang = "en-US"; rec.interimResults = true; rec.maxAlternatives = 1;
    let final = "";
    btn.classList.add("on"); input.placeholder = "Listening…";
    rec.onresult = e => { let txt = ""; for (const r of e.results) txt += r[0].transcript; input.value = spoken(txt); preview(input); if (e.results[e.results.length - 1].isFinal) final = input.value; };
    rec.onerror = e => { if (e.error === "not-allowed" || e.error === "service-not-allowed") toast("Microphone is blocked. Allow it for this site in the browser's settings."); else if (e.error !== "no-speech" && e.error !== "aborted") toast("Couldn't hear that. Try again."); };
    rec.onend = () => { rec = null; btn.classList.remove("on"); input.placeholder = "drank 24oz, slept 7.5h, lunch 12…"; if (final.trim()){ input.value = final; submitLog(input); } };
    try { rec.start(); } catch(e){ rec = null; btn.classList.remove("on"); }
  }

  /* =====================================================================
     HTML for each block
     ===================================================================== */
  const head = (dot, title, right = "") => `<div class="dl-h"><span class="dl-t"><i style="background:${dot}"></i>${title}</span><span class="dl-hr">${right}</span></div>`;

  const ql = {open:false};
  function quicklogLive(){
    const t = cur(), d = day(t), c = cfg(), rows = [];
    if (d.water) rows.push(["water", `Water ${vol(d.water)}`, TAG.water[1], "water"]);
    if (d.sleep != null) rows.push(["sleep", `Slept ${num(d.sleep)} h`, TAG.sleep[1], "sleep"]);
    if (d.weight != null) rows.push(["weight", `Weight ${num(d.weight)} ${d.wunit || "lb"}`, TAG.weight[1], "weight"]);
    for (const x of d.spend) rows.push(["spend", `${money(x.amt)} · ${x.what}`, TAG.spend[1], "spend:" + x.id]);
    for (const x of d.notes) rows.push(["note", x.text, TAG.note[1], "note:" + x.id]);
    const spent = d.spend.reduce((a, x) => a + x.amt, 0);
    return `${c.recent.length ? `<div class="dl-recent" aria-label="Log again">${c.recent.map(r => `<button type="button" class="dl-pill" data-dact="relog" data-v="${esc(r)}">${esc(r)}</button>`).join("")}</div>` : ""}
      <div class="dl-today">
        <button type="button" class="dl-tsum" data-dact="qlopen" aria-expanded="${ql.open}">${t === todayS() ? "Today" : dayWord(t)}: ${rows.length ? `${plural(rows.length, "entry").replace("entrys", "entries")}${spent ? ` · ${money(spent)} spent` : ""}` : "nothing logged yet"} <span>${rows.length ? (ql.open ? "Hide" : "Show") : ""}</span></button>
        ${ql.open && rows.length ? `<ul class="dl-tlist">${rows.map(([, txt, col, id]) => `<li style="--acc:${col}"><i></i><span>${esc(txt)}</span><button type="button" class="dl-x" data-dact="unlog" data-v="${esc(id)}" aria-label="Remove ${esc(txt)}">×</button></li>`).join("")}</ul>` : ""}
      </div>`;
  }
  function quicklogHTML(){
    return `<section class="dl-card dl-ql" style="--acc:#F97316" aria-label="Quick log">
      ${head("#F97316", "Quick log", `<button type="button" class="dl-link" data-dact="help">Examples</button>`)}
      <form class="dl-qform" data-dact="log" autocomplete="off">
        <input class="dl-qin" type="text" enterkeyhint="done" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="200"
          placeholder="drank 24oz, slept 7.5h, lunch 12…" aria-label="Quick log. Type what you did, like drank 500ml or lunch 12">
        ${SR ? `<button type="button" class="dl-mic" data-dact="mic" aria-label="Say it instead of typing" title="Talk instead of typing"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>` : ""}
        <button type="submit" class="dl-go" aria-label="Log it">Log</button>
      </form>
      <div class="dl-qprev" aria-live="polite" hidden></div>
      <div class="dl-help" hidden><b>Water</b> water (+1 glass) · drank 16oz · 500ml · glass · 2 cups &nbsp; <b>Sleep</b> slept 7.5h · slept 7h30 &nbsp; <b>Weight</b> weight 172 · 78kg
        &nbsp; <b>Spending</b> lunch 12 · $4.50 coffee · spent 30 on gas &nbsp; <b>Habits</b> its name, e.g. piano (+10 min) · piano 25 min &nbsp; <b>Workout</b> worked out · rest day
        &nbsp; <b>Several</b> separate with commas &nbsp; <b>Yesterday</b> start with "yesterday". Anything else is saved as a note.</div>
      <div class="dl-qlive">${quicklogLive()}</div>
    </section>`;
  }

  const hab = {edit:false};
  const PARTS = [["morning","Morning"], ["afternoon","Afternoon"], ["evening","Evening"], ["","Any time"]];
  function habitsHTML(){
    const t = cur(), d = day(t), L = habits(), due = L.filter(h => habitDue(h, t)), done = due.filter(h => d.habits[h.id]).length;
    const last7 = [...Array(7)].map((_, i) => addDays(t, i - 6));
    if (hab.edit) return `<section class="dl-card dl-hab" style="--acc:#22C55E" aria-label="Edit habits">
      ${head("#22C55E", "Edit habits", `<button type="button" class="dl-link" data-dact="habedit">Done</button>`)}
      <ul class="dl-hedit">${L.map(h => `<li data-hid="${esc(h.id)}" style="--acc:${esc(h.color)}">
        <div class="dl-her"><input class="dl-hname" value="${esc(h.name)}" maxlength="40" aria-label="Habit name" data-dact="habname">
          <label class="dl-step" title="Minutes added per tap. Leave empty for a plain checkbox."><input type="number" min="0" max="240" inputmode="numeric" value="${h.step || ""}" placeholder="–" data-dact="habstep" aria-label="Minutes per tap"> min/tap</label>
          ${h.step ? `<label class="dl-step" title="Daily goal in minutes"><input type="number" min="1" max="600" inputmode="numeric" value="${habitGoal(h)}" data-dact="habgoal" aria-label="Daily goal in minutes"> goal</label>` : ""}
          <button type="button" class="dl-x" data-dact="habdel" aria-label="Remove ${esc(h.name)}" title="Remove">×</button></div>
        <div class="dl-her"><span class="dl-sw">${DL_COLORS.map(c => `<button type="button" style="background:${c}" data-dact="habcolor" data-v="${c}" aria-label="Color" aria-pressed="${c === h.color}"></button>`).join("")}</span>
          <span class="dl-days" aria-label="Days it counts">${DAYS.map((x, i) => `<button type="button" data-dact="habday" data-v="${i}" aria-pressed="${!h.days || !h.days.length || h.days.includes(i)}" aria-label="${DAYN[i]}">${x}</button>`).join("")}</span></div>
        <div class="dl-her"><span class="dl-part" aria-label="Time of day (for the Dashboard check-in)">${PARTS.map(([k, n]) => `<button type="button" data-dact="habpart" data-v="${k}" aria-pressed="${(h.part || "") === k}">${n}</button>`).join("")}</span></div></li>`).join("")}</ul>
      <form class="dl-hadd" data-dact="habadd" autocomplete="off"><input maxlength="40" placeholder="New habit, e.g. Stretch" aria-label="New habit name"><button type="submit" class="dl-go">Add</button></form>
    </section>`;
    return `<section class="dl-card dl-hab" style="--acc:#22C55E" aria-label="Today's habits, ${done} of ${due.length} done">
      ${head("#22C55E", "Today's habits", `<span class="dl-cnt">${done} of ${due.length}</span><button type="button" class="dl-link" data-dact="habedit">Edit</button>`)}
      ${L.length ? `<ul class="dl-hl">${L.map(h => { const v = d.habits[h.id], on = !!v, isDue = habitDue(h, t), st = habitStreak(h), goal = habitGoal(h);
        const mins = typeof v === "number" ? v : v && h.step ? h.step : 0, n = h.step ? Math.max(1, Math.ceil(goal / h.step)) : 1, lit = h.step ? Math.min(n, Math.floor(mins / h.step)) : on ? 1 : 0;
        return `<li class="${isDue ? "" : "dl-off"}" style="--acc:${esc(h.color)}">
          <div class="dl-hrow"><span class="dl-hn">${esc(h.name)}${isDue ? "" : ' <em>rest day</em>'}</span>
            ${st ? `<span class="dl-st" title="Streak">🔥 ${st}d</span>` : ""}
            ${h.step && on ? `<button type="button" class="dl-x dl-minus" data-dact="habminus" data-v="${esc(h.id)}" aria-label="Take ${h.step} minutes off ${esc(h.name)}">−</button>` : ""}</div>
          <button type="button" class="dl-segs" data-dact="habtoggle" data-v="${esc(h.id)}" aria-pressed="${on}" aria-label="${esc(h.name)}${h.step ? `: add ${h.step} minutes` : on ? ": done, tap to undo" : ": tap when done"}">${[...Array(n)].map((_, i) => `<i class="${i < lit ? "on" : ""}"></i>`).join("")}</button>
          <span class="dl-hsub">${h.step ? `${mins} of ${goal} min${mins > goal ? " 💪" : ""}` : on ? "Done" : "Tap when done"}</span></li>`; }).join("")}</ul>`
        : `<p class="dl-empty">No habits yet. Press Edit to add one.</p>`}
    </section>`;
  }

  const habitGoal = h => h.goal || (h.step ? h.step * 3 : 0);

  const wat = {edit:false};
  /* A simple neon circle: the finished part glows, the rest is a dim track. */
  function neon(frac, color, inner, size = 150){
    const r = 42, C = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac)), a = (-90 + 360 * f) * Math.PI / 180;
    const arc = f > 0 ? `<circle cx="50" cy="50" r="${r}" fill="none" stroke="${color}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(C * f).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 50 50)" opacity=".55" filter="url(#dl-neon)"/>
      <circle cx="50" cy="50" r="${r}" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${(C * f).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 50 50)"/>
      <circle cx="50" cy="50" r="${r}" fill="none" stroke="#fff" stroke-width="1.2" stroke-linecap="round" stroke-dasharray="${(C * f).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 50 50)" opacity=".7"/>
      <circle cx="${50 + r * Math.cos(a)}" cy="${50 + r * Math.sin(a)}" r="3.2" fill="#fff" filter="url(#dl-neon2)"/>` : "";
    return `<svg class="dl-ring dl-neon" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true" overflow="visible"><defs><filter id="dl-neon" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.5"/></filter><filter id="dl-neon2" x="-200%" y="-200%" width="500%" height="500%"><feDropShadow dx="0" dy="0" stdDeviation="2" flood-color="${color}"/></filter></defs>
      <circle cx="50" cy="50" r="${r}" fill="none" stroke="${color}" stroke-opacity=".12" stroke-width="4"/>${arc}<foreignObject x="10" y="10" width="80" height="80"><div class="dl-rin">${inner}</div></foreignObject></svg>`;
  }
  function waterHTML(){
    const t = cur(), d = day(t), c = cfg(), frac = d.water / c.waterGoal, glasses = Math.round(d.water / c.glass * 10) / 10;
    const unitV = ml => c.wunit === "oz" ? Math.round(ml / OZ) : ml;
    return `<section class="dl-card dl-water" style="--acc:#3B82F6" aria-label="Water, ${vol(d.water)} of ${vol(c.waterGoal)}">
      ${head("#3B82F6", "Water", `<button type="button" class="dl-link" data-dact="watedit">${wat.edit ? "Done" : "Goal"}</button>`)}
      ${wat.edit ? `<div class="dl-wset">
        <label>Daily goal <input type="number" min="1" inputmode="numeric" value="${unitV(c.waterGoal)}" data-dact="watgoal"> ${c.wunit === "oz" ? "oz" : "mL"}</label>
        <label>One tap <input type="number" min="1" inputmode="numeric" value="${unitV(c.glass)}" data-dact="watglass"> ${c.wunit === "oz" ? "oz" : "mL"}</label>
        <span class="dl-seg" role="group" aria-label="Unit"><button type="button" data-dact="watunit" data-v="ml" aria-pressed="${c.wunit !== "oz"}">mL</button><button type="button" data-dact="watunit" data-v="oz" aria-pressed="${c.wunit === "oz"}">oz</button></span></div>` : `
      <div class="dl-wbody">
        <button type="button" class="dl-wring" data-dact="water" data-v="1" aria-label="Add ${vol(c.glass)}">${neon(frac, "#3B82F6", c.wunit === "oz" ? `<b>${Math.round(d.water / OZ)}</b><small>of ${Math.round(c.waterGoal / OZ)} oz</small>` : `<b>${num(glasses)}</b><small>of ${num(c.waterGoal / c.glass)} glasses</small>`)}</button>
        <div class="dl-wside">
          <div class="dl-wbtns"><button type="button" class="dl-go" data-dact="water" data-v="1">+ ${vol(c.glass)}</button><button type="button" class="dl-ghost" data-dact="water" data-v="-1" aria-label="Take ${vol(c.glass)} off"${d.water ? "" : " disabled"}>−</button></div>
          <div class="dl-wbtns dl-wpre">${(c.wunit === "oz" ? [8, 12, 16, 24, 32] : [250, 330, 500, 750, 1000]).map(n => `<button type="button" class="dl-ghost" data-dact="wataddamt" data-v="${n}">+${n}${c.wunit === "oz" ? " oz" : " mL"}</button>`).join("")}</div>
          <form class="dl-wbtns dl-wcust" data-dact="watcustom"><input type="number" min="1" step="any" inputmode="decimal" name="amt" placeholder="Custom ${c.wunit === "oz" ? "oz" : "mL"}" aria-label="Custom water amount"><button type="submit" class="dl-ghost">Add</button></form>
          <p class="dl-sub">${frac >= 1 ? "Goal reached 🎉" : `${vol(Math.max(0, c.waterGoal - d.water))} to go · ${Math.round(frac * 100)}%`}</p></div>
      </div>`}
    </section>`;
  }

  const wo = {edit:false};
  /* Weeks in a row where every planned workout got done. This week counts once it's complete. */
  function weekStreak(){
    const T = cfg().trainDays, L = liftDates(); if (!T.length) return 0;
    let ws = ymd(weekStart(new Date())), n = 0;
    const full = w => T.every(i => workoutDone(addDays(w, i), L));
    if (full(ws)) n++;
    for (let k = 0; k < 104; k++){ ws = addDays(ws, -7); if (full(ws)) n++; else break; }
    return n;
  }
  function workoutHTML(){
    const t = todayS(), c = cfg(), L = liftDates(), isTrain = c.trainDays.includes(wd(t)), done = workoutDone(t, L);
    const ws = ymd(weekStart(new Date())), plan = c.trainDays.map(i => addDays(ws, i)).sort(), did = plan.filter(s => workoutDone(s, L)).length;
    const extra = [...Array(7)].map((_, i) => addDays(ws, i)).filter(s => !c.trainDays.includes(wd(s)) && workoutDone(s, L)).length, st = weekStreak();
    return `<section class="dl-card dl-wo" style="--acc:#F43F5E" aria-label="Workout: ${did} of ${plan.length} planned this week">
      ${head("#F43F5E", "This week", `<button type="button" class="dl-link" data-dact="woedit">${wo.edit ? "Done" : "Schedule"}</button>`)}
      ${wo.edit ? `<p class="dl-sub">Tap the days you plan to train. The rest are rest days and never count against you.</p>
        <div class="dl-days dl-days-lg">${DAYS.map((x, i) => `<button type="button" data-dact="woday" data-v="${i}" aria-pressed="${c.trainDays.includes(i)}" aria-label="${DAYN[i]}">${x}</button>`).join("")}</div>` : `
      <p class="dl-big dl-wobig">${did} / ${plan.length}<small> planned workouts${extra ? ` · +${extra} extra` : ""}</small></p>
      <div class="dl-pills">${plan.map(s => { const dn = workoutDone(s, L), fut = s > t;
        return `<button type="button" class="dl-pill2${dn ? " on" : ""}${s === t ? " now" : ""}" data-dact="wotoggle" data-v="${s}" aria-pressed="${dn}"${fut ? " disabled" : ""} aria-label="${DAYN[wd(s)]}${dn ? ", done" : ""}">${DAYN[wd(s)].slice(0, 3)}${dn ? " ✓" : ""}</button>`; }).join("") || '<span class="dl-sub">No training days set. Press Schedule.</span>'}</div>
      <div class="dl-wofoot"><span class="dl-wostreak">${st ? `🔥 ${st} ${st === 1 ? "week" : "weeks"} in a row on plan` : done ? "Done for today. Nice work." : isTrain ? "Training day today" : "Rest day today"}</span><a class="dl-go dl-golink" href="#lifts">Open Lifts ›</a></div>`}
    </section>`;
  }

  /* One-line quick log for the Dashboard's top bar: same parser, same Undo. */
  function qbarHTML(){
    return `<form class="dl-qform dl-qbar" data-dact="log" autocomplete="off"><span class="dl-qstar" aria-hidden="true">✦</span>
        <input class="dl-qin" type="text" enterkeyhint="done" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="200"
          placeholder="Quick log: drank 24oz, slept 7.5h, weight 172, piano 20 min" aria-label="Quick log. Type what you did, like drank 24oz or weight 172">
        ${SR ? `<button type="button" class="dl-mic" data-dact="mic" aria-label="Say it instead of typing" title="Talk instead of typing"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>` : ""}
        <button type="submit" class="dl-go" aria-label="Log it">Log</button>
      </form><div class="dl-qprev" aria-live="polite" hidden></div>`;
  }

  function daybarHTML(){
    const t = cur(), isT = t === todayS();
    return `<div class="dl-daybar" role="group" aria-label="Day shown">
      <button type="button" class="dl-ghost" data-dact="dayprev" aria-label="Previous day">‹</button>
      <span class="dl-dayl"><b>${dayWord(t)}</b>${isT ? "" : ` <small>${DAYN[wd(t)]}, ${t}</small>`}</span>
      <button type="button" class="dl-ghost" data-dact="daynext" aria-label="Next day"${isT ? " disabled" : ""}>›</button>
      ${isT ? "" : `<button type="button" class="dl-go" data-dact="daytoday">Back to today</button>`}
    </div>${isT ? "" : `<p class="dl-sub dl-daynote">You are adding to ${dayWord(t).toLowerCase()}. Everything below goes on that day.</p>`}`;
  }
  const HTML = {daybar:daybarHTML, quicklog:quicklogHTML, qbar:qbarHTML, habits:habitsHTML, water:waterHTML, workout:workoutHTML};
  const html = which => (HTML[which] || (() => ""))();

  /* Re-draws every block on the page. A block you're typing in waits until you leave the box. */
  let pending = false;
  function render(){
    pending = false;
    for (const el of document.querySelectorAll("[data-daily]")){
      const which = el.dataset.daily, a = document.activeElement;
      if (which === "qbar" && el.querySelector(".dl-qform")) continue;
      if (which === "quicklog" && el.querySelector(".dl-qform")){ el.querySelector(".dl-qlive").innerHTML = quicklogLive(); continue; }
      if (a && el.contains(a) && a.matches("input")){ pending = true; continue; }
      el.innerHTML = html(which);
    }
  }
  document.addEventListener("focusout", () => { if (pending) setTimeout(render, 0); });
  [DayLogs, Habits, DailyCfg].forEach(S => S.subscribe(render));
  for (const S of [typeof Workouts !== "undefined" && Workouts, typeof LiftSessions !== "undefined" && LiftSessions]) if (S) S.subscribe(render);
  window.addEventListener("hashchange", () => { if (viewD && location.hash !== "#today"){ viewD = null; render(); } });
  let lastDay = todayS();
  setInterval(() => { if (todayS() !== lastDay){ lastDay = todayS(); render(); } }, 60000);   // new day: fresh boxes

  /* ---------- events (once, for every block anywhere) ---------- */
  const editHabit = (id, p) => { const h = Habits.get(id); if (h) Habits.put(id, {...h, ...p}); };
  function toggleWater(n){
    const t = cur(), d = day(t), c = cfg();
    d.water = Math.max(0, Math.round(d.water + n * c.glass)); putDay(t, d);
  }
  function addWater(n){
    const t = cur(), d = day(t), c = cfg(); if (!(n > 0)) return;
    d.water = Math.max(0, Math.round(d.water + (c.wunit === "oz" ? n * OZ : n))); putDay(t, d);
  }
  document.addEventListener("submit", e => {
    const f = e.target.closest("form[data-dact='watcustom']"); if (!f) return;
    e.preventDefault(); addWater(+f.amt.value); f.reset();
  });
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-daily] [data-dact]"); if (!b || b.tagName === "FORM" || b.tagName === "INPUT") return;
    const a = b.dataset.dact, v = b.dataset.v, t = cur(), hid = b.closest("[data-hid]") && b.closest("[data-hid]").dataset.hid;
    if (a === "mic") listen(b);
    else if (a === "dayprev" || a === "daynext" || a === "daytoday"){
      const n = a === "dayprev" ? addDays(cur(), -1) : a === "daynext" ? addDays(cur(), 1) : todayS();
      viewD = n >= todayS() ? null : n; render();
    }
    else if (a === "relog"){ const i = b.closest("[data-daily]").querySelector(".dl-qin"); i.value = v; submitLog(i); }
    else if (a === "help"){ const h = b.closest("[data-daily]").querySelector(".dl-help"); h.hidden = !h.hidden; }
    else if (a === "qlopen"){ ql.open = !ql.open; render(); }
    else if (a === "unlog"){
      const d = day(t), old = DayLogs.get(t), [k, id] = v.split(":");
      if (k === "water") d.water = 0; else if (k === "sleep") d.sleep = null; else if (k === "weight") d.weight = null;
      else if (k === "spend") d.spend = d.spend.filter(x => x.id !== id); else if (k === "note") d.notes = d.notes.filter(x => x.id !== id);
      putDay(t, d); toast("Removed.", () => old && putDay(t, old));
    }
    else if (a === "habtoggle" || a === "habminus"){
      const d = day(t), h = Habits.get(v) || {}, cur = d.habits[v]; d.habits = {...d.habits};
      if (h.step){ const n = (typeof cur === "number" ? cur : cur ? h.step : 0) + (a === "habminus" ? -h.step : h.step); if (n > 0) d.habits[v] = n; else delete d.habits[v]; }
      else if (cur) delete d.habits[v]; else d.habits[v] = true;
      putDay(t, d);
    }
    else if (a === "habedit"){ hab.edit = !hab.edit; render(); }
    else if (a === "habcolor") editHabit(hid, {color:v});
    else if (a === "habpart") editHabit(hid, {part:v || null});
    else if (a === "habday"){ const h = Habits.get(hid); let ds = h.days && h.days.length ? [...h.days] : [0,1,2,3,4,5,6]; ds = ds.includes(+v) ? ds.filter(x => x !== +v) : [...ds, +v].sort(); if (ds.length) editHabit(hid, {days:ds}); }
    else if (a === "habdel"){ const h = Habits.get(hid); editHabit(hid, {deleted:true}); toast(`Removed "${h.name}".`, () => editHabit(hid, {deleted:false})); }
    else if (a === "water") toggleWater(+v);
    else if (a === "wataddamt") addWater(+v);
    else if (a === "watedit"){ wat.edit = !wat.edit; render(); }
    else if (a === "watunit") setCfg({wunit:v});
    else if (a === "wotoggle"){ const ds = v || t, d = day(ds), L = liftDates(); d.workout = workoutDone(ds, L) ? (L.has(ds) ? false : null) : true; putDay(ds, d); }
    else if (a === "woedit"){ wo.edit = !wo.edit; render(); }
    else if (a === "woday"){ const T = cfg().trainDays; setCfg({trainDays:T.includes(+v) ? T.filter(x => x !== +v) : [...T, +v].sort()}); }
  });
  document.addEventListener("submit", e => {
    const f = e.target.closest("[data-daily] form[data-dact]"); if (!f) return;
    e.preventDefault();
    if (f.dataset.dact === "log") submitLog(f.querySelector("input"));
    else if (f.dataset.dact === "habadd"){
      const i = f.querySelector("input"), name = i.value.trim(); if (!name) return;
      const L = habits(), id = uid();
      Habits.put(id, {v:1, name, color:DL_COLORS[L.length % DL_COLORS.length], days:[0,1,2,3,4,5,6], order:L.length ? Math.max(...L.map(h => h.order || 0)) + 1 : 0, deleted:false});
      i.value = ""; i.focus();
    }
  });
  document.addEventListener("input", e => { if (e.target.matches("[data-daily] .dl-qin")) preview(e.target); });
  document.addEventListener("change", e => {
    const i = e.target.closest("[data-daily] input[data-dact]"); if (!i) return;
    const a = i.dataset.dact, c = cfg(), n = +i.value, ml = c.wunit === "oz" ? n * OZ : n;
    if (a === "habgoal"){ const id = i.closest("[data-hid]").dataset.hid; if (n > 0) editHabit(id, {goal:Math.round(n)}); }
    else if (a === "habstep"){ const id = i.closest("[data-hid]").dataset.hid; editHabit(id, {step:Math.max(0, Math.round(n || 0))}); }
    else if (a === "habname"){ const id = i.closest("[data-hid]").dataset.hid; if (i.value.trim()) editHabit(id, {name:i.value.trim()}); }
    else if (a === "watgoal" && n > 0) setCfg({waterGoal:Math.round(ml)});
    else if (a === "watglass" && n > 0) setCfg({glass:Math.round(ml)});
  });

  /* Blocks for sections of your own (Settings → Sections → a section → Add → Widget). */
  if (typeof Sections !== "undefined") for (const [k, name, desc] of [["quicklog","Quick log","type what you did, it goes to the right place"],
      ["habits","Habit check-in","today's habits and streaks"], ["water","Water","one tap per glass"], ["workout","Workout","today's workout and streak"]])
    Sections.registerWidget("daily-" + k, {name, desc, html:() => `<div data-daily="${k}" class="dl-embed">${html(k)}</div>`});

  /* Dashboard helpers (js/dash.js) */
  const editHabits = () => { hab.edit = true; render(); };
  return {html, render, parse, spoken, day, putDay, habits, habitGoal, streak:habitStreak, weekStreak, cfg, setCfg, liftDates, workoutDone, editHabits};
})();
