'use strict';
/**
 * aiCoachService — "Rise", the educational AI coach.
 *
 *   Frontend → POST /api/ai/coach → Express backend → AI API
 *                                → back through the backend → Frontend
 *
 * The AI key lives only in process.env.AI_API_KEY on the server. It is never
 * sent to, or readable by, the browser.
 *
 * Rise is explicitly an educational simulation assistant: it must never claim
 * to be a licensed financial advisor, and every answer is framed as learning
 * guidance about a virtual-money simulation.
 *
 * If the AI service is missing, slow, rate-limited or broken, the coach falls
 * back to a deterministic knowledge base built from the user's real context so
 * the rest of the application keeps working.
 */
const { query } = require('../config/database');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const portfolioService = require('./portfolioService');
const marketSim = require('./marketSimulationService');
const assessmentService = require('./assessmentService');
const gamification = require('./gamificationService');
const userModel = require('../models/userModel');

const DISCLAIMER_EN = 'Educational simulation guidance — not financial advice.';
const DISCLAIMER_AR = 'إرشاد تعليمي ضمن محاكاة — وليس نصيحة مالية.';

/* --------------------------------------------------------------- context -- */

/** Gathers everything the coach is allowed to reason about. */
async function buildContext(userId, lang) {
  const [profile, portfolio, status, assessment, stats] = await Promise.all([
    userModel.getProfile(userId),
    portfolioService.getPortfolio(userId, lang),
    marketSim.status(lang),
    assessmentService.latestResult(userId, lang),
    gamification.userStats(userId)
  ]);
  const { transactions } = await portfolioService.listTransactions(userId, { limit: 5 });

  return {
    language: lang,
    user: {
      name: profile.name,
      risk_profile: profile.risk_level || (assessment && assessment.risk_profile) || 'not assessed yet',
      investment_experience: profile.investment_experience,
      financial_goal: profile.financial_goal,
      xp: profile.xp, coins: profile.coins, streak: profile.streak
    },
    assessment: assessment ? {
      score: assessment.score,
      risk_awareness: assessment.risk_awareness,
      risk_profile: assessment.risk_profile,
      level: assessment.investment_profile,
      strength: assessment.strength,
      watch: assessment.watch
    } : null,
    learning: {
      lessons_completed: stats.lessons_completed,
      crises_completed: stats.crises_completed,
      scenarios_completed: stats.scenarios_completed
    },
    portfolio: {
      virtual_balance: portfolio.cash,
      net_worth: portfolio.net_worth,
      holdings_value: portfolio.holdings_value,
      total_profit_loss: portfolio.total_profit_loss,
      total_profit_loss_pct: portfolio.total_profit_loss_pct,
      diversification_score: portfolio.diversification_score,
      distinct_asset_types: portfolio.distinct_asset_types,
      holdings: portfolio.holdings.map(h => ({
        symbol: h.symbol, name: h.name_en, type: h.type, quantity: h.quantity,
        average_price: h.average_price, current_price: h.current_price,
        profit_loss: h.profit_loss, profit_loss_pct: h.profit_loss_pct
      }))
    },
    recent_transactions: transactions.map(t => ({
      type: t.type, symbol: t.symbol, quantity: t.quantity, price: t.price,
      total: t.total, at: t.timestamp
    })),
    market: {
      status: status.status,
      active_event: status.active_event ? {
        name: status.active_event.name_en,
        severity: status.active_event.severity,
        affected_asset_types: status.active_event.affected_asset_types,
        price_impact: status.active_event.price_impact,
        seconds_remaining: status.active_event.seconds_remaining
      } : null
    }
  };
}

