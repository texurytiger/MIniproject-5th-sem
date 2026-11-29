const { HttpError } = require('../../core/http');
const { CANDIDATE_STATUS } = require('../e2-common/statuses');

const VALID_TRANSITIONS = Object.freeze({
  [CANDIDATE_STATUS.APPLIED]: [CANDIDATE_STATUS.SHORTLISTED, CANDIDATE_STATUS.REJECTED],
  [CANDIDATE_STATUS.SHORTLISTED]: [CANDIDATE_STATUS.INTERVIEWED, CANDIDATE_STATUS.REJECTED],
  [CANDIDATE_STATUS.INTERVIEWED]: [CANDIDATE_STATUS.OFFERED, CANDIDATE_STATUS.REJECTED],
  [CANDIDATE_STATUS.OFFERED]: [],
  [CANDIDATE_STATUS.REJECTED]: [],
});

/**
 * Domain entity & state machine for HR job applicants (E2 OOPS).
 */
class Candidate {
  constructor(row) {
    if (!row || !Object.values(CANDIDATE_STATUS).includes(row.status)) {
      throw new Error(`Invalid candidate state: ${row && row.status}`);
    }
    this.id = row.id;
    this.name = row.name;
    this.email = row.email;
    this.phone = row.phone || '';
    this.roleApplied = row.roleApplied;
    this.experienceYears = Number(row.experienceYears || 0);
    this.resumeNote = row.resumeNote || '';
    this.status = row.status;
    this.reviewedBy = row.reviewedBy || null;
    this.reviewedByName = row.reviewedByName || null;
    this.createdAt = row.createdAt || null;
    this.updatedAt = row.updatedAt || null;
  }

  allowedNextStatuses() {
    return VALID_TRANSITIONS[this.status] || [];
  }

  canTransitionTo(nextStatus) {
    return this.allowedNextStatuses().includes(nextStatus);
  }

  transitionTo(nextStatus, reviewerId) {
    const normalized = String(nextStatus || '').trim().toUpperCase();
    if (!Object.values(CANDIDATE_STATUS).includes(normalized)) {
      throw new HttpError(400, 'VALIDATION', 'Please fix the highlighted fields.', {
        status: `must be one of: ${Object.values(CANDIDATE_STATUS).join(', ')}`,
      });
    }
    if (!this.canTransitionTo(normalized)) {
      const allowed = this.allowedNextStatuses();
      throw new HttpError(
        400,
        'INVALID_TRANSITION',
        `Cannot transition candidate from ${this.status} to ${normalized}.${allowed.length ? ` Allowed: ${allowed.join(', ')}.` : ' Current status is terminal.'}`,
        { from: this.status, to: normalized, allowed }
      );
    }
    this.status = normalized;
    this.reviewedBy = reviewerId;
    return { status: this.status, reviewedBy: this.reviewedBy };
  }

  toJSON() {
    return {
      id: this.id,
      name: this.name,
      email: this.email,
      phone: this.phone,
      roleApplied: this.roleApplied,
      experienceYears: this.experienceYears,
      resumeNote: this.resumeNote,
      status: this.status,
      reviewedBy: this.reviewedBy,
      reviewedByName: this.reviewedByName,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      allowedTransitions: this.allowedNextStatuses(),
    };
  }
}

module.exports = { Candidate, VALID_TRANSITIONS, CANDIDATE_STATUS };
