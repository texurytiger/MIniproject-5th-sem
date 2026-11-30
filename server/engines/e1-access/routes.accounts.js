/**
 * E1 · /api/accounts — HR -> Admin account requests (maker-checker / separation of duties).
 *   HR    (account_request:create, :read)   asks for an account to be CREATED, DEACTIVATED or DELETED.
 *   Admin (account_request:read, :decide)   approves or rejects. Only an approval changes an account.
 * Every route is guarded, so every call is audited. Deleting an account never touches audit_log (no FK there).
 */
const express = require('express');
const bcrypt = require('bcryptjs');
const data = require('../e3-data');
const cache = require('./permissionCache');
const { guard } = require('./session');
const config = require('../../config');
const { HttpError, wrap, validator, EMAIL, toInt } = require('../../core/http');

const r = express.Router();

/**
 * HR deals with STAFF accounts only (stated by Manthan, 30 Nov): a staff role is one that signs in on the
 * staff page (roles.staff_login = 1), except CEO. So never ADMIN, CEO, CUSTOMER, SELLER or the abstract EMPLOYEE.
 * A future role (e.g. DELIVERY_DRIVER) marked staff_login = 1 becomes requestable automatically.
 */
const HR_EXCLUDED = ['ADMIN', 'CEO'];
const isHrStaffRole = (role) => !!role && role.staffLogin && !HR_EXCLUDED.includes(role.name);
const TYPES = ['CREATE', 'DEACTIVATE', 'DELETE', 'PROMOTE'];
const STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];

const requestableRoles = () => [...cache.state.roles.values()]
  .filter(isHrStaffRole)
  .map((x) => ({ id: x.id, name: x.name, description: x.description }));

/** Same password rule as sign-up and change-password: 8+ characters, a letter and a number. */
const checkTempPassword = (v, pw) => v
  .check(pw.length >= 8, 'tempPassword', 'must be at least 8 characters')
  .check(/[A-Za-z]/.test(pw) && /\d/.test(pw), 'tempPassword', 'needs at least one letter and one number');

/* ---------- HR ---------- */

/** Roles HR may ask for: staff roles only. */
r.get('/roles', guard('account_request', 'create'), (_req, res) => res.json({ roles: requestableRoles() }));

/** Accounts HR may ask to deactivate or delete: staff accounts only. No hashes, no lock data. */
r.get('/directory', guard('account_request', 'create'), wrap(async (_req, res) => {
  const users = (await data.users.list()).filter((u) => isHrStaffRole(cache.state.roles.get(u.roleId)));
  res.json({ users: users.map(({ id, name, email, role, isActive, createdAt }) => ({ id, name, email, role, isActive, createdAt })) });
}));

r.get('/requests', guard('account_request', 'read'), wrap(async (req, res) => {
  const status = STATUSES.includes(req.query.status) ? req.query.status : null;
  res.json({ requests: await data.accountRequests.list(status), pending: await data.accountRequests.countPending() });
}));

r.post('/requests', guard('account_request', 'create'), wrap(async (req, res) => {
  const type = String(req.body.type || '').toUpperCase();
  const reason = String(req.body.reason || '').trim();
  validator()
    .check(TYPES.includes(type), 'type', 'must be CREATE, DEACTIVATE, DELETE or PROMOTE')
    .check(reason.length >= 3 && reason.length <= 300, 'reason', 'explain why, in 3 to 300 characters')
    .throwIfAny();

  if (type === 'CREATE') {
    const candidateId = toInt(req.body.candidateId);
    const candidate = candidateId ? await data.candidates.byId(candidateId) : null;
    const name = String(req.body.name || (candidate && candidate.name) || '').trim();
    const email = String(req.body.email || (candidate && candidate.email) || '').trim().toLowerCase();
    const roleId = toInt(req.body.roleId);
    const role = cache.state.roles.get(roleId);
    validator()
      .check(name.length >= 2 && name.length <= 80, 'name', 'must be 2–80 characters')
      .check(EMAIL.test(email), 'email', 'is not a valid address')
      .check(!!role, 'roleId', 'pick a role that exists')
      .check(!role || isHrStaffRole(role), 'roleId', 'HR can only request staff accounts (not ADMIN, CEO, CUSTOMER or SELLER)')
      .check(!candidateId || !!candidate, 'candidateId', 'that applicant does not exist')
      .check(!candidate || candidate.status === 'OFFERED', 'candidateId', 'only an applicant with an offer can get an account')
      .throwIfAny();
    if (await data.users.byEmailWithHash(email)) throw new HttpError(409, 'EMAIL_TAKEN', 'An account with this email already exists.', { email: 'is already registered' });
    if (await data.accountRequests.hasPending({ type, email })) throw new HttpError(409, 'DUPLICATE_REQUEST', 'There is already a pending request for this email.');
    const request = await data.accountRequests.create({ type, requestedBy: req.user.id, candidateId: candidate ? candidate.id : null, name, email, roleId, reason });
    return res.status(201).json({ request });
  }

  // DEACTIVATE / DELETE an existing account
  const targetUserId = toInt(req.body.targetUserId);
  const target = targetUserId ? await data.users.byId(targetUserId) : null;
  if (!target) throw new HttpError(404, 'NOT_FOUND', 'User not found.');
  if (target.id === req.user.id) throw new HttpError(403, 'SELF_CHANGE', 'You cannot request changes to your own account.');
  if (!isHrStaffRole(cache.state.roles.get(target.roleId))) throw new HttpError(403, 'NOT_STAFF', 'HR can only request changes to staff accounts.');
  if (type === 'DEACTIVATE' && !target.isActive) throw new HttpError(409, 'ALREADY_INACTIVE', 'This account is already deactivated.');
  // PROMOTE (or any move between staff roles, e.g. FINANCE_ASSOCIATE -> FINANCE): the new role must also be a staff role.
  let roleId = null;
  if (type === 'PROMOTE') {
    roleId = toInt(req.body.roleId);
    const role = cache.state.roles.get(roleId);
    validator()
      .check(!!role && isHrStaffRole(role), 'roleId', 'pick the staff role they move to')
      .check(!role || role.id !== target.roleId, 'roleId', 'they already have this role')
      .throwIfAny();
  }
  if (await data.accountRequests.hasPending({ type, targetUserId: target.id })) throw new HttpError(409, 'DUPLICATE_REQUEST', `There is already a pending ${type.toLowerCase()} request for this account.`);
  const request = await data.accountRequests.create({ type, requestedBy: req.user.id, targetUserId: target.id, name: target.name, email: target.email, roleId, reason });
  res.status(201).json({ request });
}));