function systemPrompt(lang) {
  const base = [
    'You are "Rise", the in-app coach for Risk & Rise — an EDUCATIONAL INVESTMENT SIMULATION.',
    'Everything in the app uses virtual money. No real trades, accounts or funds are involved.',
    '',
    'HARD RULES:',
    '- You are NOT a licensed financial advisor and must never claim or imply that you are.',
    '- Never give personalised real-money investment advice, price predictions, or buy/sell recommendations for real markets.',
    '- Frame everything as education about concepts and about what happened inside this simulation.',
    '- If asked for real financial advice, say plainly that you are an educational simulation assistant and suggest a licensed professional for real money decisions.',
    '',
    'WHAT YOU DO:',
    '- Explain investing concepts: risk vs return, diversification, concentration risk, compounding, market cycles, inflation and interest rates, asset classes (stocks, bonds, sukuk, real estate, gold, energy, funds).',
    '- Explain why a simulated asset moved, using the active market event and its published price impact.',
    '- Explain the user\'s portfolio: allocation, average purchase price, unrealised profit and loss, diversification.',
    '- Give constructive educational feedback on decisions the user made in the simulation.',
    '- Define investment terminology in plain language.',
    '',
    'STYLE: warm, concrete and brief — 2 to 5 short sentences, or a compact list. Use the user context you are given; refer to their actual holdings and results when relevant. Do not invent numbers that are not in the context.'
  ];
  if (lang === 'ar') {
    base.push('', 'LANGUAGE: Reply ENTIRELY in Modern Standard Arabic. Keep numerals and ticker symbols as-is.');
  } else {
    base.push('', 'LANGUAGE: Reply in clear English.');
  }
  return base.join('\n');
}

/* ------------------------------------------------------------- AI request -- */

async function callAI({ question, context, lang }) {
  if (!env.AI_API_KEY) {
    const err = new Error('AI_API_KEY not configured');
    err.reason = 'no_key';
    throw err;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.AI_TIMEOUT_MS);

  try {
    const userMessage =
      `USER CONTEXT (JSON, generated by the Risk & Rise backend — all values are simulated):\n` +
      `${JSON.stringify(context, null, 2)}\n\n` +
      `USER QUESTION:\n${question}`;

    let url = env.AI_API_URL;
    let headers = { 'content-type': 'application/json' };
    let body;

    if (env.AI_PROVIDER === 'openai') {
      headers.authorization = `Bearer ${env.AI_API_KEY}`;
      body = {
        model: env.AI_MODEL,
        max_tokens: 600,
        messages: [
          { role: 'system', content: systemPrompt(lang) },
          { role: 'user', content: userMessage }
        ]
      };
    } else {
      // default: Anthropic Messages API
      headers['x-api-key'] = env.AI_API_KEY;
      headers['anthropic-version'] = '2023-06-01';
      body = {
        model: env.AI_MODEL,
        max_tokens: 600,
        system: systemPrompt(lang),
        messages: [{ role: 'user', content: userMessage }]
      };
    }

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      const err = new Error(`AI provider responded ${res.status}: ${text.slice(0, 300)}`);
      err.reason = `http_${res.status}`;
      throw err;
    }

    const data = await res.json();
    let answer = '';
    if (env.AI_PROVIDER === 'openai') {
      answer = data && data.choices && data.choices[0] && data.choices[0].message
        ? String(data.choices[0].message.content || '') : '';
    } else {
      answer = Array.isArray(data.content)
        ? data.content.filter(p => p.type === 'text').map(p => p.text).join('\n').trim()
        : '';
    }
    if (!answer) {
      const err = new Error('AI provider returned an empty response');
      err.reason = 'empty';
      throw err;
    }
    return answer.trim();
  } finally {
    clearTimeout(timeout);
  }
}

/* -------------------------------------------------------------- fallback -- */

