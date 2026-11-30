/**
 * E1 · /api/team — an officer/manager (team:manage) builds their own team of associates.
 * The associate role of a team is the officer's PARENT role in the role tree (junior -> senior):
 *   FINANCE (officer)          -> team of FINANCE_ASSOCIATE
 *   WAREHOUSE_STAFF (manager)  -> team of WAREHOUSE_ASSOCIATE
 * Each associate is in at most one team; officers only ever see associates who are in nobody's team.
 * The team matters for refunds: an associate's above-limit refund is escalated to THEIR officer.
 */
const express = require('express');
const data = require('../e3-data');
const cache = require('./permissionCache');
const { guard } = require('./session');
const { HttpError, wrap, toInt } = require('../../core/http');

const r = express.Router();
const view = ({ id, name, email, role, isActive, createdAt }) => ({ id, name, email, role, isActive, createdAt });

/** The associate role this officer manages, or a 409 if their role has no junior role (e.g. HR sits right under EMPLOYEE). */
function associateRoleOf(user) {
  const own = cache.state.roles.get(user.roleId);
  const parent = own && own.parentRoleId ? cache.state.roles.get(own.parentRoleId) : null;
  if (!parent || !parent.staffLogin) throw new HttpError(409, 'NO_TEAM_ROLE', 'Your role has no associate role under it, so it has no team.');
  return parent;
}

r.get('/', guard('team', 'manage'), wrap(async (req, res) => {
  const role = associateRoleOf(req.user);
  const [members, available] = await Promise.all([data.users.teamOf(req.user.id), data.users.unassigned(role.id)]);
  res.json({ associateRole: role.name, members: members.map(view), available: available.map(view) });
}));

r.post('/members', guard('team', 'manage'), wrap(async (req, res) => {
  const role = associateRoleOf(req.user);
  const userId = toInt(req.body.userId);
  const user = userId ? await data.users.byId(userId) : null;
  if (!user) throw new HttpError(404, 'NOT_FOUND', 'User not found.');
  if (user.roleId !== role.id) throw new HttpError(409, 'WRONG_ROLE', `Only ${role.name} accounts can join your team.`);
  if (!(await data.users.joinTeam(userId, req.user.id, role.id))) {
    throw new HttpError(409, 'ALREADY_IN_TEAM', 'This person is already in a team (or was deactivated).');
  }
  res.status(201).json({ member: view(await data.users.byId(userId)) });
}));

r.delete('/members/:id', guard('team', 'manage'), wrap(async (req, res) => {
  if (!(await data.users.leaveTeam(toInt(req.params.id), req.user.id))) throw new HttpError(404, 'NOT_FOUND', 'This person is not in your team.');
  res.status(204).end();
}));

module.exports = r;
