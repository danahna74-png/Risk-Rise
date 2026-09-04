'use strict';
/**
 * teamService — create / join / leave teams, membership, team score and the
 * Strategic Leaderboard.
 *
 * The Strategic Score keeps the prototype's weighting so the educational point
 * survives: profit is only 10% of the score, so disciplined teams can beat
 * higher-profit ones.
 *   risk .25 · diversification .20 · consistency .20 · crisis response .15
 *   investment logic .10 · profit .10
 */
const { query, withTransaction } = require('../config/database');
const ApiError = require('../utils/ApiError');

const W = { risk: 0.25, div: 0.20, cons: 0.20, resp: 0.15, logic: 0.10, profit: 0.10 };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function strategicScore(t) {
  return Math.round(
    W.risk * t.risk_score + W.div * t.div_score + W.cons * t.cons_score +
    W.resp * t.resp_score + W.logic * t.logic_score + W.profit * t.profit_score
  );
}

/**
 * Compute a real team's six components from what its members actually did.
 * Sample (seeded) teams keep their stored illustrative values.
 */
async function computeRealTeamScores(teamId) {
  const { rows } = await query(
    `SELECT
        count(tm.user_id)::int AS members,
        COALESCE(avg(p.decisions),0)::float               AS avg_decisions,
        COALESCE(avg(p.streak),0)::float                  AS avg_streak,
        COALESCE(sum(p.virtual_balance),0)::float         AS cash,
        COALESCE(sum(p.starting_balance),0)::float        AS start,
        COALESCE((SELECT count(*)::int FROM lesson_progress lp
                   WHERE lp.completed AND lp.user_id IN (SELECT user_id FROM team_members WHERE team_id=$1)),0) AS lessons,
        COALESCE((SELECT count(*)::int FROM crisis_decisions cd
                   WHERE cd.user_id IN (SELECT user_id FROM team_members WHERE team_id=$1)),0) AS crises,
        COALESCE((SELECT sum(h.quantity * a.price) FROM portfolio_holdings h
                    JOIN assets a ON a.id = h.asset_id
                   WHERE h.user_id IN (SELECT user_id FROM team_members WHERE team_id=$1)),0)::float AS holdings,
        COALESCE((SELECT count(DISTINCT a.type)::int FROM portfolio_holdings h
                    JOIN assets a ON a.id=h.asset_id
                   WHERE h.quantity>0 AND h.user_id IN (SELECT user_id FROM team_members WHERE team_id=$1)),0) AS types
       FROM team_members tm
       JOIN user_profiles p ON p.user_id = tm.user_id
      WHERE tm.team_id = $1`,
    [teamId]
  );
  const s = rows[0];
  if (!s || !s.members) {
    return { risk_score: 50, div_score: 0, cons_score: 40, resp_score: 40, logic_score: 45, profit_score: 50, pnl_pct: 0, risk_pct: 45, members: 0 };
  }
  const netWorth = s.cash + s.holdings;
  const start = s.start || 1;
  const returnPct = ((netWorth / start) - 1) * 100;

  const div = Math.round(clamp((s.types / 5) * 100, 0, 100));
  const cons = Math.round(clamp(40 + s.avg_streak * 8 + (s.lessons / Math.max(1, s.members)) * 6, 0, 99));
  const resp = Math.round(clamp(35 + (s.crises / Math.max(1, s.members)) * 20, 0, 99));
  const logic = Math.round(clamp(40 + (s.lessons / Math.max(1, s.members)) * 5 + s.avg_decisions * 1.5, 0, 99));
  // risk management: rewards diversification and penalises very high equity concentration
  const risk = Math.round(clamp(30 + div * 0.5 + resp * 0.2, 0, 99));
  const profit = Math.round(clamp(50 + returnPct * 2.5, 0, 99));
  const riskPct = Math.round(clamp(100 - div * 0.6, 20, 92));

  return {
    risk_score: risk, div_score: div, cons_score: cons, resp_score: resp,
    logic_score: logic, profit_score: profit,
    pnl_pct: Math.round(returnPct * 10) / 10, risk_pct: riskPct, members: s.members
  };
}