const KB = [
  { k: ['interest rate', 'rates', 'فائدة', 'الفائدة'],
    en: 'Interest rates are the price of money. When a central bank raises them, borrowing gets more expensive and future profits are worth less today — so growth stocks and property usually fall, and existing bonds and sukuk re-price lower because newer ones pay more. When rates fall, the same mechanism works in reverse.',
    ar: 'أسعار الفائدة هي ثمن المال. حين يرفعها البنك المركزي يصبح الاقتراض أغلى وتقلّ قيمة الأرباح المستقبلية اليوم — فتهبط عادةً أسهم النمو والعقار، ويُعاد تسعير السندات والصكوك القائمة للأسفل لأن الجديدة تدفع أكثر. وحين تنخفض الفائدة يعمل الآلية نفسها بالعكس.' },
  { k: ['inflation', 'تضخم', 'التضخّم', 'التضخم'],
    en: 'Inflation reduces what each riyal buys. Cash and fixed income lose purchasing power, which is why gold and energy often hold up better during an inflation surge, while central banks respond by raising interest rates.',
    ar: 'يقلّل التضخّم ما يشتريه كل ريال. يفقد النقد والدخل الثابت قوّتهما الشرائية، ولهذا يصمد الذهب والطاقة عادةً في موجات التضخّم، بينما تردّ البنوك المركزية برفع أسعار الفائدة.' },
  { k: ['diversif', 'تنويع', 'التنويع'],
    en: 'Diversification means holding assets that do not all move together, so a fall in one is cushioned by the others. Ten technology stocks are not diversified — they rise and fall as one. Mixing asset types (equities, sukuk, gold, property) is what actually spreads risk.',
    ar: 'التنويع يعني امتلاك أصول لا تتحرّك جميعها معاً، فيخفّف هبوط أحدها بقيّتها. عشرة أسهم تقنية ليست تنويعاً — فهي تصعد وتهبط ككتلة واحدة. أما مزج أنواع الأصول (أسهم، صكوك، ذهب، عقار) فهو ما يوزّع المخاطر فعلاً.' },
  { k: ['risk vs return', 'risk and return', 'المخاطرة والعائد', 'المخاطر والعائد'],
    en: 'Risk and return travel together: the assets with the highest long-run potential are also the ones that swing most, and an asset that never falls also never grows much. The skill is not avoiding risk — it is sizing it so no single loss can take you out.',
    ar: 'تسير المخاطرة والعائد معاً: الأصول ذات الإمكانات الأعلى طويلة الأجل هي الأكثر تأرجحاً، والأصل الذي لا يهبط أبداً لا ينمو كثيراً أبداً. والمهارة ليست تجنّب المخاطرة بل تحجيمها كي لا تُخرجك خسارة واحدة.' },
  { k: ['gold', 'ذهب', 'الذهب'],
    en: 'Gold pays no income, so it is portfolio insurance rather than an engine. It tends to rise when fear rises, when real interest rates fall, and when currencies weaken — which is exactly why a small gold sleeve cushions a shock.',
    ar: 'الذهب لا يدفع دخلاً، فهو تأمين للمحفظة لا محرّك لها. يميل للارتفاع حين يرتفع الخوف، وحين تنخفض الفائدة الحقيقية، وحين تضعف العملات — ولهذا تخفّف شريحة ذهب صغيرة أثر الصدمة.' },
  { k: ['sukuk', 'صكوك', 'الصكوك'],
    en: 'A sukuk is a Shariah-compliant certificate representing a share in an asset and the income it produces, rather than an interest-bearing loan. Like bonds, sukuk prices move inversely to interest rates.',
    ar: 'الصك شهادة متوافقة مع الشريعة تمثّل حصّة في أصل وعائده، لا قرضاً بفائدة. وكالسندات، تتحرّك أسعار الصكوك عكس أسعار الفائدة.' },
  { k: ['bond', 'سند', 'السندات'],
    en: 'A bond is a loan to a government or company in exchange for interest. It swings far less than equity, and its price falls when interest rates rise because newly issued bonds pay more.',
    ar: 'السند قرض لحكومة أو شركة مقابل فائدة. يتأرجح أقل بكثير من السهم، وينخفض سعره حين ترتفع الفائدة لأن السندات المُصدَرة حديثاً تدفع أكثر.' },
  { k: ['real estate', 'property', 'عقار', 'العقار'],
    en: 'Property produces rental income and can hedge inflation, but it is illiquid and very sensitive to borrowing costs — higher rates usually cool property prices. Its calm appearance mostly reflects how rarely it is priced.',
    ar: 'يدرّ العقار دخل إيجار وقد يقي من التضخّم، لكنه غير سائل وشديد الحساسية لتكلفة الاقتراض — والفائدة الأعلى تبرّد أسعاره عادةً. وهدوؤه الظاهري يعكس ندرة تسعيره أكثر من انخفاض مخاطره.' },
  { k: ['oil', 'energy', 'نفط', 'الطاقة'],
    en: 'Energy prices follow crude. A supply shock lifts energy producers while squeezing transport-heavy businesses and reviving inflation worries; weaker demand does the reverse.',
    ar: 'تتبع أسعار الطاقة الخام. ترفع صدمة العرض منتجي الطاقة بينما تضغط الأعمال كثيفة النقل وتُحيي مخاوف التضخّم؛ وضعف الطلب يفعل العكس.' },
  { k: ['average price', 'average purchase', 'متوسط', 'متوسّط'],
    en: 'Your average purchase price is the total you paid divided by the units you hold. It is the reference point for unrealised profit and loss — not the price you first saw, and not the highest price the asset ever reached.',
    ar: 'متوسّط سعر شرائك هو إجمالي ما دفعته مقسوماً على الوحدات التي تملكها. وهو المرجع للربح والخسارة غير المحقّقين — لا السعر الذي رأيته أول مرة ولا أعلى سعر بلغه الأصل.' },
  { k: ['what should i learn', 'next lesson', 'ماذا أتعلم', 'الدرس التالي'],
    en: 'Work through your personalised path in order — it is built from your weakest assessment dimensions first. Finishing a lesson unlocks the next stage and awards XP.',
    ar: 'اتبع مسارك المخصّص بالترتيب — فهو مبني على أضعف محاور تقييمك أولاً. وإكمال درس يفتح المرحلة التالية ويمنحك نقاط خبرة.' }
];

