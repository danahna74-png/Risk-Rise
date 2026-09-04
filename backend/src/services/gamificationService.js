'use strict';
/**
 * gamificationService — XP, coins, streaks, achievements, challenges,
 * milestones and the leaderboard, all persisted in PostgreSQL so progress
 * follows the user across devices.
 *
 * Coins are a virtual in-app currency with no real-world value.
 */
const { query } = require('../config/database');
const ApiError = require('../utils/ApiError');
const userModel = require('../models/userModel');

/* --------------------------------------------------------- user statistics */

async function userStats(userId) {
  const { rows } = await query(
    `SELECT
       (SELECT count(*)::int FROM lesson_progress   WHERE user_id=$1 AND completed) AS lessons_completed,
       (SELECT count(*)::int FROM crisis_decisions  WHERE user_id=$1)               AS crises_completed,
       (SELECT count(*)::int FROM scenario_decisions WHERE user_id=$1)              AS scenarios_completed,
       (SELECT count(*)::int FROM transactions      WHERE user_id=$1)               AS transactions,
       (SELECT count(*)::int FROM transactions      WHERE user_id=$1 AND type='BUY') AS buys,
       (SELECT count(*)::int FROM assessment_results WHERE user_id=$1)              AS assessments,
       (SELECT count(DISTINCT a.type)::int
          FROM portfolio_holdings h JOIN assets a ON a.id=h.asset_id
         WHERE h.user_id=$1 AND h.quantity > 0)                                     AS distinct_asset_types,
       (SELECT streak FROM user_profiles WHERE user_id=$1)                          AS streak,
       (SELECT xp FROM user_profiles WHERE user_id=$1)                              AS xp,
       (SELECT coins FROM user_profiles WHERE user_id=$1)                           AS coins,
       (SELECT decisions FROM user_profiles WHERE user_id=$1)                       AS decisions,
       (SELECT investment_profile FROM assessment_results WHERE user_id=$1
         ORDER BY completed_at DESC LIMIT 1)                                        AS tier`,
    [userId]
  );
  return rows[0];
}

/* ------------------------------------------------------------ achievements */

function ruleMet(rule, stats, extra) {
  const t = Number(rule.threshold || 1);
  switch (rule.type) {
    case 'assessment_completed':   return stats.assessments >= t;
    case 'lessons_completed':      return stats.lessons_completed >= t;
    case 'crises_completed':       return stats.crises_completed >= t;
    case 'scenarios_completed':    return stats.scenarios_completed >= t;
    case 'transactions':           return stats.transactions >= t;
    case 'distinct_asset_types':   return stats.distinct_asset_types >= t;
    case 'streak':                 return stats.streak >= t;
    case 'survived_event':         return !!(extra && extra.survivedEvent);
    default:                       return false;
  }
}

/**
 * Evaluate every achievement for the user and unlock the newly earned ones,
 * granting their XP/coins exactly once (UNIQUE(user_id, achievement_id)).
 */
async function evaluateAchievements(userId, extra = {}) {
  const stats = await userStats(userId);
  const { rows: all } = await query('SELECT id, code, name_en, name_ar, icon, xp_reward, coin_reward, rule FROM achievements ORDER BY position');
  const { rows: owned } = await query('SELECT achievement_id FROM user_achievements WHERE user_id = $1', [userId]);
  const have = new Set(owned.map(r => r.achievement_id));

  const unlocked = [];
  for (const a of all) {
    if (have.has(a.id)) continue;
    if (!ruleMet(a.rule, stats, extra)) continue;
    const res = await query(
      'INSERT INTO user_achievements (user_id, achievement_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING id',
      [userId, a.id]
    );
    if (res.rowCount) {
      if (a.xp_reward || a.coin_reward) {
        await userModel.addRewards(userId, { xp: a.xp_reward, coins: a.coin_reward });
      }
      unlocked.push({ id: a.id, code: a.code, name_en: a.name_en, name_ar: a.name_ar, icon: a.icon, xp_reward: a.xp_reward, coin_reward: a.coin_reward });
    }
  }
  return unlocked;
}

