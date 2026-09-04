'use strict';
const learningService = require('../services/learningService');
const v = require('../utils/validate');

const asyncH = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const list = asyncH(async (req, res) => {
  const lang = v.lang(req.query.lang, 'en');
  res.json(await learningService.list(req.user.id, lang));
});

const progress = asyncH(async (req, res) => {
  const lang = v.lang(req.query.lang, 'en');
  res.json(await learningService.progress(req.user.id, lang));
});

const detail = asyncH(async (req, res) => {
  const lang = v.lang(req.query.lang, 'en');
  res.json(await learningService.detail(req.user.id, req.params.id, lang));
});

const complete = asyncH(async (req, res) => {
  const lang = v.lang(req.body.lang || req.query.lang, 'en');
  const quizCorrect = req.body.quiz_correct === undefined ? null : !!req.body.quiz_correct;
  const allocation = req.body.allocation && typeof req.body.allocation === 'object' ? req.body.allocation : null;
  res.json(await learningService.complete(req.user.id, req.params.id, { quizCorrect, allocation }, lang));
});

module.exports = { list, detail, progress, complete };
