'use strict';
const teamService = require('../services/teamService');
const v = require('../utils/validate');

const asyncH = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const list = asyncH(async (req, res) => {
  const teams = await teamService.list(req.user.id);
  res.json({ count: teams.length, teams, my_team: await teamService.myTeam(req.user.id) });
});

const leaderboard = asyncH(async (req, res) => {
  const lang = v.lang(req.query.lang, 'en');
  res.json(await teamService.leaderboard(req.user.id, lang));
});

const detail = asyncH(async (req, res) => {
  const id = v.intId(req.params.id, 'Team id');
  res.json({ team: await teamService.detail(id, req.user.id) });
});

const create = asyncH(async (req, res) => {
  const name = v.str(req.body.name, 'Team name', { min: 2, max: 60 });
  const description = req.body.description
    ? v.str(req.body.description, 'Description', { max: 400, required: false }) : '';
  const team = await teamService.create(req.user.id, { name, description });
  res.status(201).json({ team });
});

const join = asyncH(async (req, res) => {
  const id = v.intId(req.params.id, 'Team id');
  res.json({ team: await teamService.join(req.user.id, id) });
});

const leave = asyncH(async (req, res) => {
  const id = v.intId(req.params.id, 'Team id');
  const out = await teamService.leave(req.user.id, id);
  res.json({ ...out, teams: await teamService.list(req.user.id) });
});

module.exports = { list, leaderboard, detail, create, join, leave };
