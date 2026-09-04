'use strict';
const aiCoach = require('../services/aiCoachService');
const v = require('../utils/validate');

const asyncH = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/**
 * POST /api/ai/coach
 * Frontend → this endpoint → AI provider → back here → frontend.
 * The API key never leaves the server.
 */
const coach = asyncH(async (req, res) => {
  const lang = v.lang(req.body.lang || req.body.language || req.query.lang, 'en');
  const question = v.str(req.body.question || req.body.message, 'Question', { max: 2000 });
  res.json(await aiCoach.ask(req.user.id, question, lang));
});

const history = asyncH(async (req, res) => {
  res.json({ messages: await aiCoach.history(req.user.id, req.query.limit) });
});

const suggestions = asyncH(async (req, res) => {
  const lang = v.lang(req.query.lang, 'en');
  res.json({
    suggestions: aiCoach.suggestions(lang),
    ai_configured: aiCoach.aiConfigured(),
    mode: aiCoach.aiConfigured() ? 'ai' : 'fallback',
    disclaimer: lang === 'ar'
      ? 'رايز مساعد تعليمي ضمن محاكاة، وليس مستشاراً مالياً مرخّصاً.'
      : 'Rise is an educational simulation assistant, not a licensed financial advisor.'
  });
});

module.exports = { coach, history, suggestions };
