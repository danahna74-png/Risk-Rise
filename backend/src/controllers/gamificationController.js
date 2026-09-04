'use strict';
const gamification = require('../services/gamificationService');
const teamService = require('../services/teamService');
const v = require('../utils/validate');

const asyncH = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const rewards = asyncH(async (req, res) => {
  const lang = v.lang(req.query.lang, 'en');
  res.json(await gamification.listRewards(req.user.id, lang));
});

const acceptChallenge = asyncH(async (req, res) => {
  const code = v.str(req.params.code, 'Challenge code', { max: 40 });
  const out = await gamification.acceptReward(req.user.id, code);
  const lang = v.lang(req.query.lang, 'en');
  res.json({ ...out, rewards: await gamification.listRewards(req.user.id, lang) });
});

const progressChallenge = asyncH(async (req, res) => {
  const code = v.str(req.params.code, 'Challenge code', { max: 40 });
  const inc = req.body.increment === undefined ? 1 : v.positiveNumber(req.body.increment, 'increment', { max: 100 });
  const lang = v.lang(req.body.lang || req.query.lang, 'en');
  const out = await gamification.progressReward(req.user.id, code, Math.round(inc));
  res.json({ result: out, rewards: await gamification.listRewards(req.user.id, lang) });
});

const achievements = asyncH(async (req, res) => {
  const lang = v.lang(req.query.lang, 'en');
  res.json({ achievements: await gamification.listAchievements(req.user.id, lang) });
});

const userAchievements = asyncH(async (req, res) => {
  const lang = v.lang(req.query.lang, 'en');
  const all = await gamification.listAchievements(req.user.id, lang);
  res.json({
    unlocked: all.filter(a => a.unlocked),
    locked: all.filter(a => !a.unlocked),
    stats: await gamification.userStats(req.user.id)
  });
});

const leaderboard = asyncH(async (req, res) => {
  const lang = v.lang(req.query.lang, 'en');
  const [players, teams] = await Promise.all([
    gamification.leaderboard(req.query.limit || 25),
    teamService.leaderboard(req.user.id, lang)
  ]);
  res.json({ players, ...teams });
});

module.exports = { rewards, acceptChallenge, progressChallenge, achievements, userAchievements, leaderboard };
