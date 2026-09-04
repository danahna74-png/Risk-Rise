'use strict';
/**
 * Configurable simulated market events. The backend is the source of truth:
 * `price_impact` is applied to every asset of the listed types over the event's
 * duration. Percentages are total impact across the event window.
 * All figures are educational simulation, not real market data.
 */
module.exports = [
  {
    code: 'rate_hike', severity: 'high', duration_seconds: 180, icon: '📈',
    name_en: 'Interest rate increase', name_ar: 'رفع أسعار الفائدة',
    description_en: 'The central bank raised its policy rate to cool inflation. Borrowing costs jump, growth stocks look expensive, and existing bonds and sukuk re-price lower.',
    description_ar: 'رفع البنك المركزي سعر الفائدة لكبح التضخّم. ترتفع تكلفة الاقتراض، وتبدو أسهم النمو غالية، ويُعاد تسعير السندات والصكوك القائمة للأسفل.',
    affected_asset_types: ['stocks', 'bonds', 'sukuk', 'real_estate', 'gold'],
    price_impact: { stocks: -4.2, bonds: -2.6, sukuk: -2.1, real_estate: -3.4, gold: -1.2 }
  },
  {
    code: 'rate_cut', severity: 'moderate', duration_seconds: 180, icon: '📉',
    name_en: 'Interest rate decrease', name_ar: 'خفض أسعار الفائدة',
    description_en: 'The central bank cut rates to support growth. Cheaper money lifts equities and property, and existing bonds and sukuk gain value.',
    description_ar: 'خفض البنك المركزي الفائدة لدعم النمو. المال الأرخص يرفع الأسهم والعقار، وتكتسب السندات والصكوك القائمة قيمة.',
    affected_asset_types: ['stocks', 'bonds', 'sukuk', 'real_estate', 'gold'],
    price_impact: { stocks: 3.4, bonds: 2.2, sukuk: 1.9, real_estate: 3.0, gold: 1.6 }
  },
  {
    code: 'inflation_surge', severity: 'high', duration_seconds: 200, icon: '🔥',
    name_en: 'Inflation surge', name_ar: 'موجة تضخّم',
    description_en: 'Prices are rising faster than expected. Cash and fixed income lose purchasing power while gold and energy tend to hold up.',
    description_ar: 'ترتفع الأسعار أسرع من المتوقّع. يفقد النقد والدخل الثابت قوّتهما الشرائية بينما يصمد الذهب والطاقة عادةً.',
    affected_asset_types: ['stocks', 'bonds', 'sukuk', 'gold', 'energy', 'real_estate'],
    price_impact: { stocks: -2.8, bonds: -3.1, sukuk: -2.4, gold: 3.6, energy: 3.2, real_estate: 1.1 }
  },
  {
    code: 'recession', severity: 'severe', duration_seconds: 240, icon: '🐻',
    name_en: 'Recession warning', name_ar: 'تحذير من ركود',
    description_en: 'Output is contracting and company earnings are being cut. Risk assets sell off hard while government bonds and gold attract safety flows.',
    description_ar: 'ينكمش الناتج وتُخفَّض أرباح الشركات. تُباع الأصول الخطرة بقوّة بينما تجذب السندات الحكومية والذهب تدفّقات الأمان.',
    affected_asset_types: ['stocks', 'energy', 'real_estate', 'bonds', 'gold', 'funds'],
    price_impact: { stocks: -8.5, energy: -7.0, real_estate: -5.5, bonds: 3.0, gold: 4.2, funds: -3.4 }
  },
  {
    code: 'economic_growth', severity: 'moderate', duration_seconds: 200, icon: '🚀',
    name_en: 'Strong economic growth', name_ar: 'نمو اقتصادي قوي',
    description_en: 'Growth beat expectations and company profits are rising. Equities and energy lead, while safe havens lag as confidence returns.',
    description_ar: 'تجاوز النمو التوقّعات وترتفع أرباح الشركات. تتصدّر الأسهم والطاقة، وتتخلّف الملاذات الآمنة مع عودة الثقة.',
    affected_asset_types: ['stocks', 'energy', 'real_estate', 'gold', 'funds'],
    price_impact: { stocks: 5.6, energy: 4.1, real_estate: 2.4, gold: -1.8, funds: 2.6 }
  },
  {
    code: 'oil_spike', severity: 'high', duration_seconds: 160, icon: '🛢️',
    name_en: 'Oil price increase', name_ar: 'ارتفاع أسعار النفط',
    description_en: 'A supply disruption pushed crude sharply higher. Energy producers gain, transport-heavy businesses are squeezed, and inflation worries return.',
    description_ar: 'دفع اضطراب في الإمدادات الخام للارتفاع بحدّة. يكسب منتجو الطاقة، وتُضغط الأعمال كثيفة النقل، وتعود مخاوف التضخّم.',
    affected_asset_types: ['energy', 'stocks', 'gold'],
    price_impact: { energy: 7.4, stocks: -1.9, gold: 1.4 }
  },
  {
    code: 'oil_slump', severity: 'moderate', duration_seconds: 160, icon: '⛽',
    name_en: 'Oil price decrease', name_ar: 'انخفاض أسعار النفط',
    description_en: 'Crude fell on weaker demand. Energy earnings shrink, but lower fuel costs ease inflation pressure elsewhere in the market.',
    description_ar: 'هبط الخام بفعل ضعف الطلب. تتقلّص أرباح الطاقة، لكن انخفاض تكلفة الوقود يخفّف ضغط التضخّم في بقيّة السوق.',
    affected_asset_types: ['energy', 'stocks', 'sukuk'],
    price_impact: { energy: -6.2, stocks: 1.6, sukuk: 0.8 }
  },
  {
    code: 'banking_stress', severity: 'severe', duration_seconds: 220, icon: '🏦',
    name_en: 'Banking sector stress', name_ar: 'ضغوط في القطاع المصرفي',
    description_en: 'A lender failed and investors fear contagion. Financial and property exposure sells off while gold and government bonds absorb the flight to safety.',
    description_ar: 'أخفق أحد المقرضين ويخشى المستثمرون العدوى. تُباع الانكشافات المالية والعقارية بينما يمتصّ الذهب والسندات الحكومية الهروب نحو الأمان.',
    affected_asset_types: ['stocks', 'real_estate', 'gold', 'bonds', 'sukuk'],
    price_impact: { stocks: -6.4, real_estate: -4.8, gold: 4.6, bonds: 3.2, sukuk: 1.4 }
  },
  {
    code: 'market_recovery', severity: 'moderate', duration_seconds: 200, icon: '🌤️',
    name_en: 'Market recovery', name_ar: 'تعافي السوق',
    description_en: 'Confidence is returning after a drawdown. Risk assets rebound broadly and the safe-haven premium in gold unwinds.',
    description_ar: 'تعود الثقة بعد هبوط. ترتدّ الأصول الخطرة على نطاق واسع وتتراجع علاوة الملاذ الآمن في الذهب.',
    affected_asset_types: ['stocks', 'energy', 'real_estate', 'funds', 'gold'],
    price_impact: { stocks: 6.0, energy: 3.8, real_estate: 3.1, funds: 3.0, gold: -2.2 }
  },
  {
    code: 'volatility_spike', severity: 'low', duration_seconds: 120, icon: '⚡',
    name_en: 'Market volatility', name_ar: 'تقلّبات السوق',
    description_en: 'No single driver — just a burst of uncertainty. Prices swing more than usual in both directions and diversification does the quiet work.',
    description_ar: 'لا محرّك واحد — مجرّد موجة من عدم اليقين. تتأرجح الأسعار أكثر من المعتاد في الاتجاهين ويقوم التنويع بعمله الهادئ.',
    affected_asset_types: ['stocks', 'energy', 'gold', 'funds'],
    price_impact: { stocks: -2.2, energy: -2.6, gold: 1.5, funds: -1.0 }
  }
];
