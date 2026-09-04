'use strict';
const assessmentService = require('../services/assessmentService');
const gamification = require('../services/gamificationService');
const userModel = require('../models/userModel');
const v = require('../utils/validate');
const ApiError = require('../utils/ApiError');

const asyncH = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const questions = asyncH(async (req, res) => {
  const lang = v.lang(req.query.lang, 'en');
  const list = await assessmentService.getQuestions(lang);
  res.json({ count: list.length, questions: list });
});

/** Immediate per-answer feedback without committing a result. */
const checkAnswer = asyncH(async (req, res) => {
  const lang = v.lang(req.body.lang || req.query.lang, 'en');
  const qid = v.intId(req.body.question_id, 'question_id');
  const answer = v.str(req.body.answer, 'answer', { max: 8 });
  res.json(await assessmentService.checkAnswer(qid, answer, lang));
});

const submit = asyncH(async (req, res) => {
  const lang = v.lang(req.body.lang || req.query.lang, 'en');
  if (!Array.isArray(req.body.answers)) {
    throw ApiError.badRequest('Send { answers: [{ question_id, answer }] }.', 'NO_ANSWERS');
  }
  const result = await assessmentService.submit(req.user.id, req.body.answers, lang);
  await userModel.touchStreak(req.user.id);
  const unlocked = await gamification.evaluateAchievements(req.user.id);
  await gamification.progressReward(req.user.id, 'ms_assessment', 1);
  const profile = await userModel.getProfile(req.user.id);

  res.status(201).json({
    result,
    xp: profile.xp,
    coins: profile.coins,
    risk_level: profile.risk_level,
    achievements_unlocked: unlocked
  });
});

const result = asyncH(async (req, res) => {
  const lang = v.lang(req.query.lang, 'en');
  const r = await assessmentService.latestResult(req.user.id, lang);
  if (!r) throw ApiError.notFound('You have not completed the assessment yet.', 'NO_RESULT');
  const answers = await assessmentService.answersFor(r.id, req.user.id);
  res.json({ result: r, answers });
});

module.exports = { questions, checkAnswer, submit, result };
