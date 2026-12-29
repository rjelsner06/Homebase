/* Homebase: FOOD DATABASE + FOOD PARSER (used by the Meals page, js/meals.js).
   Plain script (no modules). No page code in here, so it can also be tested on its own.

   What this does
   --------------
   1. FOODS: a built-in list of ~230 common foods. Each one has typical values per 100 g (USDA-style averages):
      calories, protein, carbs, fat, fiber, sugar, sodium, potassium, calcium, iron, magnesium, zinc, vitamin A, C, D, B12.
      It also knows how much one egg / cup / handful / slice weighs, so "a medium banana" or "1/2 cup cheese" becomes grams.
   2. parse(text): turns plain words into rows ("4 eggs with 1/2 cup cheese, a medium banana"). No AI needed.
   3. fromItems(list): the same, but for items an AI (Ollama) has already split into food / amount / unit / size.
      The AI never supplies nutrition numbers; they always come from the list above.
   4. Custom foods: foods R saves ("My foods") are looked up first, and are always counted per serving.
   5. check(row): sanity checks that return plain-language warnings.

   To add a food, add one f("name|other name", [16 numbers per 100 g], {i, c, h, z}) line below.
   i = grams of one item/slice, c = grams per cup, h = grams per handful, z = grams by size {small, medium, large, xl}. */
"use strict";