/* ---------- Admin ---------- */

const DECIDE_ERRORS = {
  NOT_FOUND: [404, 'Request not found.'],
  NOT_PENDING: [409, 'This request has already been decided.'],
  EMAIL_TAKEN: [409, 'An account with this email was created in the meantime. Reject this request.'],
  TARGET_GONE: [409, 'That account no longer exists. Reject this request.'],
  IN_USE: [409, 'This account is still linked to orders, refunds or other records, so it cannot be deleted. Reject this request and approve a deactivation instead.'],
};

async function loadPending(req) {
  const request = await data.accountRequests.byId(toInt(req.params.id));
  if (!request) throw new HttpError(404, 'NOT_FOUND', 'Request not found.');
  if (request.status !== 'PENDING') throw new HttpError(409, 'NOT_PENDING', 'This request has already been decided.');
  if (request.requestedBy === req.user.id) throw new HttpError(403, 'SELF_APPROVAL', 'You cannot decide a request you raised yourself (maker-checker).');
  return request;
}

r.put('/requests/:id/approve', guard('account_request', 'decide'), wrap(async (req, res) => {
  const request = await loadPending(req);
  const note = String(req.body.note || '').trim().slice(0, 300);
  let passwordHash = null;

  if (request.type === 'CREATE') {
    const tempPassword = String(req.body.tempPassword || '');
    checkTempPassword(validator(), tempPassword).throwIfAny();
    const role = cache.state.roles.get(request.roleId);
    if (!role) throw new HttpError(409, 'ROLE_GONE', 'The requested role no longer exists. Reject this request.');
    passwordHash = await bcrypt.hash(tempPassword, config.bcryptCost);
  } else {
    const target = request.targetUserId ? await data.users.byId(request.targetUserId) : null;
    if (!target) throw new HttpError(409, 'TARGET_GONE', DECIDE_ERRORS.TARGET_GONE[1]);
    if (target.id === req.user.id) throw new HttpError(403, 'SELF_CHANGE', 'You cannot deactivate or delete your own account.');
    if (target.role === 'ADMIN') throw new HttpError(403, 'LOCKOUT', 'Admin accounts cannot be changed through HR requests.');
    if (request.type === 'PROMOTE' && !isHrStaffRole(cache.state.roles.get(request.roleId))) {
      throw new HttpError(409, 'ROLE_GONE', 'The requested role no longer exists or is not a staff role. Reject this request.');
    }
    if (request.type === 'DELETE') {
      const u = await data.users.usage(target.id);
      if (u.products || u.orders) throw new HttpError(409, 'IN_USE', `This account still owns ${u.products} product(s) and ${u.orders} order(s). Approve a deactivation instead.`, u);
    }
  }

  const result = await data.accountRequests.decide(request.id, { adminId: req.user.id, approve: true, note, passwordHash });
  if (!result.ok) { const [status, message] = DECIDE_ERRORS[result.code]; throw new HttpError(status, result.code, message); }
  res.json({ request: result.request });
}));

r.put('/requests/:id/reject', guard('account_request', 'decide'), wrap(async (req, res) => {
  const request = await loadPending(req);
  const note = String(req.body.note || '').trim();
  validator().check(note.length >= 3 && note.length <= 300, 'note', 'tell HR why, in 3 to 300 characters').throwIfAny();
  const result = await data.accountRequests.decide(request.id, { adminId: req.user.id, approve: false, note });
  if (!result.ok) { const [status, message] = DECIDE_ERRORS[result.code]; throw new HttpError(status, result.code, message); }
  res.json({ request: result.request });
}));

module.exports = r;
module.exports.checkTempPassword = checkTempPassword;
