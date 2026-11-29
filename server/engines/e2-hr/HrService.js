const defaultData = require('../e3-data');
const { HttpError, toInt, validator } = require('../../core/http');
const { Candidate, CANDIDATE_STATUS } = require('./CandidateEntity');

/**
 * E2 OOP HR service managing the Candidate applicant pipeline.
 */
class HrService {
  constructor({ store = defaultData } = {}) {
    this.store = store;
  }

  async listCandidates({ status = null, q = null } = {}) {
    const cleanStatus = status ? String(status).trim().toUpperCase() : null;
    if (cleanStatus && !Object.values(CANDIDATE_STATUS).includes(cleanStatus)) {
      throw new HttpError(400, 'VALIDATION', 'Please fix the highlighted fields.', {
        status: `must be one of: ${Object.values(CANDIDATE_STATUS).join(', ')}`,
      });
    }
    const cleanQuery = q ? String(q).trim().slice(0, 80) : null;
    const [rows, counts] = await Promise.all([
      this.store.candidates.list({ status: cleanStatus, q: cleanQuery }),
      this.store.candidates.countsByStatus(),
    ]);
    return {
      candidates: rows.map((r) => new Candidate(r).toJSON()),
      counts,
    };
  }

  async transitionCandidate(rawId, nextStatus, actorId) {
    const id = toInt(rawId);
    validator()
      .check(Number.isInteger(id) && id > 0, 'id', 'must be a positive candidate id')
      .throwIfAny();

    const row = await this.store.candidates.byId(id);
    if (!row) {
      throw new HttpError(404, 'NOT_FOUND', 'Candidate not found.');
    }

    const candidate = new Candidate(row);
    const { status, reviewedBy } = candidate.transitionTo(nextStatus, actorId);
    const updated = await this.store.candidates.updateStatus(id, status, reviewedBy);
    return new Candidate(updated).toJSON();
  }
}

module.exports = { HrService };
