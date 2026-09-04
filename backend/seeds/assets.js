'use strict';
/**
 * Simulated educational assets. Prices are illustrative starting points for the
 * Risk & Rise simulation — they are NOT live market data and no real money is
 * involved. Base prices are loosely inspired by the index levels used in the
 * original prototype simulation (Sim.js).
 */
module.exports = [
  {
    symbol: 'TASI', type: 'stocks', icon: '🏢',
    name_en: 'Saudi Equity Index Basket', name_ar: 'سلة مؤشر الأسهم السعودية',
    price: 112.40, risk_level: 'high', expected_return: 8.5, volatility: 14,
    description_en: 'A broad basket of listed Saudi companies. Ownership of real businesses: the highest long-run growth potential in the simulation, and the largest swings.',
    description_ar: 'سلة واسعة من الشركات السعودية المدرجة. ملكية لشركات حقيقية: أعلى إمكانات نمو طويلة الأجل في المحاكاة، وأكبر تقلّبات.'
  },
  {
    symbol: 'GTECH', type: 'stocks', icon: '💻',
    name_en: 'Global Technology Basket', name_ar: 'سلة التقنية العالمية',
    price: 268.75, risk_level: 'high', expected_return: 11.0, volatility: 22,
    description_en: 'High-growth technology companies. Very sensitive to interest rates because most of their value sits in profits expected far in the future.',
    description_ar: 'شركات تقنية عالية النمو. شديدة الحساسية لأسعار الفائدة لأن معظم قيمتها في أرباح متوقّعة في مستقبل بعيد.'
  },
  {
    symbol: 'REIT', type: 'real_estate', icon: '🏘️',
    name_en: 'Real Estate Income Fund', name_ar: 'صندوق الدخل العقاري',
    price: 24.30, risk_level: 'medium', expected_return: 6.5, volatility: 12,
    description_en: 'Income-producing property. Rents can hedge inflation, but higher borrowing costs weigh heavily on property valuations.',
    description_ar: 'عقارات مدرّة للدخل. قد تقي الإيجارات من التضخّم، لكن ارتفاع تكلفة الاقتراض يثقل تقييمات العقار.'
  },
  {
    symbol: 'GOLD', type: 'gold', icon: '🥇',
    name_en: 'Gold (per gram)', name_ar: 'الذهب (للغرام)',
    price: 245.00, risk_level: 'medium', expected_return: 4.0, volatility: 10,
    description_en: 'A classic safe haven that pays no income. It tends to rise when fear rises, when real interest rates fall, and when currencies weaken.',
    description_ar: 'ملاذ آمن كلاسيكي لا يدرّ دخلاً. يميل للارتفاع حين يرتفع الخوف، وحين تنخفض الفائدة الحقيقية، وحين تضعف العملات.'
  },
  {
    symbol: 'ENRG', type: 'energy', icon: '🛢️',
    name_en: 'Energy Sector Basket', name_ar: 'سلة قطاع الطاقة',
    price: 88.60, risk_level: 'high', expected_return: 7.5, volatility: 26,
    description_en: 'Oil, gas and utilities. Moves directly with crude prices, so supply shocks help it while a recession hurts it.',
    description_ar: 'النفط والغاز والمرافق. يتحرّك مباشرة مع أسعار الخام، فتنفعه صدمات العرض ويضرّه الركود.'
  },
  {
    symbol: 'SUKUK', type: 'sukuk', icon: '📜',
    name_en: 'Sovereign Sukuk', name_ar: 'صكوك سيادية',
    price: 100.20, risk_level: 'low', expected_return: 3.8, volatility: 5,
    description_en: 'Shariah-compliant certificates representing a share in an asset and the income it produces. Steady, and inversely sensitive to interest rates.',
    description_ar: 'شهادات متوافقة مع الشريعة تمثّل حصّة في أصل وعائده. ثابتة، وحسّاسة عكسياً لأسعار الفائدة.'
  },
  {
    symbol: 'BOND', type: 'bonds', icon: '🏦',
    name_en: 'Government Bond Fund', name_ar: 'صندوق السندات الحكومية',
    price: 97.50, risk_level: 'low', expected_return: 3.2, volatility: 6,
    description_en: 'Lending to a government for interest. The portfolio ballast: small swings, and prices that fall when interest rates rise.',
    description_ar: 'إقراض حكومة مقابل فائدة. الثِقل الموازن للمحفظة: تقلّبات صغيرة، وأسعار تنخفض حين ترتفع الفائدة.'
  },
  {
    symbol: 'BALFD', type: 'funds', icon: '🧺',
    name_en: 'Balanced Investment Fund', name_ar: 'صندوق استثماري متوازن',
    price: 56.90, risk_level: 'medium', expected_return: 5.8, volatility: 8,
    description_en: 'A ready-made mix of equities, sukuk and cash. The simplest way to get diversification in a single purchase.',
    description_ar: 'مزيج جاهز من الأسهم والصكوك والنقد. أبسط طريقة للحصول على تنويع بشراء واحد.'
  },
  {
    symbol: 'DIVFD', type: 'funds', icon: '💰',
    name_en: 'Dividend Income Fund', name_ar: 'صندوق دخل التوزيعات',
    price: 41.15, risk_level: 'medium', expected_return: 5.2, volatility: 9,
    description_en: 'Established, cash-generating companies chosen for steady payouts. Less explosive than growth, and usually calmer in a downturn.',
    description_ar: 'شركات راسخة مدرّة للنقد اختيرت لثبات توزيعاتها. أقل انفجاراً من النمو، وأهدأ عادةً في الانكماش.'
  }
];
