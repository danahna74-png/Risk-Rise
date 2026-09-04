'use strict';
const userModel = require('../models/userModel');
const gamification = require('../services/gamificationService');
const assessmentService = require('../services/assessmentService');
const { publicProfile } = require('./authController');
const v = require('../utils/validate');
const ApiError = require('../utils/ApiError');

const asyncH = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const getProfile = asyncH(async (req, res) => {
  const lang = v.lang(req.query.lang, 'en');
  const profile = await userModel.getProfile(req.user.id);
  if (!profile) throw ApiError.notFound('Profile not found.');
  const [stats, assessment] = await Promise.all([
    gamification.userStats(req.user.id),
    assessmentService.latestResult(req.user.id, lang)
  ]);
  res.json({ profile: publicProfile(profile), stats, assessment });
});

const updateProfile = asyncH(async (req, res) => {
  const fields = {};
  if (req.body.name !== undefined) fields.name = v.str(req.body.name, 'Name', { min: 2, max: 120 });
  if (req.body.preferred_language !== undefined) fields.preferred_language = v.lang(req.body.preferred_language, 'en');
  if (req.body.investment_experience !== undefined) {
    fields.investment_experience = v.oneOf(req.body.investment_experience,
      ['beginner', 'intermediate', 'advanced'], 'Investment experience');
  }
  if (req.body.financial_goal !== undefined) {
    fields.financial_goal = v.str(req.body.financial_goal, 'Financial goal', { max: 40 });
  }
  if (!Object.keys(fields).length) throw ApiError.badRequest('Nothing to update.', 'NO_FIELDS');

  const profile = await userModel.updateProfile(req.user.id, fields);
  res.json({ profile: publicProfile(profile) });
});

/** Marks today's activity — drives the consecutive-day streak. */
const touchStreak = asyncH(async (req, res) => {
  const streak = await userModel.touchStreak(req.user.id);
  const unlocked = await gamification.evaluateAchievements(req.user.id);
  res.json({ ...streak, achievements_unlocked: unlocked });
});

/**
 * Reset Progress — wipes this user's journey (assessment, learning, crises,
 * scenarios, portfolio, transactions, achievements, rewards, team membership)
 * and restores the starting virtual balance. The account itself is kept.
 * Runs in one transaction so a partial reset is impossible.
 */
const resetProgress = asyncH(async (req, res) => {
  const { withTransaction } = require('../config/database');
  const env = require('../config/env');
  const uid = req.user.id;

  await withTransaction(async client => {
    for (const table of [
      'assessment_answers', 'assessment_results', 'lesson_progress', 'crisis_decisions',
      'scenario_decisions', 'transactions', 'portfolio_holdings', 'portfolio_snapshots',
      'user_achievements', 'user_rewards', 'ai_coach_messages', 'team_members'
    ]) {
      await client.query(`DELETE FROM ${table} WHERE user_id = $1`, [uid]);
    }
    // remove any team this user owned that is now empty
    await client.query(
      `DELETE FROM teams t WHERE t.owner_id = $1 AND NOT t.is_sample
         AND NOT EXISTS (SELECT 1 FROM team_members m WHERE m.team_id = t.id)`, [uid]);
    await client.query(
      `UPDATE user_profiles
          SET risk_level = NULL, xp = 0, coins = 0, streak = 0, streak_last_day = NULL,
              decisions = 0, virtual_balance = $2, starting_balance = $2,
              investment_experience = 'beginner'
        WHERE user_id = $1`,
      [uid, env.STARTING_VIRTUAL_BALANCE]
    );
  });

  await userModel.touchStreak(uid);
  const profile = await userModel.getProfile(uid);
  res.json({ ok: true, reset: true, profile: publicProfile(profile) });
});

module.exports = { getProfile, updateProfile, touchStreak, resetProgress };
