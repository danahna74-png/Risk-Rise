'use strict';

/** Achievements — evaluated server-side by services/gamificationService.js */
const achievements = [
  { code: 'assessment_complete', position: 1, icon: '🎯', xp_reward: 60, coin_reward: 100,
    name_en: 'Risk Explorer', name_ar: 'مستكشف المخاطر',
    description_en: 'Complete the investor risk assessment.', description_ar: 'أكمل تقييم مخاطر المستثمر.',
    rule: { type: 'assessment_completed', threshold: 1 } },
  { code: 'first_lesson', position: 2, icon: '📘', xp_reward: 40, coin_reward: 80,
    name_en: 'First Lesson', name_ar: 'أول درس',
    description_en: 'Complete your first learning lesson.', description_ar: 'أكمل أول درس تعليمي.',
    rule: { type: 'lessons_completed', threshold: 1 } },
  { code: 'learning_streak', position: 3, icon: '🔥', xp_reward: 120, coin_reward: 200,
    name_en: 'Learning Streak', name_ar: 'سلسلة التعلّم',
    description_en: 'Return and learn on 3 consecutive days.', description_ar: 'عُد وتعلّم في 3 أيام متتالية.',
    rule: { type: 'streak', threshold: 3 } },
  { code: 'first_investment', position: 4, icon: '💹', xp_reward: 80, coin_reward: 150,
    name_en: 'First Investment', name_ar: 'أول استثمار',
    description_en: 'Make your first simulated BUY order.', description_ar: 'نفّذ أول أمر شراء محاكى.',
    rule: { type: 'transactions', threshold: 1 } },
  { code: 'diversification_master', position: 5, icon: '🧩', xp_reward: 150, coin_reward: 250,
    name_en: 'Diversification Master', name_ar: 'خبير التنويع',
    description_en: 'Hold four or more different asset types at the same time.', description_ar: 'احتفظ بأربعة أنواع أصول مختلفة أو أكثر في وقت واحد.',
    rule: { type: 'distinct_asset_types', threshold: 4 } },
  { code: 'crisis_survivor', position: 6, icon: '🛡️', xp_reward: 140, coin_reward: 220,
    name_en: 'Crisis Survivor', name_ar: 'ناجٍ من أزمة',
    description_en: 'Make a decision in a historical crisis simulation.', description_ar: 'اتّخذ قراراً في محاكاة أزمة تاريخية.',
    rule: { type: 'crises_completed', threshold: 1 } },
  { code: 'market_survivor', position: 7, icon: '🌪️', xp_reward: 160, coin_reward: 260,
    name_en: 'Market Survivor', name_ar: 'ناجٍ من السوق',
    description_en: 'Hold a positive portfolio through a live market event.', description_ar: 'حافظ على محفظة رابحة خلال حدث سوق مباشر.',
    rule: { type: 'survived_event', threshold: 1 } },
  { code: 'scholar', position: 8, icon: '🎓', xp_reward: 300, coin_reward: 500,
    name_en: 'Investment Scholar', name_ar: 'باحث استثماري',
    description_en: 'Complete eight learning lessons.', description_ar: 'أكمل ثمانية دروس تعليمية.',
    rule: { type: 'lessons_completed', threshold: 8 } }
];

