/* =====================================================================
   RISK & RISE — Stage 3 Investment Simulation (vanilla port of the React sim)
   Ported faithfully from risk_and_rise_sim.jsx: same data, scenarios, and
   Risk knowledge base. UI rewritten as a single-column layout that fits the
   390px in-app phone frame. Exposed as window.RRSim.
   Data style: FRED · St. Louis Fed Research · EIA · BLS (illustrative, not live).
   ===================================================================== */
window.RRSim = (function () {
  "use strict";
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const riyal = (v) => Math.round(v).toLocaleString("en-US") + " ﷼";
  const pct = (p) => `${p >= 0 ? "+" : ""}${p.toFixed(1)}%`;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const MACRO = {
    rate: [1,1,1.25,1.25,1.75,1.75,2.25,2.5,3,3.25,4,4.5,5,5,5.25,5.25,5.5,5.5,6,6,6,6,6,6,6,6,6,6,6,6,6,6,5.5,5.5,5.25,5,5,5,5,5,5,5,4.75,4.75,4.5,4.5,4.5,4.5],
    cpi: [1.2,1.6,2,2.3,2.2,2.3,2.7,3,3.1,3,2.9,3.3,3.4,3,2.7,2.7,2.8,2.7,2.3,2,1.7,1.6,1.7,1.5,1.6,1.8,1.6,1.6,1.6,1.5,1.6,1.6,1.7,1.9,2,1.9,2,2.1,2.3,2.3,2.2,2.3,2.1,2,2,2.1,2.1,2],
    brent: [86,94,118,105,113,118,105,98,90,93,91,81,83,83,79,84,75,75,80,85,94,88,83,77,80,83,85,88,82,82,85,79,74,75,73,74,78,75,72,66,64,69,70,68,67,65,64,63],
    gdp: [8.7,8.7,8.7,8.7,8.7,8.7,8.7,8.7,8.7,8.7,8.7,8.7,-.8,-.8,-.8,-.8,-.8,-.8,-.8,-.8,-.8,-.8,-.8,-.8,1.3,1.3,1.3,1.3,1.3,1.3,1.3,1.3,1.3,1.3,1.3,1.3,4,4,4,4,4,4,4,4,4,4,4,4],
  };
  const LEVELS = {
    stocks:{levels:[11282,11380,11642,11608,11740,11807,11666,11641,11627,11606,11676,11636,11526,11554,11550,11599,11530,11536,11635,11682,11764,11710,11634,11548,11616,11625,11628,11640,11554,11532,11585,11498,11372,11422,11367,11355,11367,11334,11301,11252,11233,11303,11305,11289,11261,11252,11250,11249]},
    realestate:{levels:[3306,3323,3334,3339,3291,3303,3186,3146,3074,3018,2929,2855,2735,2739,2703,2702,2652,2647,2587,2580,2576,2556,2528,2499,2501,2485,2470,2455,2426,2407,2404,2376,2402,2404,2415,2434,2422,2409,2397,2387,2378,2381,2405,2397,2416,2411,2406,2402]},
    gold:{levels:[1806,1824,1838,1853,1849,1858,1868,1879,1880,1880,1871,1881,1882,1876,1870,1876,1882,1885,1871,1869,1866,1870,1880,1880,1890,1902,1903,1910,1916,1920,1930,1936,1955,1968,1983,1991,2001,2011,2025,2032,2036,2046,2051,2055,2067,2077,2085,2089]},
    energy:{levels:[5605,5728,6059,5938,6046,6111,5944,5866,5770,5785,5767,5638,5610,5610,5548,5618,5485,5481,5550,5613,5729,5642,5558,5454,5507,5541,5555,5585,5487,5472,5518,5418,5330,5356,5318,5327,5375,5327,5278,5184,5146,5233,5246,5210,5190,5158,5140,5121]},
    sukuk:{levels:[100.4,100.8,100.1,100.5,98.8,99.1,97.4,96.8,95.1,94.5,91.9,90.3,88.8,89.1,88.5,88.8,88.2,88.6,87.1,87.4,87.7,88.1,88.4,88.7,89.1,89.4,89.8,90.1,90.5,90.8,91.2,91.5,93.8,94.1,95.5,96.9,97.2,97.6,98,98.3,98.7,99.1,100.5,100.9,102.4,102.7,103.1,103.5]},
    funds:{levels:[100,101,103,102,104,105,103,102,101,100,101,100,98,99,99,100,99,99,100,101,103,102,101,100,101,102,102,103,101,101,102,100,99,100,100,101,101,101,101,102,102,103,104,104,105,105,106,106]},
  };
  const ASSETS = [
    { id: "stocks",     name: "الأسهم",           color: "#2fe6a4", icon: "📈", src: "FRED · مؤشر الأسهم", desc: "مؤشر سوق الأسهم" },
    { id: "realestate", name: "العقارات",         color: "#ff9b45", icon: "🏗️", src: "FRED · مؤشر العقار", desc: "قطاع التطوير العقاري" },
    { id: "gold",       name: "الذهب",            color: "#ffd45e", icon: "🪙", src: "FRED · سعر الذهب", desc: "أونصة الذهب بالدولار" },
    { id: "energy",     name: "الطاقة",           color: "#ff6b8a", icon: "⚡", src: "EIA · قطاع الطاقة", desc: "قطاع الطاقة" },
    { id: "sukuk",      name: "الصكوك والسندات", color: "#9fb4d8", icon: "📜", src: "FRED · سندات الخزانة", desc: "أدوات دخل ثابت" },
    { id: "funds",      name: "صناديق الاستثمار", color: "#a97bff", icon: "📊", src: "FRED · سلّة متنوّعة", desc: "صناديق متنوّعة منخفضة التقلّب" },
  ];
  const AMAP = Object.fromEntries(ASSETS.map((a) => [a.id, a]));
  const VOL = { stocks: 14, realestate: 22, gold: 16, energy: 26, sukuk: 7, funds: 6, cash: 1 };

  const MONTHS = Array.from({ length: 48 }, (_, i) => `${2022 + ((i / 12) | 0)}-${String((i % 12) + 1).padStart(2, "0")}`);
  const SCENARIOS = [
    { id: "hike", fire: (o) => o.dRate >= .2, icon: "📈", color: "#5a9dff", src: "FRED", ref: "FEDFUNDS — سعر الفائدة الفيدرالي",
      title: "رفع الفائدة الفيدرالية", line: (o) => `الفائدة ارتفعت إلى ${o.rate.toFixed(2)}٪`,
      tag: "أدوات الدخل الثابت تتراجع، والعقار يتأثّر بغلاء التمويل.",
      brief: ["رفع الاحتياطي الفيدرالي أسعار الفائدة.","هذا يزيد تكلفة الاقتراض، فقد يتأثّر العقار، بينما قد تستفيد البنوك من اتّساع هوامشها.","فكّر في تأثير هذا على محفظتك قبل أن تقرّر."],
      mech: { realestate: "غلاء التمويل يضغط الطلب على العقار", sukuk: "أدوات الدخل الثابت القديمة تصبح أقل جاذبية أمام العوائد الجديدة", stocks: "ارتفاع الفائدة يخفّض قيمة الأرباح المستقبلية، ويوسّع هوامش البنوك داخل المؤشر" } },
    { id: "cut", fire: (o) => o.dRate <= -.2, icon: "📉", color: "#2fe6a4", src: "FRED", ref: "FEDFUNDS — سعر الفائدة الفيدرالي",
      title: "خفض الفائدة الفيدرالية", line: (o) => `الفائدة انخفضت إلى ${o.rate.toFixed(2)}٪`,
      tag: "التمويل أرخص؛ الأسهم والعقار غالبًا ينتعشان.",
      brief: ["خفض الاحتياطي الفيدرالي أسعار الفائدة.","التمويل صار أرخص، فقد ينتعش العقار والأسهم، بينما قد تضيق هوامش البنوك.","راجع توزيع استثماراتك قبل أن تقرّر."],
      mech: { stocks: "المال الأرخص يرفع قيمة الأرباح المستقبلية", realestate: "تحسّن التمويل يرفع الطلب على العقار", sukuk: "الكوبونات القديمة الأعلى تصبح أكثر قيمة" } },
    { id: "oilup", fire: (o) => o.dOil >= 5, icon: "🛢️", color: "#ff6b8a", src: "EIA", ref: "Brent Spot — سعر خام برنت الفوري",
      title: "ارتفاع أسعار النفط", line: (o) => `برنت عند ${o.oil.toFixed(0)}$`,
      tag: "الطاقة تستفيد، والإيراد الحكومي يتّسع.",
      brief: ["ارتفعت أسعار النفط بشكل ملحوظ.","هذا قد يدعم شركات الطاقة، لكنه قد يرفع تكاليف قطاعات أخرى.","راجع توزيع استثماراتك قبل أن تقرّر."],
      mech: { energy: "ارتفاع النفط يرفع إيرادات شركات الطاقة", stocks: "الإيراد الحكومي يتّسع فتنتعش السوق، لكن بعض القطاعات ترتفع تكاليفها مع غلاء الطاقة" } },
    { id: "oildown", fire: (o) => o.dOil <= -5, icon: "🛢️", color: "#ff9b45", src: "EIA", ref: "Brent Spot — سعر خام برنت الفوري",
      title: "انخفاض أسعار النفط", line: (o) => `برنت عند ${o.oil.toFixed(0)}$`,
      tag: "ضغط على الطاقة؛ الذهب يبقى ملاذًا.",
      brief: ["انخفضت أسعار النفط.","هذا يضغط على شركات الطاقة والإيراد الحكومي، بينما يبقى الذهب ملاذًا للبعض.","فكّر كيف يؤثّر ذلك على محفظتك قبل أن تقرّر."],
      mech: { energy: "انخفاض النفط يقلّص إيرادات الطاقة مباشرة", gold: "يتّجه بعض المستثمرين للذهب كملاذ", stocks: "تراجع الإيراد الحكومي يبطئ النشاط ويضغط السوق" } },
    { id: "influp", fire: (o) => o.dCpi >= .15, icon: "🔥", color: "#ff9b45", src: "BLS", ref: "CPI-U — مؤشر أسعار المستهلك",
      title: "ارتفاع معدّل التضخم", line: (o) => `التضخم ${o.cpi.toFixed(1)}٪`,
      tag: "الذهب يتحوّط؛ النقد يفقد قيمته.",
      brief: ["ارتفع معدّل التضخم.","هذا يآكل قيمة النقد وأدوات الدخل الثابت، بينما يُستخدم الذهب أحيانًا للتحوّط.","انتبه لقيمة ما تحتفظ به قبل أن تقرّر."],
      mech: { gold: "الذهب يُشترى كمخزن للقيمة حين ترتفع الأسعار", sukuk: "الكوبون الثابت يفقد قيمته مع التضخم", cash: "النقد يفقد قوّته الشرائية بهدوء", energy: "الطاقة أحيانًا ترتفع مع موجة التضخم" } },
    { id: "infldown", fire: (o) => o.dCpi <= -.15, icon: "❄️", color: "#2fe6a4", src: "BLS", ref: "CPI-U — مؤشر أسعار المستهلك",
      title: "تراجع معدّل التضخم", line: (o) => `التضخم ${o.cpi.toFixed(1)}٪`,
      tag: "بيئة مريحة للأسهم وأدوات الدخل الثابت.",
      brief: ["تراجع معدّل التضخم.","هذا يخفّف الضغط ويقرّب خفض الفائدة، فقد ترتاح الأسهم وأدوات الدخل الثابت.","راجع محفظتك في ضوء هذا قبل أن تقرّر."],
      mech: { sukuk: "تراجع التضخم يحفظ قيمة الكوبون الثابت", stocks: "قرب خفض الفائدة يرفع قيمة الأرباح المستقبلية", gold: "تقلّ الحاجة للذهب كتحوّط تضخّمي" } },
    { id: "recession", fire: (o) => o.gdp < 0 && o.mom < 0, icon: "🌩️", color: "#ff6b8a", src: "St. Louis Fed Research", ref: "Real GDP — النمو الحقيقي",
      title: "انكماش الناتج المحلي", line: (o) => `النمو ${o.gdp.toFixed(1)}٪`,
      tag: "المخاطر مرتفعة؛ الملاذات الآمنة تصمد.",
      brief: ["تشير بيانات الناتج المحلي إلى انكماش اقتصادي.","في مثل هذه الأوقات تهبط الأصول الخطرة معًا، بينما تصمد الملاذات مثل الذهب والنقد.","فكّر في مستوى المخاطرة في محفظتك قبل أن تقرّر."],
      mech: { gold: "الذهب ملاذ آمن في أوقات الخوف", cash: "النقد لا يهبط اسميًا فيصمد", stocks: "الأسهم الأعلى مخاطرة تُباع أولًا", energy: "الطلب يتراجع فتتأثّر الطاقة" } },
    { id: "boom", fire: (o) => o.gdp > 2 && o.mom > .5, icon: "🚀", color: "#2fe6a4", src: "St. Louis Fed Research", ref: "Real GDP — النمو الحقيقي",
      title: "نمو اقتصادي قوي", line: (o) => `النمو ${o.gdp.toFixed(1)}٪`,
      tag: "المدّ يرفع معظم الأصول الخطرة.",
      brief: ["تُظهر بيانات الناتج المحلي نموًّا قويًّا.","النمو غالبًا يرفع الأصول الخطرة كالأسهم، لكن القطاعات الحسّاسة للفائدة قد تتخلّف إن رافق النموَّ تشديدٌ نقدي.","انتبه ألّا يقودك التفاؤل إلى تركيز مفرط قبل أن تقرّر."],
      mech: { stocks: "النمو يرفع أرباح الشركات فترتفع الأسهم", realestate: "العقار حسّاس للفائدة، فقد يتخلّف عن النمو إذا رافقه تشديد نقدي", sukuk: "أدوات الدخل الثابت تتخلّف حين ترتفع العوائد" } },
    { id: "bank", fire: (o) => o.quarter && o.rate >= 4.5, icon: "🏦", color: "#5a9dff", src: "FRED", ref: "FEDFUNDS — سعر الفائدة الفيدرالي",
      title: "بيئة فائدة مرتفعة للبنوك", line: (o) => `الفائدة ${o.rate.toFixed(2)}٪`,
      tag: "هوامش البنوك تتوسّع مع ارتفاع الفائدة، لكن أثرها على المؤشر يعتمد على بقيّة القطاعات.",
      brief: ["تبقى الفائدة عند مستوى مرتفع لفترة ممتدّة.","هذا يوسّع هوامش البنوك، لكن الفائدة المرتفعة نفسها تضغط قطاعات أخرى فقد لا يرتفع المؤشر ككل.","فكّر في الأثر المتوازن على السوق قبل أن تقرّر."],
      mech: { stocks: "هوامش البنوك تتّسع مع الفائدة، لكن الفائدة المرتفعة تضغط قطاعات أخرى فيبقى أثر المؤشر متوازنًا" } },
    { id: "tech", fire: (o) => o.quarter && o.rate < 5, icon: "💡", color: "#a97bff", src: "FRED", ref: "FEDFUNDS — سعر الفائدة الفيدرالي",
      title: "فائدة معتدلة تدعم النمو", line: (o) => `الفائدة ${o.rate.toFixed(2)}٪`,
      tag: "أسهم النمو تقود حين تكون الفائدة معتدلة.",
      brief: ["تنخفض الفائدة إلى مستوى معتدل.","أسهم النمو تعتمد على أرباح مستقبلية، فتزدهر حين تكون الفائدة معتدلة وتتأثّر بشدّة حين ترتفع.","انتبه لحسّاسية أسهم النمو للفائدة قبل أن تقرّر."],
      mech: { stocks: "الفائدة المعتدلة ترفع أسهم النمو", energy: "قد يتخلّف القطاع الدفاعي عن موجة النمو" } },
    { id: "correction", fire: (o) => o.mom < -6, icon: "⚠️", color: "#ff6b8a", src: "St. Louis Fed Research", ref: "مؤشرات الأسهم (FRED) — مشتقّ من حركة السوق",
      title: "تصحيح في السوق", line: (o) => `المؤشر ${o.tasi.toFixed(0)}`,
      tag: "هبوط واسع؛ التنويع يخفّف الأثر.",
      brief: ["يشهد السوق تصحيحًا وهبوطًا واسعًا.","غالبًا تهبط القطاعات معًا، والتنويع بين أصول مختلفة يخفّف الأثر لا يمنعه.","راجع مدى تركّز محفظتك قبل أن تقرّر."],
      mech: { gold: "الذهب أحيانًا يصمد حين تهبط الأسهم", cash: "النقد يحمي رأس المال في الهبوط", stocks: "الأسهم الأكثر ازدحامًا تهبط أولًا", sukuk: "أدوات الدخل الثابت أقل تقلّبًا" } },
    { id: "vision", fire: () => true, icon: "🏗️", color: "#3fe0ff", src: "EIA", ref: "Brent Spot — سعر خام برنت الفوري",
      title: "إيراد النفط يدعم الإنفاق", line: (o) => `برنت ${o.oil.toFixed(0)}$ يسند الإنفاق`,
      tag: "العقار والقطاعات المرتبطة بالإنفاق أقرب للاستفادة.",
      brief: ["يدعم إيراد النفط مستوى الإنفاق في الاقتصاد.","الإنفاق غالبًا يصل أولًا إلى العقار والقطاعات المرتبطة به.","فكّر أيّ أصولك أقرب لهذا الإنفاق قبل أن تقرّر."],
      mech: { realestate: "الإنفاق يحطّ على الأرض والمباني أولًا", stocks: "ميزانيات المشاريع تتدفّق للشركات المرتبطة", energy: "المشاريع الكبرى ترفع الطلب على الطاقة" } },
  ];

  function obs(i, mom) {
    const k = clamp(i, 0, 47), p = Math.max(0, k - 1);
    return { i: k, period: MONTHS[k], rate: MACRO.rate[k], cpi: MACRO.cpi[k], oil: MACRO.brent[k], gdp: MACRO.gdp[k], mom,
      tasi: LEVELS.stocks.levels[k], dRate: MACRO.rate[k] - MACRO.rate[p], dCpi: MACRO.cpi[k] - MACRO.cpi[p],
      dOil: ((MACRO.brent[k] - MACRO.brent[p]) / MACRO.brent[p]) * 100, quarter: (k % 3) === 0 };
  }
  const pickScenario = (o, used) => SCENARIOS.find((s) => s.id !== used && s.fire(o)) || SCENARIOS[SCENARIOS.length - 1];
  const price = (id, i) => id === "cash" ? 100 : LEVELS[id].levels[clamp(i, 0, 47)];
  const monthRet = (id, i) => id === "cash" ? MACRO.rate[clamp(i, 0, 47)] / 12 : (price(id, i + 1) / price(id, i) - 1) * 100;

  function buildExplain(scenario, moves, changePct, before, after, mostlyCash, meta) {
    const nameOf = (id) => (id === "cash" ? "النقد" : AMAP[id]?.name || id);
    const lines = []; const notes = []; const m = meta || {};
    if (moves.length === 0 || mostlyCash) {
      lines.push("احتفظتَ بأغلب أموالك نقدًا هذه الدورة، فلم يتحرّك السوق كثيرًا في محفظتك.");
      notes.push("النقد يحمي رأس المال لكنه يفوّت أي صعود، ومع التضخم تتآكل قيمته الشرائية ببطء. هذه مقايضة، لا خطأ.");
      return { changePct, lines, notes };
    }
    const sorted = [...moves].sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
    const top = sorted[0]; const mech = scenario.mech || {};
    const dir = top.r >= 0 ? "ارتفع" : "انخفض";
    const because = mech[top.id] ? ` لأن ${mech[top.id]}.` : ".";
    lines.push(`${nameOf(top.id)} ${dir} ${pct(top.r)} — وهو الأكثر تأثيرًا في محفظتك${because}`);
    const opp = sorted.find((x) => Math.sign(x.r) !== Math.sign(top.r) && Math.abs(x.r) > .3);
    if (opp) { const od = opp.r >= 0 ? "ارتفع" : "انخفض"; lines.push(`في المقابل ${nameOf(opp.id)} ${od} ${pct(opp.r)} — أصولٌ مختلفة تفاعلت باتجاهين متعاكسين، وهذا جوهر التنويع.`); }
    const netDir = changePct >= 0 ? "ارتفعت" : "تراجعت";
    lines.push(`المحصّلة: ثروتك ${netDir} ${pct(changePct)}.`);
    const topW = top.w && after ? top.w / (before || after) : 0;
    if (m.heldCount <= 1) notes.push(`محفظتك تعتمد على أصل واحد فقط، فنتيجتك مرتبطة كليًّا بحركته. التركيز يضاعف الفرصة والخطر معًا — هل هذا المستوى من التذبذب مريح لك؟`);
    else if (topW > 0.5) notes.push(`أكثر من نصف محفظتك في ${nameOf(top.id)}، فهو يقود نتيجتك. حين يهيمن أصل واحد يقلّ أثر التنويع — لاحظ كيف انعكس ذلك اليوم.`);
    if (typeof m.div === "number") {
      if (m.div < 35) notes.push(`مؤشر التنويع لديك منخفض (${m.div.toFixed(0)}). التنويع بين أصول لا تهبط معًا يخفّف حدّة التذبذب، لا يمنع الخسارة.`);
      else if (m.div > 70) notes.push(`محفظتك متنوّعة جيّدًا (تنويع ${m.div.toFixed(0)}). هذا يهدّئ التقلّب لكنه قد يخفّف المكاسب الكبيرة أيضًا — مقايضة معتادة.`);
    }
    if (typeof m.risk === "number") {
      if (m.risk > 66) notes.push(`مستوى المخاطرة مرتفع (${m.risk.toFixed(0)}) بسبب تركّزك في أصول متقلّبة. راقب هل يناسب ذلك هدفك ومدى تحمّلك.`);
      else if (m.risk < 30 && changePct < 0) notes.push(`رغم الخسارة، مخاطرتك منخفضة (${m.risk.toFixed(0)}) — الأصول الدفاعية تحدّ من الهبوط بقدر ما تحدّ من الصعود.`);
    }
    if (scenario.tag) notes.push(`للمستقبل: ${scenario.tag} افهم العلاقة، ثم قرّر بنفسك.`);
    notes.push("سؤال يستحقّ التأمّل: هل جاءت نتيجتك من توزيعك أنت، أم من حركة السوق وحدها؟");
    return { changePct, lines, notes };
  }

  const KB = [
    { k: ["فائدة","الفائدة","الريبو","ترفع الفائدة","رفع الفائدة","سعر الفائدة"], a: "الفائدة هي كلفة اقتراض المال. حين ترتفع يصبح التمويل أغلى فيتباطأ الإنفاق، ويضغط ذلك غالبًا على العقار والأسهم عالية النمو، بينما قد تتّسع هوامش البنوك.", more: "السبب أن الفائدة الأعلى ترفع «معدّل الخصم» الذي تُقيَّم به الأرباح المستقبلية، فتنخفض القيمة الحالية للأصول التي تعتمد على نمو بعيد كالتقنية. كما ترفع أقساط التمويل العقاري فيقلّ الطلب. البنوك تستفيد لأن الفارق بين فائدة الإقراض والودائع يتّسع.", src: "FRED — FEDFUNDS" },
    { k: ["تضخم","التضخم","الأسعار ترتفع","غلاء"], a: "التضخم هو ارتفاع الأسعار عبر الزمن، فيقلّ ما يشتريه الريال. يؤذي النقد وأدوات الدخل الثابت لأن قيمتها تتآكل، ويميل بعضهم للذهب كتحوّط.", more: "يُقاس التضخم بمؤشر أسعار المستهلك (CPI). حين يرتفع، يميل البنك المركزي لرفع الفائدة لكبحه، وهذا بدوره يؤثّر على كل الأصول. الأصول «الحقيقية» كالذهب والعقار تحتفظ بقيمتها أفضل من النقد في موجات التضخم.", src: "BLS — CPI-U" },
    { k: ["ذهب","الذهب","المعادن"], a: "الذهب أصلٌ دفاعي لا يدرّ دخلًا، لكنه يحفظ القيمة في أوقات التضخم أو الخوف. يرتفع غالبًا حين تهبط الأصول الخطرة، لذا يُستخدم للموازنة.", more: "سعر الذهب يتأثّر عكسيًّا بالفائدة الحقيقية: حين ترتفع الفائدة بلا تضخم، تقلّ جاذبيته لأنه لا يعطي عائدًا. وحين يشتدّ الخوف أو يضعف الدولار يرتفع الطلب عليه كملاذ. تقلّبه ليس صفرًا رغم صفته الدفاعية.", src: "St. Louis Fed Research (FRED)" },
    { k: ["بنوك","البنوك","أسهم البنوك","القطاع المصرفي"], a: "أرباح البنوك تعتمد على الفارق بين فائدة الإقراض وفائدة الودائع. حين ترتفع الفائدة يتّسع هذا الهامش غالبًا فتتحسّن أرباحها.", more: "هذا الفارق يُسمّى «صافي هامش الفائدة». لكنه ليس القصّة كاملة: في الركود قد تتعثّر القروض فترتفع المخصّصات وتنخفض الأرباح رغم اتّساع الهامش. في محاكاتنا يظهر أثر البنوك ضمن مؤشر الأسهم لأنها من أكبر مكوّناته.", src: "FRED — FEDFUNDS" },
    { k: ["عقار","العقار","العقارات","الإسكان"], a: "العقار حسّاس جدًّا للفائدة لأن معظم الشراء يتمّ بتمويل. الفائدة المرتفعة ترفع الأقساط فيقلّ الطلب، والمنخفضة تنشّطه.", more: "إلى جانب الفائدة، يتأثّر العقار بالإنفاق الحكومي والنمو السكّاني والمشاريع الكبرى. سيولته أقل من الأسهم (البيع يأخذ وقتًا)، وتقلّبه في السوق المدرج أعلى من متوسّط السوق. لذا يُنظر إليه كأصل طويل الأجل.", src: "St. Louis Fed Research" },
    { k: ["نفط","النفط","برنت","الطاقة","البترول"], a: "النفط محرّك رئيسي لاقتصاد نفطي: ارتفاعه يرفع إيرادات شركات الطاقة والإيراد الحكومي، وهبوطه يعكس ذلك. لكن غلاء الطاقة يرفع تكاليف قطاعات أخرى.", more: "أسعار النفط تتحرّك بالعرض (قرارات أوبك+) والطلب (نمو الاقتصاد العالمي). ارتفاعها يوسّع الميزانية الحكومية فينشّط الإنفاق والمشاريع، ما ينعكس غير مباشر على العقار والبنوك. أما قطاعات كالطيران والصناعة فترتفع تكاليفها.", src: "EIA — Brent Spot" },
    { k: ["مخاطرة","المخاطرة","الخطر","الفرق بين المخاطرة والعائد","مخاطر","العائد"], a: "المخاطرة هي مدى تذبذب قيمة استثمارك صعودًا وهبوطًا. القاعدة العامة: العائد المتوقّع الأعلى يأتي عادةً بمخاطرة أعلى.", more: "الأصول الدفاعية (النقد، الصكوك) أقل تذبذبًا وأقل عائدًا، والأصول الخطرة (الأسهم، الطاقة) عكسها. لا يوجد عائد مرتفع «مضمون» بلا مخاطرة؛ من يعدك بذلك يخفي الخطر. الموازنة بينهما قرار شخصي يعتمد على هدفك ومدى تحمّلك للتقلّب.", src: "St. Louis Fed Research" },
    { k: ["تنويع","التنويع","توزيع","توزيع المحفظة","التوزيع"], a: "التنويع يعني توزيع أموالك على أصول لا تتحرّك بنفس الاتجاه، فحين يهبط أحدها قد يصمد غيره. النتيجة أن تذبذب المحفظة ككل يقلّ، وإن كان ذلك لا يمنع الخسارة تمامًا.", more: "الفكرة أن الأصول ذات «الارتباط» المنخفض لا تهبط معًا في الوقت نفسه، فتتوازن النتائج. التنويع لا يمنع الخسارة ولا يضمن ربحًا، لكنه يقلّل احتمال الخسارة الكبيرة من حدثٍ واحد. تركيز كل المال في أصل واحد يضاعف الفرصة والخطر معًا.", src: "St. Louis Fed Research" },
    { k: ["صكوك","الصكوك","سندات","السندات","دخل ثابت"], a: "الصكوك والسندات أدوات دخل ثابت تدفع عائدًا محدّدًا، فهي أقل تذبذبًا من الأسهم. لكنها حسّاسة للفائدة.", more: "حين ترتفع الفائدة تنخفض قيمة الصكوك القديمة لأن الإصدارات الجديدة تعطي عائدًا أعلى، فيبيعها المستثمرون بخصم — والعكس صحيح عند خفض الفائدة. لذا رغم أنها «دخل ثابت»، سعرها في السوق يتحرّك عكس اتجاه الفائدة.", src: "FRED — سندات الخزانة" },
    { k: ["صناديق","الصناديق","صناديق الاستثمار","صندوق"], a: "صناديق الاستثمار تجمع أموال عدّة مستثمرين في سلّة متنوّعة يديرها مختصّون. هذا يوفّر تنويعًا جاهزًا وتذبذبًا أقل، مقابل رسوم إدارة تُقتطع من العائد.", more: "هناك صناديق نشطة (يختار مديرها الأصول ويحاول التفوّق على السوق) وصناديق مؤشّرة (تتبع السوق بتكلفة أقل). مناسبة لمن يريد توزيعًا واسعًا دون إدارة كل أصل بنفسه. الرسوم تؤثّر على العائد الصافي على المدى الطويل.", src: "FRED — سلّة متنوّعة" },
    { k: ["محفظتي","قيمة محفظتي","تغيّرت قيمة","لماذا تغيّرت","خسرت","ربحت","محفظة"], a: "قيمة محفظتك = مجموع قيمة أصولك بأسعار اليوم + النقد. تتغيّر حين تتحرّك أسعار ما تملكه: كلّما زاد وزن أصلٍ تحرّك بقوّة، زاد أثره عليها.", more: "أثر كل أصل = وزنه في المحفظة × نسبة تغيّر سعره. لهذا قد يرتفع أصل تملك القليل منه فلا يظهر أثره، بينما يحرّك أصلٌ كبير الوزن محفظتك كلها. راجع لوحة التوزيع لترى أيّ أصل يقود النتيجة اليوم.", src: "FRED — مؤشر الأسهم" },
    { k: ["ركود","الركود","أزمة","الكساد"], a: "الركود تباطؤ اقتصادي واسع ينكمش فيه النشاط والأرباح. تهبط الأصول الخطرة معًا غالبًا، بينما تصمد الملاذات كالذهب والنقد نسبيًّا.", more: "يُعرّف الركود تقنيًّا بانكماش الناتج المحلي فترتين متتاليتين. في هذه المراحل يرتفع «الارتباط» بين الأصول الخطرة فتهبط جماعةً، ما يجعل التنويع بينها أقل فاعلية، ويزيد أهمّية وجود أصول دفاعية. مستوى مخاطرة محفظتك يصبح أكثر أهمّية.", src: "St. Louis Fed Research — Real GDP" },
  ];
  function answerRisk(q, ctx) {
    const t = (q || "").trim();
    if (!t) return { short: "اكتب سؤالك عن الحدث الحالي أو محفظتك، وسأشرح لك العلاقة الاقتصادية.", more: null, src: null };
    let best = null, score = 0;
    for (const item of KB) { let s = 0; for (const key of item.k) if (t.includes(key)) s += key.length; if (s > score) { score = s; best = item; } }
    if (best) return { short: best.a, more: best.more, src: best.src };
    if (ctx && (t.includes("الحدث") || t.includes("يحدث") || t.includes("الآن") || t.includes("السوق")))
      return { short: `${ctx.title}: ${ctx.tag} هذه علاقة عامة تساعدك على التفكير — القرار يبقى لك وحدك.`, more: null, src: ctx.src || "FRED" };
    return { short: "يمكنني شرح مفاهيم مثل: الفائدة، التضخم، الذهب، البنوك، العقار، النفط، المخاطرة، التنويع، الصكوك، أو سبب تغيّر قيمة محفظتك. جرّب صياغة سؤالك حول أحدها.", more: null, src: null };
  }
  function rgba(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; }

  const SUGGESTIONS = ["ماذا يعني ارتفاع الفائدة؟", "كيف يؤثّر التضخم على الذهب؟", "ما الفرق بين المخاطرة والعائد؟", "لماذا تغيّرت قيمة محفظتي؟"];
  const BUDGETS = [10000, 50000, 100000];

  /* ─── state ─── */
  let S = null, root = null, opts = null, audioCtx = null, toastTimer = null;
  function init() {
    S = { screen: "budget", budget: 50000, customBudget: "", chosen: [], i: 0, mom: 0, used: null,
      cash: 0, units: {}, track: [], flash: {}, muted: false, showDetail: false, briefOpen: true,
      explain: null, askOpen: false, chat: [], draft: "", toast: null, _focusDraft: false };
  }

  function derive() {
    const o = obs(S.i, S.mom);
    const scenario = pickScenario(o, S.used);
    const holdings = { cash: S.cash };
    for (const a of ASSETS) holdings[a.id] = (S.units[a.id] || 0) * price(a.id, o.i);
    const netWorth = Object.values(holdings).reduce((s, v) => s + v, 0);
    const start = S.budget;
    const pl = netWorth - start;
    const weights = {}; for (const kk in holdings) weights[kk] = netWorth > 0 ? holdings[kk] / netWorth : 0;
    let wv = (weights.cash || 0) * VOL.cash; for (const a of ASSETS) wv += (weights[a.id] || 0) * VOL[a.id];
    const hhi = Object.values(weights).reduce((s, w) => s + w * w, 0);
    const risk = clamp((wv / 20) * 100 * (0.7 + hhi * 0.6), 0, 100);
    const invAssets = S.chosen.length ? S.chosen : ASSETS.map((a) => a.id);
    const held = invAssets.filter((id) => (weights[id] || 0) > 0.005);
    const ws = invAssets.map((id) => weights[id] || 0);
    const tot = ws.reduce((s, w) => s + w, 0) || 1;
    const norm = ws.map((w) => w / tot);
    const dhhi = norm.reduce((s, w) => s + w * w, 0);
    const n = invAssets.length || 1;
    const divScore = clamp(((1 - dhhi) / (1 - 1 / n || 1)) * 100, 0, 100);
    const accent = scenario ? scenario.color : "#5a9dff";
    return { o, scenario, holdings, netWorth, start, pl, weights, risk, invAssets, held, divScore, accent };
  }

  function beep(type) {
    if (S.muted) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const ac = audioCtx; if (ac.state === "suspended") ac.resume();
      const m = { tap: [440, .05, "triangle"], buy: [523, .12, "sine", 660], sell: [420, .12, "sine", 300],
        next: [330, .22, "square", 550], up: [523, .3, "sine", 784], down: [340, .3, "sine", 190], win: [659, .5, "triangle", 988] };
      const p = m[type] || m.tap; const f = p[0], d = p[1], t = p[2], sw = p[3];
      const os = ac.createOscillator(), g = ac.createGain(); os.type = t; os.frequency.setValueAtTime(f, ac.currentTime);
      if (sw) os.frequency.exponentialRampToValueAtTime(sw, ac.currentTime + d);
      g.gain.setValueAtTime(.05, ac.currentTime); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + d);
      os.connect(g); g.connect(ac.destination); os.start(); os.stop(ac.currentTime + d);
    } catch (e) {}
  }
  function notify(text, kind) {
    const id = Date.now(); S.toast = { text, kind: kind || "info", id }; render();
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { if (S.toast && S.toast.id === id) { S.toast = null; render(); } }, 2600);
  }

  /* ─── actions ─── */
  function pickBudget(b) { S.budget = b; S.customBudget = ""; beep("tap"); render(); }
  function onCustomBudget(el) {
    const v = (el.value || "").replace(/[^\d]/g, ""); el.value = v;
    S.customBudget = v; if (v) S.budget = clamp(+v, 1000, 100000000);
    root.querySelectorAll(".sim-bcard").forEach((c) => c.classList.toggle("on", !v && +c.dataset.b === S.budget));
    const inp = root.querySelector("#sim-custom"); if (inp) inp.classList.toggle("on", !!v);
  }
  function gotoPick() { beep("next"); S.screen = "pick"; render(); }
  function gotoBudget() { beep("tap"); S.screen = "budget"; render(); }
  function toggleChosen(id) { beep("tap"); S.chosen = S.chosen.includes(id) ? S.chosen.filter((x) => x !== id) : [...S.chosen, id]; render(); }
  function beginSim() {
    if (S.chosen.length === 0) return;
    beep("next"); S.cash = S.budget; S.units = {}; S.track = [S.budget]; S.i = 0; S.mom = 0; S.used = null;
    S.explain = null; S.briefOpen = true; S.screen = "market"; render();
  }
  function trade(id, amount) {
    const d = derive(); const p = price(id, d.o.i);
    if (amount > 0) { const spend = Math.min(amount, S.cash); if (spend < 1) { notify("لا يوجد نقد كافٍ", "warn"); return; } S.units[id] = (S.units[id] || 0) + spend / p; S.cash -= spend; beep("buy"); }
    else { const cur = (S.units[id] || 0) * p; const sell = Math.min(-amount, cur); if (sell < 1) { notify("لا تملك ما يكفي للبيع", "warn"); return; } S.units[id] = (S.units[id] || 0) - sell / p; S.cash += sell; beep("sell"); }
    render();
  }
  function tradePct(id, frac) { const d = derive(); trade(id, d.netWorth * frac); }
  function sellAll(id) { const d = derive(); const cur = (S.units[id] || 0) * price(id, d.o.i); if (cur < 1) return; S.units[id] = 0; S.cash += cur; beep("sell"); render(); }
  function setWeight(id, targetPct) {
    const d = derive(); const targetVal = d.netWorth * (targetPct / 100); const p = price(id, d.o.i);
    const curVal = (S.units[id] || 0) * p; const diff = targetVal - curVal;
    if (diff > S.cash + 0.5 && diff > 0) { S.units[id] = (S.units[id] || 0) + S.cash / p; S.cash = 0; }
    else { S.units[id] = targetVal / p; S.cash -= diff; }
    render();
  }
  function diversify() {
    const d = derive(); const ids = d.invAssets; const each = d.netWorth / ids.length; const nu = Object.assign({}, S.units);
    ids.forEach((id) => { nu[id] = each / price(id, d.o.i); });
    ASSETS.forEach((a) => { if (!ids.includes(a.id)) nu[a.id] = 0; });
    S.units = nu; S.cash = 0; beep("buy"); notify("تم توزيع المحفظة بالتساوي", "ok"); render();
  }
  function advance() {
    const d = derive(); beep("next"); const before = d.netWorth; const ni = S.i + 1;
    if (ni > 47) { beep("win"); S.screen = "done"; render(); return; }
    const after = ASSETS.reduce((s, a) => s + (S.units[a.id] || 0) * price(a.id, ni), S.cash * (1 + MACRO.rate[d.o.i] / 100 / 12));
    const fl = {}; const moves = [];
    ASSETS.forEach((a) => {
      const w = (S.units[a.id] || 0) * price(a.id, d.o.i); const r = monthRet(a.id, d.o.i);
      if ((S.units[a.id] || 0) > 0 && Math.abs(r) > .1) fl[a.id] = r > 0 ? "up" : "down";
      if (w > d.netWorth * 0.02) moves.push({ id: a.id, r, w });
    });
    S.flash = fl; setTimeout(() => { S.flash = {}; if (S.screen === "market") render(); }, 1200);
    const changePct = before > 0 ? (after / before - 1) * 100 : 0;
    S.explain = buildExplain(d.scenario, moves, changePct, before, after, S.cash > d.netWorth * 0.5, { risk: d.risk, div: d.divScore, heldCount: d.held.length });
    S.cash = S.cash * (1 + MACRO.rate[d.o.i] / 100 / 12);
    S.mom = S.mom * 0.5 + (after / before - 1) * 100;
    S.used = d.scenario.id; S.track = S.track.concat([after]); S.i = ni; S.briefOpen = true;
    beep(after >= before ? "up" : "down"); render();
  }
  function dismissExplain() { beep("tap"); S.explain = null; render(); }
  function dismissBrief() { beep("tap"); S.briefOpen = false; render(); }
  function toggleDetail() { beep("tap"); S.showDetail = !S.showDetail; render(); }
  function toggleMute() { S.muted = !S.muted; render(); }
  function openAsk() { beep("tap"); S.askOpen = true; render(); }
  function closeAsk() { beep("tap"); S.askOpen = false; render(); }
  function setDraft(v) { S.draft = v; }
  function askRisk(text) {
    const q = (text != null ? text : S.draft).trim(); if (!q) return; beep("tap");
    const d = derive();
    const wantsMore = /تفاصيل|المزيد|زيادة|اشرح أكثر|وضّح|أكثر|بالتفصيل|فصّل/.test(q);
    if (wantsMore) {
      const lastRisk = [...S.chat].reverse().find((m) => m.role === "risk");
      if (lastRisk && lastRisk.more) {
        S.chat = S.chat.concat([{ role: "you", text: q }, { role: "risk", text: lastRisk.more, src: lastRisk.src, more: null }]);
        S.draft = ""; S._focusDraft = true; render(); return;
      }
    }
    const ans = answerRisk(q, { title: d.scenario.title, tag: d.scenario.tag, src: d.scenario.src });
    S.chat = S.chat.concat([{ role: "you", text: q }, { role: "risk", text: ans.short, more: ans.more, src: ans.src }]);
    S.draft = ""; S._focusDraft = true; render();
  }
  function expandMsg(idx) { beep("tap"); S.chat = S.chat.map((m, k) => k === idx ? Object.assign({}, m, { text: `${m.text}\n\n${m.more}`, more: null }) : m); render(); }
  function restart() { beep("tap"); S.screen = "budget"; S.chosen = []; S.budget = 50000; S.customBudget = ""; S.chat = []; S.askOpen = false; S.explain = null; render(); }
  function exit() { beep("tap"); if (opts && opts.onExit) opts.onExit(); }
  function finishToDashboard() { beep("win"); const d = derive(); if (opts && opts.onComplete) opts.onComplete({ netWorth: d.netWorth, pl: d.pl, start: d.start, months: S.track.length - 1 }); }

  /* ─── small view helpers ─── */
  function riseSVG(size, mood) {
    const c = mood === "up" ? "#4ff0b6" : mood === "down" ? "#ff7d9c" : "#7fb6ff";
    const gid = "rgo" + Math.random().toString(36).slice(2, 7);
    return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" style="overflow:visible;flex-shrink:0">
      <defs><radialGradient id="${gid}"><stop offset="0%" stop-color="#eaf6ff"/><stop offset="55%" stop-color="${c}"/><stop offset="100%" stop-color="#243b6e"/></radialGradient></defs>
      <circle cx="50" cy="50" r="30" fill="${rgba(c,.14)}" style="animation:sim-pz 2.6s ease-in-out infinite"/>
      <circle cx="50" cy="50" r="20" fill="url(#${gid})" style="animation:sim-ob ${mood==="idle"?3.4:1.1}s ease-in-out infinite"/>
      <ellipse cx="50" cy="50" rx="36" ry="11" fill="none" stroke="${rgba(c,.4)}" stroke-width="1.4" style="transform-origin:50px 50px;animation:sim-sp 7s linear infinite"/></svg>`;
  }
  function donutSVG(segments, size, label, sub) {
    const R = size / 2 - 9, C = 2 * Math.PI * R; let acc = 0;
    const total = segments.reduce((s, x) => s + x.v, 0) || 1;
    let arcs = "";
    segments.filter((s) => s.v > 0).forEach((s) => {
      const frac = s.v / total, dash = `${frac * C} ${C}`, off = -acc * C; acc += frac;
      arcs += `<circle cx="${size/2}" cy="${size/2}" r="${R}" fill="none" stroke="${s.color}" stroke-width="12" stroke-dasharray="${dash}" stroke-dashoffset="${off}" style="transition:stroke-dasharray .6s,stroke-dashoffset .6s"/>`;
    });
    return `<div style="position:relative;width:${size}px;height:${size}px">
      <svg viewBox="0 0 ${size} ${size}" style="transform:rotate(-90deg)">
        <circle cx="${size/2}" cy="${size/2}" r="${R}" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="12"/>${arcs}</svg>
      <div style="position:absolute;inset:0;display:grid;place-items:center;text-align:center">
        <div><div style="font-size:22px;font-weight:800">${label}</div><div style="font-size:10px;color:#7f92b8;margin-top:2px">${sub}</div></div></div></div>`;
  }
  function sparkSVG(pts, h) {
    h = h || 60; const w = 300;
    if (pts.length < 2) return `<div style="height:${h}px"></div>`;
    const lo = Math.min.apply(null, pts), hi = Math.max.apply(null, pts), sp = hi - lo || 1;
    const d = pts.map((v, i) => `${(i / (pts.length - 1)) * w},${h - ((v - lo) / sp) * (h - 6) - 3}`).join(" ");
    const up = pts[pts.length - 1] >= pts[0], c = up ? "#4ff0b6" : "#ff7d9c";
    return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="width:100%;height:${h}px;overflow:visible">
      <polyline points="0,${h} ${d} ${w},${h}" fill="${rgba(up?"#2fe6a4":"#ff4f7e",.1)}" stroke="none"/>
      <polyline points="${d}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke" style="filter:drop-shadow(0 0 4px ${rgba(c,.6)})"/></svg>`;
  }
  function meterHTML(label, v, color) {
    return `<div style="flex:1;border-radius:16px;padding:12px 12px 14px;background:rgba(10,16,30,.6);border:1px solid rgba(120,180,255,.15)">
      <div style="display:flex;justify-content:space-between;align-items:baseline"><span style="font-size:10.5px;font-weight:800;color:#7f92b8">${label}</span><span style="font-size:17px;font-weight:800;color:${color}">${v.toFixed(0)}</span></div>
      <div style="height:6px;border-radius:6px;background:rgba(255,255,255,.08);margin-top:8px;overflow:hidden"><div style="width:${v}%;height:100%;background:${color};box-shadow:0 0 8px ${color};transition:width .6s cubic-bezier(.16,1,.3,1)"></div></div></div>`;
  }
  function backBar(titleText) {
    return `<div style="display:flex;align-items:center;gap:10px;padding:8px 16px 2px">
      <button class="sim-btn" onclick="RRSim.exit()" style="width:34px;height:34px;border-radius:11px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);color:#c3d6f7;font-size:16px">→</button>
      <span style="font-size:10px;font-weight:800;letter-spacing:.14em;color:#7f92b8">${titleText}</span></div>`;
  }

  /* ─── screen views ─── */
  function viewBudget() {
    const cards = BUDGETS.map((b) => {
      const on = S.budget === b && !S.customBudget;
      return `<div class="sim-card sim-bcard${on?" on":""}" data-b="${b}" onclick="RRSim.pickBudget(${b})"
        style="width:120px;padding:22px 12px;border-radius:18px;text-align:center;background:${on?"rgba(79,240,182,.14)":"rgba(12,18,34,.8)"};border:1px solid ${on?"rgba(79,240,182,.6)":"rgba(120,180,255,.18)"};box-shadow:${on?"0 0 30px rgba(79,240,182,.25)":"none"}">
        <div style="font-size:23px;font-weight:800;direction:ltr">${b.toLocaleString("en-US")}</div><div style="font-size:12px;color:#9fb2d4;margin-top:4px">ريال</div></div>`;
    }).join("");
    return `${backBar("المرحلة ٣ · محاكاة الاستثمار")}
      <div style="height:calc(100% - 44px);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:8px 22px 24px;text-align:center;animation:sim-fade .5s both">
      <div style="animation:sim-up .6s both">${riseSVG(64,"idle")}</div>
      <h1 style="font-size:28px;font-weight:800;margin:16px 0 6px;direction:ltr;background:linear-gradient(100deg,#fff,#7fb6ff);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent">Risk &amp; Rise</h1>
      <p style="font-size:15px;color:#9fb2d4;margin:0 0 24px;font-weight:600">كم رأس المال الذي تريد استثماره؟</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;animation:sim-up .6s .1s both">${cards}</div>
      <div style="margin-top:18px;animation:sim-up .6s .2s both">
        <div style="font-size:12px;color:#7f92b8;margin-bottom:8px">أو أدخل مبلغًا خاصًّا</div>
        <input id="sim-custom" class="${S.customBudget?"on":""}" type="text" inputmode="numeric" value="${esc(S.customBudget)}" placeholder="مثال: 250000" oninput="RRSim.onCustomBudget(this)"
          style="width:220px;padding:13px 16px;border-radius:12px;text-align:center;font-size:16px;font-weight:700;background:rgba(12,18,34,.8);border:1px solid ${S.customBudget?"rgba(79,240,182,.6)":"rgba(120,180,255,.2)"};color:#eaf3ff;outline:none;direction:ltr"></div>
      <button class="sim-btn" onclick="RRSim.gotoPick()" style="margin-top:28px;padding:15px 44px;border-radius:16px;font-size:17px;font-weight:800;color:#04121a;background:linear-gradient(135deg,#7dffd0,#4ff0b6);box-shadow:0 10px 34px rgba(79,240,182,.4);animation:sim-up .6s .3s both">التالي · اختر المجالات ←</button>
      </div>`;
  }
  function viewPick() {
    const cards = ASSETS.map((a, k) => {
      const on = S.chosen.includes(a.id);
      return `<div class="sim-card" onclick="RRSim.toggleChosen('${a.id}')"
        style="padding:16px 10px;border-radius:16px;text-align:center;position:relative;background:${on?rgba(a.color,.16):"rgba(12,18,34,.8)"};border:1px solid ${on?rgba(a.color,.6):"rgba(120,180,255,.16)"};box-shadow:${on?`0 0 26px ${rgba(a.color,.25)}`:"none"};animation:sim-up .5s ${.1+k*.04}s both">
        ${on?`<div style="position:absolute;top:8px;inset-inline-start:8px;width:20px;height:20px;border-radius:999px;background:${a.color};color:#04121a;display:grid;place-items:center;font-size:12px;font-weight:800">✓</div>`:""}
        <div style="font-size:32px">${a.icon}</div>
        <div style="font-size:14px;font-weight:800;margin-top:6px;color:${on?a.color:"#eaf3ff"}">${a.name}</div>
        <div style="font-size:10px;color:#6d84ab;margin-top:2px">${a.desc}</div></div>`;
    }).join("");
    const can = S.chosen.length > 0;
    return `${backBar("المرحلة ٣ · محاكاة الاستثمار")}
      <div style="height:calc(100% - 44px);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:8px 20px 24px;text-align:center;animation:sim-fade .5s both">
      <div style="font-size:13px;font-weight:700;color:#7f92b8;animation:sim-dn .5s both">الميزانية ${riyal(S.budget)}</div>
      <h2 style="font-size:22px;font-weight:800;margin:6px 0 2px">ما المجالات التي تهمّك؟</h2>
      <p style="font-size:12.5px;color:#6d84ab;margin:0 0 18px">اختر ما تشاء — يمكنك تعديلها لاحقًا داخل السوق.</p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;width:100%;max-width:360px;animation:sim-up .6s .1s both">${cards}</div>
      <div style="display:flex;gap:12px;margin-top:22px;animation:sim-up .6s .3s both">
        <button class="sim-btn" onclick="RRSim.gotoBudget()" style="padding:13px 24px;border-radius:14px;font-size:15px;font-weight:700;color:#9fb2d4;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12)">رجوع</button>
        <button class="sim-btn" ${can?"":"disabled"} onclick="RRSim.beginSim()" style="padding:13px 36px;border-radius:14px;font-size:16px;font-weight:800;color:${can?"#04121a":"#5a6a8c"};background:${can?"linear-gradient(135deg,#7dffd0,#4ff0b6)":"rgba(255,255,255,.06)"};box-shadow:${can?"0 10px 30px rgba(79,240,182,.35)":"none"};cursor:${can?"pointer":"not-allowed"}">ابدأ المحاكاة ←</button>
      </div>
      ${can?`<div style="margin-top:10px;font-size:12px;color:#6d84ab">${S.chosen.length} مجالات مختارة</div>`:""}
      </div>`;
  }
  function viewMarket(d) {
    const o = d.scenario;
    // event card
    let head = `<div style="display:flex;align-items:center;gap:12px;padding:12px 16px 2px;flex-wrap:wrap;animation:sim-dn .5s both">
      <div style="display:flex;align-items:center;gap:8px;padding:8px 14px;border-radius:13px;background:rgba(10,16,30,.7);border:1px solid rgba(120,180,255,.2)">
        <span style="font-size:9px;color:#7f92b8;font-weight:800">صافي الثروة</span>
        <span style="font-size:17px;font-weight:800;font-variant-numeric:tabular-nums">${riyal(d.netWorth)}</span>
        <span style="font-size:12px;font-weight:800;color:${d.pl>=0?"#4ff0b6":"#ff7d9c"}">${d.pl>=0?"▲":"▼"} ${pct((d.pl/d.start)*100)}</span></div>
      <div style="display:flex;align-items:center;gap:6px;padding:8px 12px;border-radius:13px;background:rgba(10,16,30,.7);border:1px solid rgba(120,180,255,.15)">
        <span style="font-size:15px">💵</span><span style="font-size:13px;font-weight:800;font-variant-numeric:tabular-nums">${riyal(S.cash)}</span><span style="font-size:9px;color:#7f92b8">نقد</span></div>
      <div style="margin-inline-start:auto;display:flex;gap:8px;align-items:center">
        <span style="font-size:12px;color:#7f92b8;font-weight:700;direction:ltr">${d.o.period}</span>
        <button class="sim-btn" onclick="RRSim.toggleMute()" style="width:32px;height:32px;border-radius:999px;background:rgba(10,16,30,.7);border:1px solid rgba(120,180,255,.2);font-size:14px">${S.muted?"🔇":"🔊"}</button></div></div>`;

    let evt = `<div style="margin:8px 16px 0;padding:14px 16px;border-radius:18px;display:flex;align-items:center;gap:12px;background:linear-gradient(120deg,${rgba(d.accent,.18)},rgba(12,18,34,.85));border:1px solid ${rgba(d.accent,.4)};animation:sim-up .5s both">
      <div style="font-size:34px;animation:sim-pop .5s both">${o.icon}</div>
      <div style="flex:1;min-width:0"><div style="font-size:9.5px;font-weight:800;letter-spacing:.1em;color:${rgba(d.accent,.95)}">حدثٌ اقتصادي · ${o.src}</div>
        <div style="font-size:17px;font-weight:800;margin-top:2px">${o.title}</div>
        <div style="font-size:12px;color:#9fb2d4;margin-top:2px;direction:ltr;text-align:right">${o.line(d.o)}</div></div>
      <button class="sim-btn" onclick="RRSim.toggleDetail()" style="padding:7px 12px;border-radius:10px;font-size:11px;font-weight:700;color:#9fb2d4;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12)">${S.showDetail?"إخفاء":"تفاصيل"}</button></div>`;
    if (S.showDetail) evt += `<div style="margin:8px 16px 0;padding:10px 14px;border-radius:12px;font-size:12px;color:#c3d2ef;background:rgba(10,16,30,.6);border:1px solid rgba(120,180,255,.15);display:flex;gap:12px;flex-wrap:wrap;animation:sim-dn .3s both">
      <span>💡 ${o.tag}</span><span style="direction:ltr;color:#8ea0c2">الفائدة ${d.o.rate}٪ · التضخم ${d.o.cpi}٪ · برنت ${d.o.oil}$ · النمو ${d.o.gdp}٪</span>
      ${o.ref?`<span style="font-size:11px;font-weight:700;color:#7f92b8">المصدر: ${o.src} · ${o.ref}</span>`:""}</div>`;

    // explain / brief
    let coach = "";
    if (S.explain) {
      const pos = S.explain.changePct >= 0;
      coach = `<div style="margin:10px 16px 0;padding:14px 16px;border-radius:18px;display:flex;gap:10px;background:linear-gradient(120deg,${rgba(pos?"#2fe6a4":"#ff6b8a",.14)},rgba(10,16,30,.85));border:1px solid ${rgba(pos?"#2fe6a4":"#ff6b8a",.4)};animation:sim-up .5s both">
        ${riseSVG(34,pos?"up":"down")}
        <div style="flex:1;min-width:0"><div style="font-size:10.5px;font-weight:800;color:#9fb2d4;margin-bottom:4px">Risk يحلّل ما حدث</div>
        ${S.explain.lines.map((l)=>`<div style="font-size:12.5px;line-height:1.7;color:#dbe9ff;margin-bottom:2px">${esc(l)}</div>`).join("")}
        ${S.explain.notes&&S.explain.notes.length?`<div style="margin-top:9px;padding-top:9px;border-top:1px dashed rgba(255,255,255,.14)"><div style="font-size:9.5px;font-weight:800;color:#7f92b8;margin-bottom:5px;letter-spacing:.08em">ملاحظات تعليمية</div>
          ${S.explain.notes.map((l)=>`<div style="font-size:12px;line-height:1.7;color:#bcccec;margin-bottom:4px;display:flex;gap:6px"><span style="color:#7fb6ff;flex-shrink:0">•</span><span>${esc(l)}</span></div>`).join("")}</div>`:""}</div>
        <button class="sim-btn" onclick="RRSim.dismissExplain()" style="align-self:flex-start;padding:6px 12px;border-radius:10px;font-size:11px;font-weight:700;color:#9fb2d4;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12)">حسنًا</button></div>`;
    } else if (S.briefOpen) {
      coach = `<div style="margin:10px 16px 0;padding:14px 16px;border-radius:18px;display:flex;gap:10px;background:linear-gradient(120deg,rgba(127,182,255,.12),rgba(10,16,30,.85));border:1px solid rgba(127,182,255,.35);animation:sim-up .5s both">
        ${riseSVG(34,"idle")}
        <div style="flex:1;min-width:0"><div style="font-size:10.5px;font-weight:800;color:#9fd0ff;margin-bottom:4px">Risk · مرشدك</div>
        ${o.brief.map((l)=>`<div style="font-size:12.5px;line-height:1.7;color:#dbe9ff;margin-bottom:2px">${esc(l)}</div>`).join("")}</div>
        <button class="sim-btn" onclick="RRSim.dismissBrief()" style="align-self:flex-start;padding:7px 12px;border-radius:10px;font-size:11px;font-weight:800;color:#04121a;background:linear-gradient(135deg,#9fd0ff,#7fb6ff);white-space:nowrap">سأقرّر بنفسي</button></div>`;
    }

    // portfolio summary
    const donutSegs = ASSETS.map((a) => ({ color: a.color, v: d.holdings[a.id] })).concat([{ color: "#3a4560", v: S.cash }]);
    const legend = ASSETS.filter((a) => (d.weights[a.id] || 0) > .01).map((a) =>
      `<span style="display:flex;align-items:center;gap:4px;font-size:10.5px;color:#c3d2ef"><span style="width:8px;height:8px;border-radius:3px;background:${a.color}"></span>${a.name}</span>`).join("") +
      ((d.weights.cash || 0) > .01 ? `<span style="display:flex;align-items:center;gap:4px;font-size:10.5px;color:#c3d2ef"><span style="width:8px;height:8px;border-radius:3px;background:#3a4560"></span>نقد</span>` : "");
    let summary = `<div style="margin:12px 16px 0;display:flex;gap:12px;animation:sim-up .5s .1s both">
      <div style="flex:0 0 auto;border-radius:18px;padding:14px;background:rgba(10,16,30,.6);border:1px solid rgba(120,180,255,.15);display:flex;flex-direction:column;align-items:center">
        <div style="font-size:11px;font-weight:800;color:#7f92b8;margin-bottom:8px">توزيع الأصول</div>
        ${donutSVG(donutSegs,108,`${d.held.length}`,"أصول")}
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;justify-content:center;max-width:150px">${legend}</div></div>
      <div style="flex:1;display:flex;flex-direction:column;gap:10px">
        <div style="display:flex;gap:10px">${meterHTML("المخاطرة",d.risk,d.risk>66?"#ff7d9c":d.risk>33?"#ffd45e":"#4ff0b6")}${meterHTML("التنويع",d.divScore,"#4ff0b6")}</div>
        ${S.track.length>1?`<div style="border-radius:18px;padding:12px;background:rgba(10,16,30,.6);border:1px solid rgba(120,180,255,.15)"><div style="font-size:11px;font-weight:800;color:#7f92b8;margin-bottom:6px">مسار الثروة</div>${sparkSVG(S.track,54)}</div>`:""}
      </div></div>`;

    // asset list
    const rows = d.invAssets.map((id, k) => {
      const a = AMAP[id]; const val = d.holdings[id]; const w = (d.weights[id] || 0) * 100;
      const last = S.i > 0 ? (price(id, d.o.i) / price(id, d.o.i - 1) - 1) * 100 : 0;
      const fl = S.flash[id];
      return `<div class="sim-arow${fl?(fl==="up"?" sim-flash-up":" sim-flash-dn"):""}" style="border-radius:16px;padding:12px 14px;background:${val>1?rgba(a.color,.07):"rgba(10,16,30,.55)"};border:1px solid ${val>1?rgba(a.color,.35):"rgba(120,180,255,.12)"};animation:sim-up .4s ${k*.04}s both">
        <div style="display:flex;align-items:center;gap:10px">
          <div style="font-size:24px">${a.icon}</div>
          <div style="flex:1;min-width:0"><div style="display:flex;align-items:center;gap:6px"><span style="font-size:14px;font-weight:800;color:${a.color}">${a.name}</span>
            ${S.i>0?`<span style="font-size:11px;font-weight:800;color:${last>=0?"#4ff0b6":"#ff7d9c"}">${last>=0?"▲":"▼"}${Math.abs(last).toFixed(1)}٪</span>`:""}</div>
            <div style="font-size:10px;color:#6d84ab;margin-top:1px">${a.src}</div></div>
          <div style="text-align:left"><div style="font-size:13px;font-weight:800;font-variant-numeric:tabular-nums">${riyal(val)}</div><div style="font-size:10px;color:#7f92b8">${w.toFixed(0)}٪</div></div></div>
        <div style="display:flex;align-items:center;gap:8px;margin-top:9px">
          <div style="flex:1;display:flex;align-items:center;gap:8px;color:${a.color}">
            <input type="range" min="0" max="100" value="${Math.round(w)}" onchange="RRSim.setWeight('${id}',+this.value)" style="flex:1;accent-color:${a.color}">
            <span style="width:30px;font-size:12px;font-weight:800;text-align:left">${Math.round(w)}٪</span></div>
          <div style="display:flex;gap:5px">
            <button class="sim-btn" onclick="RRSim.tradePct('${id}',0.1)" style="padding:6px 9px;border-radius:9px;font-size:12px;font-weight:800;color:#04121a;background:${rgba(a.color,.9)}">شراء</button>
            <button class="sim-btn" onclick="RRSim.tradePct('${id}',-0.1)" style="padding:6px 9px;border-radius:9px;font-size:12px;font-weight:800;color:#ff9db4;background:rgba(255,79,126,.14);border:1px solid rgba(255,79,126,.35)">بيع</button>
            <button class="sim-btn" onclick="RRSim.sellAll('${id}')" style="padding:6px 8px;border-radius:9px;font-size:12px;font-weight:800;color:#9fb2d4;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12)">الكل</button></div></div></div>`;
    }).join("");
    const list = `<div style="margin:12px 16px 0;display:flex;flex-direction:column;gap:8px">${rows}</div>`;

    // bottom bar
    const bottom = `<div style="position:sticky;bottom:0;margin-top:12px;padding:12px 16px;display:flex;gap:8px;align-items:center;background:linear-gradient(0deg,#05070e 60%,transparent)">
      <button class="sim-btn" onclick="RRSim.diversify()" style="padding:12px 14px;border-radius:14px;font-size:13px;font-weight:800;color:#c4a6ff;background:rgba(169,123,255,.14);border:1px solid rgba(169,123,255,.4);white-space:nowrap">🔀 نوّع</button>
      <button class="sim-btn" onclick="RRSim.openAsk()" style="flex:1;display:flex;align-items:center;justify-content:center;gap:6px;padding:12px;border-radius:14px;font-size:12.5px;font-weight:800;color:#9fd0ff;background:rgba(127,182,255,.12);border:1px solid rgba(127,182,255,.4)">${riseSVG(20,"idle")} اسأل Risk</button>
      <button class="sim-btn" onclick="RRSim.advance()" style="padding:12px 20px;border-radius:14px;font-size:15px;font-weight:800;color:#04121a;background:linear-gradient(135deg,#9fd0ff,#7fb6ff);box-shadow:0 8px 26px rgba(127,182,255,.4);white-space:nowrap">التالي ←</button></div>`;

    return `<div style="height:100%;display:flex;flex-direction:column;animation:sim-fade .4s both">
      ${backBar("المرحلة ٣ · السوق الحيّ")}
      <div class="sim-scroll" style="flex:1;overflow-y:auto;overflow-x:hidden">
        ${head}${evt}${coach}${summary}${list}${bottom}
      </div></div>`;
  }
  function viewDone(d) {
    const pos = d.pl >= 0;
    return `<div style="height:100%;display:flex;flex-direction:column;animation:sim-fade .6s both">
      ${backBar("المرحلة ٣ · النتائج والإحصاءات")}
      <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:8px 22px 24px;text-align:center;overflow-y:auto">
      <div style="font-size:64px;animation:sim-pop .6s both">${pos?"🏆":"📊"}</div>
      <div style="font-size:14px;color:#9fb2d4;margin-top:10px;font-weight:600">اكتملت المحاكاة · ${S.track.length-1} شهرًا</div>
      <div style="font-size:34px;font-weight:800;margin-top:6px;color:${pos?"#4ff0b6":"#ff7d9c"};direction:ltr;animation:sim-up .6s .2s both">${riyal(d.netWorth)}</div>
      <div style="font-size:15px;font-weight:700;color:${pos?"#4ff0b6":"#ff7d9c"}">${pos?"ربح":"خسارة"} ${pct((d.pl/d.start)*100)}</div>
      <div style="width:100%;max-width:320px;margin-top:18px;animation:sim-up .6s .4s both">${sparkSVG(S.track,80)}</div>
      <div style="display:flex;gap:10px;width:100%;max-width:320px;margin-top:16px">
        ${meterHTML("المخاطرة النهائية",d.risk,d.risk>66?"#ff7d9c":d.risk>33?"#ffd45e":"#4ff0b6")}
        ${meterHTML("التنويع النهائي",d.divScore,"#4ff0b6")}</div>
      <div style="display:flex;justify-content:space-around;width:100%;max-width:320px;margin-top:14px;padding:12px;border-radius:16px;background:rgba(10,16,30,.6);border:1px solid rgba(120,180,255,.15)">
        <div><div style="font-size:11px;color:#7f92b8">رأس المال</div><div style="font-size:15px;font-weight:800;direction:ltr">${riyal(d.start)}</div></div>
        <div><div style="font-size:11px;color:#7f92b8">صافي الربح/الخسارة</div><div style="font-size:15px;font-weight:800;direction:ltr;color:${pos?"#4ff0b6":"#ff7d9c"}">${(pos?"+":"")+riyal(d.pl)}</div></div></div>
      <button class="sim-btn" onclick="RRSim.restart()" style="margin-top:20px;padding:14px 40px;border-radius:16px;font-size:16px;font-weight:800;color:#04121a;background:linear-gradient(135deg,#7dffd0,#4ff0b6);box-shadow:0 10px 30px rgba(79,240,182,.4);animation:sim-up .6s .5s both">محاكاة جديدة</button>
      <button class="sim-btn" onclick="RRSim.finishToDashboard()" style="margin-top:10px;padding:13px 40px;border-radius:16px;font-size:15px;font-weight:700;color:#dbe9ff;background:rgba(127,182,255,.14);border:1px solid rgba(127,182,255,.4)">العودة إلى اللوحة الرئيسية ←</button>
      </div></div>`;
  }
  function viewAsk(d) {
    if (!S.askOpen || S.screen !== "market") return "";
    const msgs = S.chat.length === 0
      ? `<div style="text-align:center;color:#6d84ab;margin-top:20px"><div style="font-size:32px;margin-bottom:10px">💬</div>
         <div style="font-size:13px;line-height:1.7;max-width:320px;margin:0 auto">اسألني عن أي شيء في السوق أو محفظتك — الفائدة، التضخم، الذهب، المخاطرة، التنويع… أجيبك باختصار مع ذكر المصدر، ويمكنك طلب «المزيد من التفاصيل».</div></div>`
      : S.chat.map((m, k) => `<div style="display:flex;gap:8px;flex-direction:${m.role==="you"?"row-reverse":"row"}">
          ${m.role==="risk"?riseSVG(24,"idle"):""}
          <div style="max-width:80%;padding:10px 13px;border-radius:14px;font-size:12.5px;line-height:1.7;background:${m.role==="you"?"rgba(127,182,255,.16)":"rgba(255,255,255,.05)"};border:1px solid ${m.role==="you"?"rgba(127,182,255,.3)":"rgba(255,255,255,.1)"};color:${m.role==="you"?"#dbeaff":"#c8d6ef"}">
            <div style="white-space:pre-line">${esc(m.text)}</div>
            ${m.role==="risk"&&m.src?`<div style="margin-top:7px;font-size:10.5px;font-weight:700;color:#6d84ab;direction:ltr;text-align:right">المصدر: ${esc(m.src)}</div>`:""}
            ${m.role==="risk"&&m.more?`<button class="sim-btn" onclick="RRSim.expandMsg(${k})" style="margin-top:8px;padding:5px 12px;border-radius:999px;font-size:11px;font-weight:700;color:#9fd0ff;background:rgba(127,182,255,.1);border:1px solid rgba(127,182,255,.28)">المزيد من التفاصيل ↓</button>`:""}</div></div>`).join("");
    const suggestions = S.chat.length === 0
      ? `<div style="display:flex;gap:7px;flex-wrap:wrap;padding:0 16px 10px">${SUGGESTIONS.map((s)=>`<button class="sim-btn" onclick="RRSim.askRisk('${s.replace(/'/g,"\\'")}')" style="padding:7px 11px;border-radius:999px;font-size:11px;font-weight:600;color:#9fd0ff;background:rgba(127,182,255,.08);border:1px solid rgba(127,182,255,.25)">${s}</button>`).join("")}</div>` : "";
    return `<div onclick="RRSim.closeAsk()" style="position:absolute;inset:0;z-index:80;display:flex;align-items:flex-end;justify-content:center;background:rgba(3,5,12,.6);backdrop-filter:blur(4px);animation:sim-fade .25s both">
      <div onclick="event.stopPropagation()" style="width:100%;height:76%;display:flex;flex-direction:column;background:linear-gradient(180deg,#0d1526,#0a0f1e);border-radius:22px 22px 0 0;border:1px solid rgba(127,182,255,.25);border-bottom:none;box-shadow:0 -20px 60px rgba(0,0,0,.5);animation:sim-up .35s both">
        <div style="display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid rgba(255,255,255,.08)">
          ${riseSVG(30,"idle")}<div style="flex:1"><div style="font-size:15px;font-weight:800">اسأل Risk</div><div style="font-size:11px;color:#7f92b8">مرشدك التعليمي · يشرح ولا يوصي</div></div>
          <button class="sim-btn" onclick="RRSim.closeAsk()" style="width:32px;height:32px;border-radius:999px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);color:#9fb2d4;font-size:15px">✕</button></div>
        <div id="sim-chat" style="flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:12px">${msgs}</div>
        ${suggestions}
        <div style="display:flex;gap:8px;padding:12px 14px;border-top:1px solid rgba(255,255,255,.08)">
          <input id="sim-draft" type="text" value="${esc(S.draft)}" placeholder="اكتب سؤالك…" oninput="RRSim.setDraft(this.value)" onkeydown="if(event.key==='Enter')RRSim.askRisk()" style="flex:1;padding:12px 14px;border-radius:12px;font-size:14px;background:rgba(255,255,255,.05);border:1px solid rgba(127,182,255,.25);color:#eaf3ff;outline:none">
          <button class="sim-btn" onclick="RRSim.askRisk()" style="padding:0 20px;border-radius:12px;font-size:14px;font-weight:800;color:#04121a;background:linear-gradient(135deg,#9fd0ff,#7fb6ff)">إرسال</button></div></div></div>`;
  }

  function view() {
    const d = derive();
    let body = "";
    if (S.screen === "budget") body = viewBudget();
    else if (S.screen === "pick") body = viewPick();
    else if (S.screen === "market") body = viewMarket(d);
    else if (S.screen === "done") body = viewDone(d);
    const toastHTML = S.toast ? `<div style="position:absolute;top:16px;left:50%;z-index:90;transform:translateX(-50%);padding:9px 18px;border-radius:999px;animation:sim-toastIn 2.6s ease-out both;pointer-events:none;background:rgba(8,12,22,.92);backdrop-filter:blur(10px);font-size:13px;font-weight:700;border:1px solid ${S.toast.kind==="warn"?"rgba(255,180,94,.5)":S.toast.kind==="ok"?"rgba(79,240,182,.5)":"rgba(120,180,255,.4)"};color:${S.toast.kind==="warn"?"#ffc45e":S.toast.kind==="ok"?"#9ff5d5":"#c3d6f7"}">${esc(S.toast.text)}</div>` : "";
    const bg = `radial-gradient(130% 100% at 50% -10%, ${rgba(d.accent,.18)} 0%, #0b1020 46%, #05070e 100%)`;
    return `<div style="position:absolute;inset:0;padding-top:42px;background:${bg};transition:background 800ms">${toastHTML}${body}${viewAsk(d)}</div>`;
  }

  function render() {
    if (!root) return;
    const prevScroll = (root.querySelector(".sim-scroll") || {}).scrollTop || 0;
    root.innerHTML = view();
    const sc = root.querySelector(".sim-scroll"); if (sc) sc.scrollTop = prevScroll;
    const chat = root.querySelector("#sim-chat"); if (chat) chat.scrollTop = chat.scrollHeight;
    if (S._focusDraft) { const el = root.querySelector("#sim-draft"); if (el) { el.focus(); try { el.setSelectionRange(el.value.length, el.value.length); } catch (e) {} } S._focusDraft = false; }
  }

  function mount(rootEl, options) { root = rootEl; opts = options || {}; init(); render(); }

  return {
    mount: mount,
    pickBudget, onCustomBudget, gotoPick, gotoBudget, toggleChosen, beginSim,
    trade, tradePct, sellAll, setWeight, diversify, advance,
    dismissExplain, dismissBrief, toggleDetail, toggleMute,
    openAsk, closeAsk, setDraft, askRisk, expandMsg,
    restart, exit, finishToDashboard,
  };
})();