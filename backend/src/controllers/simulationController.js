'use strict';
/**
 * Stage 3 historical crises and Stage 4 AI scenarios — the two decision-training
 * modules from the original prototype, now served from PostgreSQL and with
 * decisions persisted per user.
 */
const { query } = require('../config/database');
const ApiError = require('../utils/ApiError');
const v = require('../utils/validate');
const userModel = require('../models/userModel');
const gamification = require('../services/gamificationService');

const asyncH = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/* ------------------------------------------------------------------ crises */

const listCrises = asyncH(async (req, res) => {
  const { rows } = await query(
    `SELECT c.id, c.code, c.position, c.payload, c.xp_reward, d.choice, d.created_at AS decided_at
       FROM crises c
       LEFT JOIN crisis_decisions d ON d.crisis_id = c.id AND d.user_id = $1
      WHERE c.is_active ORDER BY c.position`,
    [req.user.id]
  );
  // payload is spread FIRST so its legacy string `id` cannot shadow the real
  // database primary key that the /decide route needs.
  const crises = rows.map(r => ({
    ...r.payload,
    slug: r.payload.id,
    id: r.id,
    code: r.code,
    position: r.position,
    xp_reward: r.xp_reward,
    completed: !!r.choice,
    choice: r.choice || null,
    decided_at: r.decided_at
  }));
  res.json({
    count: crises.length,
    completed: crises.filter(c => c.completed).length,
    all_completed: crises.length > 0 && crises.every(c => c.completed),
    crises
  });
});

const decideCrisis = asyncH(async (req, res) => {
  const id = v.intId(req.params.id, 'Crisis id');
  const choice = v.str(req.body.choice, 'choice', { max: 16 });

  const { rows } = await query('SELECT id, payload, xp_reward FROM crises WHERE id = $1 AND is_active', [id]);
  if (!rows.length) throw ApiError.notFound('That crisis does not exist.', 'CRISIS_NOT_FOUND');
  const payload = rows[0].payload;
  const valid = (payload.choices || []).some(c => c[0] === choice);
  if (!valid) throw ApiError.badRequest('That is not a valid choice for this crisis.', 'INVALID_CHOICE');

  const ins = await query(
    `INSERT INTO crisis_decisions (user_id, crisis_id, choice) VALUES ($1,$2,$3)
     ON CONFLICT (user_id, crisis_id) DO UPDATE SET choice = EXCLUDED.choice
     RETURNING (xmax = 0) AS inserted`,
    [req.user.id, id, choice]
  );
  const first = ins.rows[0].inserted;
  if (first) await userModel.addRewards(req.user.id, { xp: rows[0].xp_reward, decisions: 1 });

  await userModel.touchStreak(req.user.id);
  const unlocked = await gamification.evaluateAchievements(req.user.id);
  if (first) {
    await gamification.progressReward(req.user.id, 'weekly_crises', 1);
    await gamification.progressReward(req.user.id, 'ms_first_crisis', 1);
  }
  const profile = await userModel.getProfile(req.user.id);

  const { rows: all } = await query(
    `SELECT count(*)::int AS total,
            (SELECT count(*)::int FROM crisis_decisions WHERE user_id=$1) AS done
       FROM crises WHERE is_active`, [req.user.id]);

  res.json({
    crisis_id: id,
    choice,
    first_decision: first,
    xp_awarded: first ? rows[0].xp_reward : 0,
    feedback: payload.fb ? payload.fb[choice] : null,
    timeline: payload.timeline || [],
    timeline_source: payload.timelineSrc || null,
    xp: profile.xp,
    coins: profile.coins,
    achievements_unlocked: unlocked,
    completed: all[0].done,
    total: all[0].total,
    all_completed: all[0].done >= all[0].total
  });
});

/* --------------------------------------------------------------- scenarios */

const listScenarios = asyncH(async (req, res) => {
  const { rows } = await query('SELECT id, code, payload FROM scenarios WHERE is_active ORDER BY id');
  res.json({
    count: rows.length,
    scenarios: rows.map(r => ({ ...r.payload, id: r.id, code: r.code }))
  });
});

