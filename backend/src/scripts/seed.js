'use strict';
/**
 * Idempotent seeder. Safe to run repeatedly: every insert is an UPSERT keyed on
 * a natural unique column, so re-seeding refreshes content without duplicating.
 *
 * Creates a clearly-labelled DEMO account (demo@riskandrise.app / demo1234).
 */
const path = require('path');
const bcrypt = require('bcryptjs');
const { pool, query } = require('../config/database');
const env = require('../config/env');

const questions = require('../../seeds/assessment_questions');
const lessons = require('../../seeds/lessons');
const assets = require('../../seeds/assets');
const marketEvents = require('../../seeds/market_events');
const { achievements, rewards, sampleTeams } = require('../../seeds/gamification');
const crises = require('../../seeds/crises.json');
const scenarios = require('../../seeds/scenarios.json');

/**
 * Report what is ACTUALLY in the database after seeding.
 * The previous version returned the JS array length, so the summary said
 * "market events : 10" even when the table was empty — which made a missing
 * seed impossible to spot. Always count the real rows.
 */
async function count(table, whereTrue) {
  const sql = `SELECT count(*)::int AS n FROM ${table}` + (whereTrue ? ` WHERE ${whereTrue}` : '');
  const { rows } = await query(sql);
  return rows[0].n;
}

async function seedQuestions() {
  for (const q of questions) {
    await query(
      `INSERT INTO assessment_questions
         (position, competency, domain_en, domain_ar, question, question_en, question_ar, visual, options, scoring)
       VALUES ($1,$2,$3,$4,$5,$5,$6,$7,$8,$9)
       ON CONFLICT (position) DO UPDATE SET
         competency=EXCLUDED.competency, domain_en=EXCLUDED.domain_en, domain_ar=EXCLUDED.domain_ar,
         question=EXCLUDED.question, question_en=EXCLUDED.question_en, question_ar=EXCLUDED.question_ar,
         visual=EXCLUDED.visual, options=EXCLUDED.options, scoring=EXCLUDED.scoring`,
      [q.position, q.competency, q.domain_en, q.domain_ar, q.question_en, q.question_ar,
        q.visual, JSON.stringify(q.options), JSON.stringify(q.scoring)]
    );
  }
  return count('assessment_questions');
}

async function seedLessons() {
  for (const l of lessons) {
    await query(
      `INSERT INTO lessons
        (slug, position, competency, topic_en, topic_ar, title_en, title_ar, icon,
         head_en, head_ar, body_en, body_ar, personal_en, personal_ar,
         exercise_prompt_en, exercise_prompt_ar, quiz_pool, xp_reward, coin_reward)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       ON CONFLICT (slug) DO UPDATE SET
         position=EXCLUDED.position, competency=EXCLUDED.competency,
         topic_en=EXCLUDED.topic_en, topic_ar=EXCLUDED.topic_ar,
         title_en=EXCLUDED.title_en, title_ar=EXCLUDED.title_ar, icon=EXCLUDED.icon,
         head_en=EXCLUDED.head_en, head_ar=EXCLUDED.head_ar,
         body_en=EXCLUDED.body_en, body_ar=EXCLUDED.body_ar,
         personal_en=EXCLUDED.personal_en, personal_ar=EXCLUDED.personal_ar,
         exercise_prompt_en=EXCLUDED.exercise_prompt_en, exercise_prompt_ar=EXCLUDED.exercise_prompt_ar,
         quiz_pool=EXCLUDED.quiz_pool, xp_reward=EXCLUDED.xp_reward, coin_reward=EXCLUDED.coin_reward`,
      [l.slug, l.position, l.competency, l.topic_en, l.topic_ar, l.title_en, l.title_ar, l.icon,
        l.head_en, l.head_ar, l.body_en, l.body_ar, l.personal_en, l.personal_ar,
        l.exercise_prompt_en, l.exercise_prompt_ar, JSON.stringify(l.quiz_pool),
        l.xp_reward || 40, l.coin_reward || 120]
    );
  }
  return count('lessons');
}

