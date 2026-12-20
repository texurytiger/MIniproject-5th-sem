import { useState } from 'react';

function csvCell(value) {
  const s = String(value == null ? '' : value);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportOpsOrdersCsv(orders) {
  const rows = [
    ['Order Number', 'Status', 'Placed At', 'Total (INR)', 'Customer', 'Pincode', 'Phone', 'Items Count'],
    ...(orders || []).map((o) => [
      `#ORD-${String(o.id).padStart(5, '0')}`,
      o.status,
      o.createdAt,
      o.total,
      o.shippingName || o.customerName || '',
      o.shippingPincode || '',
      o.shippingPhone || '',
      Array.isArray(o.items) ? o.items.length : 0,
    ]),
  ];
  const csv = rows.map((r) => r.map(csvCell).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'vendora-ops-orders.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function OpsQueueActions({ orders }) {
  const list = orders || [];
  return (
    <button
      type="button"
      className="btn small ops-export-btn"
      disabled={!list.length}
      onClick={() => exportOpsOrdersCsv(list)}
    >
      Export CSV
    </button>
  );
}

export function CopyPackingInfo({ order }) {
  const [copied, setCopied] = useState('');

  async function copyText(key, text) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(''), 1500);
    } catch {
      setCopied('');
    }
  }

  const orderCode = `#ORD-${String(order.id).padStart(5, '0')}`;
  const addressText = [
    order.shippingName,
    order.shippingAddress,
    order.shippingPincode ? `PIN: ${order.shippingPincode}` : '',
    order.shippingPhone ? `Phone: ${order.shippingPhone}` : '',
  ].filter(Boolean).join(', ');

  return (
    <div className="ops-copy-group">
      <button
        type="button"
        className="btn small ghost"
        onClick={() => copyText('id', orderCode)}
      >
        {copied === 'id' ? 'Copied' : 'Copy Order #'}
      </button>
      {addressText && (
        <button
          type="button"
          className="btn small ghost"
          onClick={() => copyText('addr', addressText)}
        >
          {copied === 'addr' ? 'Copied' : 'Copy Address'}
        </button>
      )}
    </div>
  );
}