const decideScenario = asyncH(async (req, res) => {
  const id = v.intId(req.params.id, 'Scenario id');
  const optionIndex = Number(req.body.option_index);
  if (!Number.isInteger(optionIndex) || optionIndex < 0) {
    throw ApiError.badRequest('option_index must be a non-negative integer.', 'INVALID_OPTION');
  }
  const { rows } = await query('SELECT payload FROM scenarios WHERE id = $1 AND is_active', [id]);
  if (!rows.length) throw ApiError.notFound('That scenario does not exist.', 'SCENARIO_NOT_FOUND');
  const option = (rows[0].payload.options || [])[optionIndex];
  if (!option) throw ApiError.badRequest('That option does not exist in this scenario.', 'INVALID_OPTION');

  await query('INSERT INTO scenario_decisions (user_id, scenario_id, option_index) VALUES ($1,$2,$3)',
    [req.user.id, id, optionIndex]);
  await userModel.addRewards(req.user.id, { xp: 25, decisions: 1 });
  await userModel.touchStreak(req.user.id);
  const unlocked = await gamification.evaluateAchievements(req.user.id);
  await gamification.progressReward(req.user.id, 'trade_scenario', 1);
  await gamification.progressReward(req.user.id, 'ms_five_scenarios', 1);
  const profile = await userModel.getProfile(req.user.id);

  res.json({
    scenario_id: id,
    option_index: optionIndex,
    outcome: option,
    xp_awarded: 25,
    xp: profile.xp,
    coins: profile.coins,
    achievements_unlocked: unlocked
  });
});

/* ----------------------------------------------------------- coach insights */

const insights = asyncH(async (req, res) => {
  const lang = v.lang(req.query.lang, 'en');
  const assessmentService = require('../services/assessmentService');
  const learningService = require('../services/learningService');
  const portfolioService = require('../services/portfolioService');

  const [stats, assessment, progress, perf, profile] = await Promise.all([
    gamification.userStats(req.user.id),
    assessmentService.latestResult(req.user.id, lang),
    learningService.progress(req.user.id, lang),
    portfolioService.performance(req.user.id, lang),
    userModel.getProfile(req.user.id)
  ]);

  const done = profile.decisions;
  const ar = lang === 'ar';
  const performanceText = done > 0
    ? (ar
      ? `سجّلت ${done} قراراً مُقيّماً. جودة قراراتك تتحسّن مع الممارسة — واصل تطبيق الانضباط نفسه في السيناريوهات.`
      : `You've logged ${done} scored decision${done === 1 ? '' : 's'}. Decision quality is trending up as you practice — keep applying the same discipline in scenarios.`)
    : (ar
      ? 'لا قرارات مسجّلة بعد. أكمل درساً أو أزمة أو سيناريو وسأبدأ بتتبّع جودة قراراتك هنا.'
      : "No decisions logged yet. Complete a lesson, crisis, or scenario and I'll start tracking your decision quality here.");

  const mistakeText = stats.scenarios_completed
    ? (ar
      ? 'أحياناً تفرط في وزن أصل واحد تحت الضغط. الأمر يتحسّن — واصل تحجيم المراكز وفق مستوى مخاطرك.'
      : "You occasionally over-weight a single asset under pressure. It's improving — keep sizing positions to your risk tier.")
    : (ar
      ? 'بعد بضعة قرارات في السيناريوهات، سأبرز أنماطك المتكرّرة هنا.'
      : "Once you make a few scenario decisions, I'll surface your recurring patterns here.");

  res.json({
    decisions: done,
    learning_progress_pct: progress.percent,
    risk_level: profile.risk_level,
    risk_awareness: assessment ? assessment.risk_awareness : null,
    diversification_score: perf.diversification_score,
    performance: performanceText,
    mistake_pattern: mistakeText,
    strength: assessment ? assessment.strength : null,
    watch: assessment ? assessment.watch : null,
    stats,
    portfolio: {
      net_worth: perf.net_worth,
      total_profit_loss: perf.total_profit_loss,
      total_profit_loss_pct: perf.total_profit_loss_pct,
      trades: perf.trades
    }
  });
});

module.exports = { listCrises, decideCrisis, listScenarios, decideScenario, insights };
