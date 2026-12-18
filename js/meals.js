/* Homebase: MEALS (page #meals). Calorie, macro and micronutrient tracker.
   Plain script (no modules). Shares one global scope with the other js/ files; load order is set in index.html.

   How it works
   ------------
   You type what you ate in plain words ("4 eggs with 1/2 cup cheese, a medium banana"). Homebase turns that into numbers:
     1. Ollama (the free AI on your own computer), if it is running, or
     2. the built-in food list (FOODS below: rough estimates for ~70 common foods), if Ollama is off or unreachable.
   Either way you see the numbers first and can fix any of them before saving.

   Data (three synced kinds)
   "mealday"   one record per day, id = "YYYY-MM-DD": {v:1, entries:[{id, meal, name, qty, unit, nut, t}]}
               meal is breakfast / lunch / dinner / snack. nut holds the numbers for the WHOLE entry, keyed as NUT below.
   "mealsaved" a saved meal: {v:1, name, meal, items:[{name, qty, unit, nut}]}
   "mealcfg"   one record "cfg": {v:1, kcal, p, c, f (daily goals), useAI (try Ollama first), model (Ollama model name)} */
"use strict";

const MealDays = DocStore("homebase.meals.days.v1", "mealday");
const MealSaved = DocStore("homebase.meals.saved.v1", "mealsaved");
const MealCfg = DocStore("homebase.meals.cfg.v1", "mealcfg", () => [{id:"cfg", d:{v:1, kcal:2200, p:140, c:250, f:70, useAI:true, model:"llama3.2"}, _m:0}]);

