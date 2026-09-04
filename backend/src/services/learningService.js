'use strict';
/**
 * learningService — lessons, lesson detail, completion, persistent progress,
 * plus the personalised ordering that comes from the user's assessment.
 */
const { query, withTransaction } = require('../config/database');
const ApiError = require('../utils/ApiError');
const userModel = require('../models/userModel');
const gamification = require('./gamificationService');
const assessmentService = require('./assessmentService');

/** The first five lessons map 1:1 onto the assessment's five journey slots. */
const JOURNEY_SLUGS = ['fundamentals', 'risk-management', 'diversification', 'market-behavior', 'long-term'];

function presentLesson(l, lang, progress) {
  return {
    id: l.id,
    slug: l.slug,
    position: l.position,
    competency: l.competency,
    icon: l.icon,
    topic: lang === 'ar' ? l.topic_ar : l.topic_en,
    topic_en: l.topic_en, topic_ar: l.topic_ar,
    title: lang === 'ar' ? l.title_ar : l.title_en,
    title_en: l.title_en, title_ar: l.title_ar,
    head: lang === 'ar' ? l.head_ar : l.head_en,
    body: lang === 'ar' ? l.body_ar : l.body_en,
    personal: lang === 'ar' ? l.personal_ar : l.personal_en,
    exercise_prompt: lang === 'ar' ? l.exercise_prompt_ar : l.exercise_prompt_en,
    xp_reward: l.xp_reward,
    coin_reward: l.coin_reward,
    completed: !!(progress && progress.completed),
    completed_at: (progress && progress.completed_at) || null
  };
}

function presentQuiz(pool, lang) {
  return (pool || []).map(q => ({
    question: lang === 'ar' ? q.q_ar : q.q_en,
    question_en: q.q_en, question_ar: q.q_ar,
    options: (q.opts || []).map(o => ({
      text: lang === 'ar' ? o.ar : o.en, text_en: o.en, text_ar: o.ar, correct: !!o.correct
    })),
    right: lang === 'ar' ? q.right_ar : q.right_en,
    wrong: lang === 'ar' ? q.wrong_ar : q.wrong_en
  }));
}

async function list(userId, lang = 'en') {
  const { rows } = await query(
    `SELECT l.*, p.completed, p.completed_at
       FROM lessons l
       LEFT JOIN lesson_progress p ON p.lesson_id = l.id AND p.user_id = $1
      WHERE l.is_active
      ORDER BY l.position`,
    [userId || null]
  );

  // personalised order for the five journey lessons
  let journey = [0, 1, 2, 3, 4];
  if (userId) {
    const result = await assessmentService.latestResult(userId, lang);
    if (result && Array.isArray(result.journey) && result.journey.length === 5) journey = result.journey;
  }
  const bySlug = new Map(rows.map(r => [r.slug, r]));
  const journeyLessons = journey
    .map(i => bySlug.get(JOURNEY_SLUGS[i]))
    .filter(Boolean)
    .map(l => presentLesson(l, lang, l));
  const extras = rows
    .filter(r => !JOURNEY_SLUGS.includes(r.slug))
    .map(l => presentLesson(l, lang, l));

  const completed = rows.filter(r => r.completed).length;
  const journeyCompleted = journeyLessons.filter(l => l.completed).length;

  return {
    journey: journeyLessons,
    library: extras,
    lessons: journeyLessons.concat(extras),
    progress: {
      journey_completed: journeyCompleted,
      journey_total: journeyLessons.length,
      completed,
      total: rows.length,
      percent: rows.length ? Math.round((completed / rows.length) * 100) : 0
    }
  };
}

