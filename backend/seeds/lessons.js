'use strict';
/**
 * Learning lessons — the five original Risk & Rise lessons (ported from
 * App.script.js `lessons`) plus eight additional lessons covering the topics
 * required by the brief (stocks, bonds, sukuk, real estate, gold, funds,
 * inflation/interest rates, market cycles & portfolio management).
 * All content is bilingual (EN / AR).
 */
module.exports = [
  {
    slug: 'fundamentals', position: 1, competency: 'fundamentals', icon: '📘',
    topic_en: 'Fundamentals', topic_ar: 'أساسيات الاستثمار',
    title_en: 'What is investing?', title_ar: 'ما هو الاستثمار؟',
    head_en: 'Owning a slice of growth', head_ar: 'امتلاك حصة من النمو',
    body_en: 'Investing means putting money into assets (stocks, bonds, funds) that can grow over time — trading short-term certainty for long-term potential.',
    body_ar: 'الاستثمار يعني وضع المال في أصول (أسهم، سندات، صناديق) يمكن أن تنمو مع الوقت — مقايضة اليقين قصير الأجل بإمكانات طويلة الأجل.',
    personal_en: "At your level, the key mindset shift is thinking in years, not days. Time is the investor's biggest advantage.",
    personal_ar: 'في مستواك، التحوّل الذهني الأهم هو التفكير بالسنوات لا بالأيام. الوقت هو أكبر ميزة للمستثمر.',
    exercise_prompt_en: 'Split SAR 10,000 across three assets to build your first balanced starter mix.',
    exercise_prompt_ar: 'وزّع 10,000 ريال على ثلاثة أصول لبناء أول مزيج متوازن لك.',
    quiz_pool: [
      { q_en: 'Investing is best thought of as…', q_ar: 'يُفهم الاستثمار على أنه…',
        opts: [
          { en: 'A way to get rich this week', ar: 'وسيلة للثراء خلال أسبوع', correct: false },
          { en: 'Owning assets that grow over time', ar: 'امتلاك أصول تنمو مع الوقت', correct: true },
          { en: 'Guaranteed profit', ar: 'ربح مضمون', correct: false }
        ],
        right_en: 'Correct — investing is long-term ownership of growth, not a quick win.',
        right_ar: 'صحيح — الاستثمار امتلاك للنمو على المدى الطويل، وليس مكسباً سريعاً.',
        wrong_en: 'Investing is long-term ownership of growing assets — not a guaranteed or quick win.',
        wrong_ar: 'الاستثمار امتلاك طويل الأجل لأصول نامية — وليس ربحاً مضموناً أو سريعاً.' },
      { q_en: "You have SAR 5,000 you won't need for 10 years. The smartest first move is to…",
        q_ar: 'لديك 5,000 ريال لن تحتاجها لعشر سنوات. أذكى خطوة أولى هي…',
        opts: [
          { en: 'Put it all in one stock a friend hyped', ar: 'وضعها كلها في سهم واحد روّج له صديق', correct: false },
          { en: 'Invest in a diversified fund and let it compound', ar: 'استثمارها في صندوق متنوّع وتركها تتراكم', correct: true },
          { en: 'Keep it in cash so it never drops', ar: 'إبقاؤها نقداً كي لا تنخفض أبداً', correct: false }
        ],
        right_en: 'Right — a long horizon plus diversified, compounding growth is the core of investing.',
        right_ar: 'صحيح — الأفق الطويل مع النمو المتنوّع المتراكم هو جوهر الاستثمار.',
        wrong_en: 'With a 10-year horizon, diversified compounding growth beats a single hot tip or idle cash.',
        wrong_ar: 'مع أفق عشر سنوات، يتفوّق النمو المتنوّع المتراكم على نصيحة ساخنة واحدة أو نقد خامل.' },
      { q_en: 'A colleague doubled their money in a month on a meme stock. The wise takeaway is…',
        q_ar: 'ضاعف زميل أمواله في شهر عبر «سهم رائج». الدرس الحكيم هو…',
        opts: [
          { en: 'Copy them with your savings immediately', ar: 'تقليده فوراً بمدّخراتك', correct: false },
          { en: "That's speculation and luck — not a repeatable strategy", ar: 'تلك مضاربة وحظ — لا استراتيجية قابلة للتكرار', correct: true },
          { en: 'Borrow money to catch up', ar: 'اقتراض المال للّحاق به', correct: false }
        ],
        right_en: "Exactly — one lucky run isn't a strategy you can rely on.",
        right_ar: 'تماماً — مكسب محظوظ واحد ليس استراتيجية يمكن الاعتماد عليها.',
        wrong_en: "A single lucky, speculative win isn't a repeatable strategy — don't chase it with your savings.",
        wrong_ar: 'مكسب مضاربي محظوظ واحد ليس استراتيجية قابلة للتكرار — لا تطارده بمدّخراتك.' }
    ]
  },
  {
    slug: 'risk-management', position: 2, competency: 'risk', icon: '⚖️',
    topic_en: 'Risk Management', topic_ar: 'إدارة المخاطر',
    title_en: "Don't bet the farm", title_ar: 'لا تخاطر بكل شيء',
    head_en: "Don't put all eggs in one basket", head_ar: 'لا تضع كل البيض في سلّة واحدة',
    body_en: 'Concentration risk is when too much money sits in one stock or sector. If it falls, your whole portfolio falls with it.',
    body_ar: 'مخاطر التركّز هي أن يجلس مال كثير في سهم أو قطاع واحد. وإذا هبط، هبطت محفظتك كلها معه.',
    personal_en: "A single asset crashing 60% barely stings if it's only 8% of your portfolio. That's risk sizing.",
    personal_ar: 'انهيار أصل واحد 60% لا يؤلم كثيراً إذا كان 8% فقط من محفظتك. هذا هو تحجيم المخاطر.',
    exercise_prompt_en: 'Re-balance SAR 10,000 so no single asset dominates — aim for a lower-risk spread.',
    exercise_prompt_ar: 'أعد توازن 10,000 ريال بحيث لا يهيمن أصل واحد — استهدف توزيعاً أقل مخاطرة.',
    quiz_pool: [
      { q_en: "You're about to put 90% of your savings into one stock you love. A risk-managed move is to…",
        q_ar: 'أنت على وشك وضع 90% من مدّخراتك في سهم واحد تحبّه. الخطوة المُدارة للمخاطر هي…',
        opts: [
          { en: 'Go all-in — conviction is everything', ar: 'المخاطرة بكل شيء — القناعة هي كل شيء', correct: false },
          { en: "Cap it at a smaller share so one loss can't sink you", ar: 'تحديد حصّة أصغر كي لا تُغرقك خسارة واحدة', correct: true },
          { en: 'Wait for it to fall 50%, then go all-in', ar: 'الانتظار حتى يهبط 50% ثم المخاطرة بكل شيء', correct: false }
        ],
        right_en: 'Right — sizing the position so no single loss is fatal is the heart of risk management.',
        right_ar: 'صحيح — تحجيم المركز بحيث لا تكون أي خسارة قاتلة هو جوهر إدارة المخاطر.',
        wrong_en: "Risk management means sizing positions so one bad outcome can't wipe you out — cap the bet.",
        wrong_ar: 'إدارة المخاطر تعني تحجيم المراكز بحيث لا تمحوك نتيجة سيئة واحدة — حُدّ من حجم الرهان.' },
      { q_en: 'Your portfolio is down 15% and you feel anxious every day. The healthiest response is to…',
        q_ar: 'محفظتك منخفضة 15% وتشعر بالقلق كل يوم. أسلم استجابة هي…',
        opts: [
          { en: 'Sell everything to stop the stress', ar: 'بيع كل شيء لإيقاف التوتّر', correct: false },
          { en: 'Check your position sizes fit your risk tolerance, then hold', ar: 'التأكّد من أن أحجام مراكزك تناسب تحمّلك للمخاطر ثم الاحتفاظ', correct: true },
          { en: 'Double down to win it back faster', ar: 'المضاعفة لاستعادتها أسرع', correct: false }
        ],
        right_en: 'Correct — daily anxiety is a sign your risk is too high; adjust sizing, don\'t panic-sell.',
        right_ar: 'صحيح — القلق اليومي إشارة إلى أن مخاطرتك مرتفعة؛ عدّل التحجيم ولا تبع بذعر.',
        wrong_en: 'Constant anxiety signals oversized risk. Right-size to your tolerance rather than panic-selling or doubling down.',
        wrong_ar: 'القلق المستمر يشير إلى مخاطرة مفرطة. اضبط الحجم وفق تحمّلك بدل البيع الذعري أو المضاعفة.' },
      { q_en: 'Which choice takes the LEAST risk of a catastrophic, unrecoverable loss?',
        q_ar: 'أي خيار ينطوي على أقل مخاطرة لخسارة كارثية لا يمكن تعويضها؟',
        opts: [
          { en: '100% in one high-growth stock', ar: '100% في سهم واحد عالي النمو', correct: false },
          { en: 'A mix sized so no single loss is fatal', ar: 'مزيج محجّم بحيث لا تكون أي خسارة قاتلة', correct: true },
          { en: 'All savings into one crypto coin', ar: 'كل المدّخرات في عملة رقمية واحدة', correct: false }
        ],
        right_en: 'Exactly — spreading and sizing risk is what prevents a knockout blow.',
        right_ar: 'تماماً — توزيع المخاطر وتحجيمها هو ما يمنع الضربة القاضية.',
        wrong_en: 'Concentrating everything in one bet risks a fatal loss; a sized, spread mix protects you.',
        wrong_ar: 'تركيز كل شيء في رهان واحد يخاطر بخسارة قاتلة؛ والمزيج المحجّم الموزّع يحميك.' }
    ]
  },
  {
    slug: 'diversification', position: 3, competency: 'diversification', icon: '🧩',
    topic_en: 'Diversification', topic_ar: 'التنويع',
    title_en: 'Spreading smartly', title_ar: 'التوزيع بذكاء',
    head_en: 'Diversification, done right', head_ar: 'التنويع الصحيح',
    body_en: "Good diversification spreads across assets that don't all move together — so a fall in one is cushioned by others.",
    body_ar: 'التنويع الجيد يوزّع على أصول لا تتحرّك جميعها معاً — فيخفّف هبوط أحدها بقيّتها.',
    personal_en: "Owning 10 tech stocks isn't diversified — they move together. Mixing sectors and asset types is what counts.",
    personal_ar: 'امتلاك 10 أسهم تقنية ليس تنويعاً — فهي تتحرّك معاً. المهم مزج القطاعات وأنواع الأصول.',
    exercise_prompt_en: "Allocate SAR 10,000 across assets that won't all crash at the same time.",
    exercise_prompt_ar: 'وزّع 10,000 ريال على أصول لن تنهار جميعها في الوقت نفسه.',
    quiz_pool: [
      { q_en: 'Which portfolio is genuinely diversified?', q_ar: 'أي محفظة متنوّعة فعلاً؟',
        opts: [
          { en: '10 different tech stocks', ar: '10 أسهم تقنية مختلفة', correct: false },
          { en: 'Stocks + bonds + gold across sectors', ar: 'أسهم + سندات + ذهب عبر قطاعات', correct: true },
          { en: 'One big index bought twice', ar: 'مؤشر واحد كبير اشتُري مرّتين', correct: false }
        ],
        right_en: "Right — mixing asset types and sectors that don't move together is real diversification.",
        right_ar: 'صحيح — مزج أنواع الأصول والقطاعات التي لا تتحرّك معاً هو التنويع الحقيقي.',
        wrong_en: "Real diversification mixes asset types and sectors that don't all rise and fall together.",
        wrong_ar: 'التنويع الحقيقي يمزج أنواع أصول وقطاعات لا تصعد وتهبط جميعها معاً.' },
      { q_en: "You own 10 tech stocks. Why isn't that well diversified?",
        q_ar: 'تملك 10 أسهم تقنية. لماذا لا يُعدّ ذلك تنويعاً جيداً؟',
        opts: [
          { en: 'It is — 10 stocks is plenty', ar: 'إنه كذلك — 10 أسهم تكفي', correct: false },
          { en: "They tend to move together, so they don't offset each other", ar: 'تميل للتحرّك معاً، فلا يعوّض بعضها بعضاً', correct: true },
          { en: 'Because tech is always risky', ar: 'لأن التقنية دائماً محفوفة بالمخاطر', correct: false }
        ],
        right_en: "Correct — assets that move together don't cushion each other; that's not diversification.",
        right_ar: 'صحيح — الأصول التي تتحرّك معاً لا تخفّف عن بعضها؛ وهذا ليس تنويعاً.',
        wrong_en: "Ten tech names tend to rise and fall together, so they don't offset one another — that's still concentrated.",
        wrong_ar: 'عشرة أسماء تقنية تميل للصعود والهبوط معاً، فلا يعوّض بعضها بعضاً — وهذا يبقى تركّزاً.' },
      { q_en: 'A sector in your mix crashes 40%, but your whole portfolio only dips 8%. Why?',
        q_ar: 'ينهار قطاع في مزيجك 40%، لكن محفظتك كلها تنخفض 8% فقط. لماذا؟',
        opts: [
          { en: 'Pure luck', ar: 'محض حظ', correct: false },
          { en: "Diversification spread risk across assets that didn't all fall together", ar: 'وزّع التنويع المخاطر على أصول لم تهبط جميعها معاً', correct: true },
          { en: "The crash wasn't real", ar: 'لم يكن الانهيار حقيقياً', correct: false }
        ],
        right_en: 'Exactly — that cushioning effect is diversification doing its job.',
        right_ar: 'تماماً — هذا التخفيف هو التنويع يؤدّي عمله.',
        wrong_en: "The small dip is diversification at work: uncorrelated assets absorbed the sector's crash.",
        wrong_ar: 'الانخفاض الصغير هو التنويع في العمل: أصول غير مترابطة امتصّت انهيار القطاع.' }
    ]
  },
  {
    slug: 'market-behavior', position: 4, competency: 'market', icon: '📊',
    topic_en: 'Market Behavior', topic_ar: 'سلوك السوق',
    title_en: 'Fear & greed', title_ar: 'الخوف والطمع',
    head_en: 'Markets are driven by emotion', head_ar: 'العواطف تحرّك الأسواق',
    body_en: 'Prices swing on sentiment as much as fundamentals. Understanding fear and greed helps you avoid buying high and selling low.',
    body_ar: 'تتأرجح الأسعار بالمعنويات بقدر الأساسيات. وفهم الخوف والطمع يساعدك على تجنّب الشراء بسعر مرتفع والبيع بمنخفض.',
    personal_en: 'The hardest trades feel wrong: buying when others panic, trimming when others celebrate. Discipline beats instinct.',
    personal_ar: 'أصعب القرارات تبدو خاطئة: الشراء حين يذعر الآخرون، والتقليص حين يحتفلون. الانضباط يتفوّق على الغريزة.',
    exercise_prompt_en: "Set an allocation you'd be comfortable holding through both a boom and a crash.",
    exercise_prompt_ar: 'اضبط توزيعاً ترتاح للاحتفاظ به في الازدهار والانهيار معاً.',
    quiz_pool: [
      { q_en: 'The market is euphoric and everyone is buying. A disciplined investor…',
        q_ar: 'السوق في نشوة والجميع يشتري. المستثمر المنضبط…',
        opts: [
          { en: 'Chases the rally with everything', ar: 'يطارد الصعود بكل ما يملك', correct: false },
          { en: 'Stays measured and manages risk', ar: 'يبقى متّزناً ويدير المخاطر', correct: true },
          { en: 'Sells all their assets in fear', ar: 'يبيع كل أصوله خوفاً', correct: false }
        ],
        right_en: 'Correct — discipline means not getting swept up in euphoria.',
        right_ar: 'صحيح — الانضباط يعني ألا تنجرف مع النشوة.',
        wrong_en: 'Discipline means staying measured — not chasing euphoria or panicking.',
        wrong_ar: 'الانضباط يعني البقاء متّزناً — لا مطاردة النشوة ولا الذعر.' },
      { q_en: "Headlines scream 'MARKET CRASH — SELL NOW!'. Your first move is to…",
        q_ar: 'تصرخ العناوين «انهيار السوق — بِع الآن!». خطوتك الأولى هي…',
        opts: [
          { en: 'Sell immediately to feel safe', ar: 'البيع فوراً للشعور بالأمان', correct: false },
          { en: 'Pause, revisit your plan, and avoid reacting to fear', ar: 'التمهّل ومراجعة خطتك وتجنّب ردّ فعل الخوف', correct: true },
          { en: "Buy the most-hyped 'safe' stock", ar: 'شراء السهم «الآمن» الأكثر رواجاً', correct: false }
        ],
        right_en: 'Right — reacting to headlines is how investors buy high and sell low; stick to the plan.',
        right_ar: 'صحيح — ردّ الفعل على العناوين هو كيف يشتري المستثمرون بسعر مرتفع ويبيعون بمنخفض؛ التزم بالخطة.',
        wrong_en: 'Fear-driven selling on headlines usually locks in losses. Pause and follow your plan instead.',
        wrong_ar: 'البيع بدافع الخوف على العناوين يثبّت الخسائر عادةً. تمهّل واتبع خطتك بدلاً من ذلك.' },
      { q_en: "Everyone is buying a soaring stock 'before it's too late.' That urge is…",
        q_ar: 'الجميع يشتري سهماً محلّقاً «قبل فوات الأوان». هذا الاندفاع هو…',
        opts: [
          { en: 'A reliable buy signal', ar: 'إشارة شراء موثوقة', correct: false },
          { en: 'FOMO — an emotional driver, not analysis', ar: 'خوف الفوات — دافع عاطفي لا تحليل', correct: true },
          { en: 'Proof the stock is safe', ar: 'دليل على أن السهم آمن', correct: false }
        ],
        right_en: 'Exactly — FOMO is emotion, not evidence; it often marks the top.',
        right_ar: 'تماماً — خوف الفوات عاطفة لا دليل؛ وغالباً ما يشير إلى القمة.',
        wrong_en: "That's FOMO — an emotional pull, not analysis. Crowd excitement isn't a reason to buy.",
        wrong_ar: 'هذا خوف الفوات — جذب عاطفي لا تحليل. حماس الجموع ليس سبباً للشراء.' }
    ]
  },
  {
    slug: 'long-term', position: 5, competency: 'longterm', icon: '⏳',
    topic_en: 'Long-Term Investing', topic_ar: 'الاستثمار طويل الأجل',
    title_en: 'Time in the market', title_ar: 'الوقت في السوق',
    head_en: 'Compounding rewards patience', head_ar: 'التراكم يكافئ الصبر',
    body_en: 'Small, steady gains compound powerfully over years. Time in the market usually beats trying to time the market.',
    body_ar: 'المكاسب الصغيرة الثابتة تتراكم بقوة عبر السنين. والوقت في السوق يتفوّق عادةً على محاولة توقيته.',
    personal_en: "Missing just the market's best few days can halve long-run returns — which is why staying invested matters.",
    personal_ar: 'تفويت أفضل بضعة أيام في السوق قد يخفض العوائد طويلة الأجل إلى النصف — لذلك يهمّ البقاء مستثمراً.',
    exercise_prompt_en: 'Build a mix you could hold for 10 years without losing sleep.',
    exercise_prompt_ar: 'ابنِ مزيجاً يمكنك الاحتفاظ به عشر سنوات دون قلق.',
    quiz_pool: [
      { q_en: "'Time in the market beats timing the market' means…", q_ar: '«الوقت في السوق يتفوّق على توقيت السوق» تعني…',
        opts: [
          { en: 'Trade as often as possible', ar: 'تداول بأكبر قدر ممكن', correct: false },
          { en: 'Staying invested steadily tends to win', ar: 'البقاء مستثمراً بثبات يميل إلى الفوز', correct: true },
          { en: 'Only invest at the perfect moment', ar: 'استثمر في اللحظة المثالية فقط', correct: false }
        ],
        right_en: 'Correct — steady, long-term investing usually beats trying to time entries.',
        right_ar: 'صحيح — الاستثمار الثابت طويل الأجل يتفوّق عادةً على محاولة توقيت الدخول.',
        wrong_en: 'It means staying invested steadily tends to beat trying to time the market.',
        wrong_ar: 'تعني أن البقاء مستثمراً بثبات يتفوّق عادةً على محاولة توقيت السوق.' },
      { q_en: "Over 10 years, missing just the market's 10 best days would most likely…",
        q_ar: 'على مدى 10 سنوات، تفويت أفضل 10 أيام في السوق سيؤدّي على الأرجح إلى…',
        opts: [
          { en: 'Barely change your returns', ar: 'تغيير عوائدك بالكاد', correct: false },
          { en: 'Roughly halve your long-run returns', ar: 'خفض عوائدك طويلة الأجل إلى النصف تقريباً', correct: true },
          { en: 'Double your returns', ar: 'مضاعفة عوائدك', correct: false }
        ],
        right_en: 'Right — the best days cluster near the worst; leaving means missing the rebound.',
        right_ar: 'صحيح — أفضل الأيام تتجمّع قرب أسوأها؛ والخروج يعني تفويت الارتداد.',
        wrong_en: 'The strongest days often follow the worst — miss them and long-run returns can roughly halve.',
        wrong_ar: 'غالباً ما تلي أقوى الأيام أسوأها — تفويتها قد يخفض العوائد طويلة الأجل إلى النصف تقريباً.' },
      { q_en: 'Markets fall 20% and you have a 15-year horizon. The long-term move is to…',
        q_ar: 'تهبط الأسواق 20% ولديك أفق 15 عاماً. الخطوة طويلة الأجل هي…',
        opts: [
          { en: "Sell and wait for 'certainty'", ar: 'البيع وانتظار «اليقين»', correct: false },
          { en: 'Keep investing on your plan — downturns are part of the journey', ar: 'مواصلة الاستثمار وفق خطتك — الانخفاضات جزء من الرحلة', correct: true },
          { en: 'Stop investing for good', ar: 'التوقّف عن الاستثمار نهائياً', correct: false }
        ],
        right_en: 'Exactly — with a long horizon, downturns are buying opportunities, not exits.',
        right_ar: 'تماماً — مع أفق طويل، الانخفاضات فرص شراء لا مخارج.',
        wrong_en: "With 15 years ahead, staying invested through the dip beats selling for a 'certainty' that never comes.",
        wrong_ar: 'مع 15 عاماً أمامك، البقاء مستثمراً خلال الهبوط أفضل من البيع بحثاً عن «يقين» لا يأتي أبداً.' }
    ]
  },

  /* ---------- additional required topics ---------- */
  {
    slug: 'stocks', position: 6, competency: 'assets', icon: '🏢',
    topic_en: 'Stocks', topic_ar: 'الأسهم',
    title_en: 'Owning a piece of a business', title_ar: 'امتلاك جزء من شركة',
    head_en: 'A share is a share of a company', head_ar: 'السهم حصّة في شركة',
    body_en: 'A stock is part-ownership of a real business. Its price follows profits and expectations, so returns are higher over time but far bumpier than bonds or sukuk.',
    body_ar: 'السهم ملكية جزئية في شركة حقيقية. يتبع سعره الأرباح والتوقّعات، فعوائده أعلى مع الوقت لكنها أكثر تقلّباً بكثير من السندات أو الصكوك.',
    personal_en: 'Stocks reward patience, not prediction. Judge them over years of earnings, not days of headlines.',
    personal_ar: 'الأسهم تكافئ الصبر لا التنبؤ. احكم عليها بسنوات من الأرباح لا بأيام من العناوين.',
    exercise_prompt_en: 'Give stocks a weight you could still hold calmly after a 30% drawdown.',
    exercise_prompt_ar: 'امنح الأسهم وزناً تستطيع الاحتفاظ به بهدوء بعد انخفاض 30%.',
    quiz_pool: [
      { q_en: 'Buying a stock means you…', q_ar: 'شراء السهم يعني أنك…',
        opts: [
          { en: 'Lend money to a company at fixed interest', ar: 'تُقرض شركة بفائدة ثابتة', correct: false },
          { en: 'Own a small share of that company', ar: 'تملك حصّة صغيرة من تلك الشركة', correct: true },
          { en: 'Are guaranteed a dividend', ar: 'تضمن توزيع أرباح', correct: false }
        ],
        right_en: 'Correct — a share is part-ownership, with the profits and the risks that come with it.',
        right_ar: 'صحيح — السهم ملكية جزئية بما فيها من أرباح ومخاطر.',
        wrong_en: 'Lending at fixed interest describes a bond. A stock is ownership of the business itself.',
        wrong_ar: 'الإقراض بفائدة ثابتة يصف السند. أما السهم فهو ملكية للشركة نفسها.' }
    ]
  },
  {
    slug: 'bonds-sukuk', position: 7, competency: 'assets', icon: '🏦',
    topic_en: 'Bonds & Sukuk', topic_ar: 'السندات والصكوك',
    title_en: 'Lending instead of owning', title_ar: 'الإقراض بدل التملّك',
    head_en: 'Steadier income, smaller swings', head_ar: 'دخل أثبت وتقلّبات أصغر',
    body_en: 'A bond lends money for interest. A sukuk is a Shariah-compliant certificate representing a share in an asset and the income it produces. Both move inversely to interest rates.',
    body_ar: 'السند يقرض المال مقابل فائدة. أما الصك فشهادة متوافقة مع الشريعة تمثّل حصّة في أصل وعائده. وكلاهما يتحرّك عكس أسعار الفائدة.',
    personal_en: 'When rates rise, existing bonds and sukuk fall — the older, lower payout becomes less attractive.',
    personal_ar: 'حين ترتفع الفائدة تهبط السندات والصكوك القائمة — لأن عائدها الأقدم الأدنى يصبح أقل جاذبية.',
    exercise_prompt_en: 'Use bonds/sukuk as the ballast of the mix — how much stability do you want?',
    exercise_prompt_ar: 'استخدم السندات/الصكوك كثِقل موازن للمزيج — كم من الاستقرار تريد؟',
    quiz_pool: [
      { q_en: 'Interest rates rise sharply. Existing bonds most likely…', q_ar: 'ترتفع أسعار الفائدة بحدّة. السندات القائمة على الأرجح…',
        opts: [
          { en: 'Rise in price', ar: 'يرتفع سعرها', correct: false },
          { en: 'Fall in price', ar: 'ينخفض سعرها', correct: true },
          { en: 'Are unaffected', ar: 'لا تتأثّر', correct: false }
        ],
        right_en: 'Correct — new bonds pay more, so older, lower-yielding ones are worth less.',
        right_ar: 'صحيح — السندات الجديدة تدفع أكثر، فتصبح القديمة الأقل عائداً أقل قيمة.',
        wrong_en: 'Bond prices move inversely to rates: when rates rise, existing bond prices fall.',
        wrong_ar: 'أسعار السندات تتحرّك عكس الفائدة: حين ترتفع الفائدة تنخفض أسعار السندات القائمة.' }
    ]
  },
  {
    slug: 'real-estate', position: 8, competency: 'assets', icon: '🏘️',
    topic_en: 'Real Estate', topic_ar: 'العقار',
    title_en: 'Property in a portfolio', title_ar: 'العقار داخل المحفظة',
    head_en: 'Slow-moving, rate-sensitive, income-producing', head_ar: 'بطيء الحركة، حسّاس للفائدة، مدرّ للدخل',
    body_en: 'Real estate produces rental income and can hedge inflation, but it is illiquid and highly sensitive to borrowing costs. Higher rates usually cool property prices.',
    body_ar: 'يدرّ العقار دخل إيجار وقد يقي من التضخّم، لكنه غير سائل وشديد الحساسية لتكلفة الاقتراض. وعادةً تبرّد الفائدة المرتفعة أسعار العقار.',
    personal_en: 'Property looks calm mostly because it is priced rarely — that is not the same as being low-risk.',
    personal_ar: 'يبدو العقار هادئاً لأن تسعيره نادر — وهذا ليس مرادفاً لانخفاض المخاطر.',
    exercise_prompt_en: 'Blend property with liquid assets so you are never forced to sell in a hurry.',
    exercise_prompt_ar: 'امزج العقار بأصول سائلة كي لا تُضطر للبيع على عجل.',
    quiz_pool: [
      { q_en: 'The biggest practical drawback of direct real estate is…', q_ar: 'أكبر عيب عملي للعقار المباشر هو…',
        opts: [
          { en: 'It never produces income', ar: 'أنه لا يدرّ دخلاً أبداً', correct: false },
          { en: 'It is illiquid — hard to sell quickly at a fair price', ar: 'أنه غير سائل — يصعب بيعه بسرعة بسعر عادل', correct: true },
          { en: 'It is unaffected by interest rates', ar: 'أنه لا يتأثر بأسعار الفائدة', correct: false }
        ],
        right_en: 'Right — illiquidity is the core trade-off of property.',
        right_ar: 'صحيح — انعدام السيولة هو المقايضة الجوهرية للعقار.',
        wrong_en: 'Property does produce income and is rate-sensitive; its defining drawback is illiquidity.',
        wrong_ar: 'العقار يدرّ دخلاً ويتأثر بالفائدة؛ وعيبه المميّز هو انعدام السيولة.' }
    ]
  },
  {
    slug: 'gold', position: 9, competency: 'assets', icon: '🥇',
    topic_en: 'Gold', topic_ar: 'الذهب',
    title_en: 'The classic safe haven', title_ar: 'الملاذ الآمن الكلاسيكي',
    head_en: 'Insurance, not an engine', head_ar: 'تأمين لا محرّك',
    body_en: 'Gold produces no income. It tends to rise when fear rises, when real interest rates fall, and when currencies weaken — which is exactly why it cushions a portfolio.',
    body_ar: 'الذهب لا يدرّ دخلاً. ويميل للارتفاع حين يرتفع الخوف، وحين تنخفض الفائدة الحقيقية، وحين تضعف العملات — ولهذا بالضبط يخفّف عن المحفظة.',
    personal_en: 'Treat gold as portfolio insurance sized in single digits, not as the growth engine.',
    personal_ar: 'تعامل مع الذهب كتأمين للمحفظة بنسبة أحادية الرقم، لا كمحرّك للنمو.',
    exercise_prompt_en: 'Add a modest gold sleeve and watch how it changes the mix during a shock.',
    exercise_prompt_ar: 'أضف شريحة ذهب متواضعة وراقب كيف تغيّر المزيج أثناء الصدمة.',
    quiz_pool: [
      { q_en: 'Gold usually performs best when…', q_ar: 'يؤدي الذهب أفضل ما لديه عادةً حين…',
        opts: [
          { en: 'Confidence and real rates are high', ar: 'ترتفع الثقة والفائدة الحقيقية', correct: false },
          { en: 'Fear is high and real rates fall', ar: 'يرتفع الخوف وتنخفض الفائدة الحقيقية', correct: true },
          { en: 'Company earnings are booming', ar: 'تزدهر أرباح الشركات', correct: false }
        ],
        right_en: 'Correct — gold is a fear and real-rate hedge, not an earnings play.',
        right_ar: 'صحيح — الذهب تحوّط ضد الخوف والفائدة الحقيقية، لا رهان على الأرباح.',
        wrong_en: 'Gold pays no income, so it shines when fear rises and real rates fall.',
        wrong_ar: 'الذهب لا يدفع دخلاً، لذا يلمع حين يرتفع الخوف وتنخفض الفائدة الحقيقية.' }
    ]
  },
  {
    slug: 'funds', position: 10, competency: 'assets', icon: '🧺',
    topic_en: 'Investment Funds', topic_ar: 'الصناديق الاستثمارية',
    title_en: 'Diversification in one purchase', title_ar: 'تنويع بشراء واحد',
    head_en: 'One ticket, many holdings', head_ar: 'تذكرة واحدة، حيازات كثيرة',
    body_en: 'A fund pools money from many investors into a basket of assets. It is the simplest way for a beginner to get instant diversification — at the cost of an annual fee.',
    body_ar: 'يجمع الصندوق أموال مستثمرين كثر في سلّة أصول. وهو أبسط طريقة للمبتدئ للحصول على تنويع فوري — مقابل رسوم سنوية.',
    personal_en: 'Fees compound against you exactly like returns compound for you. Check them.',
    personal_ar: 'الرسوم تتراكم ضدّك تماماً كما تتراكم العوائد لصالحك. تحقّق منها.',
    exercise_prompt_en: 'Use a fund as your core holding, then add satellites around it.',
    exercise_prompt_ar: 'اجعل الصندوق حيازتك الأساسية ثم أضف حولها أقماراً.',
    quiz_pool: [
      { q_en: 'The main beginner advantage of a fund is…', q_ar: 'الميزة الرئيسية للصندوق للمبتدئ هي…',
        opts: [
          { en: 'It guarantees a profit', ar: 'أنه يضمن ربحاً', correct: false },
          { en: 'Instant diversification in a single purchase', ar: 'تنويع فوري بشراء واحد', correct: true },
          { en: 'It removes all market risk', ar: 'أنه يزيل كل مخاطر السوق', correct: false }
        ],
        right_en: 'Right — one purchase spreads you across many holdings.',
        right_ar: 'صحيح — شراء واحد يوزّعك على حيازات كثيرة.',
        wrong_en: 'Funds diversify, but nothing removes market risk or guarantees profit.',
        wrong_ar: 'الصناديق تنوّع، لكن لا شيء يزيل مخاطر السوق أو يضمن الربح.' }
    ]
  },
  {
    slug: 'inflation-rates', position: 11, competency: 'macro', icon: '📈',
    topic_en: 'Inflation & Interest Rates', topic_ar: 'التضخّم وأسعار الفائدة',
    title_en: 'The price of money', title_ar: 'ثمن المال',
    head_en: 'Rates are the gravity of every asset', head_ar: 'الفائدة جاذبية كل الأصول',
    body_en: 'Inflation erodes what your cash buys. Central banks fight it by raising interest rates, which raises borrowing costs and pushes down the present value of future profits.',
    body_ar: 'يقضم التضخّم ما يشتريه نقدك. وتحاربه البنوك المركزية برفع الفائدة، فترتفع تكلفة الاقتراض وتنخفض القيمة الحالية للأرباح المستقبلية.',
    personal_en: 'A rate rise is not just a headline — it re-prices stocks, bonds, sukuk and property all at once.',
    personal_ar: 'رفع الفائدة ليس مجرّد عنوان — بل يعيد تسعير الأسهم والسندات والصكوك والعقار دفعةً واحدة.',
    exercise_prompt_en: 'Design a mix that survives a rate-hike cycle without a forced sale.',
    exercise_prompt_ar: 'صمّم مزيجاً ينجو من دورة رفع فائدة دون بيع اضطراري.',
    quiz_pool: [
      { q_en: 'A central bank raises rates to fight inflation. The usual first effect is…',
        q_ar: 'يرفع بنك مركزي الفائدة لمحاربة التضخّم. الأثر الأول المعتاد هو…',
        opts: [
          { en: 'Borrowing gets cheaper', ar: 'يصبح الاقتراض أرخص', correct: false },
          { en: 'Borrowing costs rise and growth assets re-price lower', ar: 'ترتفع تكلفة الاقتراض وتُعاد تسعير أصول النمو للأسفل', correct: true },
          { en: 'Nothing changes for investors', ar: 'لا يتغيّر شيء للمستثمرين', correct: false }
        ],
        right_en: 'Correct — higher rates raise the cost of money and compress valuations.',
        right_ar: 'صحيح — الفائدة الأعلى ترفع تكلفة المال وتضغط التقييمات.',
        wrong_en: 'Higher rates make borrowing more expensive and lower the present value of future profits.',
        wrong_ar: 'الفائدة الأعلى تجعل الاقتراض أغلى وتخفض القيمة الحالية للأرباح المستقبلية.' }
    ]
  },
  {
    slug: 'market-cycles', position: 12, competency: 'macro', icon: '🔄',
    topic_en: 'Market Cycles', topic_ar: 'دورات السوق',
    title_en: 'Booms, busts and recoveries', title_ar: 'ازدهار وكساد وتعافٍ',
    head_en: 'Every cycle looks unprecedented from inside it', head_ar: 'كل دورة تبدو غير مسبوقة من داخلها',
    body_en: 'Markets move through expansion, peak, contraction and recovery. Different assets lead at different points — which is why a mixed portfolio always has something working.',
    body_ar: 'تمرّ الأسواق بالتوسّع والذروة والانكماش والتعافي. وتتصدّر أصول مختلفة في نقاط مختلفة — ولهذا يظلّ في المحفظة المتنوّعة شيء يعمل دائماً.',
    personal_en: 'You cannot forecast the turn. You can hold a mix that does not need you to.',
    personal_ar: 'لا يمكنك التنبؤ بنقطة التحوّل. لكن يمكنك امتلاك مزيج لا يحتاج منك ذلك.',
    exercise_prompt_en: 'Allocate for a full cycle, not for the phase you are in today.',
    exercise_prompt_ar: 'وزّع لدورة كاملة لا للمرحلة التي أنت فيها اليوم.',
    quiz_pool: [
      { q_en: 'The main lesson of market cycles for a long-term investor is…',
        q_ar: 'الدرس الرئيسي من دورات السوق للمستثمر طويل الأجل هو…',
        opts: [
          { en: 'Exit before every downturn', ar: 'الخروج قبل كل انكماش', correct: false },
          { en: 'Hold a mix that works across phases instead of forecasting the turn', ar: 'امتلاك مزيج يعمل عبر المراحل بدل التنبؤ بالتحوّل', correct: true },
          { en: 'Cycles no longer happen', ar: 'أن الدورات لم تعد تحدث', correct: false }
        ],
        right_en: 'Exactly — build for the whole cycle instead of predicting its turns.',
        right_ar: 'تماماً — ابنِ للدورة كاملة بدل التنبؤ بمنعطفاتها.',
        wrong_en: 'Consistently timing cycle turns is not achievable; a mixed portfolio is.',
        wrong_ar: 'توقيت منعطفات الدورة باستمرار غير ممكن؛ أما المحفظة المتنوّعة فممكنة.' }
    ]
  },
  {
    slug: 'portfolio-management', position: 13, competency: 'portfolio', icon: '🧭',
    topic_en: 'Portfolio Management', topic_ar: 'إدارة المحفظة',
    title_en: 'Running the whole book', title_ar: 'إدارة المحفظة ككل',
    head_en: 'Rebalancing turns volatility into discipline', head_ar: 'إعادة التوازن تحوّل التقلّب إلى انضباط',
    body_en: 'Managing a portfolio means setting target weights, tracking average cost, watching unrealised profit and loss, and rebalancing back to plan when a winner grows too large.',
    body_ar: 'إدارة المحفظة تعني ضبط أوزان مستهدفة، وتتبّع متوسّط التكلفة، ومراقبة الربح والخسارة غير المحقّقين، وإعادة التوازن للخطة حين يتضخّم رابح.',
    personal_en: 'Your average purchase price, not the headline price, decides whether you are actually up or down.',
    personal_ar: 'متوسّط سعر شرائك، لا السعر المعلن، هو ما يحدّد إن كنت رابحاً أم خاسراً فعلاً.',
    exercise_prompt_en: 'Set target weights you would rebalance back to after any single shock.',
    exercise_prompt_ar: 'اضبط أوزاناً مستهدفة تعود إليها بإعادة التوازن بعد أي صدمة.',
    quiz_pool: [
      { q_en: 'Your profit or loss on a holding is measured against…', q_ar: 'يُقاس ربحك أو خسارتك على حيازة مقابل…',
        opts: [
          { en: "Yesterday's closing price", ar: 'سعر إغلاق الأمس', correct: false },
          { en: 'Your average purchase price', ar: 'متوسّط سعر شرائك', correct: true },
          { en: 'The highest price it ever reached', ar: 'أعلى سعر بلغه على الإطلاق', correct: false }
        ],
        right_en: 'Correct — average cost is the reference point for unrealised profit and loss.',
        right_ar: 'صحيح — متوسّط التكلفة هو المرجع للربح والخسارة غير المحقّقين.',
        wrong_en: 'Unrealised P/L compares the current price to your average purchase price.',
        wrong_ar: 'يقارن الربح/الخسارة غير المحقّق السعر الحالي بمتوسّط سعر شرائك.' }
    ]
  }
];
