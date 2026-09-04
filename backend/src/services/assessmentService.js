'use strict';
/**
 * assessmentService — the original Risk & Rise profiling engine, moved
 * server-side so results are computed and stored in PostgreSQL rather than in
 * the browser. The maths (dimension averaging, lesson-need blending, journey
 * ordering, skill/tier calculation) is ported verbatim from the prototype's
 * buildProfile() / lessonNeeds() / buildJourney() / finishQuiz().
 */
const { query, withTransaction } = require('../config/database');
const ApiError = require('../utils/ApiError');

const DIM_KEYS = ['kn', 'rt', 'dc', 'cf', 'vr', 'dv', 'lt'];
const COMP_KEYS = ['fundamentals', 'risk', 'diversification', 'market', 'longterm', 'emotional'];
const COMP_LABEL = {
  fundamentals: { en: 'Fundamentals', ar: 'أساسيات الاستثمار' },
  risk: { en: 'Risk Management', ar: 'إدارة المخاطر' },
  diversification: { en: 'Diversification', ar: 'التنويع' },
  market: { en: 'Market Behavior', ar: 'سلوك السوق' },
  longterm: { en: 'Long-Term Investing', ar: 'الاستثمار طويل الأجل' },
  emotional: { en: 'Emotional Discipline', ar: 'الانضباط العاطفي' }
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* ------------------------------------------------------------- questions -- */

async function getQuestions(lang = 'en') {
  const { rows } = await query(
    `SELECT id, position, competency, domain_en, domain_ar, question_en, question_ar, visual, options, scoring
       FROM assessment_questions WHERE is_active ORDER BY position`);
  return rows.map(q => ({
    id: q.id,
    position: q.position,
    competency: q.competency,
    domain: lang === 'ar' ? q.domain_ar : q.domain_en,
    domain_en: q.domain_en,
    domain_ar: q.domain_ar,
    question: lang === 'ar' ? q.question_ar : q.question_en,
    question_en: q.question_en,
    question_ar: q.question_ar,
    visual: q.visual,
    // NOTE: weights/signals are intentionally NOT sent to the client —
    // scoring happens on the server.
    options: q.options.map(o => ({
      key: o.key,
      text: lang === 'ar' ? o.text_ar : o.text_en,
      text_en: o.text_en,
      text_ar: o.text_ar
    })),
    feedback: {
      right: lang === 'ar' ? q.scoring.right_ar : q.scoring.right_en,
      wrong: lang === 'ar' ? q.scoring.wrong_ar : q.scoring.wrong_en,
      right_en: q.scoring.right_en, right_ar: q.scoring.right_ar,
      wrong_en: q.scoring.wrong_en, wrong_ar: q.scoring.wrong_ar
    }
  }));
}

/** Returns {is_correct, feedback} for a single answer without storing it. */
async function checkAnswer(questionId, answerKey, lang = 'en') {
  const { rows } = await query(
    'SELECT options, scoring FROM assessment_questions WHERE id = $1 AND is_active', [questionId]);
  if (!rows.length) throw ApiError.notFound('Question not found.', 'QUESTION_NOT_FOUND');
  const opt = rows[0].options.find(o => o.key === answerKey);
  if (!opt) throw ApiError.badRequest('That answer option does not exist.', 'INVALID_ANSWER');
  const good = Number(opt.weight) >= 0.6;
  const s = rows[0].scoring;
  return {
    question_id: questionId,
    answer: answerKey,
    is_correct: good,
    feedback: good
      ? (lang === 'ar' ? s.right_ar : s.right_en)
      : (lang === 'ar' ? s.wrong_ar : s.wrong_en)
  };
}

/* --------------------------------------------------------------- scoring -- */

function buildProfile(answerSignals) {
  const sum = {}, cnt = {};
  for (const sig of answerSignals) {
    if (!sig) continue;
    for (const k of Object.keys(sig)) { sum[k] = (sum[k] || 0) + sig[k]; cnt[k] = (cnt[k] || 0) + 1; }
  }
  const dim = {};
  DIM_KEYS.forEach(k => { dim[k] = cnt[k] ? Math.round(clamp(50 + 50 * (sum[k] / cnt[k]), 0, 100)) : 50; });

  const profile = {
    knowledge: dim.kn, riskTol: dim.rt, decision: dim.dc, confidence: dim.cf,
    volatility: dim.vr, divers: dim.dv, longterm: dim.lt
  };
  // both extremes of risk tolerance are unhealthy
  profile.riskFit = Math.round(clamp(100 - Math.abs(profile.riskTol - 55) * 1.7, 0, 100));
  // confident but not knowledgeable
  profile.overconf = Math.round(clamp(profile.confidence - profile.knowledge, 0, 100));
  return profile;
}

function lessonNeeds(p) {
  return [
    Math.round(0.70 * (100 - p.knowledge) + 0.30 * p.overconf),                                        // Fundamentals
    Math.round(0.50 * (100 - p.riskFit) + 0.35 * (100 - p.volatility) + 0.15 * (100 - p.knowledge)),   // Risk Management
    Math.round(0.60 * (100 - p.divers) + 0.25 * (100 - p.knowledge) + 0.15 * (100 - p.riskFit)),       // Diversification
    Math.round(0.55 * (100 - p.decision) + 0.45 * (100 - p.volatility)),                                // Market Behavior
    Math.round(0.60 * (100 - p.longterm) + 0.25 * (100 - p.decision) + 0.15 * (100 - p.confidence))     // Long-Term
  ];
}

function buildJourney(p) {
  const need = lessonNeeds(p);
  const order = [0, 1, 2, 3, 4].map(i => ({ i, need: need[i] }));
  order.sort((a, b) => b.need - a.need || a.i - b.i);
  let seq = order.map(o => o.i);
  const move = (arr, val, to) => { const a = arr.filter(x => x !== val); a.splice(to, 0, val); return a; };
  if (p.knowledge < 50) seq = move(seq, 0, 0);
  else if (p.knowledge >= 80) seq = move(seq, 0, seq.length - 1);
  if (p.knowledge < 50 && seq.indexOf(2) < seq.indexOf(1)) seq = move(seq, 1, seq.indexOf(2));
  return { seq, need };
}

/**
 * Risk classification required by the brief.
 * Blends stated risk tolerance with how the user actually reacts to volatility.
 */
function classifyRisk(p) {
  const appetite = Math.round(0.6 * p.riskTol + 0.4 * p.volatility);
  if (appetite < 42) return { risk_profile: 'conservative', appetite };
  if (appetite < 66) return { risk_profile: 'moderate', appetite };
  return { risk_profile: 'aggressive', appetite };
}

/* ---------------------------------------------------------------- submit -- */

/**
 * answers: [{question_id, answer}]  — the server looks up the weight/signals,
 * so a client cannot inflate its own score.
 */
async function submit(userId, answers, lang = 'en') {
  if (!Array.isArray(answers) || !answers.length) {
    throw ApiError.badRequest('Submit an array of answers.', 'NO_ANSWERS');
  }
  const { rows: questions } = await query(
    'SELECT id, competency, options FROM assessment_questions WHERE is_active ORDER BY position');
  if (!questions.length) throw ApiError.internal('No assessment questions are configured.');

  const byId = new Map(questions.map(q => [q.id, q]));
  const seen = new Set();
  const signals = [];
  const comp = {};
  const stored = [];

  for (const a of answers) {
    const qid = Number(a && a.question_id);
    const key = String(a && a.answer || '');
    const q = byId.get(qid);
    if (!q) throw ApiError.badRequest(`Unknown question id ${a && a.question_id}.`, 'INVALID_QUESTION');
    if (seen.has(qid)) throw ApiError.badRequest('The same question was answered twice.', 'DUPLICATE_ANSWER');
    seen.add(qid);
    const opt = q.options.find(o => o.key === key);
    if (!opt) throw ApiError.badRequest(`Invalid answer "${key}" for question ${qid}.`, 'INVALID_ANSWER');
    signals.push(opt.signals || {});
    comp[q.competency] = Math.round(Number(opt.weight) * 100);
    stored.push({ question_id: qid, answer: key, score: Number(opt.weight) });
  }

  if (seen.size !== questions.length) {
    throw ApiError.badRequest(
      `Please answer all ${questions.length} questions (received ${seen.size}).`, 'INCOMPLETE');
  }
  COMP_KEYS.forEach(c => { if (comp[c] == null) comp[c] = 0; });

  const p = buildProfile(signals);
  const { seq, need } = buildJourney(p);

  const skill = Math.round(0.55 * p.knowledge + 0.20 * p.decision + 0.15 * p.divers + 0.10 * p.longterm);
  const riskAware = Math.round(0.55 * p.volatility + 0.45 * p.riskFit);

  let tier = 'Beginner';
  let note_en = "Focus on fundamentals first — we'll build up gradually.";
  let note_ar = 'ركّز على الأساسيات أولاً — سنبني تدريجياً.';
  if (skill >= 78 && p.decision >= 60) {
    tier = 'Advanced';
    note_en = "Strong grasp across areas — we'll push into nuanced strategy.";
    note_ar = 'فهم قوي عبر المجالات — سننتقل إلى استراتيجيات أدقّ.';
  } else if (skill >= 50) {
    tier = 'Intermediate';
    note_en = 'Solid basics with clear areas to sharpen — see your path below.';
    note_ar = 'أساسيات متينة مع مجالات واضحة للتحسين — انظر مسارك أدناه.';
  }

  const { risk_profile } = classifyRisk(p);

  const result = await withTransaction(async client => {
    const { rows } = await client.query(
      `INSERT INTO assessment_results
         (user_id, score, risk_awareness, risk_profile, investment_profile,
          competencies, dimensions, journey, note_en, note_ar)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING id, completed_at`,
      [userId, skill, riskAware, risk_profile, tier,
        JSON.stringify(comp), JSON.stringify({ ...p, needs: need }), JSON.stringify(seq), note_en, note_ar]
    );
    const resultId = rows[0].id;

    for (const s of stored) {
      await client.query(
        `INSERT INTO assessment_answers (result_id, user_id, question_id, answer, score)
         VALUES ($1,$2,$3,$4,$5)`,
        [resultId, userId, s.question_id, s.answer, s.score]
      );
    }

    await client.query(
      `UPDATE user_profiles SET risk_level = $2,
             investment_experience = CASE $3::text
                WHEN 'Advanced' THEN 'advanced'
                WHEN 'Intermediate' THEN 'intermediate'
                ELSE 'beginner' END,
             decisions = decisions + 1
        WHERE user_id = $1`,
      [userId, risk_profile, tier]
    );

    return { id: resultId, completed_at: rows[0].completed_at };
  });

  return present({
    id: result.id,
    completed_at: result.completed_at,
    score: skill,
    risk_awareness: riskAware,
    risk_profile,
    investment_profile: tier,
    competencies: comp,
    dimensions: { ...p, needs: need },
    journey: seq,
    note_en, note_ar
  }, lang);
}

function present(r, lang = 'en') {
  if (!r) return null;
  const comp = r.competencies || {};
  const entries = COMP_KEYS.map(k => [k, comp[k] ?? 0]);
  const strongest = entries.reduce((m, e) => (e[1] > m[1] ? e : m), entries[0]);
  const weakest = entries.reduce((m, e) => (e[1] < m[1] ? e : m), entries[0]);
  return {
    id: r.id,
    completed_at: r.completed_at,
    score: r.score,
    risk_awareness: r.risk_awareness,
    risk_profile: r.risk_profile,
    risk_profile_label: {
      conservative: { en: 'Conservative', ar: 'محافظ' },
      moderate: { en: 'Moderate', ar: 'متوازن' },
      aggressive: { en: 'Aggressive', ar: 'جريء' }
    }[r.risk_profile][lang === 'ar' ? 'ar' : 'en'],
    investment_profile: r.investment_profile,
    note: lang === 'ar' ? r.note_ar : r.note_en,
    note_en: r.note_en, note_ar: r.note_ar,
    competencies: comp,
    dimensions: r.dimensions,
    journey: r.journey,
    strength: { key: strongest[0], label: COMP_LABEL[strongest[0]][lang === 'ar' ? 'ar' : 'en'], score: strongest[1] },
    watch: { key: weakest[0], label: COMP_LABEL[weakest[0]][lang === 'ar' ? 'ar' : 'en'], score: weakest[1] }
  };
}

async function latestResult(userId, lang = 'en') {
  const { rows } = await query(
    `SELECT id, score, risk_awareness, risk_profile, investment_profile,
            competencies, dimensions, journey, note_en, note_ar, completed_at
       FROM assessment_results WHERE user_id = $1
      ORDER BY completed_at DESC, id DESC LIMIT 1`, [userId]);
  if (!rows.length) return null;
  return present(rows[0], lang);
}

async function answersFor(resultId, userId) {
  const { rows } = await query(
    `SELECT question_id, answer, score, created_at FROM assessment_answers
      WHERE result_id = $1 AND user_id = $2 ORDER BY id`, [resultId, userId]);
  return rows;
}

module.exports = {
  getQuestions, checkAnswer, submit, latestResult, answersFor, present,
  buildProfile, buildJourney, lessonNeeds, classifyRisk, COMP_KEYS, COMP_LABEL
};