async function seedAssets() {
  for (const a of assets) {
    await query(
      `INSERT INTO assets
         (symbol, name, name_ar, name_en, type, price, base_price, risk_level,
          expected_return, volatility, description, description_ar, description_en, icon)
       VALUES ($1,$2,$3,$4,$5,$6,$6,$7,$8,$9,$10,$11,$12,$13)
       ON CONFLICT (symbol) DO UPDATE SET
         name=EXCLUDED.name, name_ar=EXCLUDED.name_ar, name_en=EXCLUDED.name_en,
         type=EXCLUDED.type, base_price=EXCLUDED.base_price, risk_level=EXCLUDED.risk_level,
         expected_return=EXCLUDED.expected_return, volatility=EXCLUDED.volatility,
         description=EXCLUDED.description, description_ar=EXCLUDED.description_ar,
         description_en=EXCLUDED.description_en, icon=EXCLUDED.icon`,
      [a.symbol, a.name_en, a.name_ar, a.name_en, a.type, a.price, a.risk_level,
        a.expected_return, a.volatility, a.description_en, a.description_ar, a.description_en, a.icon]
    );
  }
  return count('assets');
}

async function seedEvents() {
  for (const e of marketEvents) {
    await query(
      `INSERT INTO market_events
         (code, name, name_ar, name_en, description, description_ar, description_en,
          severity, affected_asset_types, price_impact, duration_seconds, icon, is_template)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,TRUE)
       ON CONFLICT (code) DO UPDATE SET
         name=EXCLUDED.name, name_ar=EXCLUDED.name_ar, name_en=EXCLUDED.name_en,
         description=EXCLUDED.description, description_ar=EXCLUDED.description_ar,
         description_en=EXCLUDED.description_en, severity=EXCLUDED.severity,
         affected_asset_types=EXCLUDED.affected_asset_types, price_impact=EXCLUDED.price_impact,
         duration_seconds=EXCLUDED.duration_seconds, icon=EXCLUDED.icon,
         is_template=TRUE`,
      [e.code, e.name_en, e.name_ar, e.name_en, e.description_en, e.description_ar, e.description_en,
        e.severity, JSON.stringify(e.affected_asset_types), JSON.stringify(e.price_impact),
        e.duration_seconds, e.icon]
    );
  }
  return count('market_events', 'is_template');
}

async function seedCrises() {
  let i = 0;
  for (const c of crises) {
    i++;
    await query(
      `INSERT INTO crises (code, position, payload)
       VALUES ($1,$2,$3)
       ON CONFLICT (code) DO UPDATE SET position=EXCLUDED.position, payload=EXCLUDED.payload`,
      [c.id, i, JSON.stringify(c)]
    );
  }
  return count('crises');
}

async function seedScenarios() {
  let i = 0;
  for (const s of scenarios) {
    i++;
    await query(
      `INSERT INTO scenarios (code, payload)
       VALUES ($1,$2)
       ON CONFLICT (code) DO UPDATE SET payload=EXCLUDED.payload`,
      [`scenario_${i}`, JSON.stringify(s)]
    );
  }
  return count('scenarios');
}

