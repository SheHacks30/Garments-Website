import { useState } from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { ArrowDownUp, Boxes, Download, PackageCheck, ShieldCheck, TriangleAlert } from 'lucide-react';
import { buildQuery, get, post } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { csvDownload, date, money, titleCase } from '../lib/format';
import {
  EmptyState,
  ErrorState,
  Field,
  LoadingBlock,
  Modal,
  PageHeader,
  Pagination,
  SearchInput,
  Segmented,
  Spinner,
  Stat,
  StatusBadge,
  TableSkeleton,
  useDebounced,
} from '../components/ui';

const TABS = [
  ['stock', 'Stock on hand'],
  ['movements', 'Movements'],
  ['adjustments', 'Adjustments'],
];

const MOVEMENT_TYPES = ['opening', 'purchase_receipt', 'sale', 'sale_return', 'adjustment_increase', 'adjustment_decrease', 'damage'];

export default function Inventory() {
  const { has } = useAuth();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState('stock');
  const [stockPage, setStockPage] = useState(1);
  const [stockSearch, setStockSearch] = useState('');
  const [stockStatus, setStockStatus] = useState('');
  const [productType, setProductType] = useState('');
  const [movementPage, setMovementPage] = useState(1);
  const [movementSearch, setMovementSearch] = useState('');
  const [movementType, setMovementType] = useState('');
  const [adjustmentPage, setAdjustmentPage] = useState(1);
  const [adjustmentStatus, setAdjustmentStatus] = useState('all');
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [decision, setDecision] = useState(null);
  const stockDebounced = useDebounced(stockSearch, 260);
  const movementDebounced = useDebounced(movementSearch, 260);

  const stockQuery = useQuery({
    queryKey: ['inventory', 'stock', stockPage, stockDebounced, stockStatus, productType],
    queryFn: async () => (await get(`/inventory${buildQuery({ page: stockPage, limit: 15, q: stockDebounced, stockStatus, type: productType })}`)).data,
    placeholderData: keepPreviousData,
    enabled: tab === 'stock',
  });

  const movementQuery = useQuery({
    queryKey: ['inventory', 'movements', movementPage, movementDebounced, movementType],
    queryFn: async () => (await get(`/inventory/movements${buildQuery({ page: movementPage, limit: 15, q: movementDebounced, type: movementType })}`)).data,
    placeholderData: keepPreviousData,
    enabled: tab === 'movements',
  });

  const adjustmentQuery = useQuery({
    queryKey: ['inventory', 'adjustments', adjustmentPage, adjustmentStatus],
    queryFn: async () => (await get(`/inventory/adjustments${buildQuery({ page: adjustmentPage, limit: 15, status: adjustmentStatus })}`)).data,
    placeholderData: keepPreviousData,
  });

  const pendingQuery = useQuery({
    queryKey: ['inventory', 'adjustments', 'pending-count'],
    queryFn: async () => (await get('/inventory/adjustments?status=pending&limit=1')).data,
  });

  const { data: productData } = useQuery({
    queryKey: ['products', 'inventory-select'],
    queryFn: async () => (await get('/products?limit=100')).data,
    staleTime: 60_000,
  });

  const summary = stockQuery.data?.summary || {};
  const stockItems = stockQuery.data?.items || [];
  const movementItems = movementQuery.data?.items || [];
  const adjustmentItems = adjustmentQuery.data?.items || [];
  const products = productData?.items || [];
  const pendingCount = pendingQuery.data?.meta?.total || 0;

  const exportStock = () => {
    csvDownload(`automora-stock-${new Date().toISOString().slice(0, 10)}.csv`, stockItems.map((item) => ({
      product: item.name,
      code: item.code,
      sku: item.variant?.sku,
      size: item.variant?.size,
      colour: item.variant?.color,
      stock: item.variant?.stock,
      reorder: item.variant?.reorderLevel,
      cost: ((item.variant?.purchasePrice || 0) / 100).toFixed(2),
      retail: ((item.variant?.sellingPrice || 0) / 100).toFixed(2),
    })), [
      { key: 'product', label: 'Product' }, { key: 'code', label: 'Code' }, { key: 'sku', label: 'SKU' },
      { key: 'size', label: 'Size' }, { key: 'colour', label: 'Colour' }, { key: 'stock', label: 'Stock' },
      { key: 'reorder', label: 'Reorder' }, { key: 'cost', label: 'Cost INR' }, { key: 'retail', label: 'Retail INR' },
    ]);
  };

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['inventory'] });
    queryClient.invalidateQueries({ queryKey: ['products'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="Operations · Stock"
        title={<>The stock <em>ledger.</em></>}
        description="Every variant on the rail, every movement that changed it, and every adjustment awaiting a second pair of eyes."
        actions={has('inventory.manage') ? <button type="button" className="btn btn--primary" onClick={() => setAdjustOpen(true)}><ArrowDownUp size={14} /> Request adjustment</button> : null}
      />

      <div className="stat-grid">
        <Stat label="Units on hand" value={(summary.units || 0).toLocaleString('en-IN')} foot={`${summary.skus || 0} SKUs`} icon={Boxes} />
        <Stat label="Stock value" value={money(summary.stockValue || 0)} foot={`${money(summary.retailValue || 0)} at retail`} icon={PackageCheck} />
        <Stat label="Low & out" value={`${summary.lowStock || 0} / ${summary.outOfStock || 0}`} foot="Low / out of stock" icon={TriangleAlert} tone="var(--clay)" />
        <Stat label="Pending approvals" value={pendingCount} foot={pendingCount ? 'Awaiting an approver' : 'Nothing waiting'} icon={ShieldCheck} tone="var(--gold)" />
      </div>

      <div className="tabs" role="tablist" aria-label="Inventory views">
        {TABS.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={`tab ${tab === key ? 'is-active' : ''}`} onClick={() => setTab(key)}>{label}</button>)}
      </div>

      {tab === 'stock' ? (
        <>
          <div className="card card--flush">
            <div className="filters">
              <div className="toolbar">
                <SearchInput value={stockSearch} onChange={(value) => { setStockSearch(value); setStockPage(1); }} placeholder="Product, code, category or SKU…" className="grow" />
                <select className="select input--sm" value={stockStatus} onChange={(event) => { setStockStatus(event.target.value); setStockPage(1); }} aria-label="Stock status" style={{ width: 150 }}>
                  <option value="">All stock</option>
                  <option value="low">Low stock</option>
                  <option value="out">Out of stock</option>
                  <option value="healthy">Healthy</option>
                </select>
                <select className="select input--sm" value={productType} onChange={(event) => { setProductType(event.target.value); setStockPage(1); }} aria-label="Product type" style={{ width: 150 }}>
                  <option value="">All types</option>
                  <option value="ready_made">Ready-made</option>
                  <option value="custom">Custom</option>
                </select>
                <button type="button" className="btn btn--ghost btn--sm" onClick={exportStock} disabled={!stockItems.length}><Download size={13} /> CSV</button>
              </div>
            </div>
          </div>
          <div className="card card--flush">
            {stockQuery.isLoading ? <TableSkeleton rows={8} columns={7} /> : stockQuery.error ? <ErrorState error={stockQuery.error} onRetry={stockQuery.refetch} /> : !stockItems.length ? (
              <EmptyState title="No stock in this view" description="Adjust the filters or receive a purchase order." icon={Boxes} />
            ) : (
              <>
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Product</th><th>Variant</th><th>Category</th><th className="num">On hand</th><th className="num">Reorder</th><th className="num">Cost value</th><th className="num">Retail value</th><th>Status</th><th /></tr></thead>
                    <tbody>
                      {stockItems.map((item) => (
                        <tr key={item.variant?._id || item._id}>
                          <td><strong>{item.name}</strong><div className="tiny faint">{item.code} · {titleCase(item.productType)}</div></td>
                          <td><span className="mono tiny">{item.variant?.sku}</span><div className="tiny faint">{item.variant?.size} / {item.variant?.color}</div></td>
                          <td className="small muted">{item.category}</td>
                          <td className="num">{item.variant?.stock}</td>
                          <td className="num muted">{item.variant?.reorderLevel}</td>
                          <td className="num">{money(item.stockValue)}</td>
                          <td className="num">{money(item.retailValue)}</td>
                          <td><StatusBadge status={item.variant?.stock <= 0 ? 'out' : item.lowStock ? 'low' : 'healthy'} label={item.variant?.stock <= 0 ? 'Out' : item.lowStock ? 'Low' : 'Healthy'} /></td>
                          <td className="right">{has('inventory.manage') ? <button type="button" className="btn btn--quiet btn--sm" onClick={() => setAdjustOpen({ productId: item._id, variantId: item.variant?._id })}>Adjust</button> : null}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination meta={stockQuery.data?.meta} page={stockPage} onPage={setStockPage} />
              </>
            )}
          </div>
        </>
      ) : null}

      {tab === 'movements' ? (
        <>
          <div className="card card--flush">
            <div className="filters">
              <div className="toolbar">
                <SearchInput value={movementSearch} onChange={(value) => { setMovementSearch(value); setMovementPage(1); }} placeholder="SKU, product or reference…" className="grow" />
                <select className="select input--sm" value={movementType} onChange={(event) => { setMovementType(event.target.value); setMovementPage(1); }} aria-label="Movement type" style={{ width: 180 }}>
                  <option value="">All movements</option>
                  {MOVEMENT_TYPES.map((type) => <option key={type} value={type}>{titleCase(type)}</option>)}
                </select>
              </div>
            </div>
          </div>
          <div className="card card--flush">
            {movementQuery.isLoading ? <TableSkeleton rows={8} columns={6} /> : movementQuery.error ? <ErrorState error={movementQuery.error} onRetry={movementQuery.refetch} /> : !movementItems.length ? (
              <EmptyState title="No movements in this view" description="Sales, receipts and adjustments will appear here." icon={ArrowDownUp} />
            ) : (
              <>
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Date</th><th>Product</th><th>Variant</th><th>Movement</th><th className="num">Change</th><th className="num">Balance</th><th>Reference</th><th>By</th></tr></thead>
                    <tbody>
                      {movementItems.map((movement) => (
                        <tr key={movement._id}>
                          <td className="small muted nowrap">{date(movement.createdAt)}</td>
                          <td><strong>{movement.productName}</strong></td>
                          <td><span className="mono tiny">{movement.sku}</span><div className="tiny faint">{movement.variantLabel}</div></td>
                          <td><StatusBadge status={movement.type} /></td>
                          <td className="num" style={{ color: movement.quantity < 0 ? 'var(--clay)' : 'var(--sage)' }}>{movement.quantity > 0 ? '+' : ''}{movement.quantity}</td>
                          <td className="num">{movement.balanceAfter}</td>
                          <td className="small muted">{movement.referenceNumber || '—'}</td>
                          <td className="small muted">{movement.createdByName}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination meta={movementQuery.data?.meta} page={movementPage} onPage={setMovementPage} />
              </>
            )}
          </div>
        </>
      ) : null}

      {tab === 'adjustments' ? (
        <>
          <div className="card card--flush">
            <div className="filters">
              <div className="toolbar">
                <Segmented
                  label="Adjustment status"
                  value={adjustmentStatus}
                  onChange={(value) => { setAdjustmentStatus(value); setAdjustmentPage(1); }}
                  options={[{ value: 'all', label: 'All' }, { value: 'pending', label: 'Pending' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }]}
                />
              </div>
              <span className="tiny faint">Approvers cannot decide their own request.</span>
            </div>
          </div>
          <div className="card card--flush">
            {adjustmentQuery.isLoading ? <TableSkeleton rows={6} columns={6} /> : adjustmentQuery.error ? <ErrorState error={adjustmentQuery.error} onRetry={adjustmentQuery.refetch} /> : !adjustmentItems.length ? (
              <EmptyState title="No adjustments in this view" description="Stock corrections and damage write-offs appear here." icon={ShieldCheck} />
            ) : (
              <>
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Adjustment</th><th>Product</th><th>Type</th><th className="num">Qty</th><th className="num">Before → after</th><th>Requested by</th><th>Status</th><th /></tr></thead>
                    <tbody>
                      {adjustmentItems.map((adjustment) => (
                        <tr key={adjustment._id}>
                          <td><strong>{adjustment.adjustmentNumber}</strong><div className="tiny faint">{date(adjustment.createdAt)}</div></td>
                          <td>{adjustment.productName}<div className="tiny faint">{adjustment.sku} · {adjustment.variantLabel}</div></td>
                          <td><StatusBadge status={adjustment.type} /></td>
                          <td className="num">{adjustment.quantity}</td>
                          <td className="num">{adjustment.stockBefore} → {adjustment.stockAfter ?? '—'}</td>
                          <td className="small muted">{adjustment.requestedByName}</td>
                          <td><StatusBadge status={adjustment.status} /><div className="tiny faint">{adjustment.decisionNote || ''}</div></td>
                          <td className="right">
                            {has('inventory.approve') && adjustment.status === 'pending' ? (
                              <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
                                <button type="button" className="btn btn--quiet btn--sm" onClick={() => setDecision({ adjustment, decision: 'approved' })}>Approve</button>
                                <button type="button" className="btn btn--danger btn--sm" onClick={() => setDecision({ adjustment, decision: 'rejected' })}>Reject</button>
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination meta={adjustmentQuery.data?.meta} page={adjustmentPage} onPage={setAdjustmentPage} />
              </>
            )}
          </div>
        </>
      ) : null}

      {adjustOpen ? (
        <AdjustmentModal
          products={products}
          preset={adjustOpen === true ? null : adjustOpen}
          onClose={() => setAdjustOpen(false)}
          onDone={() => { setAdjustOpen(false); invalidate(); success('Adjustment recorded', 'Pending requests wait for an approver; permitted roles post immediately.'); }}
          onError={toastError}
        />
      ) : null}

      {decision ? (
        <DecisionModal
          adjustment={decision.adjustment}
          decision={decision.decision}
          onClose={() => setDecision(null)}
          onDone={() => { setDecision(null); invalidate(); success(decision.decision === 'approved' ? 'Adjustment approved' : 'Adjustment rejected', 'The stock ledger reflects the decision.'); }}
          onError={toastError}
        />
      ) : null}
    </div>
  );
}

function AdjustmentModal({ products, preset, onClose, onDone, onError }) {
  const [productId, setProductId] = useState(preset?.productId || '');
  const [variantId, setVariantId] = useState(preset?.variantId || '');
  const [type, setType] = useState('decrease');
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const product = products.find((entry) => entry._id === productId);
  const variants = product?.variants || [];
  const variant = variants.find((entry) => entry._id === variantId);

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    if (!productId || !variantId) { setFormError('Choose the product and variant.'); return; }
    setBusy(true);
    try {
      await post('/inventory/adjustments', {
        productId,
        variantId,
        type,
        quantity: Number(quantity),
        reason,
      });
      onDone();
    } catch (error) {
      setFormError(error.message);
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} size="modal--wide" title="Request a stock adjustment" description="Count corrections, damages and found stock. Approvers cannot approve their own request." footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="adjust-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Submit adjustment</button>
      </>
    }>
      <form id="adjust-form" className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Product" required>
            <select className="select" value={productId} onChange={(event) => { setProductId(event.target.value); setVariantId(''); }} required>
              <option value="">Select product</option>
              {products.map((entry) => <option key={entry._id} value={entry._id}>{entry.name} · {entry.code}</option>)}
            </select>
          </Field>
          <Field label="Variant" required>
            <select className="select" value={variantId} onChange={(event) => setVariantId(event.target.value)} required disabled={!productId}>
              <option value="">Select variant</option>
              {variants.map((entry) => <option key={entry._id} value={entry._id}>{entry.sku} · {entry.stock} on hand</option>)}
            </select>
          </Field>
          <Field label="Reason for the correction" required>
            <select className="select" value={type} onChange={(event) => setType(event.target.value)}>
              <option value="decrease">Decrease — stock missing or count correction</option>
              <option value="increase">Increase — stock found or count correction</option>
              <option value="damage">Damage — withdraw from sale</option>
            </select>
          </Field>
          <Field label="Pieces" required hint={variant ? `Current stock: ${variant.stock}` : ''}>
            <input className="input" type="number" min="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} required />
          </Field>
        </div>
        <Field label="Reason" required>
          <textarea className="textarea" rows={3} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Physical count variance, water mark found during press, stock found behind the rail…" required minLength={4} />
        </Field>
        <div className="notice-banner">Decrease and damage cannot take stock negative. The server validates the resulting balance.</div>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}

function DecisionModal({ adjustment, decision, onClose, onDone, onError }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await post(`/inventory/adjustments/${adjustment._id}/decide`, { decision, note });
      onDone();
    } catch (error) {
      setFormError(error.message);
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={decision === 'approved' ? 'Approve adjustment' : 'Reject adjustment'} description={`${adjustment.adjustmentNumber} · ${adjustment.sku} · ${adjustment.quantity} piece${adjustment.quantity === 1 ? '' : 's'}`} footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="decision-form" className={`btn ${decision === 'approved' ? 'btn--primary' : 'btn--danger'}`} disabled={busy}>{busy ? <Spinner /> : null} {decision === 'approved' ? 'Approve & post' : 'Reject request'}</button>
      </>
    }>
      <form id="decision-form" className="stack" onSubmit={submit}>
        <div className="notice-banner">{adjustment.reason}</div>
        <Field label="Decision note" hint="Written to the audit trail."><textarea className="textarea" rows={3} value={note} onChange={(event) => setNote(event.target.value)} /></Field>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}
