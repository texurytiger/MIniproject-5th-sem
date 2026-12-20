function csvCell(value) {
  const s = String(value == null ? '' : value);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportAuditCsv(entries) {
  const rows = [
    ['ID', 'Time', 'User Email', 'IP Address', 'Resource', 'Action', 'Decision', 'Reason'],
    ...(entries || []).map((e) => [
      e.id,
      e.createdAt,
      e.email || 'anonymous',
      e.ip || '-',
      e.resource,
      e.action,
      e.decision,
      e.reason,
    ]),
  ];
  const csv = rows.map((r) => r.map(csvCell).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'vendora-audit-log.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function AuditSummaryStrip({ entries, total }) {
  const list = entries || [];
  const allowCount = list.filter((e) => e.decision === 'ALLOW').length;
  const denyCount = list.filter((e) => e.decision === 'DENY').length;
  const uniqueIps = new Set(list.map((e) => e.ip).filter(Boolean)).size;

  const resourceCounts = new Map();
  list.forEach((e) => {
    if (e.resource) resourceCounts.set(e.resource, (resourceCounts.get(e.resource) || 0) + 1);
  });
  let topResource = 'None';
  let topCount = 0;
  resourceCounts.forEach((count, key) => {
    if (count > topCount) {
      topCount = count;
      topResource = key;
    }
  });

  return (
    <div className="audit-strip">
      <div className="audit-stats">
        <div className="audit-stat">
          <span>Total Matching</span>
          <b>{total}</b>
        </div>
        <div className="audit-stat allow">
          <span>Page Allowed</span>
          <b>{allowCount}</b>
        </div>
        <div className="audit-stat deny">
          <span>Page Denied</span>
          <b>{denyCount}</b>
        </div>
        <div className="audit-stat">
          <span>Unique IPs</span>
          <b>{uniqueIps}</b>
        </div>
        <div className="audit-stat">
          <span>Top Resource</span>
          <b>{topResource}</b>
        </div>
      </div>
      <button
        type="button"
        className="btn small"
        disabled={!list.length}
        onClick={() => exportAuditCsv(list)}
      >
        Export page CSV
      </button>
    </div>
  );
}