async function listAchievements(userId, lang = 'en') {
  const { rows } = await query(
    `SELECT a.id, a.code, a.name_en, a.name_ar, a.description_en, a.description_ar,
            a.icon, a.xp_reward, a.coin_reward, a.rule, a.position,
            ua.unlocked_at
       FROM achievements a
       LEFT JOIN user_achievements ua ON ua.achievement_id = a.id AND ua.user_id = $1
      ORDER BY a.position`,
    [userId]
  );
  const stats = userId ? await userStats(userId) : null;
  return rows.map(a => ({
    id: a.id, code: a.code,
    name: lang === 'ar' ? a.name_ar : a.name_en,
    name_en: a.name_en, name_ar: a.name_ar,
    description: lang === 'ar' ? a.description_ar : a.description_en,
    icon: a.icon, xp_reward: a.xp_reward, coin_reward: a.coin_reward,
    unlocked: !!a.unlocked_at, unlocked_at: a.unlocked_at || null,
    progress: stats ? achievementProgress(a.rule, stats) : null
  }));
}

function achievementProgress(rule, stats) {
  const t = Number(rule.threshold || 1);
  const map = {
    assessment_completed: stats.assessments,
    lessons_completed: stats.lessons_completed,
    crises_completed: stats.crises_completed,
    scenarios_completed: stats.scenarios_completed,
    transactions: stats.transactions,
    distinct_asset_types: stats.distinct_asset_types,
    streak: stats.streak
  };
  const cur = map[rule.type];
  if (cur === undefined) return null;
  return { current: cur, goal: t, pct: Math.min(100, Math.round((cur / t) * 100)) };
}

/* ------------------------------------------------- challenges / milestones */

async function listRewards(userId, lang = 'en') {
  const { rows } = await query(
    `SELECT r.id, r.code, r.kind, r.title_en, r.title_ar, r.reward_en, r.reward_ar,
            r.icon, r.icon_bg, r.goal, r.xp_reward, r.coin_reward, r.requires_stage, r.position,
            COALESCE(ur.accepted,false) AS accepted,
            COALESCE(ur.progress,0)     AS progress,
            COALESCE(ur.completed,false) AS completed,
            ur.completed_at
       FROM rewards r
       LEFT JOIN user_rewards ur ON ur.reward_id = r.id AND ur.user_id = $1
      ORDER BY r.kind DESC, r.position`,
    [userId]
  );
  const profile = await userModel.getProfile(userId);
  const stats = await userStats(userId);
  return {
    xp: profile.xp,
    coins: profile.coins,
    streak: profile.streak,
    stats,
    challenges: rows.filter(r => r.kind === 'challenge').map(r => presentReward(r, lang)),
    milestones: rows.filter(r => r.kind === 'milestone').map(r => presentReward(r, lang))
  };
}

function presentReward(r, lang) {
  return {
    id: r.id, code: r.code, kind: r.kind,
    title: lang === 'ar' ? r.title_ar : r.title_en,
    title_en: r.title_en, title_ar: r.title_ar,
    reward: lang === 'ar' ? r.reward_ar : r.reward_en,
    reward_en: r.reward_en, reward_ar: r.reward_ar,
    icon: r.icon, icon_bg: r.icon_bg, goal: r.goal,
    xp_reward: r.xp_reward, coin_reward: r.coin_reward,
    requires_stage: r.requires_stage,
    accepted: r.accepted, progress: Math.min(r.progress, r.goal),
    completed: r.completed, completed_at: r.completed_at
  };
}

