/* Homebase: RESTAURANT FOODS (Savvy Sliders, Panda Express). Loaded after js/foods-regular.js and before js/foods.js.
   Each food goes in REGULAR_FOODS with a `folder`, so the Meals "All foods" tab shows one folder per restaurant instead of every menu item.
   - Calories, fat, carbs, fiber, sugar, protein, sodium = the restaurant's published numbers (per serving, entered below).
   - Vitamins and minerals are NOT published by either restaurant: they are ESTIMATED from the ingredients (parts, in grams),
     using the same USDA-style values as the rest of the food list (foods.js looks each part up by name).
   - Serving weights = the sum of the parts. They are estimates (Savvy publishes ounces for some items only).
   - null = "published number is missing or doesn't add up, use the ingredient estimate instead".
   - ctx = short names that only work after a "savvy:" or "panda:" label in the food box (so "fries" alone still means ordinary fries). */
"use strict";

(() => {
  const SAV = "Savvy Sliders", PAN = "Panda Express";
  const SRC = {
    [SAV]: "Savvy Sliders' own nutrition sheets (savvysliders.com: the main nutrition PDF plus their sides, salads, wings/fingers, sauces and desserts PDFs). Calories, fat, carbs, fiber, sugar, protein and sodium are Savvy's published numbers; a few rows in their sheets don't add up and are marked in the notes. Vitamins and minerals are not published, so they are estimated from the ingredients. Serving weights are estimates.",
    [PAN]: "Panda Express published figures for one serving, as remembered (Panda changes its menu; verify on their site). Vitamins and minerals are not published, so they are estimated from the ingredients. Serving weights are estimates."
  };
  /* m = [kcal, fat g, carbs g, fiber g, sugar g, protein g, sodium mg] for ONE serving */
  const per100 = (m, g) => { const o = {}; ["k", "f", "c", "fi", "su", "p", "na"].forEach((key, j) => { if (m[j] != null) o[key] = Math.round(m[j] / g * 1000) / 10; }); return o; };
  const add = (folder, names, m, parts, o = {}) => {
    const g = Math.round(parts.reduce((a, x) => a + x[1], 0));
    REGULAR_FOODS.push({names, i:g, folder, ctx:o.ctx || "", est:true, parts, p:per100(m, g), src:(o.note ? o.note + " " : "") + SRC[folder]});
  };
  const S = (names, m, parts, o) => add(SAV, names, m, parts, o);

  /* ---- sliders ---- */
  const bun = ["bread", 31];
  S("original savvy slider|original savvy|savvy original", [420, 26, 20, 1, 6, 24, 635], [bun, ["beef", 80], ["cheese", 14], ["mayonnaise", 10], ["ketchup", 8], ["pickles", 6], ["onion", 5], ["salad", 4]], {ctx:"original"});
  S("classic angus beef slider|classic angus slider|classic angus|angus slider|savvy classic angus beef", [451, 28, 21, 1, 6, 24, 599], [bun, ["beef", 79], ["cheese", 14], ["ketchup", 8], ["mayonnaise", 8], ["tomato", 3], ["pickles", 2]], {ctx:"classic|angus", note:"From Savvy's classic angus sheet, which lists each ingredient."});
  S("famous fried chicken slider|fried chicken slider|famous fried chicken", [394, 22, 16, 1, 3, 24, 349], [bun, ["fried chicken", 70], ["pickles", 6], ["mayonnaise", 8], ["salad", 4]], {ctx:"fried chicken|chicken"});
  S("boomin chicken slider|boomin' chicken slider|boomin chicken|boomin' chicken|boom chicken slider", [454, 25, 17, 1, 3, 31, 372], [bun, ["fried chicken", 80], ["cheese", 14], ["mayonnaise", 15], ["salsa", 10], ["salad", 4]], {ctx:"boomin|boomin'"});
  S("spicy falafel slider|falafel slider|spicy falafel|falafel", [370, 27, 23, 3, 3, 7, 440], [bun, ["beans", 55], ["olive oil", 10], ["hummus", 15], ["tomato", 15], ["salad", 8], ["onion", 5]], {ctx:"falafel"});
  S("english cod slider|cod slider|english cod", [480, 33, 25, 3, 3, 19, 940], [bun, ["cod", 80], ["bread", 15], ["olive oil", 10], ["mayonnaise", 18], ["pickles", 6], ["salad", 5]], {ctx:"cod"});
  S("steakhouse rib-eye slider|steakhouse ribeye slider|steakhouse slider|rib-eye slider|ribeye slider|steakhouse rib-eye|steakhouse ribeye", [330, 14, 27, 1, 11, 18, 1076], [bun, ["beef", 70], ["onion", 20], ["bbq sauce", 15], ["cheese", 14]], {ctx:"ribeye|rib-eye|steakhouse"});
  S("the hangover slider|hangover slider|the hangover|hangover", [752, 48, 18, 3, 5, 31, 1120], [bun, ["beef", 80], ["bacon", 20], ["egg", 50], ["cheese", 14], ["mayonnaise", 12], ["butter", 5], ["salad", 4]], {ctx:"hangover"});
  S("big signature slider|big signature chicken slider|big signature", [820, 62, 18, 3, 4, 44, 720], [bun, ["fried chicken", 100], ["cheese", 28], ["bacon", 20], ["mayonnaise", 30], ["salad", 6]], {ctx:"big signature|signature"});

  /* ---- chicken fingers: plain, or tossed in a sauce (the sauce is about 1/3 of a sauce serving) ---- */
  const FINGER = [265, 18, 14, 0, 0, 21, 125], FINGER_PARTS = [["fried chicken", 85]];
  S("chicken finger|savvy chicken finger|plain chicken finger|famous chicken finger", FINGER, FINGER_PARTS, {ctx:"chicken finger|chicken fingers|finger|fingers|plain finger", note:"Savvy's slider sheet lists one finger at 265 kcal; their older wings-and-fingers sheet shows 480 kcal for 3 (160 each). I used the newer one."});
  const SAUCE = {   // [kcal, fat, carbs, fiber, sugar, protein, sodium] per serving, [grams]
    buffalo:[[40, 4, 3, 0, 0, 0, 880], 57], bbq:[[140, 1, 32, 0, 29, 0, 850], 85], "honey bbq":[[160, 0, 39, 0, 34, 0, 687], 85],
    teriyaki:[[80, 0, 20, 0, 18, 0, 378], 57], "hot bbq":[[70, 0, 16, 0, 7, 0, 440], 57]};
  for (const [kind, [sm, sg]] of Object.entries(SAUCE)){
    const w = .35, m = FINGER.map((v, j) => Math.round((v + sm[j] * w) * 10) / 10);
    S(`${kind} chicken finger|${kind} finger|${kind} chicken tender`, m, [...FINGER_PARTS, [kind === "buffalo" || kind === "hot bbq" ? "ketchup" : kind === "teriyaki" ? "soy sauce" : "bbq sauce", Math.round(sg * w)]], {ctx:`${kind} finger|${kind} fingers|${kind} chicken finger|${kind} chicken fingers`, note:`One finger tossed in ${kind} sauce (about a third of a sauce serving added to the plain finger).`});
  }
  S("5 piece savvy wings|savvy wings|5 pc savvy wings|savvy wing", [500, 29, 23.8, 0, 0, 38, 2645], [["chicken wings", 227]], {ctx:"wings|wing"});
  S("texas toast|savvy texas toast", [140, 4, 23, 1, 4, 4, null], [["bread", 40], ["butter", 5]], {ctx:"toast|texas toast"});

  /* ---- sides ---- */
  S("savvy fries|house blend fries|house fries|house blend|plain fries|savvy sliders fries", [480, 11, 63, null, 3, null, 930], [["fries", 255]], {ctx:"fries|fry|regular fries|house|plain", note:"Savvy lists plain, house blend and cajun fries with the same numbers."});
  S("cajun fries|savvy cajun fries", [480, 11, 63, null, 3, null, 930], [["fries", 255]], {ctx:"cajun|cajun fries"});
  S("small savvy fries|small fries|savvy small fries", [316, 7, 42, 2, null, null, 613], [["fries", 150]], {ctx:"small fries|small"});
  S("bbq fries|savvy bbq fries", [572, 11, 84, null, 3, null, 1491], [["fries", 255], ["bbq sauce", 45]], {ctx:"bbq fries|bbq"});
  S("chili cheese fries|savvy chili cheese fries", [985, 51, 68, 3, 4, 25, 1836], [["fries", 255], ["cheese", 55], ["beef", 70], ["beans", 30], ["onion", 15]], {ctx:"chili cheese|chili fries|chili cheese fries"});
  S("sweet potato fries|savvy sweet potato fries", [305, 14, 41, 4, 14, 2, 410], [["sweet potato", 130], ["olive oil", 12], ["sugar", 3]], {ctx:"sweet potato|sweet potato fries"});
  S("onion rings|savvy onion rings", [720, 33, 102, null, 6, 9, 1710], [["onion", 100], ["bread", 100], ["olive oil", 55]], {ctx:"onion rings|rings", note:"Used Savvy's older sides sheet; the newer one shows 390 kcal with numbers that don't add up."});
  S("cheesy curds|cheese curds|savvy cheesy curds", [640, 18, 24, 1, 1, 16, 1180], [["cheese", 100], ["bread", 40], ["olive oil", 20]], {ctx:"curds|cheesy curds", note:"Savvy's calories for curds don't match their fat/carb/protein numbers; I kept their published values."});

  /* ---- salads (the salad PDF: ounces given, so weights are real) ---- */
  S("tossed salad|savvy tossed salad", [299, 22, 13, null, null, 23, 795], [["salad", 330], ["tomato", 60], ["cucumber", 60], ["onion", 20], ["mozzarella", 50], ["ham", 50], ["olive oil", 30]], {ctx:"tossed"});
  S("antipasto salad|savvy antipasto salad|antipasto", [401, 28, 20, null, null, 28, 1505], [["salad", 300], ["ham", 70], ["sausage", 70], ["mozzarella", 70], ["pickles", 30], ["tomato", 60], ["olive oil", 40], ["onion", 20], ["bell pepper", 49]], {ctx:"antipasto"});
  S("greek salad|savvy greek salad", [441, 30, 18, 1, 5, 23, 1787], [["salad", 300], ["feta", 100], ["cucumber", 80], ["tomato", 80], ["onion", 30], ["olive oil", 50], ["bell pepper", 69]], {ctx:"greek"});
  S("grilled chicken salad|savvy grilled chicken salad", [531, 33, 29, 1, 16, 43, 1862], [["salad", 330], ["chicken", 160], ["cheese", 50], ["bacon", 20], ["tomato", 70], ["ranch", 60], ["bread", 40], ["corn", 64]], {ctx:"grilled chicken salad|chicken salad|grilled chicken"});

  /* ---- sauces (extras): ounces from Savvy's sauce sheet where listed ---- */
  const SS = (names, m, parts, o) => S(names, m, parts, {...o, ctx:(o && o.ctx) || names.split("|")[0]});
  SS("savvy sauce", [160, 17, 3, 0, 2, 0, 270], [["mayonnaise", 22], ["ketchup", 6]]);
  SS("boom sauce", [150, 16, 2, 0, 2, 0, 250], [["mayonnaise", 22], ["salsa", 6]]);
  SS("ranch sauce|savvy ranch", [130, 13, 1, 0, 1, 0, 200], [["ranch", 28]], {ctx:"ranch"});
  SS("honey mustard|savvy honey mustard", [70, 1.5, 12, 0, 10, 0, 140], [["mustard", 15], ["honey", 18]]);
  SS("savvy buffalo sauce|buffalo sauce", [40, 4, 3, 0, 0, 0, 880], [["butter", 8], ["ketchup", 40]], {ctx:"buffalo sauce"});
  SS("savvy bbq sauce|bbq sauce cup", [140, 1, 32, 0, 29, 0, 850], [["bbq sauce", 85]], {ctx:"bbq sauce"});
  SS("savvy honey bbq sauce|honey bbq sauce", [160, 0, 39, 0, 34, 0, 687], [["bbq sauce", 70], ["honey", 15]], {ctx:"honey bbq sauce"});
  SS("sweet teriyaki sauce|sweet teriyaki", [174, 0, 32, 0, 30, 2.3, 1076], [["soy sauce", 30], ["sugar", 30], ["water", 25]]);
  SS("savvy teriyaki sauce|teriyaki sauce cup", [80, 0, 20, 0, 18, 0, 378], [["soy sauce", 20], ["sugar", 20], ["water", 17]], {ctx:"teriyaki sauce"});
  SS("hot bbq sauce|savvy hot bbq", [70, 0, 16, 0, 7, 0, 440], [["bbq sauce", 50], ["salsa", 7]], {ctx:"hot bbq"});
  SS("cocktail sauce|savvy cocktail sauce", [35, 0, 7, 0, 6, 1, 530], [["ketchup", 43]]);
  SS("tartar sauce|savvy tartar sauce", [220, 23, 4, 0, 4, 0, 240], [["mayonnaise", 35], ["pickles", 8]]);
  SS("mayo ranch|savvy mayo ranch", [430, 43, 0, 0, 0, 0, 150], [["mayonnaise", 40], ["ranch", 17]], {note:"Fat from calories-from-fat (Savvy's sheet lists 22 g, which doesn't match 430 kcal)."});

  /* ---- drinks ---- */
  S("savvy sweet tea|sweet tea", [140, 0, 36, 0, 36, 0, 15], [["tea", 520], ["sugar", 36]], {ctx:"sweet tea|tea"});
  S("savvy lemonade|lemonade slider", [180, 0, 46, 0, 45, 0, 15], [["lemonade", 590]], {ctx:"lemonade"});
  for (const fl of ["blue raspberry", "cherry", "pina colada|piña colada"]){
    const n = fl.split("|")[0];
    S(fl.split("|").map(x => `${x} slushie|${x} slushy`).join("|"), [251, 0, 71, 0, 71, 0, 63], [["lemonade", 200], ["sugar", 40], ["water", 160]], {ctx:`${n} slushie|${n} slushy|${n}`});
    S(fl.split("|").map(x => `${x} hurricane`).join("|"), [459, 16, 41, 0, 46, null, 170], [["ice cream", 120], ["lemonade", 120], ["whipped cream", 20], ["water", 90]], {ctx:`${n} hurricane`});
  }

  /* ---- shakes ---- */
  const SH = (n, m, parts, alt = "") => S(`${n} shake|savvy ${n} shake${alt}`, m, parts, {ctx:`${n} shake|${n}`});
  SH("vanilla", [698, 41, 72, 0, 68, 16, 500], [["milkshake", 400]]);
  SH("strawberry", [704, 42, 75, 1.3, 69, 17, 501], [["milkshake", 360], ["strawberries", 40]]);
  SH("chocolate", [704, 42, 75, 1.3, 69, 17, 501], [["milkshake", 360], ["chocolate", 15]]);
  SH("banana", [704, 42, 75, 1.3, 69, 17, 501], [["milkshake", 350], ["banana", 50]]);
  SH("reese's pieces|reeses pieces", [745, 43, 72, .3, 68, 16, 500], [["milkshake", 360], ["peanut butter", 15], ["candy", 25]], "|reeses shake|reese's shake");
  SH("cookies n' cream|cookies and cream|cookies n cream", [793, 45, 72, null, 68, 16, 500], [["milkshake", 360], ["cookie", 40]], "|oreo shake");
  SH("m&m blast|m&m|mm blast", [793, 44, 72, null, 68, 16, 500], [["milkshake", 360], ["candy", 40]]);
  SH("cosmic brownie", [868, 48, 72, 1, 68, 16, 500], [["milkshake", 340], ["brownie", 60]]);
  SH("strawberry shortcake", [722, 43, 75, 1.3, 69, 17, 501], [["milkshake", 340], ["cake", 40], ["strawberries", 30]]);
  SH("banana pudding", [799, 46, 75, null, 70, 17, 501], [["milkshake", 330], ["banana", 40], ["pudding", 40], ["cookie", 10]]);

  /* ---- desserts ---- */
  S("banana pudding dessert|savvy banana pudding", [288, 8, 48, 0, null, 4.2, 440], [["pudding", 160], ["banana", 40], ["cookie", 27]], {ctx:"banana pudding"});
  S("plain cheesecake|savvy cheesecake|savvy plain cheesecake", [620, 44, 48, 1, 37, 9, 590], [["cheesecake", 184]], {ctx:"cheesecake|plain cheesecake"});
  S("oreo cheesecake|savvy oreo cheesecake", [520, 34, 50, 2, 34, 6, 160], [["cheesecake", 100], ["cookie", 30]], {ctx:"oreo cheesecake"});
  S("strawberry cheesecake|savvy strawberry cheesecake", [740, 44, 76, 1, 59, 10, 590], [["cheesecake", 184], ["strawberries", 74]], {ctx:"strawberry cheesecake"});
  S("double chocolate cake|dbl chocolate cake|savvy chocolate cake", [780, 41, 102, 6, 75, 10, 440], [["cake", 160], ["chocolate", 36]], {ctx:"chocolate cake|double chocolate cake"});
  S("banana crunch cake|savvy banana crunch cake", [535, 30, 66, 0, 54, 3.5, 376], [["cake", 130], ["banana", 66]], {ctx:"banana crunch cake|banana crunch"});
  S("carrot cake|savvy carrot cake", [960, 60, 97, 3, 73, 10, 770], [["cake", 150], ["carrot", 30], ["walnuts", 20], ["cream cheese", 41]], {ctx:"carrot cake"});

  /* ---- Panda Express (the five foods R eats; orange chicken and fried rice are in js/foods-regular.js) ---- */
  add(PAN, "panda express white rice|panda white rice|panda steamed rice|white steamed rice", [380, 0, 87, 0, 0, 7, 0], [["rice", 250]], {ctx:"white rice|rice|steamed rice"});
  add(PAN, "panda express teriyaki chicken|panda teriyaki chicken|grilled teriyaki chicken|teriyaki chicken", [275, 8, 14, 0, 13, 33, 530], [["chicken", 140], ["soy sauce", 8], ["sugar", 10]], {ctx:"teriyaki chicken|teriyaki|chicken teriyaki"});
  add(PAN, "panda express fortune cookie|panda fortune cookie|fortune cookie", [32, 0, 7, 0, 4, 0, 0], [["cookie", 8]], {ctx:"fortune cookie|fortune"});
})();