async function refreshScores() {
  const { rows } = await query('SELECT id FROM teams WHERE NOT is_sample');
  for (const t of rows) {
    const s = await computeRealTeamScores(t.id);
    await query(
      `UPDATE teams SET risk_score=$2, div_score=$3, cons_score=$4, resp_score=$5,
                        logic_score=$6, profit_score=$7, pnl_pct=$8, risk_pct=$9
        WHERE id=$1`,
      [t.id, s.risk_score, s.div_score, s.cons_score, s.resp_score, s.logic_score, s.profit_score, s.pnl_pct, s.risk_pct]
    );
  }
}

async function present(row, userId) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    is_sample: row.is_sample,
    owner_id: row.owner_id,
    members: row.members || 0,
    is_member: !!row.is_member,
    score: strategicScore(row),
    breakdown: {
      risk: row.risk_score, diversification: row.div_score, consistency: row.cons_score,
      crisis_response: row.resp_score, investment_logic: row.logic_score, profit: row.profit_score
    },
    pnl_pct: Number(row.pnl_pct),
    risk_pct: row.risk_pct,
    created_at: row.created_at
  };
}

async function list(userId) {
  await refreshScores();
  const { rows } = await query(
    `SELECT t.*,
            (SELECT count(*)::int FROM team_members m WHERE m.team_id = t.id) AS members,
            EXISTS (SELECT 1 FROM team_members m WHERE m.team_id = t.id AND m.user_id = $1) AS is_member
       FROM teams t ORDER BY t.id`,
    [userId || null]
  );
  const teams = await Promise.all(rows.map(r => present(r, userId)));
  teams.sort((a, b) => b.score - a.score);
  teams.forEach((t, i) => { t.rank = i + 1; });
  return teams;
}

async function detail(teamId, userId) {
  await refreshScores();
  const { rows } = await query(
    `SELECT t.*,
            (SELECT count(*)::int FROM team_members m WHERE m.team_id = t.id) AS members,
            EXISTS (SELECT 1 FROM team_members m WHERE m.team_id = t.id AND m.user_id = $2) AS is_member
       FROM teams t WHERE t.id = $1`,
    [teamId, userId || null]
  );
  if (!rows.length) throw ApiError.notFound('That team does not exist.', 'TEAM_NOT_FOUND');
  const team = await present(rows[0], userId);
  const { rows: members } = await query(
    `SELECT u.id, u.name, m.role, m.joined_at, p.xp, p.coins, p.streak
       FROM team_members m JOIN users u ON u.id = m.user_id
       JOIN user_profiles p ON p.user_id = u.id
      WHERE m.team_id = $1 ORDER BY m.joined_at`,
    [teamId]
  );
  team.member_list = members;
  return team;
}

async function create(userId, { name, description }) {
  return withTransaction(async client => {
    const { rows: existing } = await client.query(
      'SELECT team_id FROM team_members WHERE user_id = $1', [userId]);
    if (existing.length) {
      throw ApiError.conflict('You are already in a team. Leave it before creating a new one.', 'ALREADY_IN_TEAM');
    }
    const dup = await client.query('SELECT 1 FROM teams WHERE lower(name) = lower($1)', [name]);
    if (dup.rowCount) throw ApiError.conflict('A team with that name already exists.', 'TEAM_NAME_TAKEN');

    const { rows } = await client.query(
      `INSERT INTO teams (name, description, owner_id, is_sample)
       VALUES ($1,$2,$3,FALSE) RETURNING *`,
      [name, description || '', userId]
    );
    await client.query(
      'INSERT INTO team_members (team_id, user_id, role) VALUES ($1,$2,$3)',
      [rows[0].id, userId, 'owner']
    );
    return rows[0].id;
  }).then(id => detail(id, userId));
}

async function join(userId, teamId) {
  await withTransaction(async client => {
    const { rows } = await client.query('SELECT id, is_sample FROM teams WHERE id = $1 FOR UPDATE', [teamId]);
    if (!rows.length) throw ApiError.notFound('That team does not exist.', 'TEAM_NOT_FOUND');
    if (rows[0].is_sample) {
      throw ApiError.forbidden('Sample leaderboard teams are illustrative and cannot be joined.', 'SAMPLE_TEAM');
    }
    const { rows: mine } = await client.query('SELECT team_id FROM team_members WHERE user_id = $1', [userId]);
    if (mine.length) {
      if (mine[0].team_id === Number(teamId)) {
        throw ApiError.conflict('You are already a member of this team.', 'ALREADY_MEMBER');
      }
      throw ApiError.conflict('You are already in another team. Leave it first.', 'ALREADY_IN_TEAM');
    }
    await client.query('INSERT INTO team_members (team_id, user_id, role) VALUES ($1,$2,$3)', [teamId, userId, 'member']);
  });
  return detail(teamId, userId);
}

