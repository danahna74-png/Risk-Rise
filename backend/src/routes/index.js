'use strict';
const express = require('express');
const { requireAuth } = require('../middleware/auth');
const {
  authLimiter, aiLimiter, tradeLimiter,
  forgotPasswordLimiter, resetPasswordLimiter, oauthLimiter
} = require('../middleware/rateLimit');

const authC = require('../controllers/authController');
const userC = require('../controllers/userController');
const assessC = require('../controllers/assessmentController');
const assetC = require('../controllers/assetController');
const portfolioC = require('../controllers/portfolioController');
const marketC = require('../controllers/marketController');
const learnC = require('../controllers/learningController');
const gameC = require('../controllers/gamificationController');
const teamC = require('../controllers/teamController');
const aiC = require('../controllers/aiController');
const simC = require('../controllers/simulationController');

const router = express.Router();

/* -------------------------------------------------------------- meta ----- */
router.get('/', (req, res) => res.json({
  name: 'Risk & Rise API',
  version: '1.0.0',
  description: 'Educational investment simulation. All balances and prices are virtual.',
  docs: '/api/docs',
  endpoints: [
    'POST /api/auth/register', 'POST /api/auth/login', 'POST /api/auth/logout', 'GET /api/auth/me',
    'GET /api/auth/providers', 'POST /api/auth/google',
    'POST /api/auth/forgot-password', 'GET /api/auth/reset-password', 'POST /api/auth/reset-password',
    'GET /api/users/profile', 'PUT /api/users/profile', 'POST /api/users/streak', 'POST /api/users/reset',
    'GET /api/assessment/questions', 'POST /api/assessment/check', 'POST /api/assessment/submit', 'GET /api/assessment/result',
    'GET /api/assets', 'GET /api/assets/:id',
    'GET /api/portfolio', 'POST /api/portfolio/buy', 'POST /api/portfolio/sell', 'GET /api/portfolio/performance',
    'GET /api/transactions',
    'GET /api/market/status', 'GET /api/market/events', 'POST /api/market/events/trigger', 'POST /api/market/tick',
    'GET /api/learning', 'GET /api/learning/progress', 'GET /api/learning/:id', 'POST /api/learning/:id/complete',
    'GET /api/crises', 'POST /api/crises/:id/decide', 'GET /api/scenarios', 'POST /api/scenarios/:id/decide',
    'GET /api/insights',
    'GET /api/rewards', 'POST /api/rewards/:code/accept', 'POST /api/rewards/:code/progress',
    'GET /api/achievements', 'GET /api/achievements/user', 'GET /api/leaderboard',
    'GET /api/teams', 'POST /api/teams', 'GET /api/teams/leaderboard', 'GET /api/teams/:id',
    'POST /api/teams/:id/join', 'POST /api/teams/:id/leave',
    'POST /api/ai/coach', 'GET /api/ai/history', 'GET /api/ai/suggestions'
  ]
}));

/* ------------------------------------------------------------- auth ------ */
router.post('/auth/register', authLimiter, authC.register);
router.post('/auth/login', authLimiter, authC.login);
router.post('/auth/logout', authC.logout);
router.get('/auth/me', requireAuth, authC.me);

/* which sign-in methods this deployment offers (public config only) */
router.get('/auth/providers', authC.providers);

/* federated sign-in — the ID token is verified server-side before use */
router.post('/auth/google', oauthLimiter, authC.google);

/* password reset */
router.post('/auth/forgot-password', forgotPasswordLimiter, authC.forgotPassword);
router.get('/auth/reset-password', resetPasswordLimiter, authC.checkResetToken);
router.post('/auth/reset-password', resetPasswordLimiter, authC.resetPassword);

/* ------------------------------------------------------------ profile ---- */
router.get('/users/profile', requireAuth, userC.getProfile);
router.put('/users/profile', requireAuth, userC.updateProfile);
router.post('/users/streak', requireAuth, userC.touchStreak);
router.post('/users/reset', requireAuth, userC.resetProgress);

/* --------------------------------------------------------- assessment ---- */
router.get('/assessment/questions', assessC.questions);
router.post('/assessment/check', assessC.checkAnswer);
router.post('/assessment/submit', requireAuth, assessC.submit);
router.get('/assessment/result', requireAuth, assessC.result);

/* -------------------------------------------------------------- assets --- */
router.get('/assets', assetC.list);
router.get('/assets/:id', assetC.detail);

/* ----------------------------------------------------------- portfolio --- */
router.get('/portfolio', requireAuth, portfolioC.get);
router.get('/portfolio/performance', requireAuth, portfolioC.performance);
router.post('/portfolio/buy', requireAuth, tradeLimiter, portfolioC.buy);
router.post('/portfolio/sell', requireAuth, tradeLimiter, portfolioC.sell);
router.get('/transactions', requireAuth, portfolioC.transactions);

/* -------------------------------------------------------------- market --- */
router.get('/market/status', marketC.status);
router.get('/market/events', marketC.events);
router.post('/market/events/trigger', requireAuth, marketC.trigger);
router.post('/market/tick', requireAuth, marketC.tick);

/* ------------------------------------------------------------ learning --- */
router.get('/learning', requireAuth, learnC.list);
router.get('/learning/progress', requireAuth, learnC.progress);
router.get('/learning/:id', requireAuth, learnC.detail);
router.post('/learning/:id/complete', requireAuth, learnC.complete);

/* ------------------------------------ crises · scenarios · insights ------ */
router.get('/crises', requireAuth, simC.listCrises);
router.post('/crises/:id/decide', requireAuth, simC.decideCrisis);
router.get('/scenarios', requireAuth, simC.listScenarios);
router.post('/scenarios/:id/decide', requireAuth, simC.decideScenario);
router.get('/insights', requireAuth, simC.insights);

/* -------------------------------------------------------- gamification --- */
router.get('/rewards', requireAuth, gameC.rewards);
router.post('/rewards/:code/accept', requireAuth, gameC.acceptChallenge);
router.post('/rewards/:code/progress', requireAuth, gameC.progressChallenge);
router.get('/achievements', requireAuth, gameC.achievements);
router.get('/achievements/user', requireAuth, gameC.userAchievements);
router.get('/leaderboard', requireAuth, gameC.leaderboard);

/* --------------------------------------------------------------- teams --- */
router.get('/teams', requireAuth, teamC.list);
router.post('/teams', requireAuth, teamC.create);
router.get('/teams/leaderboard', requireAuth, teamC.leaderboard);
router.get('/teams/:id', requireAuth, teamC.detail);
router.post('/teams/:id/join', requireAuth, teamC.join);
router.post('/teams/:id/leave', requireAuth, teamC.leave);

/* ------------------------------------------------------------ AI coach --- */
router.get('/ai/suggestions', requireAuth, aiC.suggestions);
router.get('/ai/history', requireAuth, aiC.history);
router.post('/ai/coach', requireAuth, aiLimiter, aiC.coach);

module.exports = router;
