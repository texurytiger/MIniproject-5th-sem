/**
 * E2 · HR Applicant Pipeline API routes.
 * Protected by E1 requireUser + guard('candidate', ...).
 */
const express = require('express');
const { requireUser, guard } = require('../e1-access/session');
const { wrap } = require('../../core/http');
const { HrService } = require('./HrService');

const r = express.Router();
const hrService = new HrService();

r.get('/hr/candidates', requireUser, guard('candidate', 'read'), wrap(async (req, res) => {
  const result = await hrService.listCandidates({
    status: req.query.status || null,
    q: req.query.q || null,
  });
  res.json(result);
}));

r.patch('/hr/candidates/:id/status', requireUser, guard('candidate', 'update'), wrap(async (req, res) => {
  const candidate = await hrService.transitionCandidate(req.params.id, req.body.status, req.user.id);
  res.json({ candidate });
}));

module.exports = r;