async function leave(userId, teamId) {
  return withTransaction(async client => {
    const { rows } = await client.query(
      'SELECT id, role FROM team_members WHERE user_id = $1 AND team_id = $2', [userId, teamId]);
    if (!rows.length) throw ApiError.badRequest('You are not a member of that team.', 'NOT_A_MEMBER');

    await client.query('DELETE FROM team_members WHERE id = $1', [rows[0].id]);

    const { rows: left } = await client.query(
      'SELECT count(*)::int AS n FROM team_members WHERE team_id = $1', [teamId]);
    if (left[0].n === 0) {
      // last member out — remove the (non-sample) team so the list stays clean
      await client.query('DELETE FROM teams WHERE id = $1 AND NOT is_sample', [teamId]);
      return { left: true, team_removed: true };
    }
    if (rows[0].role === 'owner') {
      const { rows: next } = await client.query(
        'SELECT id FROM team_members WHERE team_id = $1 ORDER BY joined_at LIMIT 1', [teamId]);
      if (next.length) {
        await client.query('UPDATE team_members SET role = $2 WHERE id = $1', [next[0].id, 'owner']);
        await client.query(
          'UPDATE teams SET owner_id = (SELECT user_id FROM team_members WHERE id = $2) WHERE id = $1',
          [teamId, next[0].id]);
      }
    }
    return { left: true, team_removed: false };
  });
}

async function myTeam(userId) {
  const { rows } = await query('SELECT team_id FROM team_members WHERE user_id = $1', [userId]);
  if (!rows.length) return null;
  return detail(rows[0].team_id, userId);
}

function leaderWhy(team, lang = 'en') {
  if (lang === 'ar') {
    if (team.breakdown.profit >= 90 && team.breakdown.risk < 50) {
      return `يحقّق ${team.name} أعلى ربح خام، لكن لاحظ انخفاض درجتي إدارة المخاطر والتنويع — رهان عالي المخاطر نجح هذه الجولة، لا استراتيجية مستدامة.`;
    }
    return `يتصدّر ${team.name} بدرجة استراتيجية ${team.score}. قوّته في قراراته المتوازنة والمنضبطة — إدارة مخاطر قوية (${team.breakdown.risk}) واتساق (${team.breakdown.consistency}) — بدل ملاحقة أكبر ربح. الربح يمثّل 10% فقط من الدرجة، لذا تفوز الاستراتيجية الثابتة.`;
  }
  if (team.breakdown.profit >= 90 && team.breakdown.risk < 50) {
    return `${team.name} posts the highest raw profit, but note the low risk-management and diversification scores — a high-risk bet that paid off this round rather than sustainable strategy.`;
  }
  return `${team.name} leads with a Strategic Score of ${team.score}. Their strength is balanced, disciplined decisions — strong risk management (${team.breakdown.risk}) and consistency (${team.breakdown.consistency}) — rather than chasing the biggest profit. Profit is only 10% of the score, so steady strategy wins.`;
}

async function leaderboard(userId, lang = 'en') {
  const teams = await list(userId);
  const best = teams[0] || null;
  return {
    teams,
    best,
    why: best ? leaderWhy(best, lang) : null,
    weights: W,
    disclaimer: lang === 'ar'
      ? '⚠︎ أسماء الفرق ودرجاتها بيانات توضيحية لعرض نظام الدرجة الاستراتيجية — وليست فرقاً حقيقية أو نتائج مالية فعلية.'
      : '⚠︎ Sample team names and scores are illustrative data used to demonstrate the Strategic Score system — not real teams or real financial results.'
  };
}

module.exports = { list, detail, create, join, leave, myTeam, leaderboard, refreshScores, strategicScore, W };