async function detail(userId, id, lang = 'en') {
  const isSlug = Number.isNaN(Number(id));
  const { rows } = await query(
    `SELECT l.*, p.completed, p.completed_at, p.allocation
       FROM lessons l
       LEFT JOIN lesson_progress p ON p.lesson_id = l.id AND p.user_id = $2
      WHERE l.is_active AND ${isSlug ? 'l.slug = $1' : 'l.id = $1::int'}`,
    [isSlug ? String(id) : Number(id), userId || null]
  );
  if (!rows.length) throw ApiError.notFound('That lesson does not exist.', 'LESSON_NOT_FOUND');
  const l = rows[0];
  const out = presentLesson(l, lang, l);
  out.quiz = presentQuiz(l.quiz_pool, lang);
  out.allocation = l.allocation || null;
  return out;
}

async function progress(userId, lang = 'en') {
  const data = await list(userId, lang);
  const { rows } = await query(
    `SELECT l.id, l.slug, l.topic_en, l.topic_ar, p.completed, p.completed_at
       FROM lesson_progress p JOIN lessons l ON l.id = p.lesson_id
      WHERE p.user_id = $1 ORDER BY p.completed_at DESC NULLS LAST`, [userId]);
  return {
    ...data.progress,
    journey: data.journey.map(l => ({ id: l.id, slug: l.slug, topic: l.topic, completed: l.completed })),
    recent: rows.map(r => ({
      id: r.id, slug: r.slug,
      topic: lang === 'ar' ? r.topic_ar : r.topic_en,
      completed: r.completed, completed_at: r.completed_at
    }))
  };
}

/**
 * Complete a lesson. XP/coins are awarded exactly once per lesson: repeating
 * a lesson updates the record but does not pay out again.
 */
async function complete(userId, id, { quizCorrect = null, allocation = null } = {}, lang = 'en') {
  const lesson = await detail(userId, id, lang);

  if (allocation && typeof allocation === 'object') {
    const total = Object.values(allocation).reduce((s, v) => s + Number(v || 0), 0);
    if (Math.round(total) !== 100) {
      throw ApiError.unprocessable('Total allocation must equal 100%.', 'INVALID_ALLOCATION', { total });
    }
  }

  const { firstTime } = await withTransaction(async client => {
    const { rows } = await client.query(
      'SELECT id, completed FROM lesson_progress WHERE user_id=$1 AND lesson_id=$2 FOR UPDATE',
      [userId, lesson.id]);
    const already = rows.length && rows[0].completed;

    await client.query(
      `INSERT INTO lesson_progress (user_id, lesson_id, completed, quiz_correct, allocation, completed_at)
       VALUES ($1,$2,TRUE,$3,$4, now())
       ON CONFLICT (user_id, lesson_id) DO UPDATE
         SET completed = TRUE,
             quiz_correct = COALESCE(EXCLUDED.quiz_correct, lesson_progress.quiz_correct),
             allocation = COALESCE(EXCLUDED.allocation, lesson_progress.allocation),
             completed_at = COALESCE(lesson_progress.completed_at, now())`,
      [userId, lesson.id, quizCorrect, allocation ? JSON.stringify(allocation) : null]
    );

    if (!already) {
      await client.query(
        `UPDATE user_profiles SET xp = xp + $2, coins = coins + $3, decisions = decisions + 1
          WHERE user_id = $1`,
        [userId, lesson.xp_reward, lesson.coin_reward]);
    }
    return { firstTime: !already };
  });

  await userModel.touchStreak(userId);
  const unlocked = await gamification.evaluateAchievements(userId);
  await gamification.progressReward(userId, 'daily_lesson', firstTime ? 1 : 0);
  await gamification.progressReward(userId, 'ms_first_lesson', firstTime ? 1 : 0);

  const profile = await userModel.getProfile(userId);
  const after = await list(userId, lang);

  return {
    lesson_id: lesson.id,
    slug: lesson.slug,
    completed: true,
    first_completion: firstTime,
    xp_awarded: firstTime ? lesson.xp_reward : 0,
    coins_awarded: firstTime ? lesson.coin_reward : 0,
    xp: profile.xp,
    coins: profile.coins,
    streak: profile.streak,
    achievements_unlocked: unlocked,
    progress: after.progress,
    next_lesson: after.journey.find(l => !l.completed) || null
  };
}

module.exports = { list, detail, progress, complete, JOURNEY_SLUGS };
