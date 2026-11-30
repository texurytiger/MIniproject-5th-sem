import { useEffect, useState } from 'react';
import { api } from '../../app/api';
import Icon from '../../app/Icons';

function fmtDate(d) {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(d);
  }
}

/* =========================================================================
   Modal: Confirm and Accept Stock from Seller
   ========================================================================= */
function ConfirmIntakeModal({ shipment, onClose, onConfirmed }) {
  const [receivedQty, setReceivedQty] = useState(shipment.expectedQty);
  const [bay, setBay] = useState(shipment.bayLocation || 'Bay B-04');
  const [notes, setNotes] = useState('Carton seals verified. Transferred to inventory shelves.');
  const [sealsOk, setSealsOk] = useState(true);
  const [barcodeOk, setBarcodeOk] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (Number(receivedQty) <= 0) return setErr('Received quantity must be at least 1');
    if (!sealsOk || !barcodeOk) return setErr('Please verify packaging seals and barcode scan before confirming stock');

    setSubmitting(true);
    setErr('');
    try {
      const res = await api(`/ops/intake/${shipment.id}/confirm`, {
        method: 'POST',
        body: {
          receivedQty: Number(receivedQty),
          bayLocation: bay,
          notes: notes.trim(),
        },
      });
      onConfirmed(res.shipment, res.updatedProduct);
      onClose();
    } catch (e) {
      setErr(e.message || 'Could not confirm stock intake');
      setSubmitting(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(26,20,16,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: 16 }} onClick={onClose}>
      <div style={{ background: '#fff', borderRadius: 14, maxWidth: 560, width: '100%', padding: '24px 28px', boxShadow: '0 20px 40px rgba(0,0,0,0.2)', maxHeight: '92vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #EFEAE2', paddingBottom: 12, marginBottom: 16 }}>
          <div>
            <h2 style={{ fontSize: 18, margin: 0, fontWeight: 700, color: '#1B6E3E' }}>Inbound Stock Intake Confirmation</h2>
            <div style={{ fontSize: 12, color: '#666', marginTop: 2 }}>
              Consignment <b>{shipment.id}</b> · {shipment.sellerName}
            </div>
          </div>
          <button className="btn small outline" onClick={onClose}>Close</button>
        </div>

        {/* Consignment summary box */}
        <div style={{ background: '#FAF7F3', border: '1px solid #EAE2D8', borderRadius: 8, padding: '12px 16px', marginBottom: 16, fontSize: 12.5 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <span style={{ color: '#888', textTransform: 'uppercase', fontSize: 10, fontWeight: 700 }}>Product</span>
              <div style={{ fontWeight: 700, color: '#1D1916', marginTop: 2 }}>{shipment.productName}</div>
              <div style={{ color: '#666', fontSize: 11 }}>SKU: T3-{String(shipment.productId).padStart(4, '0')}</div>
            </div>
            <div>
              <span style={{ color: '#888', textTransform: 'uppercase', fontSize: 10, fontWeight: 700 }}>Current Catalog Stock</span>
              <div style={{ fontWeight: 700, color: '#B4561F', marginTop: 2 }}>{shipment.currentStock} units on hand</div>
            </div>
          </div>
        </div>

        {err && <div className="alert error" style={{ marginBottom: 14 }}><Icon name="alert" />{err}</div>}

        <form onSubmit={submit}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Actual Units Received</label>
              <input
                type="number"
                min="1"
                max="10000"
                required
                value={receivedQty}
                onChange={(e) => setReceivedQty(e.target.value)}
                style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #D4CBBD', fontSize: 13, fontWeight: 700 }}
              />
              <span style={{ fontSize: 11, color: '#777' }}>Manifest expected: {shipment.expectedQty} units</span>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Assigned Warehouse Bay</label>
              <select value={bay} onChange={(e) => setBay(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #D4CBBD', fontSize: 13 }}>
                <option value="Bay A-12">Bay A-12 (Mobile &amp; Small Gadgets)</option>
                <option value="Bay B-04">Bay B-04 (Electronics &amp; Accessories)</option>
                <option value="Bay C-02">Bay C-02 (High-Value Audio &amp; Secure Cage)</option>
                <option value="Bay D-08">Bay D-08 (Heavy Furniture &amp; Bulk)</option>
                <option value="Bay E-01">Bay E-01 (General Staging Bay)</option>
              </select>
            </div>
          </div>

          {/* Quality checklist */}
          <div style={{ background: '#F8F5F0', border: '1px solid #E6DED4', borderRadius: 8, padding: '12px 14px', marginBottom: 16 }}>
            <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8, color: '#1D1916' }}>Loading Dock Physical Verification:</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
                <input type="checkbox" checked={sealsOk} onChange={(e) => setSealsOk(e.target.checked)} />
                <span>Boxes received with seller tamper-evident seal intact</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
                <input type="checkbox" checked={barcodeOk} onChange={(e) => setBarcodeOk(e.target.checked)} />
                <span>SKU barcode &amp; Batch #{shipment.batchNumber} match delivery challan</span>
              </label>
            </div>
          </div>

          <div style={{ marginBottom: 18 }}>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Inspector / Inbound Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Received in good order from delivery carrier..."
              style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #D4CBBD', fontSize: 13 }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, borderTop: '1px solid #EFEAE2', paddingTop: 14 }}>
            <button type="button" className="btn small outline" onClick={onClose} disabled={submitting}>Cancel</button>
            <button type="submit" className="btn small primary" disabled={submitting} style={{ background: '#1B6E3E', borderColor: '#1B6E3E' }}>
              {submitting ? 'Confirming...' : `Confirm & Stock +${receivedQty} Units`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* =========================================================================
   Modal: Reject Shipment at Dock
   ========================================================================= */
function RejectShipmentModal({ shipment, onClose, onRejected }) {
  const [reason, setReason] = useState('Packaging damaged during carrier transit');
  const [custom, setCustom] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setErr('');
    try {
      const fullReason = reason === 'Other' ? (custom.trim() || 'Shipment rejected') : reason;
      const res = await api(`/ops/intake/${shipment.id}/reject`, {
        method: 'POST',
        body: { reason: fullReason },
      });
      onRejected(res.shipment);
      onClose();
    } catch (e) {
      setErr(e.message || 'Could not reject shipment');
      setSubmitting(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(26,20,16,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: 16 }} onClick={onClose}>
      <div style={{ background: '#fff', borderRadius: 14, maxWidth: 500, width: '100%', padding: '24px 28px', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #EFEAE2', paddingBottom: 12, marginBottom: 14 }}>
          <h2 style={{ fontSize: 18, margin: 0, fontWeight: 700, color: '#A62822' }}>Reject Inbound Consignment</h2>
          <button className="btn small outline" onClick={onClose}>Close</button>
        </div>

        <p style={{ fontSize: 13, color: '#555', lineHeight: 1.5, marginBottom: 14 }}>
          Rejecting consignment <b>{shipment.id}</b> ({shipment.productName} from {shipment.sellerName}). Stock will NOT be added to inventory.
        </p>

        {err && <div className="alert error" style={{ marginBottom: 14 }}><Icon name="alert" />{err}</div>}

        <form onSubmit={submit}>
          <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Rejection Reason:</label>
          <select value={reason} onChange={(e) => setReason(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #D4CBBD', fontSize: 13, marginBottom: 12 }}>
            <option value="Packaging damaged during carrier transit">Packaging crushed / open during transit</option>
            <option value="Barcode or SKU mismatch against challan">SKU barcode does not match delivery manifest</option>
            <option value="Tamper seals broken or missing">Tamper seals broken or missing</option>
            <option value="Missing delivery challan documentation">Missing invoice / delivery challan documents</option>
            <option value="Other">Other discrepancy</option>
          </select>

          {reason === 'Other' && (
            <textarea
              required
              placeholder="Describe issue found during dock receiving..."
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              style={{ width: '100%', padding: 10, borderRadius: 6, border: '1px solid #D4CBBD', fontSize: 13, marginBottom: 14, height: 70 }}
            />
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, borderTop: '1px solid #EFEAE2', paddingTop: 14 }}>
            <button type="button" className="btn small outline" onClick={onClose} disabled={submitting}>Cancel</button>
            <button type="submit" className="btn small" style={{ background: '#A62822', color: '#fff', border: 'none' }} disabled={submitting}>
              {submitting ? 'Rejecting...' : 'Confirm Rejection'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* =========================================================================
   Modal: Register Unscheduled Walk-in Delivery from Seller
   ========================================================================= */
function NewDeliveryModal({ products, onClose, onCreated }) {
  const [productId, setProductId] = useState(products[0]?.id || 1);
  // The seller is always the product's owner (the server ignores any typed name), so it is shown, not typed.
  const sellerName = (products.find((p) => p.id === Number(productId)) || {}).sellerName || '—';
  const [expectedQty, setExpectedQty] = useState('20');
  const [batchNumber, setBatchNumber] = useState(`LOT-${Date.now().toString().slice(-6)}`);
  const [carrier, setCarrier] = useState('Direct Seller Van');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (Number(expectedQty) <= 0) return setErr('Expected quantity must be at least 1');
    setSubmitting(true);
    setErr('');
    try {
      const res = await api('/ops/intake/new', {
        method: 'POST',
        body: {
          productId: Number(productId),
          expectedQty: Number(expectedQty),
          batchNumber: batchNumber.trim(),
          carrier: carrier.trim(),
        },
      });
      onCreated(res.shipment);
      onClose();
    } catch (e) {
      setErr(e.message || 'Could not register delivery');
      setSubmitting(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(26,20,16,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: 16 }} onClick={onClose}>
      <div style={{ background: '#fff', borderRadius: 14, maxWidth: 540, width: '100%', padding: '24px 28px', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #EFEAE2', paddingBottom: 12, marginBottom: 16 }}>
          <h2 style={{ fontSize: 18, margin: 0, fontWeight: 700 }}>Register Inbound Delivery</h2>
          <button className="btn small outline" onClick={onClose}>Close</button>
        </div>

        {err && <div className="alert error" style={{ marginBottom: 14 }}><Icon name="alert" />{err}</div>}

        <form onSubmit={submit}>
          <div style={{ marginBottom: 12 }}>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Select Product</label>
            <select value={productId} onChange={(e) => setProductId(Number(e.target.value))} style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #D4CBBD', fontSize: 13 }}>
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.name} (Current Stock: {p.stock}) · {p.sellerName}</option>
              ))}
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Seller (product owner)</label>
              <div style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid #E5DFD7', background: '#FAF8F5', fontSize: 13 }}>{sellerName}</div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Units Count</label>
              <input type="number" min="1" required value={expectedQty} onChange={(e) => setExpectedQty(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #D4CBBD', fontSize: 13 }} />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 18 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Lot / Batch Number</label>
              <input type="text" value={batchNumber} onChange={(e) => setBatchNumber(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #D4CBBD', fontSize: 13 }} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Carrier / Truck ID</label>
              <input type="text" value={carrier} onChange={(e) => setCarrier(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #D4CBBD', fontSize: 13 }} />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, borderTop: '1px solid #EFEAE2', paddingTop: 14 }}>
            <button type="button" className="btn small outline" onClick={onClose} disabled={submitting}>Cancel</button>
            <button type="submit" className="btn small primary" disabled={submitting}>Register at Dock</button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* =========================================================================
   Main Logistics Intake Component (Task 4)
   ========================================================================= */
export default function LogisticsIntake() {
  const [shipments, setShipments] = useState([]);
  const [products, setProducts] = useState([]);
  const [pendingProducts, setPendingProducts] = useState([]);
  const [section, setSection] = useState('approvals');
  const [stockDrafts, setStockDrafts] = useState({});
  const [rejectDrafts, setRejectDrafts] = useState({});
  const [rejectOpenId, setRejectOpenId] = useState(null);
  const [approvalBusyId, setApprovalBusyId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('ALL');
  const [confirmModal, setConfirmModal] = useState(null);
  const [rejectModal, setRejectModal] = useState(null);
  const [newModal, setNewModal] = useState(false);
  const [toast, setToast] = useState(null);

  const loadData = async () => {
    try {
      setLoading(true);
      const [intakeRes, prodRes, pendingRes] = await Promise.all([
        api('/ops/intake'),
        api('/ops/stock').catch(() => ({ products: [] })),
        api('/products/pending-approval').catch(() => ({ products: [] })),
      ]);
      setShipments(intakeRes.shipments || []);
      setProducts(prodRes.products || []);
      const pend = pendingRes.products || [];
      setPendingProducts(pend);
      setStockDrafts(Object.fromEntries(pend.map((p) => [p.id, String(p.stock || 1)])));
    } catch {
      // Fallback
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleApproveProduct = async (prod) => {
    const qty = Number(stockDrafts[prod.id] ?? prod.stock);
    if (!Number.isInteger(qty) || qty <= 0) {
      setToast({ ok: false, text: 'Verified stock quantity must be a whole number greater than 0.' });
      return;
    }
    setApprovalBusyId(prod.id);
    try {
      await api(`/products/${prod.id}/approve-stock`, {
        method: 'POST',
        body: { verifiedStockQty: qty },
      });
      setPendingProducts((prev) => prev.filter((p) => p.id !== prod.id));
      setToast({
        ok: true,
        text: `Approved "${prod.name}" with ${qty} verified units. It is now live on the storefront!`,
      });
      setTimeout(() => setToast(null), 5000);
    } catch (e) {
      setToast({ ok: false, text: e.message || 'Could not approve product listing.' });
    } finally {
      setApprovalBusyId(null);
    }
  };

  const handleRejectProduct = async (prod) => {
    const reason = String(rejectDrafts[prod.id] || '').trim();
    if (reason.length < 3) {
      setToast({ ok: false, text: 'Please enter a rejection reason (at least 3 characters).' });
      return;
    }
    setApprovalBusyId(prod.id);
    try {
      await api(`/products/${prod.id}/reject-stock`, {
        method: 'POST',
        body: { reason },
      });
      setPendingProducts((prev) => prev.filter((p) => p.id !== prod.id));
      setRejectOpenId(null);
      setToast({
        ok: false,
        text: `Rejected "${prod.name}" (${reason}). Seller has been notified.`,
      });
      setTimeout(() => setToast(null), 5000);
    } catch (e) {
      setToast({ ok: false, text: e.message || 'Could not reject product listing.' });
    } finally {
      setApprovalBusyId(null);
    }
  };

  const handleConfirmed = (updatedShipment, updatedProd) => {
    setShipments((prev) => prev.map((s) => (s.id === updatedShipment.id ? updatedShipment : s)));
    if (updatedProd) {
      setProducts((prev) => prev.map((p) => (p.id === updatedProd.id ? updatedProd : p)));
    }
    setToast({
      ok: true,
      text: `Successfully received ${updatedShipment.receivedQty} units of ${updatedShipment.productName} into ${updatedShipment.bayLocation}. Catalog stock updated!`,
    });
    setTimeout(() => setToast(null), 5000);
  };

  const handleRejected = (rejectedShipment) => {
    setShipments((prev) => prev.map((s) => (s.id === rejectedShipment.id ? rejectedShipment : s)));
    setToast({
      ok: false,
      text: `Consignment ${rejectedShipment.id} rejected. Supplier notified.`,
    });
    setTimeout(() => setToast(null), 5000);
  };

  const handleCreated = (newShipment) => {
    setShipments((prev) => [newShipment, ...prev]);
    setToast({
      ok: true,
      text: `Registered delivery ${newShipment.id} for inspection.`,
    });
    setTimeout(() => setToast(null), 5000);
  };

  const pendingCount = shipments.filter((s) => s.status === 'PENDING_INSPECTION').length;
  const receivedCount = shipments.filter((s) => s.status === 'RECEIVED').length;
  const totalUnitsReceived = shipments.filter((s) => s.status === 'RECEIVED').reduce((acc, s) => acc + (s.receivedQty || s.expectedQty || 0), 0);

  const filtered = shipments.filter((s) => {
    if (filter === 'PENDING') return s.status === 'PENDING_INSPECTION';
    if (filter === 'RECEIVED') return s.status === 'RECEIVED';
    if (filter === 'REJECTED') return s.status === 'REJECTED';
    return true;
  });

  return (
    <div className="pt-stack">
      {/* Page Header */}
      <div className="pt-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 14 }}>
        <div>
          <h1 style={{ fontSize: 24, margin: 0, fontWeight: 800, fontFamily: 'var(--serif)' }}>Warehouse Logistics Dock</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
            Inspect and confirm incoming stock consignments received from marketplace sellers.
          </p>
        </div>
        <button className="btn small primary" onClick={() => setNewModal(true)} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Icon name="check" /> Register Inbound Delivery
        </button>
      </div>

      {toast && (
        <div className={`alert ${toast.ok ? 'ok' : 'error'}`} style={{ marginBottom: 14 }}>
          <Icon name={toast.ok ? 'check' : 'alert'} />
          <span>{toast.text}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14, marginBottom: 18 }}>
        <div style={{ background: '#FFF9E6', border: '1px solid #F5E2A8', borderRadius: 10, padding: '14px 18px' }}>
          <div style={{ color: '#8F5A00', fontSize: 11, textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.04em' }}>Pending Inbound Consignments</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#1D1916', marginTop: 4 }}>{pendingCount}</div>
          <div style={{ fontSize: 11.5, color: '#6B501B', marginTop: 2 }}>Trucks at loading bay</div>
        </div>

        <div style={{ background: '#EBF7EE', border: '1px solid #BFE3CE', borderRadius: 10, padding: '14px 18px' }}>
          <div style={{ color: '#1B6E3E', fontSize: 11, textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.04em' }}>Total Units Stocked In</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#1D1916', marginTop: 4 }}>+{totalUnitsReceived} units</div>
          <div style={{ fontSize: 11.5, color: '#276749', marginTop: 2 }}>{receivedCount} shipments verified &amp; shelved</div>
        </div>

        <div style={{ background: '#FAF8F5', border: '1px solid #EAE2D8', borderRadius: 10, padding: '14px 18px' }}>
          <div style={{ color: '#777', fontSize: 11, textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.04em' }}>Active Receiving Bays</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#1D1916', marginTop: 4 }}>5 Bays</div>
          <div style={{ fontSize: 11.5, color: '#666', marginTop: 2 }}>Bay A-12 · B-04 · C-02 · D-08</div>
        </div>
      </div>

      {/* Section Switcher: Product Stock Approvals vs Inbound Consignments */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn small ${section === 'approvals' ? 'primary' : 'outline'}`}
          onClick={() => setSection('approvals')}
        >
          Product Stock Approvals ({pendingProducts.length})
        </button>
        <button
          type="button"
          className={`btn small ${section === 'intake' ? 'primary' : 'outline'}`}
          onClick={() => setSection('intake')}
        >
          Inbound Consignments ({shipments.length})
        </button>
      </div>

      {section === 'approvals' ? (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {loading ? (
            <div style={{ padding: '30px 0', textAlign: 'center', color: '#777' }}>Loading pending product listings...</div>
          ) : pendingProducts.length === 0 ? (
            <div className="pt-empty"><Icon name="check" /><h3>All caught up</h3><p className="muted">No seller products are waiting for warehouse stock verification.</p></div>
          ) : (
            pendingProducts.map((prod) => (
              <div
                key={prod.id}
                style={{
                  background: '#FEFCF8',
                  border: '1.5px solid #E8BA7B',
                  borderRadius: 10,
                  overflow: 'hidden',
                  boxShadow: '0 2px 6px rgba(18,16,14,0.02)',
                }}
              >
                <div style={{ background: '#FFF8EE', borderBottom: '1px solid #EAE2D8', padding: '12px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                    <div>
                      <span style={{ fontSize: 10, textTransform: 'uppercase', color: '#888', fontWeight: 700 }}>SKU</span>
                      <div style={{ fontSize: 14, fontWeight: 700, fontFamily: 'monospace', color: '#1D1916' }}>T3-{String(prod.id).padStart(4, '0')}</div>
                    </div>
                    <div>
                      <span style={{ fontSize: 10, textTransform: 'uppercase', color: '#888', fontWeight: 700 }}>Product</span>
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#1D1916' }}>{prod.name}</div>
                    </div>
                    <div>
                      <span style={{ fontSize: 10, textTransform: 'uppercase', color: '#888', fontWeight: 700 }}>Seller</span>
                      <div style={{ fontSize: 13, fontWeight: 600, color: '#1D1916' }}>{prod.sellerName}</div>
                    </div>
                  </div>
                  <span style={{ background: '#FFF7EB', border: '1px solid #F3DCAC', color: '#B4561F', padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>
                    ⏳ Pending Warehouse Verification
                  </span>
                </div>

                <div style={{ padding: '16px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
                  <div style={{ flex: '1 1 260px' }}>
                    <div style={{ fontSize: 12.5, color: '#555', marginBottom: 4 }}>{prod.description || 'No description provided.'}</div>
                    <div style={{ fontSize: 12, color: '#777' }}>Price: <b>₹{Number(prod.price).toLocaleString('en-IN')}</b> · Seller requested stock: <b>{prod.stock} units</b></div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600 }}>
                      <span>Verified Stock:</span>
                      <input
                        type="number"
                        min="1"
                        max="100000"
                        value={stockDrafts[prod.id] ?? String(prod.stock)}
                        onChange={(e) => setStockDrafts((prev) => ({ ...prev, [prod.id]: e.target.value }))}
                        style={{ width: 88, padding: '6px 10px', borderRadius: 6, border: '1px solid #D4CBBD', fontSize: 13, fontWeight: 700 }}
                        aria-label={`Verified stock for ${prod.name}`}
                      />
                    </label>
                    <button
                      type="button"
                      className="btn small"
                      style={{ background: '#FCEBEA', border: '1px solid #F6C1BD', color: '#A62822' }}
                      disabled={approvalBusyId === prod.id}
                      onClick={() => setRejectOpenId(rejectOpenId === prod.id ? null : prod.id)}
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      className="btn small primary"
                      style={{ background: '#1B6E3E', borderColor: '#1B6E3E' }}
                      disabled={approvalBusyId === prod.id}
                      onClick={() => handleApproveProduct(prod)}
                    >
                      {approvalBusyId === prod.id ? 'Publishing…' : 'Approve & Publish to Storefront'}
                    </button>
                  </div>
                </div>

                {rejectOpenId === prod.id && (
                  <div style={{ background: '#FFF5F5', borderTop: '1px solid #F6C1BD', padding: '12px 18px', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      type="text"
                      placeholder="Enter rejection reason (e.g. Stock not received at warehouse bay)"
                      value={rejectDrafts[prod.id] || ''}
                      onChange={(e) => setRejectDrafts((prev) => ({ ...prev, [prod.id]: e.target.value }))}
                      style={{ flex: '1 1 260px', padding: '7px 12px', borderRadius: 6, border: '1px solid #D4CBBD', fontSize: 13 }}
                    />
                    <button
                      type="button"
                      className="btn small"
                      style={{ background: '#A62822', color: '#fff', border: 'none' }}
                      disabled={approvalBusyId === prod.id}
                      onClick={() => handleRejectProduct(prod)}
                    >
                      Confirm Reject
                    </button>
                    <button type="button" className="btn small outline" onClick={() => setRejectOpenId(null)}>Cancel</button>
                  </div>
                )}
              </div>
            ))
          )}
        </section>
      ) : (
        <>
          {/* Filter Tabs */}
      <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid #EAE2D8', paddingBottom: 10, flexWrap: 'wrap' }}>
        {[
          { key: 'ALL', label: `All Consignments (${shipments.length})` },
          { key: 'PENDING', label: `Pending Inspection (${pendingCount})` },
          { key: 'RECEIVED', label: `Accepted & Shelved (${receivedCount})` },
          { key: 'REJECTED', label: `Rejected at Dock (${shipments.filter((s) => s.status === 'REJECTED').length})` },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setFilter(tab.key)}
            style={{
              padding: '6px 14px',
              borderRadius: 20,
              fontSize: 12,
              fontWeight: 600,
              border: filter === tab.key ? '1px solid #1D1916' : '1px solid #E4DDD3',
              background: filter === tab.key ? '#1D1916' : '#FAF8F5',
              color: filter === tab.key ? '#fff' : '#6E675D',
              cursor: 'pointer',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div style={{ padding: '30px 0', textAlign: 'center', color: '#777' }}>Loading inbound shipments from dock...</div>
      ) : filtered.length === 0 ? (
        <div className="pt-empty"><Icon name="box" /><h3>No consignments found</h3><p className="muted">No shipments match the selected dock filter.</p></div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {filtered.map((item) => {
            const isPending = item.status === 'PENDING_INSPECTION';
            const isReceived = item.status === 'RECEIVED';
            const isRejected = item.status === 'REJECTED';

            return (
              <div
                key={item.id}
                style={{
                  background: '#FEFCF8',
                  border: isPending ? '1.5px solid #E8BA7B' : '1px solid #E4DDD3',
                  borderRadius: 10,
                  overflow: 'hidden',
                  boxShadow: '0 2px 6px rgba(18,16,14,0.02)',
                }}
              >
                {/* Consignment Header */}
                <div
                  style={{
                    background: isPending ? '#FFF8EE' : '#F9F5F0',
                    borderBottom: '1px solid #EAE2D8',
                    padding: '12px 18px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                    <div>
                      <span style={{ fontSize: 10, textTransform: 'uppercase', color: '#888', fontWeight: 700, letterSpacing: '0.04em' }}>Consignment</span>
                      <div style={{ fontSize: 14, fontWeight: 700, fontFamily: 'monospace', color: '#1D1916' }}>{item.id}</div>
                    </div>
                    <div>
                      <span style={{ fontSize: 10, textTransform: 'uppercase', color: '#888', fontWeight: 700, letterSpacing: '0.04em' }}>Seller</span>
                      <div style={{ fontSize: 13, fontWeight: 600, color: '#1D1916' }}>{item.sellerName}</div>
                    </div>
                    <div>
                      <span style={{ fontSize: 10, textTransform: 'uppercase', color: '#888', fontWeight: 700, letterSpacing: '0.04em' }}>Batch / Lot</span>
                      <div style={{ fontSize: 12, fontFamily: 'monospace', color: '#555' }}>{item.batchNumber}</div>
                    </div>
                  </div>

                  {/* Status Badge */}
                  <div>
                    {isPending && (
                      <span style={{ background: '#FFF7EB', border: '1px solid #F3DCAC', color: '#B4561F', padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>
                        ⏳ Awaiting Dock Inspection
                      </span>
                    )}
                    {isReceived && (
                      <span style={{ background: '#EBF7EE', border: '1px solid #BFE3CE', color: '#1B6E3E', padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>
                        ✓ Received &amp; Stock Updated
                      </span>
                    )}
                    {isRejected && (
                      <span style={{ background: '#FCEBEA', border: '1px solid #F6C1BD', color: '#A62822', padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>
                        ✕ Rejected at Dock
                      </span>
                    )}
                  </div>
                </div>

                {/* Consignment Body */}
                <div style={{ padding: '16px 18px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: 10, textTransform: 'uppercase', color: '#888', fontWeight: 700 }}>Item &amp; Current Catalog Stock</div>
                    <div style={{ fontWeight: 700, fontSize: 14, color: '#1D1916', marginTop: 2 }}>{item.productName}</div>
                    <div style={{ fontSize: 12, color: '#666', marginTop: 2 }}>
                      SKU: T3-{String(item.productId).padStart(4, '0')} · Current: <b>{item.currentStock ?? '—'} units</b>
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: 10, textTransform: 'uppercase', color: '#888', fontWeight: 700 }}>Carrier &amp; Waybill</div>
                    <div style={{ fontWeight: 600, fontSize: 13, color: '#1D1916', marginTop: 2 }}>{item.carrier}</div>
                    <div style={{ fontSize: 11, color: '#666', fontFamily: 'monospace' }}>AWB: {item.trackingNumber}</div>
                  </div>

                  <div>
                    <div style={{ fontSize: 10, textTransform: 'uppercase', color: '#888', fontWeight: 700 }}>Quantity Details</div>
                    <div style={{ fontWeight: 700, fontSize: 13, color: '#1D1916', marginTop: 2 }}>
                      {isReceived ? (
                        <span style={{ color: '#1B6E3E' }}>+{item.receivedQty} units received</span>
                      ) : (
                        <span>{item.expectedQty} units expected</span>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: '#777' }}>Target Bay: {item.bayLocation}</div>
                  </div>
                </div>

                {/* Notes Strip */}
                <div style={{ background: '#FAF8F5', borderTop: '1px solid #EAE2D8', padding: '10px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div style={{ fontSize: 12, color: '#666' }}>
                    <span style={{ fontWeight: 600 }}>Notes:</span> {item.notes} {item.receivedAt && <>· <span style={{ color: '#888' }}>Shelved {fmtDate(item.receivedAt)} by {item.receivedBy}</span></>}
                  </div>

                  {isPending && (
                    <div style={{ display: 'flex', gap: 10 }}>
                      <button
                        className="btn small"
                        style={{ background: '#FCEBEA', border: '1px solid #F6C1BD', color: '#A62822' }}
                        onClick={() => setRejectModal(item)}
                      >
                        Reject
                      </button>
                      <button
                        className="btn small primary"
                        style={{ background: '#1B6E3E', borderColor: '#1B6E3E' }}
                        onClick={() => setConfirmModal(item)}
                      >
                        Confirm &amp; Accept Stock
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
        </>
      )}

      {/* Modals */}
      {confirmModal && (
        <ConfirmIntakeModal
          shipment={confirmModal}
          onClose={() => setConfirmModal(null)}
          onConfirmed={handleConfirmed}
        />
      )}

      {rejectModal && (
        <RejectShipmentModal
          shipment={rejectModal}
          onClose={() => setRejectModal(null)}
          onRejected={handleRejected}
        />
      )}

      {newModal && (
        <NewDeliveryModal
          products={products}
          onClose={() => setNewModal(false)}
          onCreated={handleCreated}
        />
      )}
    </div>
  );
}