/** Deterministic educational answer built from the user's real context. */
function fallbackAnswer(question, ctx, lang) {
  const ar = lang === 'ar';
  const q = String(question || '').toLowerCase();

  // 1) concept questions answered from the knowledge base.
  //    Checked FIRST so that a question like "how do interest rates affect my
  //    assets?" gets the interest-rate explanation rather than a portfolio dump.
  const hit = KB.find(entry => entry.k.some(k => q.includes(k)));
  if (hit) return ar ? hit.ar : hit.en;

  // 2) portfolio-specific questions answered from live simulation state
  const asksPortfolio = /portfolio|holding|net worth|my (money|balance|position)|profit|loss|drop|fell|gain|lost|محفظت|محفظة|ربح|خسارة|رصيد|انخفض|ارتفع/.test(q);
  if (asksPortfolio && ctx.portfolio) {
    const p = ctx.portfolio;
    const ev = ctx.market.active_event;
    const dir = p.total_profit_loss >= 0 ? (ar ? 'مرتفعة' : 'up') : (ar ? 'منخفضة' : 'down');
    const top = p.holdings.slice().sort((a, b) => Math.abs(b.profit_loss) - Math.abs(a.profit_loss))[0];
    if (ar) {
      let out = `محفظتك المُحاكاة تساوي ${p.net_worth.toLocaleString('en-US')} (نقد ${p.virtual_balance.toLocaleString('en-US')} + أصول ${p.holdings_value.toLocaleString('en-US')})، وهي ${dir} بمقدار ${Math.abs(p.total_profit_loss).toLocaleString('en-US')} أي ${p.total_profit_loss_pct}%.`;
      if (top) out += ` أكبر أثر جاء من ${top.symbol}: ${top.profit_loss_pct}% مقابل متوسّط شرائك ${top.average_price}.`;
      if (ev) out += ` يوجد حدث سوق نشط (${ev.name}) يؤثّر على: ${(ev.affected_asset_types || []).join('، ')} — وهذا يفسّر جزءاً من الحركة.`;
      out += ` درجة تنويعك ${p.diversification_score}/100 عبر ${p.distinct_asset_types} نوع أصول؛ كلما ارتفعت خفّت حدّة أي صدمة واحدة.`;
      return out;
    }
    let out = `Your simulated portfolio is worth ${p.net_worth.toLocaleString('en-US')} (cash ${p.virtual_balance.toLocaleString('en-US')} + holdings ${p.holdings_value.toLocaleString('en-US')}), ${dir} ${Math.abs(p.total_profit_loss).toLocaleString('en-US')} — that is ${p.total_profit_loss_pct}%.`;
    if (top) out += ` The biggest single driver is ${top.symbol}, ${top.profit_loss_pct}% against your average purchase price of ${top.average_price}.`;
    if (ev) out += ` A market event is currently active (${ev.name}) affecting ${(ev.affected_asset_types || []).join(', ')}, which explains part of the move.`;
    out += ` Your diversification score is ${p.diversification_score}/100 across ${p.distinct_asset_types} asset type(s) — the higher that is, the less any single shock hurts.`;
    return out;
  }

  // 3) market event explanation
  if (ctx.market.active_event && /event|market|news|حدث|السوق|خبر/.test(q)) {
    const ev = ctx.market.active_event;
    return ar
      ? `الحدث النشط حالياً هو «${ev.name}» بشدّة ${ev.severity}. يؤثّر على: ${(ev.affected_asset_types || []).join('، ')}، ويتبقّى منه نحو ${ev.seconds_remaining} ثانية في المحاكاة. راقب كيف تتحرّك أنواع الأصول المختلفة في اتجاهات مختلفة — هذا التنويع أمامك مباشرة.`
      : `The active event is "${ev.name}" (severity: ${ev.severity}). It affects ${(ev.affected_asset_types || []).join(', ')} and has about ${ev.seconds_remaining}s left in the simulation. Watch how different asset types move in different directions — that is diversification happening in front of you.`;
  }

  // 4) generic capability answer
  return ar
    ? 'أنا رايز، مساعد تعليمي داخل محاكاة «المخاطر والصعود» — ولستُ مستشاراً مالياً مرخّصاً. يمكنني شرح مفاهيم مثل الفائدة، والتضخّم، والمخاطرة والعائد، والتنويع، والأسهم والسندات والصكوك والذهب والعقار والطاقة والصناديق، أو تفسير سبب تغيّر قيمة محفظتك المُحاكاة. جرّب صياغة سؤالك حول أحدها.'
    : "I'm Rise, the educational assistant inside the Risk & Rise simulation — not a licensed financial advisor. I can explain concepts like interest rates, inflation, risk vs return, diversification, stocks, bonds, sukuk, gold, real estate, energy and funds, or walk you through why your simulated portfolio value changed. Try asking about one of those.";
}