/** Challenges + milestones (the Rewards screen) */
const rewards = [
  { code: 'daily_lesson', kind: 'challenge', position: 1, icon: '📅', icon_bg: 'rgba(63,193,214,.15)',
    title_en: 'Daily · Complete 1 lesson', title_ar: 'يومي · أكمل درساً واحداً',
    reward_en: '+50 XP', reward_ar: '+50 خبرة', goal: 1, xp_reward: 50, coin_reward: 0, requires_stage: null },
  { code: 'weekly_crises', kind: 'challenge', position: 2, icon: '🗓️', icon_bg: 'rgba(232,167,59,.15)',
    title_en: 'Weekly · Survive 3 crises', title_ar: 'أسبوعي · انجُ من ٣ أزمات',
    reward_en: '+300 XP + badge', reward_ar: '+300 خبرة + وسام', goal: 3, xp_reward: 300, coin_reward: 0, requires_stage: 3 },
  { code: 'trade_scenario', kind: 'challenge', position: 3, icon: '⚡', icon_bg: 'rgba(157,123,255,.16)',
    title_en: 'Trade an AI scenario', title_ar: 'خُض سيناريو ذكاء اصطناعي',
    reward_en: '+80 XP', reward_ar: '+80 خبرة', goal: 1, xp_reward: 80, coin_reward: 0, requires_stage: 4 },
  { code: 'first_trade', kind: 'challenge', position: 4, icon: '💹', icon_bg: 'rgba(46,211,160,.16)',
    title_en: 'Place your first simulated trade', title_ar: 'نفّذ أول صفقة محاكاة',
    reward_en: '+100 XP', reward_ar: '+100 خبرة', goal: 1, xp_reward: 100, coin_reward: 120, requires_stage: null },
  { code: 'diversify_four', kind: 'challenge', position: 5, icon: '🧩', icon_bg: 'rgba(110,139,255,.16)',
    title_en: 'Hold 4 different asset types', title_ar: 'احتفظ بـ4 أنواع أصول مختلفة',
    reward_en: '+150 XP', reward_ar: '+150 خبرة', goal: 1, xp_reward: 150, coin_reward: 180, requires_stage: null },

  { code: 'ms_assessment', kind: 'milestone', position: 1, icon: '✓', icon_bg: 'rgba(46,211,160,.16)',
    title_en: 'Completed assessment ✓', title_ar: 'أكمل التقييم ✓',
    reward_en: 'Milestone', reward_ar: 'محطة', goal: 1, xp_reward: 0, coin_reward: 0, requires_stage: null },
  { code: 'ms_first_lesson', kind: 'milestone', position: 2, icon: '📘', icon_bg: 'rgba(63,193,214,.15)',
    title_en: 'First lesson complete ✓', title_ar: 'أكمل أول درس ✓',
    reward_en: 'Milestone', reward_ar: 'محطة', goal: 1, xp_reward: 0, coin_reward: 0, requires_stage: null },
  { code: 'ms_first_crisis', kind: 'milestone', position: 3, icon: '🛡️', icon_bg: 'rgba(232,167,59,.15)',
    title_en: 'Survived first crisis ✓', title_ar: 'نجا من أول أزمة ✓',
    reward_en: 'Milestone', reward_ar: 'محطة', goal: 1, xp_reward: 0, coin_reward: 0, requires_stage: null },
  { code: 'ms_five_scenarios', kind: 'milestone', position: 4, icon: '⚡', icon_bg: 'rgba(157,123,255,.16)',
    title_en: 'Trade 5 AI scenarios', title_ar: 'خُض 5 سيناريوهات ذكاء اصطناعي',
    reward_en: 'Milestone', reward_ar: 'محطة', goal: 5, xp_reward: 0, coin_reward: 0, requires_stage: null },
  { code: 'ms_advanced', kind: 'milestone', position: 5, icon: '🏆', icon_bg: 'rgba(110,139,255,.16)',
    title_en: 'Reach Advanced level', title_ar: 'الوصول إلى المستوى المتقدّم',
    reward_en: 'Milestone', reward_ar: 'محطة', goal: 1, xp_reward: 0, coin_reward: 0, requires_stage: null }
];

/**
 * Sample leaderboard teams. These are illustrative demonstration data for the
 * Strategic Score system — not real teams and not real financial results.
 * (Ported from the prototype's `teamsDefault`.)
 */
const sampleTeams = [
  { name: 'Team Beta',  risk_score: 88, div_score: 91, cons_score: 85, resp_score: 79, logic_score: 84, profit_score: 61, pnl_pct: 6.1, risk_pct: 38 },
  { name: 'Team Gamma', risk_score: 82, div_score: 74, cons_score: 88, resp_score: 72, logic_score: 80, profit_score: 70, pnl_pct: 9.4, risk_pct: 44 },
  { name: 'Team Alpha', risk_score: 34, div_score: 21, cons_score: 40, resp_score: 55, logic_score: 25, profit_score: 98, pnl_pct: 18.4, risk_pct: 81 },
  { name: 'Team Delta', risk_score: 70, div_score: 66, cons_score: 62, resp_score: 68, logic_score: 64, profit_score: 55, pnl_pct: 4.8, risk_pct: 47 }
];

module.exports = { achievements, rewards, sampleTeams };