async function seedGamification() {
  for (const a of achievements) {
    await query(
      `INSERT INTO achievements (code, name_en, name_ar, description_en, description_ar, icon, xp_reward, coin_reward, rule, position)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (code) DO UPDATE SET
         name_en=EXCLUDED.name_en, name_ar=EXCLUDED.name_ar,
         description_en=EXCLUDED.description_en, description_ar=EXCLUDED.description_ar,
         icon=EXCLUDED.icon, xp_reward=EXCLUDED.xp_reward, coin_reward=EXCLUDED.coin_reward,
         rule=EXCLUDED.rule, position=EXCLUDED.position`,
      [a.code, a.name_en, a.name_ar, a.description_en, a.description_ar, a.icon,
        a.xp_reward, a.coin_reward, JSON.stringify(a.rule), a.position]
    );
  }
  for (const r of rewards) {
    await query(
      `INSERT INTO rewards (code, kind, title_en, title_ar, reward_en, reward_ar, icon, icon_bg, goal, xp_reward, coin_reward, requires_stage, position)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       ON CONFLICT (code) DO UPDATE SET
         kind=EXCLUDED.kind, title_en=EXCLUDED.title_en, title_ar=EXCLUDED.title_ar,
         reward_en=EXCLUDED.reward_en, reward_ar=EXCLUDED.reward_ar, icon=EXCLUDED.icon,
         icon_bg=EXCLUDED.icon_bg, goal=EXCLUDED.goal, xp_reward=EXCLUDED.xp_reward,
         coin_reward=EXCLUDED.coin_reward, requires_stage=EXCLUDED.requires_stage, position=EXCLUDED.position`,
      [r.code, r.kind, r.title_en, r.title_ar, r.reward_en, r.reward_ar, r.icon, r.icon_bg,
        r.goal, r.xp_reward, r.coin_reward, r.requires_stage, r.position]
    );
  }
  for (const t of sampleTeams) {
    await query(
      `INSERT INTO teams (name, description, is_sample, risk_score, div_score, cons_score, resp_score, logic_score, profit_score, pnl_pct, risk_pct)
       VALUES ($1,$2,TRUE,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (name) DO UPDATE SET
         risk_score=EXCLUDED.risk_score, div_score=EXCLUDED.div_score, cons_score=EXCLUDED.cons_score,
         resp_score=EXCLUDED.resp_score, logic_score=EXCLUDED.logic_score, profit_score=EXCLUDED.profit_score,
         pnl_pct=EXCLUDED.pnl_pct, risk_pct=EXCLUDED.risk_pct`,
      [t.name, 'Illustrative sample team — demonstrates the Strategic Score system. Not a real team.',
        t.risk_score, t.div_score, t.cons_score, t.resp_score, t.logic_score, t.profit_score, t.pnl_pct, t.risk_pct]
    );
  }
  return {
    achievements: await count('achievements'),
    rewards: await count('rewards'),
    teams: await count('teams', 'is_sample')
  };
}

async function seedDemoUser() {
  const email = 'demo@riskandrise.app';
  const hash = await bcrypt.hash('demo1234', 10);
  const { rows } = await query(
    `INSERT INTO users (name, email, password_hash, is_demo)
     VALUES ($1,$2,$3,TRUE)
     ON CONFLICT (email) DO UPDATE SET name=EXCLUDED.name, password_hash=EXCLUDED.password_hash
     RETURNING id`,
    ['Demo Account (sample data)', email, hash]
  );
  const userId = rows[0].id;
  await query(
    `INSERT INTO user_profiles (user_id, virtual_balance, starting_balance)
     VALUES ($1,$2,$2) ON CONFLICT (user_id) DO NOTHING`,
    [userId, env.STARTING_VIRTUAL_BALANCE]
  );
  return email;
}

async function main() {
  console.log('[seed] seeding Risk & Rise reference data…');
  const q = await seedQuestions();          console.log(`[seed] assessment questions : ${q}`);
  const l = await seedLessons();            console.log(`[seed] lessons              : ${l}`);
  const a = await seedAssets();             console.log(`[seed] assets               : ${a}`);
  const e = await seedEvents();             console.log(`[seed] market events        : ${e}`);
  const c = await seedCrises();             console.log(`[seed] historical crises    : ${c}`);
  const s = await seedScenarios();          console.log(`[seed] AI scenarios         : ${s}`);
  const g = await seedGamification();       console.log(`[seed] achievements/rewards : ${g.achievements}/${g.rewards}, sample teams: ${g.teams}`);
  const d = await seedDemoUser();           console.log(`[seed] demo account         : ${d} (password: demo1234) — clearly labelled as a demo account`);
  console.log('[seed] done.');
}

main()
  .then(() => pool.end())
  .catch(err => { console.error('[seed] FAILED:', err); pool.end(); process.exit(1); });
