'use strict';
const { query } = require('../config/database');
const env = require('../config/env');

const PUBLIC_USER = 'id, name, email, is_demo, created_at, updated_at, auth_provider, email_verified, avatar_url, last_login_at, token_version';

async function findByEmail(email) {
  const { rows } = await query(
    `SELECT id, name, email, password_hash, is_demo, created_at,
            auth_provider, email_verified, avatar_url, token_version
       FROM users WHERE lower(email) = lower($1)`,
    [email]
  );
  return rows[0] || null;
}

async function findById(id) {
  const { rows } = await query(`SELECT ${PUBLIC_USER} FROM users WHERE id = $1`, [id]);
  return rows[0] || null;
}

async function create({ name, email, passwordHash, language = 'en', experience = 'beginner', goal = 'learn_investing' }, client) {
  const q = client ? client.query.bind(client) : query;
  const { rows } = await q(
    `INSERT INTO users (name, email, password_hash) VALUES ($1,$2,$3) RETURNING ${PUBLIC_USER}`,
    [name, email, passwordHash]
  );
  const user = rows[0];
  await q(
    `INSERT INTO user_profiles (user_id, preferred_language, investment_experience, financial_goal, virtual_balance, starting_balance)
     VALUES ($1,$2,$3,$4,$5,$5)`,
    [user.id, language, experience, goal, env.STARTING_VIRTUAL_BALANCE]
  );
  return user;
}

async function getProfile(userId) {
  const { rows } = await query(
    `SELECT u.id AS user_id, u.name, u.email, u.is_demo, u.created_at,
            u.auth_provider, u.email_verified, u.avatar_url,
            (u.password_hash IS NOT NULL) AS has_password,
            p.risk_level, p.investment_experience, p.financial_goal, p.preferred_language,
            p.xp, p.coins, p.streak, p.streak_last_day, p.virtual_balance, p.starting_balance,
            p.decisions, p.updated_at
       FROM users u
       JOIN user_profiles p ON p.user_id = u.id
      WHERE u.id = $1`,
    [userId]
  );
  return rows[0] || null;
}

async function updateProfile(userId, fields) {
  const allowed = ['investment_experience', 'financial_goal', 'preferred_language'];
  const sets = [];
  const values = [];
  let i = 1;
  for (const key of allowed) {
    if (fields[key] !== undefined) { sets.push(`${key} = $${i++}`); values.push(fields[key]); }
  }
  if (fields.name !== undefined) {
    await query('UPDATE users SET name = $1 WHERE id = $2', [fields.name, userId]);
  }
  if (sets.length) {
    values.push(userId);
    await query(`UPDATE user_profiles SET ${sets.join(', ')} WHERE user_id = $${i}`, values);
  }
  return getProfile(userId);
}

/** Adds XP / coins / decisions. Never lets a balance go negative. */
async function addRewards(userId, { xp = 0, coins = 0, decisions = 0 } = {}, client) {
  const q = client ? client.query.bind(client) : query;
  const { rows } = await q(
    `UPDATE user_profiles
        SET xp = GREATEST(0, xp + $2),
            coins = GREATEST(0, coins + $3),
            decisions = GREATEST(0, decisions + $4)
      WHERE user_id = $1
      RETURNING xp, coins, decisions`,
    [userId, xp, coins, decisions]
  );
  return rows[0];
}

/** Record the moment of a successful sign-in (any provider). */
async function markLogin(userId) {
  await query('UPDATE users SET last_login_at = now() WHERE id = $1', [userId]);
}

/**
 * Consecutive-day learning streak, computed server-side from the stored date
 * so it survives device changes (the prototype tracked this in localStorage).
 */
async function touchStreak(userId) {
  const { rows } = await query(
    `UPDATE user_profiles
        SET streak = CASE
              WHEN streak_last_day = CURRENT_DATE                    THEN GREATEST(streak, 1)
              WHEN streak_last_day = CURRENT_DATE - INTERVAL '1 day' THEN streak + 1
              ELSE 1 END,
            streak_last_day = CURRENT_DATE
      WHERE user_id = $1
      RETURNING streak, streak_last_day`,
    [userId]
  );
  return rows[0];
}

module.exports = { findByEmail, findById, create, getProfile, updateProfile, addRewards, touchStreak, markLogin };