async function acceptReward(userId, code) {
  const { rows } = await query('SELECT id, goal FROM rewards WHERE code = $1 AND kind = $2', [code, 'challenge']);
  if (!rows.length) throw ApiError.notFound('That challenge does not exist.', 'CHALLENGE_NOT_FOUND');
  await query(
    `INSERT INTO user_rewards (user_id, reward_id, accepted) VALUES ($1,$2,TRUE)
     ON CONFLICT (user_id, reward_id) DO UPDATE SET accepted = TRUE`,
    [userId, rows[0].id]
  );
  return { code, accepted: true };
}

/**
 * Advance every accepted challenge matching `code` by `inc`.
 * Completion is awarded exactly once and grants the challenge's XP/coins.
 */
async function progressReward(userId, code, inc = 1) {
  const { rows } = await query('SELECT id, goal, xp_reward, coin_reward FROM rewards WHERE code = $1', [code]);
  if (!rows.length) return null;
  const r = rows[0];

  const { rows: cur } = await query(
    'SELECT accepted, progress, completed FROM user_rewards WHERE user_id=$1 AND reward_id=$2', [userId, r.id]);
  // milestones auto-track; challenges only track once accepted
  const isMilestone = await query('SELECT kind FROM rewards WHERE id=$1', [r.id]).then(x => x.rows[0].kind === 'milestone');
  if (!isMilestone && (!cur.length || !cur[0].accepted)) return null;
  if (cur.length && cur[0].completed) return null;

  const { rows: upd } = await query(
    `INSERT INTO user_rewards (user_id, reward_id, accepted, progress)
     VALUES ($1,$2,TRUE,$3)
     ON CONFLICT (user_id, reward_id) DO UPDATE SET progress = user_rewards.progress + $3
     RETURNING progress, completed`,
    [userId, r.id, inc]
  );

  if (upd[0].progress >= r.goal && !upd[0].completed) {
    await query(
      'UPDATE user_rewards SET completed = TRUE, progress = $3, completed_at = now() WHERE user_id=$1 AND reward_id=$2',
      [userId, r.id, r.goal]);
    if (r.xp_reward || r.coin_reward) {
      await userModel.addRewards(userId, { xp: r.xp_reward, coins: r.coin_reward });
    }
    return { code, completed: true, xp_reward: r.xp_reward, coin_reward: r.coin_reward };
  }
  return { code, completed: false, progress: upd[0].progress, goal: r.goal };
}

/* ------------------------------------------------------------ leaderboard */

async function leaderboard(limit = 25) {
  const { rows } = await query(
    `SELECT u.id, u.name, u.is_demo, p.xp, p.coins, p.streak,
            p.virtual_balance, p.starting_balance,
            COALESCE((SELECT sum(h.quantity * a.price)
                        FROM portfolio_holdings h JOIN assets a ON a.id = h.asset_id
                       WHERE h.user_id = u.id), 0) AS holdings_value,
            (SELECT count(*)::int FROM lesson_progress WHERE user_id = u.id AND completed) AS lessons,
            t.name AS team_name
       FROM users u
       JOIN user_profiles p ON p.user_id = u.id
       LEFT JOIN team_members tm ON tm.user_id = u.id
       LEFT JOIN teams t ON t.id = tm.team_id
      ORDER BY p.xp DESC, p.coins DESC, u.id ASC
      LIMIT $1`,
    [Math.min(Number(limit) || 25, 100)]
  );
  return rows.map((r, i) => {
    const netWorth = Number(r.virtual_balance) + Number(r.holdings_value);
    const start = Number(r.starting_balance) || 1;
    return {
      rank: i + 1,
      user_id: r.id,
      name: r.name,
      is_demo: r.is_demo,
      xp: r.xp,
      coins: r.coins,
      streak: r.streak,
      lessons_completed: r.lessons,
      team: r.team_name,
      net_worth: Math.round(netWorth * 100) / 100,
      return_pct: Math.round(((netWorth / start) - 1) * 10000) / 100
    };
  });
}

module.exports = {
  userStats, evaluateAchievements, listAchievements, listRewards,
  acceptReward, progressReward, leaderboard
};