const FoodLib = (() => {
  const KEYS = ["k", "p", "c", "f", "fi", "su", "na", "K", "ca", "fe", "mg", "zn", "va", "vc", "vd", "b12",
    /* added later (per 100 g): vitamin E, K, B1, B2, B3, B5, B6, B7 (biotin), B9 (folate), choline, phosphorus, copper, manganese, selenium, iodine, chromium, molybdenum, chloride */
    "e", "vk", "b1", "b2", "b3", "b5", "b6", "b7", "b9", "ch", "ph", "cu", "mn", "se", "io", "cr", "mo", "cl"];
  const FOODS = [];
  const f = (names, n, g = {}) => FOODS.push({names:names.split("|"), n:KEYS.map((_, j) => n[j] || 0), i:g.i, c:g.c, h:g.h, z:g.z, ds:g.ds, sc:g.sc});

  /* ---- the basics ---- */
  f("egg|large egg|medium egg|small egg|scrambled egg|fried egg|boiled egg|hard boiled egg|eggs", [143,12.6,.7,9.5,0,.4,142,138,56,1.8,12,1.3,160,0,2,1.1], {i:50, c:243});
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
  f("almonds|almond|roasted almonds", [579,21,22,50,12.5,4.4,1,733,269,3.7,270,3.1,0,0,0,0], {c:143, h:28});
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
  f("rice|white rice|brown rice|cooked rice", [130,2.7,28,.3,.4,0,1,35,10,.2,12,.5,0,0,0,0], {c:158});
  f("pasta|spaghetti|noodles|macaroni", [158,5.8,31,.9,1.8,.6,1,44,7,1.3,18,.5,0,0,0,0], {c:140});
  f("potato|russet potato|russet|baked potato", [93,2.5,21,.1,2.2,1.2,10,535,15,1.1,28,.4,1,9.6,0,0], {i:173, c:150});
  f("sweet potato", [86,1.6,20,.1,3,4.2,55,337,30,.6,25,.3,709,2.4,0,0], {i:130, c:200});
  f("fries|french fries", [312,3.4,41,15,3.8,.3,210,579,18,.8,28,.5,0,9,0,0], {c:100});
  f("chicken|grilled chicken", [165,31,0,3.6,0,0,74,256,15,1,29,1,6,0,.1,.3], {i:120, c:140});
  f("beef|steak|ground beef|hamburger meat", [250,26,0,15,0,0,72,318,18,2.6,21,6,0,0,.1,2.6], {i:100, c:140});
  f("pork|pork chop", [231,27,0,13,0,0,62,362,19,.9,28,2.4,2,0,.5,.7], {i:100});
  f("bacon", [541,37,1.4,42,0,0,1717,565,11,1.4,32,3,11,0,.5,1.1], {i:8});
  f("ham|turkey|deli meat|lunch meat", [104,17,3,2.5,0,1,1100,300,10,.9,20,1.5,0,0,0,.6], {i:28});
  f("sausage", [301,12,2,27,0,1,700,200,20,1,15,1.5,0,0,.5,1], {i:50});
  f("salmon", [206,22,0,12,0,0,61,384,12,.3,29,.6,50,0,11,3.2], {i:150});
  f("tuna", [116,26,0,.8,0,0,247,237,10,1.4,27,.8,16,0,1.7,2.2], {i:120});
  f("shrimp", [99,24,.2,.3,0,0,111,259,70,.5,35,1.6,54,0,0,1.1], {i:85, c:145});
  f("tofu", [76,8,1.9,4.8,.3,.6,7,121,350,5.4,30,.8,0,.1,0,0], {i:85, c:252});
  f("beans|black beans|organic black beans|kidney beans|chickpeas", [132,8.9,24,.5,8.7,.3,1,355,27,2.1,70,1.1,0,0,0,0], {c:172});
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
  f("honey|clover honey", [304,.3,82,0,.2,82,4,52,6,.4,2,.2,0,.5,0,0], {c:339});
  f("sugar", [387,0,100,0,0,100,1,2,1,0,0,0,0,0,0,0], {c:200});
  f("jelly|jam", [250,.4,65,0,.7,48,30,70,10,.4,3,0,0,5,0,0], {c:320});
  f("protein powder|whey|whey protein|protein scoop", [380,75,8,5,1,4,400,400,350,1,60,2,0,0,0,1], {i:31, sc:31, c:120});
  f("protein shake|premier protein|fairlife shake|ready to drink shake", [44,8.8,1.5,.9,.3,.6,60,160,100,.3,10,.4,20,0,.5,.3], {i:340, c:245});
  f("protein bar", [380,30,40,12,6,8,200,300,150,3,50,2,0,0,0,1], {i:60});
  f("pizza|cheese pizza|pepperoni pizza|slice of pizza", [266,11,33,10,2.3,3.6,598,172,201,2.5,24,1.5,40,1,.2,.5], {i:107});
  f("burger|cheeseburger", [295,17,24,14,1.3,5,497,200,120,2.4,20,3,20,1,0,1.2], {i:150});
  f("sandwich", [230,12,28,8,2,4,500,150,100,2,20,1,20,1,0,.5], {i:180});
  f("burrito", [190,8,26,6,3,2,450,250,80,2,30,1.2,30,2,0,.3], {i:250});
  f("soup", [50,3,6,1.5,1,1.5,350,150,20,.6,10,.4,100,2,0,0], {c:245});
  f("chocolate|dark chocolate", [546,5,60,31,7,48,24,559,56,8,146,2,2,0,0,0], {i:40});
  f("cookie|cookies|chocolate chip cookie|chocolate chip cookies", [480,5,65,22,2,36,370,100,30,2,20,.6,0,0,0,0], {i:30});
  f("ice cream", [207,3.5,24,11,.7,21,80,199,128,.1,14,.7,118,.6,.2,.4], {c:132, i:66});
  f("chips|potato chips", [536,7,53,35,4.4,.3,525,1275,24,1.6,70,1.2,0,22,0,0], {i:28});
  f("popcorn", [387,13,78,4.5,15,.9,8,329,7,2.7,144,2.5,0,0,0,0], {c:8});
  f("orange juice", [45,.7,10.4,.2,.2,8.4,1,200,11,.2,11,.1,10,50,0,0], {c:248});
  f("soda|coke|cola", [41,0,10.6,0,0,10.6,4,2,2,0,0,0,0,0,0,0], {c:240, i:355});
  f("beer", [43,.5,3.6,0,0,0,4,27,4,0,6,0,0,0,0,.05], {c:240, i:355});
  f("coffee", [1,.1,0,0,0,0,2,49,2,0,3,0,0,0,0,0], {c:240, i:240});
  f("latte", [45,2.5,4,2,0,4,35,120,90,0,10,.3,25,0,.5,.3], {c:240, i:355});
  f("protein smoothie|smoothie", [70,2,15,.5,1.5,11,10,200,30,.3,12,.2,15,10,0,0], {c:240, i:355});
  /* ---- dairy and eggs ---- */
  f("egg yolk", [322,16,3.6,27,0,.6,48,109,129,2.7,5,2.3,381,0,5.4,1.9], {i:17});
  f("2% milk|reduced fat milk|low fat milk", [50,3.3,4.8,2,0,5,47,150,120,0,11,.4,47,0,1.1,.5], {c:244});
  f("skim milk|nonfat milk|fat free milk", [34,3.4,5,.1,0,5,42,156,122,0,11,.4,58,0,1.2,.5], {c:245});
  f("almond milk", [15,.6,.6,1.2,.2,0,72,67,184,.3,6,.1,50,0,1,0], {c:240});
  f("oat milk", [48,1,6.7,1.5,.8,3.4,40,120,120,.3,7,.2,0,0,1,.4], {c:240});
  f("soy milk", [54,3.3,6,1.8,.6,3.6,51,118,25,.6,15,.3,0,0,0,.1], {c:243});
  f("chocolate milk", [83,3.4,10.4,3.4,.8,9.2,60,200,110,.3,14,.4,40,0,1,.4], {c:250});
  f("cream cheese", [342,6,4.1,34,0,3.2,321,138,98,1.1,9,.5,308,0,.3,.2], {i:14.5, c:232});
  f("parmesan|parmesan cheese", [431,38,4.1,29,0,.9,1529,92,1184,.8,44,2.8,207,0,.5,1.2], {i:5, c:100});
  f("feta|feta cheese", [264,14,4.1,21,0,4,917,62,493,.7,19,2.9,125,0,.4,1.7], {i:28, c:150});
  f("string cheese", [300,22,3,22,0,1,700,80,700,.2,25,2.5,200,0,.5,1.2], {i:28});
  f("sour cream", [193,2.4,4.6,19,0,3.4,31,125,93,.2,9,.3,150,.9,.2,.3], {i:12, c:230});
  f("heavy cream|cream|half and half", [340,2.8,2.8,36,0,2.9,27,75,65,0,7,.2,411,.6,.4,.2], {i:15, c:238});
  f("whipped cream", [257,3.2,12.5,22,0,12,43,100,70,0,8,.3,200,0,.2,.3], {i:8, c:60});
  f("frozen yogurt", [159,4,34,2,0,30,60,200,130,.1,12,.5,20,1,0,.3], {c:174});
  f("milkshake|shake", [112,3.9,17,3.4,.3,16,80,200,120,.1,13,.4,30,0,.3,.4], {c:250, i:350});
  /* ---- fruit ---- */
  f("pear", [57,.4,15,.1,3.1,9.8,1,116,9,.2,7,.1,1,4.3,0,0], {i:178, c:161});
  f("peach|nectarine", [39,.9,10,.3,1.5,8.4,0,190,6,.3,9,.2,16,6.6,0,0], {i:150, c:154});
  f("plum", [46,.7,11,.3,1.4,9.9,0,157,6,.2,7,.1,17,9.5,0,0], {i:66, c:165});
  f("cherries|cherry", [63,1,16,.2,2.1,13,0,222,13,.4,11,.1,3,7,0,0], {c:138, h:50, i:8});
  f("watermelon", [30,.6,7.6,.2,.4,6.2,1,112,7,.2,10,.1,28,8.1,0,0], {c:152, h:50});
  f("cantaloupe|melon|honeydew", [34,.8,8.2,.2,.9,7.9,16,267,9,.2,12,.2,169,36.7,0,0], {c:160, h:50});
  f("pineapple", [50,.5,13,.1,1.4,10,1,109,13,.3,12,.1,3,48,0,0], {c:165, h:50});
  f("mango", [60,.8,15,.4,1.6,13.7,1,168,11,.2,10,.1,54,36,0,0], {i:200, c:165, h:50});
  f("kiwi", [61,1.1,15,.5,3,9,3,312,34,.3,17,.1,4,92.7,0,0], {i:69, c:180});
  f("grapefruit", [42,.8,11,.1,1.6,7,0,135,22,.1,9,.1,58,31,0,0], {i:230, c:230});
  f("lemon", [29,1.1,9.3,.3,2.8,2.5,2,138,26,.6,8,.1,1,53,0,0], {i:58, c:212});
  f("lime", [30,.7,10.5,.2,2.8,1.7,2,102,33,.6,6,.1,2,29,0,0], {i:67, c:212});
  f("raspberries|raspberry", [52,1.2,12,.7,6.5,4.4,1,151,25,.7,22,.4,2,26.2,0,0], {c:123, h:50});
  f("blackberries|blackberry", [43,1.4,9.6,.5,5.3,4.9,1,162,29,.6,20,.5,11,21,0,0], {c:144, h:50});
  f("mixed berries|berries|fruit", [50,.9,12,.4,4,7,1,120,15,.4,12,.2,3,22,0,0], {c:140, h:50});
  f("dates|date|medjool dates", [282,2.5,75,.4,8,63,2,696,39,1,54,.4,7,0,0,0], {i:24, c:147});
  f("dried cranberries|craisins", [308,.1,82,1.4,5.3,72,5,40,9,.4,5,.1,2,.2,0,0], {c:123, h:30});
  f("dried apricots|dried fruit", [241,3.4,63,.5,7.3,53,10,1162,55,2.7,32,.4,180,1,0,0], {c:130, h:30, i:8});
  f("applesauce", [42,.2,11,.1,1.2,9,2,75,3,.2,4,.1,1,1.1,0,0], {c:244, i:113});
  f("apple juice", [46,.1,11.3,.1,.2,9.6,4,101,8,.4,5,0,0,.9,0,0], {c:248});
  f("lemonade", [40,0,10,0,0,9.5,2,25,1,0,1,0,0,2,0,0], {c:248, i:355});
  /* ---- vegetables and sauces ---- */
  f("cucumber", [15,.7,3.6,.1,.5,1.7,2,147,16,.3,13,.2,5,2.8,0,0], {i:200, c:104});
  f("bell pepper|bell peppers|pepper|peppers", [31,1,6,.3,2.1,4.2,4,211,7,.4,12,.3,157,128,0,0], {i:119, c:149});
  f("onion|onions", [40,1.1,9.3,.1,1.7,4.2,4,146,23,.2,10,.2,0,7.4,0,0], {i:110, c:160});
  f("garlic", [149,6.4,33,.5,2.1,1,17,401,181,1.7,25,1.2,0,31,0,0], {i:3});
  f("mushrooms|mushroom", [22,3.1,3.3,.3,1,2,5,318,3,.5,9,.5,0,2.1,.2,0], {c:70, i:18});
  f("zucchini|squash", [17,1.2,3.1,.3,1,2.5,8,261,16,.4,18,.3,10,17,0,0], {i:196, c:124});
  f("cauliflower", [25,1.9,5,.3,2,1.9,30,299,22,.4,15,.3,0,48,0,0], {c:107});
  f("green beans|green beans and peas|green beans and sweet peas|sweet peas", [31,1.8,7,.2,2.7,3.3,6,211,37,1,25,.2,35,12.2,0,0], {c:110});
  f("peas|green peas", [81,5.4,14.5,.4,5.7,5.7,5,244,25,1.5,33,1.2,38,40,0,0], {c:145});
  f("asparagus", [20,2.2,3.9,.1,2.1,1.9,2,202,24,2.1,14,.5,38,5.6,0,0], {c:134, i:20});
  f("kale", [35,2.9,4.4,1.5,4.1,0,53,348,150,1.5,47,.4,500,93,0,0], {c:21, h:20});
  f("cabbage", [25,1.3,5.8,.1,2.5,3.2,18,170,40,.5,12,.2,5,36.6,0,0], {c:89});
  f("celery", [14,.7,3,.2,1.6,1.3,80,260,40,.2,11,.1,22,3.1,0,0], {i:40, c:101});
  f("brussels sprouts", [43,3.4,9,.3,3.8,2.2,25,389,42,1.4,23,.4,38,85,0,0], {c:88, i:19});
  f("salsa", [36,1.5,7,.2,1.8,4,430,300,20,.6,12,.3,40,5,0,0], {i:16, c:259});
  f("ketchup", [101,1,27,.1,.3,22,907,382,15,.4,12,.2,18,4,0,0], {i:17, c:240});
  f("mayonnaise|mayo", [680,1,.6,75,0,.6,635,20,8,.2,1,.1,50,0,0,0], {i:14, c:220});
  f("mustard", [66,4,6,4,3,2,1135,152,63,1.6,48,.6,3,.1,0,0], {i:5, c:250});
  f("ranch|ranch dressing|salad dressing|dressing", [430,1,6,45,0,3,800,50,20,0,3,0,30,0,0,0], {i:15, c:240});
  f("soy sauce", [53,8,5,.6,.8,.4,5493,435,33,1.4,74,.9,0,0,0,0], {i:16, c:255});
  f("bbq sauce|barbecue sauce", [172,.8,40,.6,.4,33,1027,194,34,.9,13,.1,5,0,0,0], {i:17, c:280});
  f("pasta sauce|marinara|tomato sauce|spaghetti sauce", [50,1.5,8,1.5,1.8,5,420,300,30,.8,15,.2,20,6,0,0], {c:250, i:125});
  f("guacamole", [157,2,8.6,14,6.3,.7,200,500,12,.6,25,.5,5,8,0,0], {i:30, c:240});
  f("pickles|pickle", [11,.3,2.3,.2,1,1.1,809,23,9,.3,6,.1,5,1,0,0], {i:35});
  f("maple syrup|syrup", [260,0,67,.1,0,60,12,212,102,.1,14,4.2,0,0,0,0], {i:20, c:315});
  f("nutella|chocolate spread", [539,6.3,57.5,30.9,3.4,56,41,407,117,3.2,70,1.5,0,0,0,.3], {i:19, c:300});
  f("coconut oil", [862,0,0,100,0,0,0,0,0,0,0,0,0,0,0,0], {i:13.6, c:218});
  f("salt", [0,0,0,0,0,0,38758,8,24,.3,1,.1,0,0,0,0], {i:6, c:288});
  /* ---- grains, bread, prepared dishes ---- */
  f("quinoa", [120,4.4,21,1.9,2.8,.9,7,172,17,1.5,64,1.1,0,0,0,0], {c:185});
  f("couscous", [112,3.8,23,.2,1.4,.1,5,58,8,.4,8,.3,0,0,0,0], {c:157});
  f("tortilla chips|nachos", [489,7.5,63,23,5,1,400,200,100,2,70,1.5,0,0,0,0], {i:28, c:25});
  f("crackers|cracker", [430,9,70,12,3,7,900,150,40,4,30,.8,0,0,0,0], {i:16});
  f("pretzels|pretzel", [380,10,80,3,3,3,1715,130,30,5,25,.9,0,0,0,0], {i:28});
  f("english muffin", [227,8.7,44,1.8,2.7,5,420,170,160,2.5,20,.8,0,0,0,0], {i:57});
  f("croissant", [406,8,46,21,2.6,11,400,118,37,2.2,21,.8,100,0,0,.2], {i:57});
  f("muffin", [377,6,53,16,1.5,29,350,100,80,1.5,15,.5,30,0,.2,.2], {i:113});
  f("donut|doughnut", [452,5,51,25,1.5,23,350,100,30,2,15,.4,0,0,0,0], {i:60});
  f("waffle|waffles", [291,8,33,14,1.8,5,600,120,120,2,15,.6,60,0,.3,.2], {i:75});
  f("french toast", [229,8,24,11,.9,9,420,130,100,1.8,13,.7,100,0,.8,.4], {i:65});
  f("granola bar|cereal bar", [420,7,68,15,4,28,200,200,40,2,40,1,0,0,0,0], {i:35});
  f("rice cake|rice cakes", [387,8,82,3,4,.5,29,100,10,1.3,60,1.5,0,0,0,0], {i:9});
  f("naan", [290,9,50,5,2,3,500,130,80,2.5,20,.9,0,0,0,0], {i:90});
  f("pita|pita bread", [275,9,56,1.2,2.2,1,536,120,86,1.6,30,.9,0,0,0,0], {i:60});
  f("mac and cheese|macaroni and cheese", [164,6.4,20,6.7,.9,3,500,130,120,.9,18,.8,50,0,.2,.2], {c:200});
  f("fried rice", [163,4,25,5,1,.6,500,70,15,.9,15,.6,40,1,0,0], {c:198});
  f("ramen|instant noodles", [188,4.5,27,7,1,.8,700,70,10,1,10,.4,0,0,0,0], {c:230});
  f("lasagna", [135,8,13,5.5,1.2,3,380,230,120,1.2,22,1.3,80,2,0,.4], {c:240, i:250});
  f("meatballs|meatball", [197,12,7,13,.6,2,500,260,30,1.6,20,2.3,10,0,.3,1.2], {i:30});
  f("hot dog|hotdog", [290,10,4,26,0,2,1100,150,14,1.2,12,1.5,0,0,.5,1], {i:45});
  f("chicken nuggets|nuggets", [296,15,18,18,1,0,550,200,20,1,20,1,10,0,.2,.2], {i:18});
  f("fried chicken", [246,19,9,15,.3,0,500,230,15,1.1,20,1.5,20,0,.2,.3], {i:100});
  f("taco|tacos", [226,9,20,12,3,1.5,400,250,100,2,30,2,40,2,0,.8], {i:100});
  f("quesadilla", [270,12,28,13,1.5,1,600,150,250,1.6,30,1.3,70,0,.2,.4], {i:150});
  f("sushi", [145,4,28,1,.8,5,430,100,10,.5,10,.5,5,0,.1,.3], {i:30});
  f("mashed potatoes", [88,2,17,1.2,1.5,1.3,330,290,25,.4,18,.4,40,5,0,0], {c:210});
  f("rice and beans", [130,5,24,1.5,4,.5,200,200,20,1.3,35,.8,0,0,0,0], {c:190});
  /* ---- meat, fish, protein ---- */
  f("chicken thigh|chicken thighs", [209,26,0,11,0,0,95,229,11,1.3,23,2.1,12,0,.1,.3], {i:100});
  f("chicken wings|wings|wing", [203,30,0,8.1,0,0,82,200,12,.9,22,1.7,20,0,.1,.3], {i:34});
  f("ground turkey", [203,27,0,10,0,0,77,290,20,1.3,26,2.5,0,0,.2,1.2], {i:100, c:225});
  f("turkey breast|roast turkey", [135,30,0,1,0,0,55,300,10,.7,28,1.6,0,0,.1,.4], {i:100});
  f("steak|sirloin|ribeye", [271,25,0,19,0,0,60,300,10,2,22,5,0,0,.1,2.2], {i:200});
  f("cod|white fish|fish", [82,18,0,.7,0,0,54,413,16,.4,32,.5,12,1,.9,.9], {i:150});
  f("tilapia", [96,20,0,1.7,0,0,52,302,10,.6,27,.4,0,0,3.1,1.6], {i:120});
  f("sardines|sardine", [208,25,0,11,0,0,307,397,382,2.9,39,1.3,32,0,4.8,8.9], {i:92});
  f("tempeh", [193,20,9,11,0,0,9,412,111,2.7,81,1.1,0,0,0,.1], {i:84, c:166});
  f("edamame", [121,12,9,5,5,2.2,6,436,63,2.3,64,1.4,9,6,0,0], {c:155, h:40});
  f("deli turkey|sliced turkey", [104,17,3,2.5,0,1,1100,300,10,.9,20,1.5,0,0,0,.6], {i:28});
  f("egg salad", [190,10,2,16,0,1,300,130,50,1.3,10,1,100,0,1,.8], {c:220});
  f("tuna salad|chicken salad", [190,15,5,12,.3,2,350,200,20,.8,20,.7,30,1,.5,1.2], {c:205});
  /* ---- nuts, seeds, spreads ---- */
  f("pistachios|pistachio", [562,20,28,45,10,8,1,1025,105,3.9,121,2.2,26,5.6,0,0], {c:123, h:28});
  f("pecans|pecan", [691,9,14,72,9.6,4,0,410,70,2.5,121,4.5,56,1.1,0,0], {c:109, h:28});
  f("hazelnuts|hazelnut", [628,15,17,61,9.7,4.3,0,680,114,4.7,163,2.5,1,6.3,0,0], {c:135, h:28});
  f("macadamia|macadamia nuts", [718,8,14,76,8.6,4.6,5,368,85,3.7,130,1.3,0,1.2,0,0], {c:134, h:28});
  f("sunflower seeds", [584,21,20,51,8.6,2.6,9,645,78,5.2,325,5,3,1.4,0,0], {c:140, h:28});
  f("chia seeds|chia|ground chia|ground chia seeds", [486,17,42,31,34,0,16,407,631,7.7,335,4.6,0,1.6,0,0], {i:12, c:163});
  f("flax seeds|flaxseed|flax", [534,18,29,42,27,1.6,30,813,255,5.7,392,4.3,0,.6,0,0], {i:10, c:168});
  f("pumpkin seeds", [559,30,11,49,6,1.4,7,809,46,8.8,592,7.8,1,1.9,0,0], {c:129, h:28});
  f("almond butter", [614,21,19,56,10,4.4,6,748,347,3.5,279,3.3,0,0,0,0], {i:16, c:256});
  f("trail mix", [462,14,44,29,5,25,150,550,60,2.5,100,2,0,1,0,0], {c:146, h:40});
  /* ---- drinks, sweets ---- */
  f("water|sparkling water|seltzer|diet soda|diet coke|coke zero|zero sugar soda", [0,0,0,0,0,0,2,0,2,0,0,0,0,0,0,0], {c:240, i:355});
  f("tea|green tea|black tea|iced tea", [1,0,.2,0,0,0,3,37,0,0,3,0,0,0,0,0], {c:240, i:240});
  f("sports drink|gatorade|powerade", [26,0,6.4,0,0,5.5,41,12,2,0,1,0,0,0,0,0], {c:240, i:355});
  f("energy drink|red bull|monster", [45,0,11,0,0,11,100,10,0,0,0,0,0,0,0,.5], {c:240, i:473});
  f("wine|red wine|white wine", [83,.1,2.7,0,0,.6,5,127,8,.4,12,.1,0,0,0,0], {c:240, i:150});
  f("vodka|whiskey|rum|tequila|gin|liquor|shot", [231,0,0,0,0,0,1,2,0,0,0,0,0,0,0,0], {i:42});
  f("hot chocolate|hot cocoa", [77,3.5,12,2,.6,11,50,200,100,.4,20,.4,30,0,.8,.3], {c:250, i:250});
  f("cappuccino|mocha|iced coffee", [40,2.2,3.3,2,0,3,30,100,80,0,10,.3,20,0,.5,.3], {c:240, i:355});
  f("brownie|brownies", [405,5,52,22,2,34,200,150,30,2,30,1,0,0,0,0], {i:56});
  f("cake|cupcake", [367,4,53,16,1,36,300,100,60,1.2,12,.5,60,0,.2,.2], {i:80});
  f("pie", [237,2,34,11,1.5,15,300,100,15,1.2,10,.3,5,3,0,0], {i:117});
  f("cheesecake", [321,5.5,26,23,.4,18,300,100,60,.5,10,.5,150,0,.2,.3], {i:125});
  f("candy|gummy bears|gummies|skittles|candy bar", [394,2,92,.3,.1,69,60,50,10,.3,5,.1,0,0,0,0], {i:40});
  f("pudding", [110,3,20,2.2,.3,15,150,150,100,.2,12,.4,20,0,.5,.3], {c:250, i:120});
  f("jello|gelatin", [62,1.2,14,0,0,14,75,3,2,0,1,0,0,0,0,0], {c:240, i:120});
  f("popsicle|ice pop", [55,0,14,0,0,13,5,10,2,0,1,0,0,0,0,0], {i:50});

  /* ---- more staples (added with the conversation reader) ---- */
  f("chicken breast cooked|cooked chicken breast|baked chicken breast", [165,31,0,3.6,0,0,74,256,15,1,29,1,6,0,.1,.3], {i:174, c:140});
  f("chicken breast|boneless skinless chicken breast|raw chicken breast|chicken breast raw", [120,22.5,0,2.6,0,0,45,370,5,.4,28,.7,9,0,.1,.2], {i:174, c:140});
  f("white rice|cooked rice|steamed rice", [130,2.7,28,.3,.4,0,1,35,10,.2,12,.5,0,0,0,0], {c:158});
  f("brown rice", [123,2.7,25.6,1,1.6,.2,4,86,10,.6,39,.6,0,0,0,0], {c:195});
  f("jasmine rice", [130,2.7,28.6,.2,.3,0,1,35,10,.2,12,.5,0,0,0,0], {c:158});
  f("ground beef|hamburger meat|ground beef 90%", [217,26,0,12,0,0,72,318,12,2.7,21,5.5,0,0,.1,2.5], {c:225, i:113});
  f("ground beef 80%|80/20 ground beef", [254,17.2,0,20,0,0,66,270,18,1.9,17,4.3,0,0,.2,2.2], {c:225, i:113});
  f("ribeye|sirloin|steak sirloin", [271,25,0,19,0,0,60,330,10,2.4,22,5.5,0,0,.2,2.2], {i:226});
  f("turkey bacon", [382,29,3,28,0,0,1500,350,9,1.1,35,2.8,0,0,.4,.8], {i:8});
  f("turkey sandwich|sub sandwich|deli sandwich", [210,12,24,7,1.5,3,560,180,60,1.6,20,1,20,1,0,.5], {i:250});
  f("peanut butter and jelly|pb&j|pbj", [300,9,40,12,3,18,300,200,40,1.2,40,1,0,0,0,0], {i:130});
  f("chipotle bowl|burrito bowl|chicken bowl", [150,10,15,5,3,1,300,250,40,1.3,25,1.4,40,6,0,.3], {i:500});
  f("chipotle chicken burrito|chicken burrito", [185,11,24,5,2.6,1,410,200,60,1.6,25,1.4,30,3,0,.3], {i:450});
  f("big mac", [257,13,20,14,1.3,4,480,210,120,2.2,20,2.5,20,1,.1,1.1], {i:215});
  f("mcchicken", [250,12,25,11,1,4,520,190,80,1.7,18,1,10,0,.1,.3], {i:143});
  f("french fries|fries large", [312,3.4,41,15,3.8,.3,210,579,15,.8,27,.4,0,6,0,0], {i:117});
  f("pizza slice|cheese pizza|pepperoni pizza", [266,11,33,10,2.3,3.6,598,172,200,2.5,24,1.4,70,1,.3,.6], {i:107, c:107});
  f("pasta cooked|spaghetti|noodles|penne", [158,5.8,31,.9,1.8,.6,1,44,7,1.3,18,.5,0,0,0,0], {c:140});
  f("dry pasta|uncooked pasta", [371,13,75,1.5,3.2,2.7,6,223,21,3.3,53,1.4,0,0,0,0], {c:100});
  f("bread slice|wheat bread|white bread|toast", [265,9,49,3.2,2.7,5,491,115,260,3.6,23,1.1,0,0,0,0], {i:28});
  f("sourdough", [289,12,56,2,2.4,2.6,634,130,40,3.5,20,1,0,0,0,.1], {i:50});
  f("cheerios", [376,12,73,6,9,4,490,330,500,18,100,9,200,0,6,0], {c:28});
  f("frosted flakes|froot loops|lucky charms", [385,4,89,.7,2,36,500,80,10,13,10,.4,200,0,5,5], {c:35});
  f("instant oatmeal packet", [370,11,70,6,10,25,400,300,300,10,100,1,0,0,0,0], {i:40});
  f("overnight oats", [140,6,20,4,3,8,40,200,100,1,30,1,0,0,0,.3], {c:240});
  f("yogurt|plain yogurt|vanilla yogurt", [63,3.5,7,1.6,0,7,46,155,121,.1,12,.6,10,.5,0,.4], {c:245, i:170});
  f("oikos|chobani|greek yogurt nonfat|nonfat greek yogurt|yogurt cup greek", [59,10.2,3.6,.4,0,3.2,36,141,110,.1,11,.5,0,0,0,.5], {c:245, i:170});
  f("cream|coffee creamer|creamer", [195,2.1,2.8,19,0,2.9,40,100,70,0,7,.3,150,.6,.5,.2], {c:240, i:15});
  f("whole milk", [61,3.2,4.8,3.3,0,5.1,43,132,113,0,10,.4,46,0,1,.5], {c:244});
  f("fairlife milk|ultrafiltered milk|fairlife", [50,6.3,3.9,2.1,0,3.9,50,200,170,0,12,.5,50,0,1,.5], {c:244});
  f("gatorade|powerade", [26,0,6.4,0,0,5.8,41,11,0,0,1,0,0,0,0,0], {c:240});
  f("coke|pepsi|sprite|dr pepper|soda can", [42,0,10.6,0,0,10.6,4,2,2,0,1,0,0,0,0,0], {i:355, c:240});
  f("diet coke|coke zero|zero sugar soda|diet soda", [0.4,0,0,0,0,0,12,3,3,0,1,0,0,0,0,0], {i:355, c:240});
  f("monster|red bull|celsius|bang", [45,0,11,0,0,11,40,10,0,0,2,0,0,0,0,0], {i:473});
  f("creatine", [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0], {sc:5, c:60});
  f("pre workout", [10,0,2,0,0,0,50,0,0,0,0,0,0,0,0,0], {sc:10});
  f("peanut butter chocolate bar|quest bar|rxbar|clif bar|kind bar|barebells", [370,33,35,12,10,3,300,200,200,2,60,2,0,0,0,1], {i:60});
  f("beef jerky|jerky", [410,33,11,26,1.8,9,1780,597,17,3.9,60,6,0,0,0,1.3], {i:28});
  f("rice krispies treat|rice crispy treat", [390,2,80,7,0,40,300,50,10,1,5,.2,0,0,0,0], {i:22});
  f("mixed nuts|nuts", [607,20,21,54,7,4,5,600,100,3,200,3,0,1,0,0], {h:30, c:140, i:1.5});
  f("kind granola|nature valley|granola bars", [440,8,68,15,5,25,250,250,50,2.5,60,1.5,0,0,0,0], {i:42});
  f("pop tarts|pop tart", [410,4,70,12,1,32,370,100,30,3,8,.3,0,0,0,0], {i:52});
  f("eggs benedict|breakfast sandwich|egg mcmuffin|egg sandwich", [235,13,22,10,1,2,560,150,150,1.8,15,1.2,90,0,.9,.6], {i:140});
  f("chicken caesar salad|caesar salad", [120,8,6,7,1,1,360,220,80,.9,20,.7,100,8,.2,.2], {c:150, i:300});
  f("tuna can|canned tuna", [116,25.5,0,.8,0,0,247,237,10,1,27,.6,17,0,1.7,2.5], {i:142, c:200});
  f("salmon fillet|baked salmon", [208,20,0,13,0,0,59,363,12,.3,27,.4,12,4,11,3.2], {i:170});
  f("turkey|turkey slices|deli meat", [104,17,4,2,0,3,1050,200,10,.9,18,1.5,0,0,0,.4], {i:28});
  f("cucumber slices|veggies|mixed vegetables|stir fry vegetables", [40,2,8,.3,3,3,30,250,35,.7,18,.4,200,25,0,0], {c:150});
  f("baby carrots", [35,.6,8.2,.1,2.9,4.7,78,237,33,.3,12,.2,835,6,0,0], {c:128, i:10});
  f("butter chicken|chicken curry|tikka masala", [150,12,7,8,1,3,350,250,40,1.2,25,1.2,60,3,0,.3], {c:245, i:300});
  f("pad thai|lo mein|chow mein", [165,7,24,5,1.8,4,520,150,30,1.3,25,.9,30,3,0,.2], {c:200, i:400});
  f("orange chicken|general tso|sweet and sour chicken", [260,14,28,10,.8,14,520,200,20,1,20,1,20,2,0,.2], {c:250, i:300});
  f("chicken tenders|chicken strips", [250,17,15,14,1,0,550,220,20,1,20,.8,10,0,.2,.2], {i:45});
  f("grilled cheese", [330,12,28,19,1.2,4,700,130,330,1.6,20,1.3,170,0,.3,.5], {i:140});
  f("blt|club sandwich", [250,12,22,12,1.5,3,700,200,60,1.7,20,1.2,20,2,.2,.5], {i:250});
  f("cinnamon roll|danish", [380,5,52,17,1.5,25,350,100,50,2,15,.5,20,0,0,.1], {i:100});
  f("smoothie|fruit smoothie", [62,1.2,14,.4,1.1,11,15,150,30,.3,10,.2,20,10,0,.1], {c:245, i:480});

  f("kefir|lifeway kefir|flavored kefir", [62,3.3,10,1.3,0,9,38,145,100,0,10,.4,20,0,.5,.2], {c:245, i:240});
  f("cacao powder|cocoa powder|cacao|cocoa", [228,19,58,14,33,2,21,1500,128,14,499,6.8,0,0,0,0], {c:86, i:5});
  f("turmeric|turmeric powder|ground turmeric", [312,9.7,67,3.3,22.7,3.2,27,2080,168,55,208,4.5,0,0,0,0], {c:96});
  f("mild cheddar|sargento cheddar|cheddar cheese|shredded cheddar", [403,25,1.3,33,0,.5,621,98,721,.7,28,3.1,330,0,.6,.8], {i:28, c:113});
  /* ---- sizes: grams for foods where "small/medium/large" is well known; others scale i ---- */
  const SZ = {
    egg:{small:38, medium:44, large:50, xl:56}, banana:{small:101, medium:118, large:136, xl:152}, orange:{small:96, medium:131, large:184, xl:210},
    apple:{small:149, medium:182, large:223, xl:260}, potato:{small:170, medium:213, large:369, xl:450}, "sweet potato":{small:60, medium:130, large:180, xl:230},
    avocado:{small:100, medium:150, large:200, xl:250}, pear:{small:148, medium:178, large:230, xl:260}, peach:{small:130, medium:150, large:175, xl:200},
    tomato:{small:91, medium:123, large:182, xl:210}, carrot:{small:50, medium:61, large:72, xl:85}, "bell pepper":{small:74, medium:119, large:164, xl:190}, onion:{small:70, medium:110, large:150, xl:190},
  };
  for (const fd of FOODS){ const z = SZ[fd.names[0]]; if (z){ fd.z = z; fd.ds = fd.names[0] === "egg" ? "large" : "medium"; } }
  const SIZE = {tiny:.6, small:.8, medium:1, large:1.3, big:1.3, huge:1.6, "extra large":1.5, xl:1.5};
  const SIZEKEY = {tiny:"small", small:"small", medium:"medium", large:"large", big:"large", huge:"xl", "extra large":"xl", xl:"xl"};
  const SIZENAME = {small:"small", medium:"medium", large:"large", xl:"extra large"};

  const WORD = {a:1, an:1, one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10, eleven:11, twelve:12, half:.5, couple:2, few:3, several:3, dozen:12, "½":.5, "¼":.25, "¾":.75};
  /* unit words people type -> the unit we count in. Order matters (first match wins). */
  const UNITRX = [
    ["cup", /^(cups?|glass(es)?|mugs?)\b/], ["tbsp", /^(tbsps?|tablespoons?|tbs|tbl)\b/], ["tsp", /^(tsps?|teaspoons?)\b/], ["oz", /^(oz|ounces?)\b/],
    ["g", /^(g|grams?|gm)\b/], ["lb", /^(lbs?|pounds?)\b/], ["ml", /^(ml|milliliters?)\b/], ["slice", /^(slices?|strips?|pieces? of)\b/],
    ["handful", /^(handfuls?|scoops? of nuts)\b/], ["scoop", /^(scoops?)\b/], ["serving", /^(servings?|bowls?|plates?|portions?)\b/],
    ["each", /^(pieces?|items?|whole|cans?|bottles?|scoops?|bars?|patty|patties|fillets?|sticks?|links?|pcs?|pieces?|cloves?|stalks?|spears?|wedges?|shots?|packets?|bags?)\b/],
  ];
  const UNITS = ["each", "cup", "tbsp", "tsp", "oz", "g", "lb", "ml", "slice", "handful", "scoop", "serving"];
  const FILLER = /^(i had|i ate|i've had|i have had|had|ate|eating|for (breakfast|lunch|dinner|a snack|snack)|my (breakfast|lunch|dinner) was|then|also|some|about|around|roughly|approximately|like|maybe|just)\s+/;
  const DESCR = /\b(chopped|diced|sliced|shredded|grated|cooked|raw|fresh|frozen|dried|organic|whole|plain|unsalted|salted|lean|boneless|skinless|grilled|baked|roasted|steamed|sauteed|toasted|ripe|large|small|medium|extra|big|little|piece of|pieces of|bit of)\b/g;

  const r1 = n => Math.round(n * 10) / 10;
  const esc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const blank = () => Object.fromEntries(KEYS.map(k => [k, 0]));

  /* ---- extra vitamins + minerals (typical USDA-style values per 100 g; foods not listed here count 0 for these, fix them in All foods) ---- */
  const X0 = 16, xs = (key, arr) => { for (const fd of FOODS) if (fd.names[0] === key) arr.forEach((v, j) => { fd.n[X0 + j] = v; }); };
  const XV = {   // e, vk, b1, b2, b3, b5, b6, b7, b9, ch, ph, cu, mn, se, io, cr, mo
    "egg":[1,.3,.04,.46,.08,1.4,.17,20,47,294,198,.07,.03,31,25,0,0], "egg white":[0,0,0,.43,.1,.2,.01,7,4,1,15,.02,.01,20,2,0,0], "egg yolk":[2.7,.7,.2,.5,0,2.9,.35,50,146,682,390,.08,.06,56,60,0,0],
    "cheese":[.3,2.8,.03,.43,.06,.4,.07,2,27,16,512,.03,.01,28,30,0,0], "mozzarella":[.2,2.3,.03,.28,.1,.1,.04,2,7,15,354,.01,.02,17,30,0,0], "cottage cheese":[0,.1,.03,.16,.1,.3,.05,3,12,18,134,.03,0,9,35,0,0],
    "banana":[.1,.5,.03,.07,.67,.33,.37,.4,20,9.8,22,.08,.27,1,0,0,0], "orange":[.2,0,.09,.04,.28,.25,.06,0,30,8,14,.05,.03,.5,0,0,0], "apple":[.2,2.2,.02,.03,.09,.06,.04,0,3,3.4,11,.03,.04,0,0,0,0],
    "blueberries":[.6,19.3,.04,.04,.42,.12,.05,0,6,6,12,.06,.34,.1,0,0,0], "strawberries":[.3,2.2,.02,.02,.39,.13,.05,1.5,24,5.7,24,.05,.39,.4,0,0,0], "grapes":[.2,14.6,.07,.07,.19,.05,.09,0,2,5.6,20,.13,.07,.1,0,0,0],
    "raisins":[.1,3.5,.11,.12,.77,.1,.17,0,5,11,101,.32,.3,.6,0,0,0], "almonds":[25.6,0,.2,1.14,3.4,.47,.14,49,44,52,481,1,2.2,4,0,0,0], "walnuts":[.7,2.7,.34,.15,1.1,.57,.54,19,98,41,346,1.6,3.4,4.9,0,0,0],
    "peanuts":[8.3,0,.64,.14,12.1,1.8,.35,17,240,53,376,1.1,1.9,7.2,0,0,0], "cashews":[.9,34,.42,.06,1.1,.86,.42,14,25,61,593,2.2,1.7,19.9,0,0,0], "peanut butter":[9,0,.15,.11,13.1,.9,.44,18,87,53,358,.5,1.7,5.6,0,0,0],
    "bread":[.2,2.7,.4,.3,4.7,.5,.1,5,110,30,140,.2,1.1,25,10,0,0], "bagel":[.2,.5,.4,.3,4.5,.4,.07,3,150,17,106,.15,.6,28,5,0,0], "tortilla":[.6,3,.5,.2,3.5,.4,.1,4,100,12,200,.15,.7,25,5,0,0],
    "pancake":[.5,5,.3,.3,2.5,.5,.1,5,60,35,200,.05,.3,18,15,0,0], "cereal":[.5,1,1.5,1.5,15,1,1.5,0,200,10,100,.2,1,5,0,0,0], "granola":[1.5,5,.3,.2,1.5,.5,.1,0,30,30,250,.4,2.5,15,0,0,0],
    "oatmeal":[.1,.3,.08,.02,.2,.1,.01,0,5,7,77,.1,.6,6,0,0,0], "dry oats":[.4,2,.76,.14,1,1.1,.12,0,56,40,523,.6,4.9,29,0,0,0], "rice":[.04,.1,.02,.01,.4,.4,.09,1,3,9,43,.1,.5,7,0,0,0],
    "pasta":[.1,.1,.1,.03,.7,.1,.05,0,7,8,58,.1,.4,26,0,0,0], "potato":[.04,2.1,.08,.03,1.4,.5,.3,0,10,17,50,.1,.2,.3,0,0,0], "sweet potato":[.26,2.4,.08,.06,.6,.8,.2,0,11,13,54,.15,.26,.6,0,0,0],
    "chicken":[.3,.3,.07,.11,13.7,1,.9,0,4,85,228,.05,.02,27,5,0,0], "beef":[.3,1.5,.06,.2,5,.6,.4,2,7,80,200,.07,.01,25,5,0,0], "pork":[.2,0,.9,.3,5,.8,.5,2,1,78,220,.07,.02,35,10,0,0],
    "bacon":[.3,0,.5,.2,5,.5,.3,5,2,125,300,.1,.02,30,0,0,0], "ham":[.2,0,.6,.2,4,.6,.4,2,2,70,250,.1,.01,35,5,0,0], "sausage":[.5,1,.3,.2,4,.5,.2,2,3,70,200,.1,.1,20,5,0,0],
    "salmon":[1.1,.5,.23,.38,8,1.7,.8,5,25,90,250,.07,.02,37,35,0,0], "tuna":[.4,0,.04,.1,13,.7,.5,3,4,65,250,.04,.02,70,20,0,0], "shrimp":[1.3,0,.03,.03,2.6,.3,.1,2,3,80,200,.3,.04,38,40,0,0],
    "tofu":[0,2.4,.1,.05,.2,.1,.05,0,15,28,100,.2,.6,10,0,0,0], "beans":[.1,5,.2,.06,.5,.2,.07,0,150,30,140,.2,.4,1,0,0,0], "lentils":[.1,1.7,.17,.07,1.1,.6,.18,0,180,38,180,.25,.5,2.8,0,0,0],
    "hummus":[1.5,3,.2,.1,.8,.3,.3,0,70,40,180,.4,.7,3,0,0,0], "avocado":[2.1,21,.07,.13,1.7,1.4,.26,0,81,14,52,.19,.14,.4,0,0,0], "broccoli":[.8,102,.07,.12,.6,.6,.17,0,63,40,66,.05,.2,2.5,0,0,0],
    "spinach":[2,483,.08,.19,.7,.07,.2,0,194,20,49,.13,.9,1,0,0,0], "carrot":[.7,13,.07,.06,1,.27,.14,0,19,8.8,35,.05,.14,.1,0,0,0], "tomato":[.5,8,.04,.02,.6,.09,.08,0,15,7,24,.06,.11,0,0,0,0],
    "salad":[.3,60,.05,.07,.4,.1,.1,0,38,10,30,.03,.25,.4,0,0,0], "corn":[.1,.3,.2,.06,1.7,.7,.06,0,42,20,89,.05,.16,.6,0,0,0], "milk":[.05,.3,.04,.17,.1,.4,.04,2,5,16,84,.01,0,3.7,23,0,0],
    "greek yogurt":[0,.2,.04,.27,.3,.3,.06,3,7,15,135,.01,0,9,40,0,0], "butter":[2.3,7,0,.03,.04,.1,0,0,3,18,24,0,0,1,1,0,0], "olive oil":[14,60,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    "honey":[0,0,0,.04,.12,.07,.02,0,2,2,4,.04,.08,.8,0,0,0], "protein powder":[.2,0,.3,.5,.5,1,.3,10,12,80,500,.1,.6,30,0,0,0],
    "pear":[.12,4.4,.01,.03,.16,.05,.03,0,7,5,12,.08,.08,.1,0,0,0], "peach":[.7,2.6,.02,.03,.8,.15,.03,0,4,6,20,.1,.06,.1,0,0,0], "watermelon":[.05,.1,.03,.02,.18,.2,.05,0,3,4,11,.03,.04,.4,0,0,0],
    "pineapple":[.02,.7,.08,.03,.5,.2,.11,0,18,5,8,.11,.93,.1,0,0,0], "mango":[.9,4.2,.03,.04,.67,.2,.12,0,43,7.6,14,.11,.06,.6,0,0,0], "kiwi":[1.5,40,.03,.03,.34,.2,.06,0,25,7.8,34,.13,.1,.2,0,0,0],
    "raspberries":[.9,7.8,.03,.04,.6,.33,.06,0,21,12,29,.09,.67,.2,0,0,0], "blackberries":[1.2,20,.02,.03,.65,.28,.03,0,25,8.5,22,.17,.65,.6,0,0,0], "lemon":[.15,0,.04,.02,.1,.19,.08,0,11,5,16,.04,.03,.4,0,0,0],
    "kale":[1.5,705,.11,.13,1,.09,.27,0,141,0,55,.3,.9,.9,0,0,0], "cabbage":[.15,76,.06,.04,.3,.2,.12,0,43,11,26,.02,.16,.3,0,0,0], "cucumber":[.03,16,.03,.03,.1,.26,.04,0,7,6,24,.04,.08,.3,0,0,0],
    "bell pepper":[1.6,7.4,.05,.09,1,.3,.3,0,46,5.6,26,.02,.11,.1,0,0,0], "onion":[.02,.4,.05,.03,.1,.12,.12,0,19,6,29,.04,.13,.5,0,0,0], "mushrooms":[0,0,.08,.4,3.6,1.5,.1,16,17,17,86,.32,.05,9,0,0,0],
    "zucchini":[.12,4.3,.05,.09,.45,.2,.16,0,24,9.5,38,.05,.18,.2,0,0,0], "cauliflower":[.08,15.5,.05,.06,.5,.67,.18,0,57,44,44,.04,.16,.6,0,0,0], "green beans":[.4,14.4,.08,.1,.7,.1,.14,0,33,15,38,.07,.2,.6,0,0,0],
    "peas":[.1,24,.27,.13,2,.1,.17,0,65,28,99,.18,.4,1.8,0,0,0], "asparagus":[1.1,42,.14,.14,1,.27,.09,0,52,16,52,.19,.16,2.3,0,0,0], "celery":[.27,29,.02,.06,.32,.25,.07,0,36,6,24,.04,.1,.4,0,0,0],
    "quinoa":[.6,1,.11,.11,.4,.17,.12,0,42,43,152,.19,.63,2.8,0,0,0], "chia seeds":[.5,5,.62,.17,8.8,.2,.1,0,49,50,860,.92,2.7,55,0,0,0], "flax seeds":[.3,4.3,1.6,.16,3.1,.99,.47,0,87,79,642,1.2,2.5,25,0,0,0],
    "pumpkin seeds":[2.2,7.3,.27,.15,4.9,.75,.14,0,58,63,1233,1.4,4.5,9.4,0,0,0], "sunflower seeds":[35,0,1.5,.36,8.3,7,.8,0,227,55,660,1.8,1.9,53,0,0,0], "pistachios":[2.9,13,.87,.16,1.3,.5,1.7,0,51,71,490,1.3,1.2,7,0,0,0],
    "ground turkey":[.3,0,.05,.18,6,.8,.4,2,8,80,200,.08,.02,25,0,0,0], "cod":[.6,.1,.08,.08,2.5,.15,.28,0,7,80,138,.03,.02,30,100,0,0], "tilapia":[.4,.5,.1,.07,4.7,.5,.2,0,24,56,204,.05,.04,42,0,0,0],
    "sardines":[2,2.6,.08,.23,5.2,.64,.17,0,10,140,490,.2,.1,53,35,0,0], "edamame":[.7,26,.2,.15,.9,.4,.1,0,311,56,169,.34,1.0,1.5,0,0,0], "fish":[.5,.2,.08,.08,3,.3,.25,2,10,70,200,.05,.03,35,60,0,0]
  };
  const XALIAS = {"chicken breast cooked":"chicken", "chicken breast":"chicken", "white rice":"rice", "brown rice":"rice", "jasmine rice":"rice", "ground beef":"beef", "ground beef 80%":"beef", "ribeye":"beef", "steak":"beef", "2% milk":"milk", "skim milk":"milk", "whole milk":"milk", "fairlife milk":"milk", "yogurt":"greek yogurt", "oikos":"greek yogurt", "pasta cooked":"pasta", "dry pasta":"pasta", "bread slice":"bread", "sourdough":"bread", "turkey":"ground turkey", "turkey breast":"ground turkey", "salmon fillet":"salmon", "tuna can":"tuna", "chicken thigh":"chicken", "oatmeal":"oatmeal", "pizza":"bread", "white fish":"cod"};
  for (const k in XV) xs(k, XV[k]);
  for (const k in XALIAS) if (XV[XALIAS[k]]) xs(k, XV[XALIAS[k]]);
  /* R's regular foods (js/foods-regular.js): added at the FRONT so they win ties; the older generic foods stay so past logs keep working.
     A nutrient missing from a food is unknown (counted as 0 but listed in fd.unk); recipe foods are summed from their parts. */
  const GENERIC = FOODS.slice();   // plain foods a restaurant recipe can be built from (by name)
  const partOf = nm => { if (typeof REGULAR_PARTS !== "undefined" && REGULAR_PARTS[nm]) return REGULAR_PARTS[nm]; const g = GENERIC.find(fd => fd.names.includes(nm)); if (!g) return null; const o = {}; KEYS.forEach((k, j) => { o[k] = g.n[j]; }); return o; };
  if (typeof REGULAR_FOODS !== "undefined") REGULAR_FOODS.slice().reverse().forEach(r => {
    let p = r.p;
    if (r.parts){ const tot = r.parts.reduce((a, x) => a + x[1], 0), pp = r.parts.map(([nm, g]) => [partOf(nm), g]); const built = {};
      for (const k of KEYS) if (pp.every(([o]) => o && o[k] != null)) built[k] = pp.reduce((a, [o, g]) => a + o[k] * g, 0) / tot;
      p = {...built, ...(r.p || {})}; }
    if (p.cl == null && p.na != null) p = {...p, cl:p.na * 1.5};
    const n = KEYS.map(k => Math.round((p[k] || 0) * 1000) / 1000), unk = KEYS.filter(k => p[k] == null);
    FOODS.unshift({names:r.names.split("|"), n, i:r.i, c:r.c, h:r.h, z:r.z, ds:r.ds, sc:r.sc, reg:true, src:r.src, est:!!r.est, unk, folder:r.folder || "", ctx:r.ctx || ""});
  });
  FOODS.forEach(fd => { if (!fd.reg) fd.n[33] = r1(fd.n[6] * 1.5); fd.n0 = fd.n.slice(); });   // chloride comes with sodium (salt)
  /* R's own corrections to built-in foods: {firstName: [34 numbers per 100 g]} */
  function setOverrides(map){ for (const fd of FOODS){ const o = map && map[fd.names[0]]; fd.n = o ? KEYS.map((_, j) => +o[j] || 0) : fd.n0.slice(); fd.edited = !!o; } }

  /* ---- custom foods ("My foods"): {id, name, unit, per:{k,p,...}} = nutrition for ONE `unit` ---- */
  let custom = [], INDEX = [], CTX = {}, curCtx = "";
  const mkCustom = c => ({key:"c:" + c.id, names:[String(c.name).toLowerCase().trim()], custom:true, unit:c.unit || "serving", per:{...blank(), ...c.per}, cid:c.id});
  function reindex(){
    INDEX = []; CTX = {};
    for (const fd of FOODS) if (fd.folder) for (const n of [...fd.names, ...(fd.ctx ? fd.ctx.split("|") : [])]){
      if (!n) continue; (CTX[fd.folder] = CTX[fd.folder] || []).push({rx:new RegExp("\\b" + esc(n).replace(/\s+/g, "\\s+") + "(s|es)?\\b", "i"), len:n.length, fd}); }
    for (const k in CTX) CTX[k].sort((a, b) => b.len - a.len);
    for (const fd of [...custom.map(mkCustom), ...FOODS]) for (const n of fd.names){
      if (!n) continue; const rx = new RegExp("\\b" + esc(n).replace(/\s+/g, "\\s+") + "(s|es)?\\b", "i");
      INDEX.push({rx, len:n.length + (fd.custom ? .5 : 0), fd});   // custom wins a tie
    }
    INDEX.sort((a, b) => b.len - a.len);
  }
  function setCustom(list){ custom = (list || []).filter(c => c && c.name); reindex(); }
  const byKey = key => key && (String(key).startsWith("c:") ? custom.map(mkCustom).find(x => x.key === key) : FOODS.find(x => x.names[0] === key)) || null;
  const keyOf = fd => fd.key || fd.names[0];
  function findFood(text){
    const t = String(text).toLowerCase();
    if (curCtx) for (const e of CTX[curCtx] || []) if (e.rx.test(t)) return e.fd;   // after "savvy:" or "panda:" the restaurant's own short names win
    for (const e of INDEX) if (e.rx.test(t)) return e.fd;
    const t2 = t.replace(DESCR, " ").replace(/\s+/g, " ").trim();   // "grilled chopped chicken" -> "chicken"
    if (t2 && t2 !== t) for (const e of INDEX) if (e.rx.test(t2)) return e.fd;
    return null;
  }

  /* ---- unit conversion: how many grams is "qty unit" of this food? ---- */
  function oneGrams(fd, unit, size){   // grams for ONE of `unit`; guess=true when the food has no data for it
    const sk = SIZEKEY[size] || (size && SZ[size] ? size : null), sf = SIZE[size] || 1;
    switch (unit){
      case "each": case "slice": {
        if (fd.z){ const k = sk || fd.ds || "medium"; return {g:fd.z[k] || fd.z[fd.ds || "medium"], guess:false}; }
        if (fd.i) return {g:fd.i * sf, guess:false};
        return {g:(fd.c ? fd.c * .6 : 100) * sf, guess:true};
      }
      case "cup": return fd.c ? {g:fd.c, guess:false} : {g:150, guess:true};
      case "tbsp": return fd.c ? {g:fd.c / 16, guess:false} : {g:10, guess:true};
      case "tsp": return fd.c ? {g:fd.c / 48, guess:false} : {g:4, guess:true};
      case "oz": return {g:28.35, guess:false};
      case "g": return {g:1, guess:false};
      case "lb": return {g:453.6, guess:false};
      case "ml": return {g:(fd.c || 240) / 240, guess:!fd.c};
      case "scoop": return {g:fd.sc || 30, guess:!fd.sc};
      case "handful": return fd.h ? {g:fd.h * sf, guess:false} : {g:(fd.c ? Math.min(fd.c * .25, 45) : 30) * sf, guess:true};
      default: { const g = fd.i || fd.c;   // "serving"
        return g ? {g:g * sf, guess:false} : {g:100 * sf, guess:true}; }
    }
  }
  /* -> {nut, grams, guess}. Custom foods: nutrition is per ONE saved unit, so qty just multiplies (a different unit is a guess). */
  function nutFor(fd, qty, unit, size){
    const o = {};
    if (fd.custom){ KEYS.forEach(k => { o[k] = r1((fd.per[k] || 0) * qty); }); return {nut:o, grams:0, guess:unit !== fd.unit && unit !== "serving" && unit !== "each"}; }
    const {g, guess} = oneGrams(fd, unit, size), grams = qty * g;
    KEYS.forEach((k, j) => { o[k] = r1(fd.n[j] * grams / 100); });
    return {nut:o, grams, guess};
  }
  function parseQty(s){   // "1 1/2", "1/2", "1.5", "a", "two", "½"
    s = String(s).trim().toLowerCase(); let m;
    if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/))) return +m[1] + m[2] / m[3];
    if ((m = s.match(/^(\d+)\/(\d+)$/))) return m[1] / m[2];
    if (/^\d*\.?\d+$/.test(s)) return +s;
    return WORD[s] ?? null;
  }
  const unitFrom = rest => { for (const [u, rx] of UNITRX){ const m = rest.match(rx); if (m) return {unit:u, len:m[0].length}; } return null; };

  /* ---- one finished row ---- */
  function makeRow({name, qty, unit, size, fd, shared}){
    qty = qty > 0 ? qty : 1; unit = unit || "each";
    if (!fd){ return {name, qty, unit, size, nut:blank(), unknown:true, warn:[]}; }
    if (unit === "each" && !fd.custom && !fd.i && !fd.z) unit = "serving";
    const r = nutFor(fd, qty, unit, size);
    const row = {name, qty, unit, size, food:keyOf(fd), nut:r.nut, grams:r.grams, warn:[]};
    if (fd.custom) row.custom = true;
    if (r.guess) row.warn.push(`I'm guessing how much one ${unit} of this weighs. Check the amount.`);
    if (shared) row.warn.push(shared);
    row.warn.push(...check(row));
    return row;
  }
  /* ---- sanity checks (plain-language warnings) ---- */
  function check(row){
    const w = [], k = +row.nut.k || 0, g = row.grams || 0;
    if (g > 2500) w.push("That's over 2.5 kg of one food. Is the amount right?");
    if (k > 1800) w.push(`${Math.round(k)} calories is very high for one item. Check the amount and unit.`);
    if (row.unit === "each" && row.qty > 30) w.push("Over 30 items. Check the amount.");
    if (k > 0){ const m = 4 * (row.nut.p || 0) + 4 * (row.nut.c || 0) + 9 * (row.nut.f || 0);
      if (m > k * 1.35 + 20 || m < k * .6 - 20) w.push("Calories and protein/carbs/fat don't add up. One of them may be off."); }
    if ((row.nut.p || 0) > 0 && (row.nut.p * 4) > k * 1.1 + 10) w.push("More protein than the calories allow. Check the numbers.");
    return w;
  }

  /* ---- plain words -> rows (no AI) ---- */
  const GROUPABLE = {handful:1};   // only a handful is shared ("a handful of almonds and blueberries"); "a cup of rice and broccoli" is a cup of EACH
  /* "savvy: 1 cajun fries, 2 classic angus" / "panda: white rice, orange chicken": the label picks the restaurant, so its short names work */
  const CTXLABEL = [[/^\s*(?:at\s+)?savvy(?:\s+sliders)?\s*[:\-\u2013]\s*/i, "Savvy Sliders"], [/^\s*(?:at\s+)?panda(?:\s+express)?\s*[:\-\u2013]\s*/i, "Panda Express"]];
  function parse(text){
    let t = String(text); curCtx = "";
    for (const [rx, folder] of CTXLABEL) if (rx.test(t)){ t = t.replace(rx, ""); curCtx = folder; break; }
    try { return parse0(t); } finally { curCtx = ""; }
  }
  function parse0(text){
    let t = String(text).toLowerCase().replace(/[“”"]/g, "").replace(/\b(\d+)\s*-\s*(\d+)\b/g, "$1").replace(/\b(\d+)\s*(?:to|or)\s*(\d+)\b/g, "$1").replace(/\(([^)]*)\)/g, " ");
    const prot = [];   // keep names like "mac and cheese" in one piece
    for (const e of INDEX) for (const n of e.fd.names) if (/ (and|with|&) /.test(n)){ const k = n.replace(/ /g, "_"); if (t.includes(n)){ t = t.split(n).join(k); prot.push([k, n]); } }
    const parts = t.split(/([,;\n+]|\bwith\b|\bplus\b|\band\b|\bthen\b|&|\bon top of\b|\bon\b|\bover\b)/), segs = [];
    for (let i = 0; i < parts.length; i += 2){ const s = (parts[i] || "").trim().replace(/_/g, " "); if (s) segs.push({s, sep:(parts[i - 1] || "").trim()}); }
    const rows = []; let prev = null, grp = null;
    for (const sg of segs){
      let s = sg.s;
      for (let i = 0; i < 3; i++) s = s.replace(FILLER, "");
      s = s.replace(/^of\s+/, "").replace(/\s+/g, " ").trim(); if (!s) continue;
      let qty = null, size = null, unit = null, m;
      if (!/^(\d|[½¼¾]|an?\s|one\s|two\s|three\s|four\s|five\s|six\s|half\s|couple|few|several|dozen)/.test(s)){   // "rice 1 cup", "chicken breast 6oz", "pizza 3 slices", "eggs x3"
        const tm = s.match(/^(.+?)\s*[:\-]?\s*(?:x\s*)?(\d+\s+\d+\/\d+|\d+\/\d+|\d*\.?\d+)\s*([a-z]+)?\s*$/);
        if (tm && (!tm[3] || unitFrom(tm[3] + " "))) s = tm[2] + " " + (tm[3] || "") + " " + tm[1];
      }
      m = s.match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d*\.?\d+|[½¼¾]|(?:an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half|couple|few|several|dozen)(?![a-z]))\s*(of\s+)?(an?\s+)?/);
      if (m){ qty = parseQty(m[1]); s = s.slice(m[0].length); if (/^(couple|few|several)$/.test(m[1])) s = s.replace(/^(of\s+)/, ""); }
      m = s.match(/^(tiny|small|medium|large|big|huge|extra large|xl)\s+/); if (m){ size = SIZEKEY[m[1]]; s = s.slice(m[0].length); }
      const u = unitFrom(s); if (u){ unit = u.unit; s = s.slice(u.len).trim().replace(/^of\s+/, ""); if (!size){ m = s.match(/^(tiny|small|medium|large|big|huge|extra large|xl)\s+/); if (m){ size = SIZEKEY[m[1]]; s = s.slice(m[0].length); } } }
      const name0 = s.replace(/\s+/g, " ").trim(), fd = findFood(name0);
      let shared = null;
      if (qty == null && !unit && prev && GROUPABLE[prev.unit] && fd && sg.sep === "and" && (prev.unit === "handful" ? fd.h : fd.c)){ qty = prev.qty; unit = prev.unit; size = size || prev.size; if (!grp || grp.src !== prev){ grp = {src:prev, rows:[prev.row]}; } shared = true; }
      else grp = null;
      if (qty == null) qty = 1;
      if (!unit) unit = "each";
      const disp = (size && unit === "each" && !(fd && fd.z && fd.ds === size && false) ? SIZENAME[size] + " " : "") + name0 + (size && unit === "handful" ? ` (${SIZENAME[size]} handful)` : "");
      if (!fd){ if (name0) rows.push(makeRow({name:name0, qty, unit, size})); prev = null; grp = null; continue; }
      const row = makeRow({name:disp.trim(), qty, unit, size, fd});
      rows.push(row);
      if (shared && grp){ grp.rows.push(row); row._grp = grp; }
      else prev = {qty, unit, size, row};
      if (!shared) prev = {qty, unit, size, row};
    }
    /* "a large handful of almonds and blueberries" is ONE handful shared between the two */
    const done = new Set();
    for (const r of rows) if (r._grp && !done.has(r._grp)){
      done.add(r._grp); const g = r._grp, n = g.rows.length;
      for (const x of g.rows){ x.qty = r1(x.qty / n * 100) / 100 === 0 ? x.qty / n : Math.round(x.qty / n * 100) / 100; const fd = byKey(x.food), rr = nutFor(fd, x.qty, x.unit, x.size); x.nut = rr.nut; x.grams = rr.grams;
        x.warn = [`Treated "${x.unit}" as shared between ${g.rows.map(y => y.food).join(" and ")}. Change the amount if you had one each.`, ...check(x)]; }
    }
    for (const r of rows) delete r._grp;
    return rows;
  }

  /* ---- items an AI already split up: [{food, qty, unit, size}] -> rows ---- */
  function fromItems(items){
    const rows = [];
    for (const it of items){
      if (!it || typeof it !== "object") continue;
      const nm = String(it.food || it.name || "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 60); if (!nm) continue;
      let qty = typeof it.qty === "number" ? it.qty : parseQty(String(it.qty ?? it.quantity ?? "1")); if (!(qty > 0)) qty = parseFloat(it.qty) || 1; qty = Math.min(qty, 1000);
      let ul = String(it.unit || "").toLowerCase().trim(), unit = ul ? (unitFrom(ul + " ") || {}).unit : null;
      if (!unit && /^(item|items|piece|pieces|whole|none|unit|units|)$/.test(ul)) unit = "each";
      if (!unit) unit = "each";
      const sz = String(it.size || "").toLowerCase().trim(), size = SIZEKEY[sz] || null;
      const fd = findFood(nm) || findFood(String(it.name || ""));
      rows.push(makeRow({name:(size && unit === "each" ? SIZENAME[size] + " " : "") + nm, qty, unit, size, fd}));
    }
    return rows;
  }

  reindex();
  return {KEYS, FOODS, UNITS, parse, fromItems, nutFor, byKey, findFood, setCustom, setOverrides, check, blank, parseQty, count:() => FOODS.length};
})();