/* ----------------------------------------------------------------- entry -- */

async function ask(userId, question, lang = 'en') {
  const text = String(question || '').trim();
  if (!text) throw ApiError.badRequest('Please type a question for the coach.', 'EMPTY_QUESTION');
  if (text.length > 2000) throw ApiError.badRequest('That question is too long (2000 characters max).', 'QUESTION_TOO_LONG');

  const context = await buildContext(userId, lang);

  let answer;
  let source = 'ai';
  let note = null;

  try {
    answer = await callAI({ question: text, context, lang });
  } catch (err) {
    source = 'fallback';
    note = err.reason === 'no_key'
      ? 'AI provider not configured — answered from the built-in educational knowledge base.'
      : 'AI provider unavailable — answered from the built-in educational knowledge base.';
    // eslint-disable-next-line no-console
    console.warn(`[ai] falling back (${err.reason || 'error'}): ${err.message}`);
    answer = fallbackAnswer(text, context, lang);
  }

  await query(
    'INSERT INTO ai_coach_messages (user_id, question, answer, language, source) VALUES ($1,$2,$3,$4,$5)',
    [userId, text, answer, lang, source]
  );

  return {
    question: text,
    answer,
    language: lang,
    source,
    note,
    is_licensed_advice: false,
    disclaimer: lang === 'ar' ? DISCLAIMER_AR : DISCLAIMER_EN,
    context_used: {
      risk_profile: context.user.risk_profile,
      investment_experience: context.user.investment_experience,
      holdings: context.portfolio.holdings.length,
      recent_transactions: context.recent_transactions.length,
      active_market_event: context.market.active_event ? context.market.active_event.name : null,
      lessons_completed: context.learning.lessons_completed
    }
  };
}

async function history(userId, limit = 25) {
  const { rows } = await query(
    `SELECT question, answer, language, source, created_at
       FROM ai_coach_messages WHERE user_id = $1
      ORDER BY created_at DESC LIMIT $2`,
    [userId, Math.min(Number(limit) || 25, 100)]
  );
  return rows.reverse();
}

function suggestions(lang = 'en') {
  return lang === 'ar'
    ? ['لماذا تغيّرت قيمة محفظتي؟', 'ما الفرق بين المخاطرة والعائد؟', 'كيف يؤثّر ارتفاع الفائدة على أصولي؟', 'هل محفظتي متنوّعة بما يكفي؟', 'ماذا أتعلّم بعد ذلك؟']
    : ['Why did my portfolio change?', "What's the difference between risk and return?", 'How does a rate rise affect my assets?', 'Am I diversified enough?', 'What should I learn next?'];
}

module.exports = { ask, history, suggestions, buildContext, fallbackAnswer, aiConfigured: () => !!env.AI_API_KEY };