const Meals = (() => {
  const MEALS = [["breakfast", "Breakfast"], ["lunch", "Lunch"], ["dinner", "Dinner"], ["snack", "Snack"]];
  /* nutrient keys: [key, label, unit, daily target for % bars (micros), group] */
  const NUT = [
    ["k", "Calories", "kcal"], ["p", "Protein", "g"], ["c", "Carbs", "g"], ["f", "Fat", "g"], ["fi", "Fiber", "g", 28, "macro"], ["su", "Sugar", "g", 50, "macro"],
    ["na", "Sodium", "mg", 2300, "micro"], ["K", "Potassium", "mg", 4700, "micro"], ["ca", "Calcium", "mg", 1300, "micro"], ["fe", "Iron", "mg", 18, "micro"],
    ["mg", "Magnesium", "mg", 420, "micro"], ["zn", "Zinc", "mg", 11, "micro"], ["va", "Vitamin A", "mcg", 900, "micro"], ["vc", "Vitamin C", "mg", 90, "micro"],
    ["vd", "Vitamin D", "mcg", 20, "micro"], ["b12", "Vitamin B12", "mcg", 2.4, "micro"],
  ];
  const KEYS = NUT.map(n => n[0]);
  const COL = {k:"#FACC15", p:"#F472B6", c:"#38BDF8", f:"#FB923C"};
  const UNITS = ["each", "cup", "tbsp", "tsp", "oz", "g", "lb", "ml", "slice", "handful", "serving"];

  /* ---------------- built-in food list (the no-Ollama fallback) ----------------
     f(names, [per 100 g: kcal, protein, carbs, fat, fiber, sugar, sodium, potassium, calcium, iron, magnesium, zinc, vitA, vitC, vitD, b12],
       {i: grams of one item/slice/scoop, c: grams per cup, h: grams per handful}) */
  const FOODS = [];
  const f = (names, n, g = {}) => FOODS.push({names:names.split("|"), n:KEYS.map((_, j) => n[j] || 0), i:g.i, c:g.c, h:g.h});
  f("egg|large egg|scrambled egg|fried egg|boiled egg", [143,12.6,.7,9.5,0,.4,142,138,56,1.8,12,1.3,160,0,2,1.1], {i:50, c:243});
  f("egg white", [52,11,.7,.2,0,.7,166,163,7,.1,11,0,0,0,0,.1], {i:33, c:243});
  f("cheese|cheddar|shredded cheese|swiss|american cheese", [403,25,1.3,33,0,.5,621,98,721,.7,28,3.1,330,0,.6,.8], {i:28, c:113});
  f("mozzarella", [280,28,3,17,0,1,627,76,505,.4,20,2.9,174,0,.4,2.3], {i:28, c:112});
  f("cottage cheese", [98,11,3.4,4.3,0,2.7,364,104,83,.1,8,.4,37,0,0,.5], {c:226});
  f("banana", [89,1.1,23,.3,2.6,12,1,358,5,.3,27,.15,3,8.7,0,0], {i:118, c:150});
  f("orange|mandarin|clementine", [47,.9,12,.1,2.4,9,0,181,40,.1,10,.07,11,53,0,0], {i:131, c:180});
  f("apple", [52,.3,14,.2,2.4,10,1,107,6,.1,5,.04,3,4.6,0,0], {i:182, c:125});
  f("blueberries|blueberry", [57,.7,14,.3,2.4,10,1,77,6,.3,6,.2,3,9.7,0,0], {i:148, c:148, h:50});
  f("strawberries|strawberry", [32,.7,7.7,.3,2,4.9,1,153,16,.4,13,.1,1,59,0,0], {c:152, h:50});
  f("grapes|grape", [69,.7,18,.2,.9,16,2,191,10,.4,7,.1,3,3.2,0,0], {c:151, h:50});
  f("raisins", [299,3,79,.5,3.7,59,11,749,50,1.9,32,.2,0,2.3,0,0], {c:145, h:30});
  f("almonds|almond", [579,21,22,50,12.5,4.4,1,733,269,3.7,270,3.1,0,0,0,0], {c:143, h:28});
  f("walnuts|walnut", [654,15,14,65,6.7,2.6,2,441,98,2.9,158,3.1,1,1.3,0,0], {c:117, h:28});
  f("peanuts|peanut|mixed nuts|nuts", [567,26,16,49,8.5,4,18,705,92,4.6,168,3.3,0,0,0,0], {c:146, h:28});
  f("cashews|cashew", [553,18,30,44,3.3,6,12,660,37,6.7,292,5.8,0,.5,0,0], {c:137, h:28});
  f("peanut butter", [588,25,20,50,6,9,426,649,49,1.7,168,2.9,0,0,0,0], {i:16, c:258});
  f("bread|toast|wheat bread|white bread", [265,9,49,3.2,2.7,5,491,115,260,3.6,25,.9,0,0,0,0], {i:30});
  f("bagel", [250,10,49,1.5,2.1,6,439,152,20,3.6,17,1.3,0,0,0,0], {i:105});
  f("tortilla|wrap", [306,8,50,8,3,3,640,140,130,3.5,25,.8,0,0,0,0], {i:45});
  f("pancake|pancakes", [227,6,28,10,1,5,439,134,150,1.9,14,.6,60,0,.4,.2], {i:40});
  f("cereal", [379,8,84,2,6,24,540,200,120,12,45,4,300,0,2,2], {c:40, i:40});
  f("granola", [471,10,64,20,7,24,26,330,60,2.5,90,2,0,0,0,0], {c:100});
  f("oatmeal|cooked oats|oats", [71,2.5,12,1.5,1.7,.3,4,70,9,.9,26,1,0,0,0,0], {c:234});
  f("dry oats|rolled oats", [389,17,66,7,10.6,1,2,429,54,4.7,177,4,0,0,0,0], {c:81});
  f("rice|white rice|brown rice", [130,2.7,28,.3,.4,0,1,35,10,.2,12,.5,0,0,0,0], {c:158});
  f("pasta|spaghetti|noodles|macaroni", [158,5.8,31,.9,1.8,.6,1,44,7,1.3,18,.5,0,0,0,0], {c:140});
  f("potato|potatoes|baked potato", [93,2.5,21,.1,2.2,1.2,10,535,15,1.1,28,.4,1,9.6,0,0], {i:173, c:150});
  f("sweet potato", [86,1.6,20,.1,3,4.2,55,337,30,.6,25,.3,709,2.4,0,0], {i:130, c:200});
  f("fries|french fries", [312,3.4,41,15,3.8,.3,210,579,18,.8,28,.5,0,9,0,0], {c:100});
  f("chicken|chicken breast|grilled chicken", [165,31,0,3.6,0,0,74,256,15,1,29,1,6,0,.1,.3], {i:120, c:140});
  f("beef|steak|ground beef|hamburger meat", [250,26,0,15,0,0,72,318,18,2.6,21,6,0,0,.1,2.6], {i:100, c:140});
  f("pork|pork chop", [231,27,0,13,0,0,62,362,19,.9,28,2.4,2,0,.5,.7], {i:100});
  f("bacon", [541,37,1.4,42,0,0,1717,565,11,1.4,32,3,11,0,.5,1.1], {i:8});
  f("ham|turkey|deli meat|lunch meat", [104,17,3,2.5,0,1,1100,300,10,.9,20,1.5,0,0,0,.6], {i:28});
  f("sausage", [301,12,2,27,0,1,700,200,20,1,15,1.5,0,0,.5,1], {i:50});
  f("salmon", [206,22,0,12,0,0,61,384,12,.3,29,.6,50,0,11,3.2], {i:150});
  f("tuna", [116,26,0,.8,0,0,247,237,10,1.4,27,.8,16,0,1.7,2.2], {i:120});
  f("shrimp", [99,24,.2,.3,0,0,111,259,70,.5,35,1.6,54,0,0,1.1], {i:85, c:145});
  f("tofu", [76,8,1.9,4.8,.3,.6,7,121,350,5.4,30,.8,0,.1,0,0], {i:85, c:252});
  f("beans|black beans|kidney beans|chickpeas", [132,8.9,24,.5,8.7,.3,1,355,27,2.1,70,1.1,0,0,0,0], {c:172});
  f("lentils|lentil", [116,9,20,.4,7.9,1.8,2,369,19,3.3,36,1.3,0,1.5,0,0], {c:198});
  f("hummus", [166,8,14,10,6,.3,379,228,38,2.4,71,1.8,0,0,0,0], {i:15, c:246});
  f("avocado", [160,2,9,15,6.7,.7,7,485,12,.6,29,.6,7,10,0,0], {i:150, c:150});
  f("broccoli", [34,2.8,7,.4,2.6,1.7,33,316,47,.7,21,.4,31,89,0,0], {c:91});
  f("spinach", [23,2.9,3.6,.4,2.2,.4,79,558,99,2.7,79,.5,469,28,0,0], {c:30, h:30});
  f("carrot|carrots", [41,.9,10,.2,2.8,4.7,69,320,33,.3,12,.2,835,5.9,0,0], {i:61, c:128});
  f("tomato|tomatoes", [18,.9,3.9,.2,1.2,2.6,5,237,10,.3,11,.2,42,14,0,0], {i:123, c:180});
  f("salad|lettuce|greens", [15,1.4,2.9,.2,1.3,.8,28,194,36,.9,13,.2,370,9,0,0], {c:47});
  f("corn", [96,3.4,21,1.5,2.4,4.5,15,270,2,.5,37,.5,10,6.8,0,0], {c:164});
  f("milk", [61,3.2,4.8,3.3,0,5,43,132,113,0,10,.4,46,0,1.3,.45], {c:244});
  f("greek yogurt|yogurt", [59,10,3.6,.4,0,3.2,36,141,110,.1,11,.5,2,0,0,.75], {i:170, c:245});
  f("butter", [717,.9,.1,81,0,.1,11,24,24,0,2,.1,684,0,1.5,.2], {i:14, c:227});
  f("olive oil|oil", [884,0,0,100,0,0,2,1,1,.6,0,0,0,0,0,0], {i:13.5, c:216});
  f("honey", [304,.3,82,0,.2,82,4,52,6,.4,2,.2,0,.5,0,0], {c:339});
  f("sugar", [387,0,100,0,0,100,1,2,1,0,0,0,0,0,0,0], {c:200});
  f("jelly|jam", [250,.4,65,0,.7,48,30,70,10,.4,3,0,0,5,0,0], {c:320});
  f("protein shake|protein powder|whey", [380,75,8,5,1,4,400,400,350,1,60,2,0,0,0,1], {i:32});
  f("protein bar", [380,30,40,12,6,8,200,300,150,3,50,2,0,0,0,1], {i:60});
  f("pizza", [266,11,33,10,2.3,3.6,598,172,201,2.5,24,1.5,40,1,.2,.5], {i:107});
  f("burger|cheeseburger", [295,17,24,14,1.3,5,497,200,120,2.4,20,3,20,1,0,1.2], {i:150});
  f("sandwich", [230,12,28,8,2,4,500,150,100,2,20,1,20,1,0,.5], {i:180});
  f("burrito", [190,8,26,6,3,2,450,250,80,2,30,1.2,30,2,0,.3], {i:250});
  f("soup", [50,3,6,1.5,1,1.5,350,150,20,.6,10,.4,100,2,0,0], {c:245});
  f("chocolate|dark chocolate", [546,5,60,31,7,48,24,559,56,8,146,2,2,0,0,0], {i:40});
  f("cookie|cookies", [480,5,65,22,2,36,370,100,30,2,20,.6,0,0,0,0], {i:30});
  f("ice cream", [207,3.5,24,11,.7,21,80,199,128,.1,14,.7,118,.6,.2,.4], {c:132, i:66});
  f("chips|potato chips", [536,7,53,35,4.4,.3,525,1275,24,1.6,70,1.2,0,22,0,0], {i:28});
  f("popcorn", [387,13,78,4.5,15,.9,8,329,7,2.7,144,2.5,0,0,0,0], {c:8});
  f("orange juice", [45,.7,10.4,.2,.2,8.4,1,200,11,.2,11,.1,10,50,0,0], {c:248});
  f("soda|coke|cola", [41,0,10.6,0,0,10.6,4,2,2,0,0,0,0,0,0,0], {c:240, i:355});
  f("beer", [43,.5,3.6,0,0,0,4,27,4,0,6,0,0,0,0,.05], {c:240, i:355});
  f("coffee", [1,.1,0,0,0,0,2,49,2,0,3,0,0,0,0,0], {c:240, i:240});
  f("latte", [45,2.5,4,2,0,4,35,120,90,0,10,.3,25,0,.5,.3], {c:240, i:355});
  f("protein smoothie|smoothie", [70,2,15,.5,1.5,11,10,200,30,.3,12,.2,15,10,0,0], {c:240, i:355});
  FOODS.forEach(o => { o.rx = o.names.map(n => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).sort((a, b) => b.length - a.length); });

  const WORD = {a:1, an:1, one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10, eleven:11, twelve:12, half:.5, couple:2, few:3, dozen:12, "½":.5, "¼":.25, "¾":.75};
  const SIZE = {tiny:.6, small:.75, medium:1, large:1.3, big:1.3, "extra large":1.5, xl:1.5};
  const UNITRX = {cup:/^cups?\b/, tbsp:/^(tbsps?|tablespoons?|tbs)\b/, tsp:/^(tsps?|teaspoons?)\b/, oz:/^(oz|ounces?)\b/, g:/^(g|grams?)\b/, lb:/^(lbs?|pounds?)\b/, ml:/^(ml|milliliters?)\b/,
    slice:/^slices?\b/, handful:/^handfuls?\b/, each:/^(pieces?|items?|whole|cans?|bottles?|scoops?|bars?|patty|patties|fillets?)\b/, serving:/^(servings?|bowls?|plates?|portions?)\b/, glass:/^glass(es)?\b/};

  const r1 = n => Math.round(n * 10) / 10, r2 = n => Math.round(n * 100) / 100;
  const fmtN = n => (Math.round(n) === n ? String(n) : String(r1(n)));
  function unitGrams(food, unit, size){
    const sz = size || 1;
    switch (unit){
      case "each": case "slice": return (food.i || (food.c ? food.c * .6 : 100)) * sz;
      case "cup": return food.c || 150; case "glass": return (food.c || 240);
      case "tbsp": return (food.c || 150) / 16; case "tsp": return (food.c || 150) / 48;
      case "oz": return 28.35; case "g": return 1; case "lb": return 453.6; case "ml": return (food.c || 240) / 240;
      case "handful": return (food.h || 30) * sz;
      default: return (food.i || food.c || 100) * sz;   // serving
    }
  }
  function nutFor(food, qty, unit, size){
    const g = qty * unitGrams(food, unit, size), o = {};
    KEYS.forEach((k, j) => { o[k] = r1(food.n[j] * g / 100); }); return o;
  }
  const findFood = text => { let best = null, bl = 0;
    for (const fd of FOODS) for (const n of fd.rx){ if (n.length > bl && new RegExp("\\b" + n + "(s|es)?\\b", "i").test(text)){ best = fd; bl = n.length; break; } }
    return best; };
  function parseQty(s){   // "1 1/2", "1/2", "1.5", "a", "two", "½"
    s = s.trim(); let m;
    if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/))) return +m[1] + m[2] / m[3];
    if ((m = s.match(/^(\d+)\/(\d+)$/))) return m[1] / m[2];
    if (/^\d*\.?\d+$/.test(s)) return +s;
    return WORD[s.toLowerCase()] ?? null;
  }

  /* Plain words → rows. Built-in list; no AI. */
  function parseBuiltIn(text){
    const segs = String(text).toLowerCase().replace(/\b(\d+)\s*-\s*(\d+)\b/g, "$1").split(/[,;\n+]|\bwith\b|\bplus\b|\band\b|&/).map(s => s.trim()).filter(Boolean);
    const rows = []; let prev = null;
    for (let s of segs){
      s = s.replace(/^(i had|i ate|had|ate|for (breakfast|lunch|dinner)|some|about|around)\s+/g, "").replace(/\bof\b/g, " ").replace(/\s+/g, " ").trim();
      let qty = null, size = 1, unit = null, m;
      m = s.match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d*\.?\d+|[½¼¾]|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half|couple|few|dozen)\b\s*(a\s+)?/);
      if (m){ qty = parseQty(m[1]); s = s.slice(m[0].length); }
      m = s.match(/^(tiny|small|medium|large|big|extra large|xl)\s+/); if (m){ size = SIZE[m[1]]; s = s.slice(m[0].length); }
      for (const [u, rx] of Object.entries(UNITRX)){ if ((m = s.match(rx))){ unit = u === "glass" ? "cup" : u; s = s.slice(m[0].length).trim(); break; } }
      if (!unit){ m = s.match(/^(tiny|small|medium|large|big)\s+/); if (m){ size = SIZE[m[1]]; s = s.slice(m[0].length); } }
      const food = findFood(s);
      if (qty == null && !unit && prev && prev.unit && prev.unit !== "each" && food){ qty = prev.qty; unit = prev.unit; size = prev.size; }   // "a handful of almonds and blueberries"
      if (qty == null) qty = 1;
      if (!unit) unit = "each";
      if (!food){ if (s) rows.push({name:s, qty, unit, nut:Object.fromEntries(KEYS.map(k => [k, 0])), unknown:true}); continue; }
      const u2 = unit === "each" && !food.i ? "serving" : unit;
      prev = {qty, unit, size};
      rows.push({name:(size !== 1 && unit === "each" ? Object.keys(SIZE).find(k => SIZE[k] === size) + " " : "") + s.replace(/\s+/g, " ") + (size !== 1 && unit === "handful" ? " (" + Object.keys(SIZE).find(k => SIZE[k] === size) + " handful)" : ""), qty, unit:u2, size, food:food.names[0], nut:nutFor(food, qty, u2, size)});
    }
    return rows;
  }

  /* Ollama (local AI). Returns rows, or throws a plain-language Error. */
  const cfg = () => ({kcal:2200, p:140, c:250, f:70, useAI:true, model:"llama3.2", ...(MealCfg.get("cfg") || {})});
  const ollamaUrl = () => String((Settings.get().ai || {}).localUrl || "http://localhost:11434").replace(/\/+$/, "");
  /* Short prompt on purpose: small local models are slow, and every extra number costs seconds. Only the 6 main numbers are asked for. */
  const PROMPT = text => `Estimate nutrition for: "${text}"
One item per food, TOTAL for the amount eaten. JSON only, numbers without units:
{"items":[{"name":"egg","quantity":"4 large","kcal":0,"protein_g":0,"carbs_g":0,"fat_g":0,"fiber_g":0,"sugar_g":0}]}`;
  const MAP = {k:"kcal", p:"protein_g", c:"carbs_g", f:"fat_g", fi:"fiber_g", su:"sugar_g", na:"sodium_mg", K:"potassium_mg", ca:"calcium_mg", fe:"iron_mg", mg:"magnesium_mg", zn:"zinc_mg", va:"vitamin_a_mcg", vc:"vitamin_c_mg", vd:"vitamin_d_mcg", b12:"vitamin_b12_mcg"};
  async function askOllama(text, signal){
    let r; const url = ollamaUrl() + "/api/chat";
    try {
      r = await fetch(url, {method:"POST", signal, headers:{"content-type":"application/json"}, body:JSON.stringify({model:cfg().model || "llama3.2", stream:false, format:"json", keep_alive:"30m", options:{temperature:0, num_predict:600}, messages:[{role:"user", content:PROMPT(text)}]})});
    } catch(e){ if (e.name === "AbortError") throw e; throw new Error("Couldn't reach Ollama. Is it running, and did you finish the setup steps below?"); }
    if (r.status === 404) throw new Error(`Ollama doesn't have the model "${cfg().model}" yet. Run: ollama pull ${cfg().model}`);
    if (r.status === 403) throw new Error("Ollama blocked this website. Set OLLAMA_ORIGINS (step 3 of the setup guide below), then restart Ollama.");
    if (!r.ok) throw new Error(`Ollama error ${r.status}.`);
    S.ol = {state:"ok", msg:"Ready"}; const j = await r.json(), txt = (j.message && j.message.content) || "";
    let o; try { o = JSON.parse(txt); } catch(e){ const m = txt.match(/\{[\s\S]*\}/); try { o = m && JSON.parse(m[0]); } catch(e2){} }
    const arr = o && (Array.isArray(o) ? o : o.items || Object.values(o).find(Array.isArray));
    if (!arr || !arr.length) throw new Error("Ollama's answer wasn't readable.");
    return arr.filter(x => x && typeof x === "object").map(x => {
      const nut = {}; KEYS.forEach(k => { const v = parseFloat(x[MAP[k]]); nut[k] = Number.isFinite(v) && v >= 0 ? r1(v) : 0; });
      const qs = String(x.quantity || "1 serving").toLowerCase(); let qty = 1, unit = "serving", m;
      if ((m = qs.match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d*\.?\d+)\s*(.*)$/))){ qty = parseQty(m[1]) || 1; const rest = m[2]; for (const [u, rx] of Object.entries(UNITRX)) if (rx.test(rest)){ unit = u === "glass" ? "cup" : u; break; } if (unit === "serving" && rest) unit = "each"; }
      return {name:String(x.name || "food").slice(0, 60), qty, unit, nut, ai:true};
    });
  }

  /* ---------------- data helpers ---------------- */
  const blankNut = () => Object.fromEntries(KEYS.map(k => [k, 0]));
  const entries = s => ((MealDays.get(s) || {}).entries || []);
  const putEntries = (s, list) => { MealDays.put(s, {v:1, entries:list}); markDash(s); };
  function markDash(s){   // keep the Dashboard's Breakfast/Lunch/Dinner check-in in step
    try { const d = Daily.day(s), m = {...(d.meals || {})}; let ch = false;
      for (const [k] of MEALS) if (k !== "snack"){ const has = entries(s).some(e => e.meal === k); if (has && !m[k]){ m[k] = true; ch = true; } }
      if (ch){ d.meals = m; Daily.putDay(s, d); } } catch(e){}
  }
  const sum = list => { const t = blankNut(); for (const e of list) for (const k of KEYS) t[k] += +(e.nut || {})[k] || 0; return t; };
  const dayTotals = s => sum(entries(s));
  const saved = () => MealSaved.all().filter(o => o.d).map(o => ({id:o.id, ...o.d})).sort((a, b) => a.name.localeCompare(b.name));
  const uid2 = () => Math.random().toString(36).slice(2, 10);
  const pct = (v, goal) => goal > 0 ? Math.min(100, Math.round(100 * v / goal)) : 0;

  /* ---------------- page state ---------------- */
  const defMeal = () => { const h = new Date().getHours(); return h < 11 ? "breakfast" : h < 15 ? "lunch" : h < 21 ? "dinner" : "snack"; };
  const S = {date:null, meal:defMeal(), tab:"log", text:"", draft:null, busy:false, msg:"", editId:null, saveFor:null, test:"", ctl:null, goals:false};
  const host = () => $("#meals");
  const dayName = s => s === todayS() ? "Today" : s === addDays(todayS(), -1) ? "Yesterday" : parseYmd(s).toLocaleDateString(undefined, {weekday:"long", month:"short", day:"numeric"});

  /* ---------------- drawing ---------------- */
  const bar = (v, goal, color, label, unit) => `<div class="ml-bar"><div class="ml-bl"><span>${label}</span><b>${fmtN(r1(v))}${goal ? ` / ${fmtN(goal)}` : ""} ${unit}</b></div><div class="ml-bt"><i style="width:${goal ? pct(v, goal) : 0}%;background:${color};box-shadow:0 0 10px ${color}"></i></div></div>`;
  const pendingCount = () => MealDays.all().reduce((n, o) => n + ((o.d && o.d.entries) || []).filter(e => e.pend).length, 0);
  function summaryHTML(t, g){
    const left = g.kcal - t.k, kc = COL.k;
    return `<div class="tile ml-sum" style="--k:${kc}"><div class="ml-cal"><div><small>Calories eaten</small><div class="ml-big">${Math.round(t.k).toLocaleString()}<span> / ${g.kcal.toLocaleString()}</span></div>
      <em class="${left < 0 ? "over" : ""}">${left >= 0 ? Math.round(left).toLocaleString() + " left" : Math.round(-left).toLocaleString() + " over"}</em></div>
      <button type="button" class="btn small ghost" data-ml="goals">${S.goals ? "Close goals" : "Edit goals"}</button></div>
      <div class="ml-bt big"><i style="width:${pct(t.k, g.kcal)}%;background:${kc};box-shadow:0 0 12px ${kc}"></i></div>
      <div class="ml-macros">${bar(t.p, g.p, COL.p, "Protein", "g")}${bar(t.c, g.c, COL.c, "Carbs", "g")}${bar(t.f, g.f, COL.f, "Fat", "g")}</div>
      ${pendingCount() ? `<p class="ml-msg">${pendingCount()} entr${pendingCount() === 1 ? "y is" : "ies are"} marked "~" (rough estimate). Ollama will refine ${pendingCount() === 1 ? "it" : "them"} automatically next time this is open on the laptop with Ollama running. <button type="button" class="btn small" data-ml="refine" ${S.refining ? "disabled" : ""}>${S.refining ? "Refining…" : "Refine now"}</button></p>` : ""}
      ${S.goals ? `<div class="ml-goals">${[["kcal", "Calories"], ["p", "Protein (g)"], ["c", "Carbs (g)"], ["f", "Fat (g)"]].map(([k, n]) => `<label>${n}<input type="number" min="0" inputmode="numeric" data-mlg="${k}" value="${g[k]}"></label>`).join("")}<span class="note">Saves as you type.</span></div>` : ""}</div>`;
  }
  const unitSel = (u, attrs) => `<select ${attrs} aria-label="Unit">${[...new Set([...UNITS, u])].map(x => `<option${x === u ? " selected" : ""}>${esc(x)}</option>`).join("")}</select>`;
  const MAINK = [["k", "Calories"], ["p", "Protein (g)"], ["c", "Carbs (g)"], ["f", "Fat (g)"]];
  function rowHTML(r, i){
    return `<div class="ml-row${r.unknown ? " unk" : ""}" data-i="${i}">
      <input class="ml-nm" data-mlr="name" value="${esc(r.name)}" aria-label="Food name" placeholder="food">
      <span class="ml-qu"><input type="number" step="any" min="0" inputmode="decimal" data-mlr="qty" value="${r.qty}" aria-label="Amount">${unitSel(r.unit, 'data-mlr="unit"')}</span>
      <span class="ml-nn">${MAINK.map(([k, l]) => `<label>${l}<input type="number" step="any" min="0" inputmode="decimal" data-mlr="n:${k}" value="${r.nut[k]}" aria-label="${l}"></label>`).join("")}</span>
      <details class="ml-more"><summary>More</summary><div class="ml-mg">${NUT.slice(4).map(([k, n, u]) => `<label>${n} (${u})<input type="number" step="any" min="0" inputmode="decimal" data-mlr="n:${k}" value="${r.nut[k]}"></label>`).join("")}</div></details>
      <button type="button" class="dl-x" data-ml="rowx" data-i="${i}" aria-label="Remove">×</button>${r.unknown ? `<small class="ml-hint">Not in the built-in list. Type the numbers yourself.</small>` : ""}</div>`;
  }
  function draftHTML(){
    const d = S.draft; if (!d) return "";
    const t = sum(d.rows.map(r => ({nut:r.nut})));
    return `<div class="ml-draft"><div class="ml-dh"><b>${S.editId ? "Edit" : "Check the estimate"}</b><span class="note">${esc(d.src)}. Fix anything that looks off.</span></div>
      ${d.rows.map(rowHTML).join("")}
      <div class="ml-dt"><span>Total: <b>${Math.round(t.k)} kcal</b> · Protein ${r1(t.p)} g · Carbs ${r1(t.c)} g · Fat ${r1(t.f)} g</span>
      <button type="button" class="btn small" data-ml="rowadd">+ Add food</button></div>
      <div class="ml-dact"><button type="button" class="btn primary" data-ml="commit">${S.editId ? "Save changes" : "Add to " + MEALS.find(m => m[0] === S.meal)[1]}</button><button type="button" class="btn ghost" data-ml="cancel">Cancel</button></div></div>`;
  }
  /* ---- Ollama status: always visible, always says what is wrong in plain words ---- */
  const S_LABEL = {unknown:["Ollama: not checked yet", "gray"], checking:["Ollama: checking…", "gray"], loading:["Ollama: connected, loading the AI (first time takes a minute)…", "amber"], ok:["Ollama: ready ✓", "green"], slow:["Ollama: working but slow", "amber"], off:["Ollama: not reachable", "red"], nomodel:["Ollama: model missing", "red"], disabled:["Ollama: turned off (using built-in list)", "gray"]};
  function statusHTML(){
    const st = cfg().useAI ? (S.ol && S.ol.state) || "unknown" : "disabled", [l, c] = S_LABEL[st] || S_LABEL.unknown;
    return `<p class="ml-stat ${c}"><i></i><span>${esc(l)}</span><button type="button" class="linkb" data-ml="test">Test</button>${S.ol && S.ol.msg && st !== "ok" && st !== "disabled" ? `<small>${esc(S.ol.msg)}</small>` : ""}</p>`;
  }
  const progText = () => (S.el || 0) < 8 ? "Asking Ollama…" : (S.el || 0) < 30 ? `Still working (${S.el}s). Normal if the AI is loading for the first time.` : `Still waiting (${S.el}s). Ollama is slow on this computer. It will give up soon and use the built-in list; press Stop to skip the wait.`;
  function addHTML(){
    const nm = MEALS.find(m => m[0] === S.meal)[1];
    return `<div class="tile ml-add"><div class="ml-seg" role="group" aria-label="Meal">${MEALS.map(([k, n]) => `<button type="button" data-ml="meal" data-v="${k}" aria-pressed="${S.meal === k}">${n}</button>`).join("")}</div>
      <form data-ml-form="est" class="ml-form"><textarea data-mlt rows="2" placeholder="What did you eat? e.g. 4 eggs with 1/2 cup cheese, a medium banana, a large handful of almonds" aria-label="What did you eat?">${esc(S.text)}</textarea>
      <div class="ml-fb"><button type="submit" class="btn primary" ${S.busy ? "disabled" : ""}>${S.busy ? "Estimating… " + (S.el || 0) + "s" : "Estimate " + nm.toLowerCase()}</button>${S.busy ? `<button type="button" class="btn" data-ml="stop">Stop</button>` : ""}
      <button type="button" class="btn" data-ml="manual">Type numbers myself</button>
      <span class="note">${cfg().useAI ? "Tries Ollama, then the built-in food list." : "Using the built-in food list."}</span></div></form>
      ${statusHTML()}${S.busy ? `<p class="ml-msg ml-prog">${esc(progText())}</p>` : ""}${S.msg ? `<p class="ml-msg">${esc(S.msg)}</p>` : ""}${draftHTML()}</div>`;
  }
  function repeatHTML(){
    const y = addDays(S.date, -1), ye = entries(y), ym = ye.filter(e => e.meal === S.meal), nm = MEALS.find(m => m[0] === S.meal)[1].toLowerCase();
    const rec = []; const seen = new Set();
    for (let i = 0; i < 14 && rec.length < 8; i++) for (const e of [...entries(addDays(S.date, -i))].reverse()){ const k = e.name.toLowerCase() + e.qty + e.unit; if (!seen.has(k) && rec.length < 8){ seen.add(k); rec.push(e); } }
    const sv = saved();
    return `<div class="tile ml-rep"><h2>Repeat a meal</h2>
      <div class="ml-chips"><button type="button" class="btn small" data-ml="cp-meal" ${ym.length ? "" : "disabled"}>Copy yesterday's ${nm}${ym.length ? ` (${Math.round(sum(ym).k)} kcal)` : ""}</button>
      <button type="button" class="btn small" data-ml="cp-day" ${ye.length ? "" : "disabled"}>Copy all of yesterday${ye.length ? ` (${Math.round(sum(ye).k)} kcal)` : ""}</button></div>
      <div class="ml-sub">Saved meals</div>${sv.length ? `<div class="ml-chips">${sv.map(m => `<span class="ml-sv"><button type="button" class="btn small" data-ml="usesv" data-id="${esc(m.id)}" title="${m.items.length} items">${esc(m.name)} · ${Math.round(sum(m.items).k)} kcal</button><button type="button" class="dl-x" data-ml="delsv" data-id="${esc(m.id)}" aria-label="Delete saved meal ${esc(m.name)}">×</button></span>`).join("")}</div>` : `<p class="note">None yet. Use "Save as a meal" on any meal below.</p>`}
      ${rec.length ? `<div class="ml-sub">Recent foods (tap to add to ${nm})</div><div class="ml-chips">${rec.map((e, i) => `<button type="button" class="btn small" data-ml="recent" data-k="${esc(e.id)}" data-d="${esc(e.name)}|${esc(e.qty)}|${esc(e.unit)}">${esc(e.name)}</button>`).join("")}</div>` : ""}</div>`;
  }
  function entryHTML(e){
    return `<li><button type="button" class="ml-en" data-ml="edit" data-id="${esc(e.id)}"><span>${esc(e.name)}<small>${fmtN(e.qty)} ${esc(e.unit)}${e.pend ? " · rough, waiting for Ollama" : ""}</small></span><b>${e.pend ? "~" : ""}${Math.round(e.nut.k)}</b></button><button type="button" class="dl-x" data-ml="del" data-id="${esc(e.id)}" aria-label="Remove ${esc(e.name)}">×</button></li>`;
  }
  function logTab(list){
    const groups = MEALS.map(([k, n]) => { const l = list.filter(e => e.meal === k), t = sum(l);
      return `<div class="ml-grp"><div class="ml-gh"><b>${n}</b><span>${l.length ? `${Math.round(t.k)} kcal · Protein ${Math.round(t.p)} · Carbs ${Math.round(t.c)} · Fat ${Math.round(t.f)}` : "nothing yet"}</span>
        ${l.length ? (S.saveFor === k ? `<form data-ml-form="save" class="ml-sf"><input data-mlsn placeholder="Name this meal" value="${esc(S.saveName || "")}" aria-label="Meal name" autofocus><button class="btn small primary" type="submit">Save</button><button type="button" class="btn small ghost" data-ml="savex">Cancel</button></form>` : `<button type="button" class="btn small ghost" data-ml="save" data-v="${k}">Save as a meal</button>`) : ""}</div>
        ${l.length ? `<ul class="ml-list">${l.map(entryHTML).join("")}</ul>` : ""}</div>`; }).join("");
    return groups + historyHTML();
  }
  function historyHTML(){
    const g = cfg(), days = []; for (let i = 13; i >= 0; i--){ const s = addDays(todayS(), -i); days.push({s, t:dayTotals(s)}); }
    const mx = Math.max(g.kcal * 1.15, ...days.map(d => d.t.k), 1);
    return `<div class="ml-hist"><h3>Calorie log, last 14 days</h3><div class="ml-bars">${days.map(d => `<button type="button" class="ml-hb${d.s === S.date ? " on" : ""}" data-ml="goto" data-d="${d.s}" title="${d.s}: ${Math.round(d.t.k)} kcal"><i style="height:${d.t.k ? Math.max(3, 100 * d.t.k / mx) : 0}%;background:${d.t.k > g.kcal ? "#F87171" : COL.k}"></i><span>${+d.s.slice(8)}</span></button>`).join("")}<u style="bottom:${100 * g.kcal / mx}%" title="Goal"></u></div>
      <table class="ml-tb"><thead><tr><th>Day</th><th>Calories</th><th>Protein</th><th>Carbs</th><th>Fat</th></tr></thead><tbody>${[...days].reverse().filter(d => d.t.k).map(d => `<tr><td><button type="button" class="linkb" data-ml="goto" data-d="${d.s}">${dayName(d.s)}</button></td><td>${Math.round(d.t.k)}</td><td>${Math.round(d.t.p)}</td><td>${Math.round(d.t.c)}</td><td>${Math.round(d.t.f)}</td></tr>`).join("") || `<tr><td colspan="5" class="note">No meals logged in this range yet.</td></tr>`}</tbody></table></div>`;
  }
  function macroTab(t, g){
    const kc = t.p * 4 + t.c * 4 + t.f * 9 || 1, days = []; for (let i = 6; i >= 0; i--) days.push(dayTotals(addDays(S.date, -i)));
    const logged = days.filter(d => d.k), avg = k => logged.length ? logged.reduce((a, d) => a + d[k], 0) / logged.length : 0;
    return `<div class="ml-pane"><h3>${dayName(S.date)}</h3>${bar(t.p, g.p, COL.p, "Protein", "g")}${bar(t.c, g.c, COL.c, "Carbs", "g")}${bar(t.f, g.f, COL.f, "Fat", "g")}${bar(t.fi, 28, "#4ADE80", "Fiber", "g")}${bar(t.su, 50, "#A78BFA", "Sugar (50 g is a common limit)", "g")}
      <div class="ml-split"><i style="width:${100 * t.p * 4 / kc}%;background:${COL.p}"></i><i style="width:${100 * t.c * 4 / kc}%;background:${COL.c}"></i><i style="width:${100 * t.f * 9 / kc}%;background:${COL.f}"></i></div>
      <p class="note">Share of calories from macros: protein ${Math.round(100 * t.p * 4 / kc)}% · carbs ${Math.round(100 * t.c * 4 / kc)}% · fat ${Math.round(100 * t.f * 9 / kc)}%</p>
      <h3>Average of the last 7 days (days you logged: ${logged.length})</h3><div class="ml-avg">${[["k", "kcal"], ["p", "Protein g"], ["c", "Carbs g"], ["f", "Fat g"]].map(([k, n]) => `<div><small>${n}</small><b>${Math.round(avg(k))}</b></div>`).join("")}</div></div>`;
  }
  function microTab(t){
    const days = []; for (let i = 6; i >= 0; i--) days.push(dayTotals(addDays(S.date, -i)));
    const logged = days.filter(d => d.k);
    return `<div class="ml-pane"><h3>${dayName(S.date)}: % of a typical daily target</h3>${NUT.filter(n => n[4] === "micro").map(([k, n, u, dv]) => { const v = t[k], p = Math.round(100 * v / dv), avg = logged.length ? logged.reduce((a, d) => a + d[k], 0) / logged.length : 0;
      const hi = k === "na"; return `<div class="ml-bar"><div class="ml-bl"><span>${n}</span><b>${fmtN(r1(v))} ${u} · ${p}%</b></div><div class="ml-bt"><i style="width:${Math.min(100, p)}%;background:${hi && p > 100 ? "#F87171" : "#34D399"}"></i></div><small class="note">7-day average ${fmtN(r1(avg))} ${u}${hi ? " (lower is better)" : ""}</small></div>`; }).join("")}
      <p class="note">Ollama only estimates calories, protein, carbs, fat, fiber and sugar (to stay fast). Vitamins and minerals will show 0 for AI estimates. You can type them in under "More".</p>
      <p class="note">Targets are common adult daily values, rough guides rather than medical advice. Estimates from Ollama or the built-in list are approximate, especially for vitamins.</p></div>`;
  }
  const GUIDE = `<details class="tile ml-guide"><summary>Set up Ollama so meals are estimated by AI (Windows, free, about 10 minutes)</summary>
    <p class="note">Ollama is a free program that runs an AI on your own computer. Nothing is sent online. You only do this once. <b>Skip it any time:</b> the built-in food list works without it, just less cleverly.</p>
    <ol>
      <li><b>Install it.</b> Go to <b>ollama.com/download</b>, download the Windows installer, run it and click Install. A little llama icon appears near the clock when it is running.</li>
      <li><b>Download a small model.</b> Press the Windows key, type <b>PowerShell</b>, press Enter, then paste this and press Enter (about 2 GB, wait for "success"):<pre>ollama pull llama3.2</pre></li>
      <li><b>Let this website talk to it.</b> In the same PowerShell window paste this and press Enter:<pre>setx OLLAMA_ORIGINS "https://rjelsner06.github.io"</pre>Then quit Ollama (right-click the llama icon near the clock → Quit) and open it again from the Start menu. If you run Homebase from Live Server instead, use <b>http://127.0.0.1:5500</b> in place of the address above.</li>
      <li><b>Test it.</b> Keep Ollama running and press the button below. If your browser asks to allow access to devices on your network, click <b>Allow</b>.</li>
    </ol>
    <div class="ml-fb"><button type="button" class="btn small primary" data-ml="test">Test Ollama</button><label class="ml-ai"><input type="checkbox" data-mlc="useAI" ${cfg().useAI ? "checked" : ""}> Use Ollama when it's available</label><label class="ml-ai">Model <input data-mlc="model" value="${esc(cfg().model)}" style="width:130px"></label></div>
    ${S.test ? `<p class="ml-msg">${esc(S.test)}</p>` : ""}
    <p class="note">Good to know: it works on the Windows laptop only (an iPhone can't reach it, so the phone uses the built-in list or you can add meals on the laptop and they sync). Ollama must be open when you press Estimate. Slower computers may take 10 to 30 seconds. You can change the model name above if you pulled a different one.</p></details>`;
  function render(force){
    const el = host(); if (!el || typeof page === "undefined" || page !== "meals") return;
    const a = document.activeElement; if (!force && a && el.contains(a) && a.matches("input,textarea,select")) return;
    if (!S.date) S.date = todayS();
    document.body.style.setProperty("--pc", COL.k);
    const g = cfg(), list = entries(S.date), t = sum(list), top = document.scrollingElement.scrollTop;
    el.innerHTML = `<div class="tr-top"><a class="btn small ml-back" href="#track">← Track</a><h2 class="tr-h">Meals <em>tracker</em></h2>
      <div class="ml-dn"><button type="button" class="btn small" data-ml="prev" aria-label="Previous day">‹</button><button type="button" class="btn small" data-ml="today">${esc(dayName(S.date))}</button><button type="button" class="btn small" data-ml="next" aria-label="Next day" ${S.date >= todayS() ? "disabled" : ""}>›</button></div></div>
      ${summaryHTML(t, g)}<div class="ml-cols">${addHTML()}${repeatHTML()}</div>
      <div class="ml-tabs ml-seg" role="tablist">${[["log", "Calories log"], ["macro", "Macros"], ["micro", "Micronutrients"]].map(([k, n]) => `<button type="button" role="tab" data-ml="tab" data-v="${k}" aria-pressed="${S.tab === k}">${n}</button>`).join("")}</div>
      <div class="tile ml-tabbody">${S.tab === "log" ? logTab(list) : S.tab === "macro" ? macroTab(t, g) : microTab(t)}</div>${GUIDE}`;
    document.scrollingElement.scrollTop = top;
  }

  /* ---------------- actions ---------------- */
  const rowNut = r => Object.fromEntries(KEYS.map(k => [k, +r.nut[k] || 0]));
  function setDraft(rows, src){ S.draft = {rows, src}; S.msg = ""; }
  async function estimate(){
    const text = (host().querySelector("[data-mlt]") || {}).value || S.text; S.text = text;
    if (!text.trim()){ S.msg = "Type what you ate first."; return render(true); }
    S.busy = true; S.msg = ""; S.draft = null; render(true);
    let rows = null, src = "Built-in food list (rough estimates)", note = "";
    if (cfg().useAI){
      const ctl = new AbortController(); S.ctl = ctl; const warm = S.ol && S.ol.state === "ok", to = setTimeout(() => ctl.abort(), warm ? 45000 : 120000);
      S.el = 0; S.tick = setInterval(() => { S.el++; const b = host() && host().querySelector(".ml-prog"), f = host() && host().querySelector("[data-ml-form] button[type=submit]"); if (b) b.textContent = progText(); if (f) f.textContent = "Estimating… " + S.el + "s"; }, 1000);
      try { rows = await askOllama(text, ctl.signal); src = `Estimated by Ollama (${cfg().model})`; }
      catch(e){ if (e.name === "AbortError"){ rows = null; note = S.stopped ? "Stopped." : `Ollama took too long (over ${warm ? 45 : 120} seconds). `; if (!S.stopped) S.ol = {state:"slow", msg:'Too slow on this computer. Try a smaller model: run "ollama pull llama3.2:1b" and type llama3.2:1b in the Model box.'}; } else note = e.message + " "; }
      clearTimeout(to); clearInterval(S.tick);
    }
    S.ctl = null; S.busy = false;
    if (S.stopped){ S.stopped = false; S.msg = "Stopped."; return render(true); }
    if (!rows){ rows = parseBuiltIn(text); if (note) note += "Used the built-in food list instead."; }
    if (!rows.length){ S.msg = note + "Couldn't find any foods in that. Try 'Type numbers myself'."; return render(true); }
    setDraft(rows, src); S.draft.text = text; S.draft.builtin = src.startsWith("Built-in") && cfg().useAI; S.msg = note + (S.draft.builtin ? " Saved this way, Homebase will let Ollama refine it later when the laptop has it running." : ""); render(true);
  }
  function commit(){
    const d = S.draft; if (!d) return;
    const rows = d.rows.filter(r => String(r.name).trim() || +r.nut.k), id0 = S.editId;
    if (!rows.length){ S.msg = "Nothing to add."; return render(true); }
    let list = entries(S.date).slice();
    const gid = d.builtin && !id0 && !rows.some(r => r.edited) ? uid2() : null;
    const mk = r => ({id:uid2(), meal:S.meal, name:String(r.name).trim() || "Food", qty:+r.qty || 1, unit:r.unit || "serving", nut:rowNut(r), t:Date.now(), ...(gid ? {pend:{gid, text:d.text}} : {})});
    if (id0){ const i = list.findIndex(e => e.id === id0); const neu = rows.map(mk); neu[0].id = id0; list.splice(i < 0 ? list.length : i, 1, ...neu); }
    else list.push(...rows.map(mk));
    putEntries(S.date, list); S.draft = null; S.editId = null; S.text = ""; S.msg = ""; render(true);
    toast(`Added ${Math.round(sum(rows.map(r => ({nut:r.nut}))).k)} kcal`);
  }
  function addEntries(items, meal){   // copy items into the selected day/meal
    const list = entries(S.date).concat(items.map(e => ({id:uid2(), meal:meal || S.meal, name:e.name, qty:e.qty, unit:e.unit, nut:{...e.nut}, t:Date.now()})));
    putEntries(S.date, list); render(true);
  }
  function rowChange(el){
    const row = el.closest("[data-i]"), r = S.draft.rows[+row.dataset.i], k = el.dataset.mlr;
    r.edited = true;
    if (k === "name"){ r.name = el.value; return; }
    if (k.startsWith("n:")){ r.nut[k.slice(2)] = Math.max(0, parseFloat(el.value) || 0); r.unknown = false; refreshTotal(); return; }
    const fd = r.food && FOODS.find(x => x.names[0] === r.food);
    if (k === "qty"){ const q = Math.max(0, parseFloat(el.value) || 0), old = +r.qty || 0; r.qty = q;
      if (fd) r.nut = nutFor(fd, q, r.unit, r.size || 1); else if (old > 0) KEYS.forEach(x => { r.nut[x] = r1(r.nut[x] * q / old); }); }
    else if (k === "unit"){ r.unit = el.value; if (fd) r.nut = nutFor(fd, +r.qty || 0, r.unit, r.size || 1); }
    render(true);
  }
  function refreshTotal(){
    const t = sum(S.draft.rows.map(r => ({nut:r.nut}))), el = host().querySelector(".ml-dt span"); if (el) el.innerHTML = `Total: <b>${Math.round(t.k)} kcal</b> · Protein ${r1(t.p)} g · Carbs ${r1(t.c)} g · Fat ${r1(t.f)} g`;
  }
  /* Phone entries that only got the built-in estimate are marked pend:{gid, text}. On a device where Ollama works,
     redo them with Ollama and swap in the better numbers. Fails quietly when Ollama isn't there (e.g. on the phone). */
  async function refine(manual){
    if (S.refining || !cfg().useAI || (!manual && Date.now() - (S.lastRefine || 0) < 60000)) return;
    const groups = new Map();
    for (const o of MealDays.all()) for (const e of ((o.d && o.d.entries) || [])) if (e.pend) groups.set(e.pend.gid, {day:o.id, text:e.pend.text});
    if (!groups.size) return;
    S.lastRefine = Date.now(); S.refining = true; if (manual) render(true);
    let done = 0, failed = "";
    try {
      for (const [gid, g] of groups){
        let rows; try { rows = await askOllama(g.text); } catch(e){ failed = e.message; break; }
        const cur = entries(g.day), first = cur.findIndex(e => e.pend && e.pend.gid === gid); if (first < 0) continue;
        const old = cur[first], neu = rows.map((r, i) => ({id:i ? uid2() : old.id, meal:old.meal, name:r.name, qty:r.qty, unit:r.unit, nut:r.nut, t:old.t}));
        putEntries(g.day, [...cur.slice(0, first), ...neu, ...cur.slice(first + 1).filter(e => !(e.pend && e.pend.gid === gid))]); done++;
      }
    } finally { S.refining = false; }
    if (done) toast(`Ollama refined ${done} meal ${done === 1 ? "entry" : "entries"}`);
    else if (manual && failed) S.msg = failed;
    render(true);
  }
  setTimeout(() => refine(), 9000); setInterval(() => refine(), 600000);
  const tmo = ms => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };
  /* Check = is it running, is the model downloaded. Then warm = load the model into memory so the first real estimate is quick. */
  async function checkOllama(full){
    const want = cfg().model, t0 = Date.now(); S.ol = {state:"checking"}; S.test = ""; render(true);
    let names;
    try {
      const r = await fetch(ollamaUrl() + "/api/tags", {signal:tmo(5000)}); if (!r.ok) throw new Error("status " + r.status);
      names = ((await r.json()).models || []).map(m => m.name);
    } catch(e){ S.ol = {state:"off", msg:"Can't reach Ollama. Check that it is running (llama icon near the clock), that you did step 3 of the guide and restarted Ollama, and that you're on the Windows laptop. An iPhone can't reach it."}; if (full) S.test = S.ol.msg; return render(true); }
    if (!names.some(n => n === want || n.split(":")[0] === want.split(":")[0])){ S.ol = {state:"nomodel", msg: names.length ? `"${want}" isn't downloaded. You have: ${names.join(", ")}. Type one of those in the Model box, or run: ollama pull ${want}` : `No models downloaded yet. Run: ollama pull ${want}`}; if (full) S.test = S.ol.msg; return render(true); }
    S.ol = {state:"loading", msg:"Ollama is running. Loading the model into memory…"}; render(true);
    try {
      const r = await fetch(ollamaUrl() + "/api/chat", {method:"POST", signal:tmo(150000), headers:{"content-type":"application/json"}, body:JSON.stringify({model:want, stream:false, keep_alive:"30m", messages:[{role:"user", content:"Say OK"}], options:{num_predict:5}})});
      if (r.status === 403) throw new Error("Ollama blocked this website. Set OLLAMA_ORIGINS (step 3), then restart Ollama.");
      if (!r.ok) throw new Error("Ollama answered with error " + r.status + ".");
      const sec = Math.round((Date.now() - t0) / 1000);
      if (sec > 40) S.ol = {state:"slow", msg:`It works but took ${sec}s just to say hello, so meals will be slow. Try a smaller model: run "ollama pull llama3.2:1b" and put llama3.2:1b in the Model box.`};
      else S.ol = {state:"ok", msg:"Ready"};
      if (full) S.test = sec > 40 ? S.ol.msg : `Works ✓ Ollama loaded "${want}" and answered in ${sec} second${sec === 1 ? "" : "s"}. It's now kept warm for 30 minutes, so meal estimates should be quick.`;
    } catch(e){
      const slow = e.name === "AbortError";
      S.ol = {state: slow ? "slow" : "off", msg: slow ? `Ollama is running but didn't answer in 2.5 minutes. "${want}" is probably too big for this computer. Try: ollama pull llama3.2:1b, then type llama3.2:1b in the Model box.` : e.message};
      if (full) S.test = S.ol.msg;
    }
    render(true);
  }
  const testOllama = () => checkOllama(true);
  let warmed = false;
  function warmUp(){ if (warmed || !cfg().useAI) return; warmed = true; checkOllama(false); }
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-ml]"), h = host(); if (!b || !h || !h.contains(b)) return;
    const k = b.dataset.ml, v = b.dataset.v;
    switch (k){
      case "meal": S.meal = v; break;
      case "tab": S.tab = v; break;
      case "prev": S.date = addDays(S.date, -1); S.draft = null; S.editId = null; break;
      case "next": if (S.date < todayS()) S.date = addDays(S.date, 1); S.draft = null; S.editId = null; break;
      case "today": S.date = todayS(); break;
      case "goto": S.date = b.dataset.d; S.tab = "log"; break;
      case "goals": S.goals = !S.goals; break;
      case "manual": S.editId = null; setDraft([{name:"", qty:1, unit:"serving", nut:blankNut()}], "Typed by you"); break;
      case "rowadd": S.draft.rows.push({name:"", qty:1, unit:"serving", nut:blankNut()}); break;
      case "rowx": S.draft.rows.splice(+b.dataset.i, 1); if (!S.draft.rows.length){ S.draft = null; S.editId = null; } break;
      case "cancel": S.draft = null; S.editId = null; break;
      case "commit": return commit();
      case "stop": S.stopped = true; if (S.ctl) S.ctl.abort(); return;
      case "del": { const list = entries(S.date), x = list.find(q => q.id === b.dataset.id); putEntries(S.date, list.filter(q => q.id !== b.dataset.id)); render(true);
        if (x) toast(`Removed ${x.name}`, () => { putEntries(S.date, [...entries(S.date), x]); render(true); }); return; }
      case "edit": { const x = entries(S.date).find(q => q.id === b.dataset.id); if (!x) return; S.meal = x.meal; S.editId = x.id; setDraft([{name:x.name, qty:x.qty, unit:x.unit, nut:{...blankNut(), ...x.nut}}], "Editing a saved entry"); break; }
      case "cp-meal": { const l = entries(addDays(S.date, -1)).filter(x => x.meal === S.meal); return addEntries(l); }
      case "cp-day": { const l = entries(addDays(S.date, -1)); const list = entries(S.date).concat(l.map(x => ({...x, id:uid2(), t:Date.now()}))); putEntries(S.date, list); break; }
      case "usesv": { const m = saved().find(x => x.id === b.dataset.id); if (m) return addEntries(m.items); return; }
      case "delsv": { const m = saved().find(x => x.id === b.dataset.id); MealSaved.del(b.dataset.id); render(true); if (m) toast(`Deleted saved meal ${m.name}`, () => { MealSaved.put(m.id, {v:1, name:m.name, meal:m.meal, items:m.items}); render(true); }); return; }
      case "recent": { const [n, q, u] = b.dataset.d.split("|"); const src = [...Array(14)].flatMap((_, i) => entries(addDays(S.date, -i))).find(x => x.name === n && String(x.qty) === q && x.unit === u); if (src) return addEntries([src]); return; }
      case "save": S.saveFor = v; S.saveName = ""; break;
      case "savex": S.saveFor = null; break;
      case "test": return testOllama();
      case "refine": S.lastRefine = 0; refine(true); return;
    }
    render(true);
    if (k === "save"){ const i = host().querySelector("[data-mlsn]"); if (i) i.focus(); }
  });
  document.addEventListener("submit", e => {
    const f = e.target.closest("[data-ml-form]"); if (!f || !host() || !host().contains(f)) return; e.preventDefault();
    if (f.dataset.mlForm === "est") return estimate();
    const name = (f.querySelector("[data-mlsn]").value || "").trim(); if (!name) return;
    const items = entries(S.date).filter(x => x.meal === S.saveFor).map(x => ({name:x.name, qty:x.qty, unit:x.unit, nut:x.nut}));
    MealSaved.put(uid2(), {v:1, name, meal:S.saveFor, items}); S.saveFor = null; render(true); toast(`Saved "${name}"`);
  });
  document.addEventListener("change", e => {
    const h = host(); if (!h || !h.contains(e.target)) return; const t = e.target;
    if (t.dataset.mlr && S.draft) return rowChange(t);
    if (t.dataset.mlg){ const c = cfg(); MealCfg.put("cfg", {...c, [t.dataset.mlg]:Math.max(0, parseFloat(t.value) || 0)}); render(true); return; }
    if (t.dataset.mlc){ const c = cfg(); MealCfg.put("cfg", {...c, [t.dataset.mlc]:t.type === "checkbox" ? t.checked : t.value.trim() || c.model}); render(true); }
  });
  document.addEventListener("input", e => { const t = e.target; if (t.matches && t.matches("[data-mlt]")) S.text = t.value; if (t.dataset && t.dataset.mlsn !== undefined) S.saveName = t.value;
    if (t.dataset && t.dataset.mlr && t.dataset.mlr.startsWith("n:") && S.draft){ const r = S.draft.rows[+t.closest("[data-i]").dataset.i]; r.nut[t.dataset.mlr.slice(2)] = Math.max(0, parseFloat(t.value) || 0); r.edited = true; refreshTotal(); } });
  let subbed = false;
  function ensureSubs(){ if (subbed) return; subbed = true; for (const St of [MealDays, MealSaved, MealCfg]) St.subscribe(() => { render(); refine(); }); }
  return {render: () => { ensureSubs(); render(); refine(); warmUp(); }, parseBuiltIn, dayTotals, KEYS};
})();
