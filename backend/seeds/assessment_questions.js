'use strict';
/**
 * Assessment questions — ported verbatim from the original Risk & Rise
 * prototype (App.script.js `quizQ` + the AR i18n table), so the existing
 * scoring algorithm and wording are preserved.
 *
 * Each option carries:
 *   weight  — correctness 0..1 (top answer = 1)
 *   signals — seven profile dimensions (-1..+1):
 *     kn knowledge · rt risk tolerance · dc decision style · cf confidence
 *     vr volatility reaction · dv diversification grasp · lt long-term view
 */
module.exports = [
  {
    position: 1,
    competency: 'fundamentals',
    domain_en: 'Fundamentals',
    domain_ar: 'أساسيات الاستثمار',
    question_en: 'Investing is best understood as…',
    question_ar: 'يُفهم الاستثمار على أنه…',
    visual: null,
    options: [
      { key: 'A', text_en: 'A way to get rich this week', text_ar: 'وسيلة للثراء خلال أسبوع', weight: 0, signals: { kn: -1, cf: 0.6, dc: -0.6, lt: -1 } },
      { key: 'B', text_en: 'Guaranteed profit with no risk', text_ar: 'ربح مضمون بلا مخاطر', weight: 0, signals: { kn: -1, rt: -0.3, cf: 0.3, lt: 0 } },
      { key: 'C', text_en: 'Owning assets that grow over time', text_ar: 'امتلاك أصول تنمو مع الوقت', weight: 1, signals: { kn: 1, dc: 0.8, lt: 1, cf: 0.3 } },
      { key: 'D', text_en: 'Avoiding markets entirely', text_ar: 'تجنّب الأسواق تماماً', weight: 0.3, signals: { kn: -0.4, rt: -1, cf: -0.8, lt: -0.2 } }
    ],
    scoring: {
      right_en: 'Correct — investing is long-term ownership of growth, not a quick win.',
      right_ar: 'صحيح — الاستثمار امتلاك للنمو على المدى الطويل، وليس مكسباً سريعاً.',
      wrong_en: 'Investing is long-term ownership of growing assets — not a guaranteed or quick win.',
      wrong_ar: 'الاستثمار امتلاك طويل الأجل لأصول نامية — وليس ربحاً مضموناً أو سريعاً.'
    }
  },
  {
    position: 2,
    competency: 'risk',
    domain_en: 'Risk Management',
    domain_ar: 'إدارة المخاطر',
    question_en: 'One stock has grown to 70% of your portfolio. The healthiest next move is usually to…',
    question_ar: 'نما سهم واحد ليشكّل 70% من محفظتك. الخطوة الأنسب عادةً هي…',
    visual: null,
    options: [
      { key: 'A', text_en: 'Trim it back toward a smaller weight', text_ar: 'تقليصه إلى وزن أصغر', weight: 1, signals: { kn: 0.8, dv: 1, dc: 0.9, rt: 0.2, vr: 0.5 } },
      { key: 'B', text_en: 'Add even more to the winner', text_ar: 'إضافة المزيد إلى الرابح', weight: 0, signals: { kn: -0.8, dv: -1, rt: 1, cf: 0.9, dc: -0.8 } },
      { key: 'C', text_en: 'Sell your whole portfolio', text_ar: 'بيع كامل المحفظة', weight: 0.3, signals: { rt: -1, dc: -0.5, vr: -0.6, cf: -0.5 } },
      { key: 'D', text_en: 'Ignore it entirely', text_ar: 'تجاهله تماماً', weight: 0.3, signals: { kn: -0.5, dv: -0.6, dc: -0.3, cf: 0.2 } }
    ],
    scoring: {
      right_en: 'Right — trimming an oversized position controls concentration risk.',
      right_ar: 'صحيح — تقليص المركز المتضخّم يضبط مخاطر التركّز.',
      wrong_en: 'Letting one position dominate is concentration risk — trimming it back is the disciplined move.',
      wrong_ar: 'ترك مركز واحد يهيمن هو مخاطرة تركّز — وتقليصه هو الخطوة المنضبطة.'
    }
  },
  {
    position: 3,
    competency: 'diversification',
    domain_en: 'Diversification',
    domain_ar: 'التنويع',
    question_en: 'A portfolio with 80% in one sector has high…',
    question_ar: 'محفظة بنسبة 80% في قطاع واحد لديها ارتفاع في…',
    visual: null,
    options: [
      { key: 'A', text_en: 'Diversification', text_ar: 'التنويع', weight: 0, signals: { kn: -0.8, dv: -1 } },
      { key: 'B', text_en: 'Liquidity', text_ar: 'السيولة', weight: 0.3, signals: { kn: -0.3, dv: -0.4 } },
      { key: 'C', text_en: 'Guaranteed growth', text_ar: 'نمو مضمون', weight: 0, signals: { kn: -1, dv: -0.9, cf: 0.5 } },
      { key: 'D', text_en: 'Concentration risk', text_ar: 'مخاطر التركّز', weight: 1, signals: { kn: 0.9, dv: 1, cf: 0.3 } }
    ],
    scoring: {
      right_en: 'Exactly — heavy weighting in one sector is concentration risk.',
      right_ar: 'صحيح — 80% في قطاع واحد هي مخاطر تركّز.',
      wrong_en: "That's concentration risk — if the sector falls, most of the portfolio falls with it.",
      wrong_ar: 'هذه مخاطر تركّز — والتوزيع يخفّضها.'
    }
  },
  {
    position: 4,
    competency: 'market',
    domain_en: 'Market Behavior',
    domain_ar: 'سلوك السوق',
    question_en: 'When markets are euphoric and everyone is buying, a disciplined investor…',
    question_ar: 'السوق في نشوة والجميع يشتري. المستثمر المنضبط…',
    visual: null,
    options: [
      { key: 'A', text_en: 'Panic-sells in fear', text_ar: 'يبيع بذعر خوفاً', weight: 0.3, signals: { vr: -1, dc: -0.9, cf: -0.8 } },
      { key: 'B', text_en: 'Stays measured and manages risk', text_ar: 'يبقى متّزناً ويدير المخاطر', weight: 1, signals: { dc: 1, vr: 0.9, kn: 0.6, cf: 0.4 } },
      { key: 'C', text_en: 'Chases the rally with everything', text_ar: 'يطارد الصعود بكل ما يملك', weight: 0, signals: { dc: -1, rt: 1, cf: 0.9, vr: -0.6 } },
      { key: 'D', text_en: 'Stops investing forever', text_ar: 'يتوقّف عن الاستثمار للأبد', weight: 0, signals: { rt: -1, cf: -1, lt: -1, dc: -0.5 } }
    ],
    scoring: {
      right_en: 'Correct — discipline means not getting swept up in euphoria.',
      right_ar: 'صحيح — الانضباط يعني ألا تنجرف مع النشوة.',
      wrong_en: 'Discipline means staying measured — not chasing euphoria or panicking.',
      wrong_ar: 'الانضباط يعني البقاء متّزناً — لا مطاردة النشوة ولا الذعر.'
    }
  },
  {
    position: 5,
    competency: 'longterm',
    domain_en: 'Long-Term Investing',
    domain_ar: 'الاستثمار طويل الأجل',
    question_en: "'Time in the market beats timing the market' means…",
    question_ar: '«الوقت في السوق يتفوّق على توقيت السوق» تعني…',
    visual: null,
    options: [
      { key: 'A', text_en: 'Only invest at the perfect moment', text_ar: 'استثمر في اللحظة المثالية فقط', weight: 0.3, signals: { lt: -0.7, dc: -0.4, cf: 0.3, kn: -0.3 } },
      { key: 'B', text_en: 'Trade as often as possible', text_ar: 'تداول بأكبر قدر ممكن', weight: 0, signals: { lt: -1, dc: -0.8, rt: 0.8, cf: 0.6, kn: -0.7 } },
      { key: 'C', text_en: 'Never sell anything, ever', text_ar: 'لا تبع شيئاً أبداً', weight: 0.3, signals: { lt: 0.3, kn: -0.4, dc: -0.3 } },
      { key: 'D', text_en: 'Staying invested steadily tends to win', text_ar: 'البقاء مستثمراً بثبات يميل إلى الفوز', weight: 1, signals: { lt: 1, dc: 0.9, kn: 0.8, vr: 0.5 } }
    ],
    scoring: {
      right_en: 'Correct — steady, long-term investing usually beats trying to time entries.',
      right_ar: 'صحيح — الاستثمار الثابت طويل الأجل يتفوّق عادةً على محاولة توقيت الدخول.',
      wrong_en: 'It means staying invested steadily tends to beat trying to time the market.',
      wrong_ar: 'تعني أن البقاء مستثمراً بثبات يتفوّق عادةً على محاولة توقيت السوق.'
    }
  },
  {
    position: 6,
    competency: 'emotional',
    domain_en: 'Emotional Discipline / Risk Awareness',
    domain_ar: 'الانضباط العاطفي / الوعي بالمخاطر',
    question_en: 'If your portfolio drops 20% in a crash, the best-tested response is usually to…',
    question_ar: 'إذا انخفضت محفظتك 20% في انهيار، فالاستجابة الأفضل عادةً هي…',
    visual: 'chart',
    options: [
      { key: 'A', text_en: 'Move fully to cash and wait', text_ar: 'التحوّل بالكامل إلى النقد والانتظار', weight: 0.3, signals: { vr: -0.7, rt: -0.9, dc: -0.3, cf: -0.6 } },
      { key: 'B', text_en: 'Sell everything immediately', text_ar: 'بيع كل شيء فوراً', weight: 0, signals: { vr: -1, rt: -1, dc: -1, cf: -0.9 } },
      { key: 'C', text_en: 'Hold and stay invested for the recovery', text_ar: 'الاحتفاظ والبقاء مستثمراً حتى التعافي', weight: 1, signals: { vr: 1, dc: 0.9, lt: 0.8, cf: 0.6, rt: 0.3 } },
      { key: 'D', text_en: "Buy more only if it's a good company", text_ar: 'الشراء أكثر فقط إذا كانت شركة جيدة', weight: 0.6, signals: { vr: 0.7, dc: 0.6, kn: 0.6, rt: 0.7, cf: 0.7 } }
    ],
    scoring: {
      right_en: 'Holding through volatility beats panic-selling — a sign of strong emotional discipline.',
      right_ar: 'الاحتفاظ خلال التقلّب يتفوّق على البيع الذعري — وهو دليل انضباط عاطفي قوي.',
      wrong_en: 'Panic-selling often locks in losses. Staying invested through volatility usually recovers better.',
      wrong_ar: 'البيع الذعري يثبّت الخسائر عادةً. والبقاء مستثمراً خلال التقلّب يتعافى أفضل.'
    }
  }
];
