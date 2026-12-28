import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Building2, Download, PackageCheck, Pencil, Plus, Truck, Wallet } from 'lucide-react';
import { buildQuery, get } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { csvDownload, date, money, titleCase } from '../lib/format';
import {
  Drawer,
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  Pagination,
  SearchInput,
  Stat,
  StatusBadge,
  TableSkeleton,
  useDebounced,
} from '../components/ui';
import { PurchaseOrderModal, ReceiveModal, SupplierModal } from '../components/ProcurementModals';

export default function Procurement() {
  const { has } = useAuth();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const supplierFocus = params.get('supplier') || '';
  const [tab, setTab] = useState(supplierFocus ? 'suppliers' : 'purchases');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('');
  const [supplierSearch, setSupplierSearch] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [poOpen, setPoOpen] = useState(false);
  const [supplierModal, setSupplierModal] = useState(null);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const debounced = useDebounced(search, 260);
  const supplierDebounced = useDebounced(supplierSearch, 260);

  useEffect(() => {
    if (supplierFocus) setTab('suppliers');
  }, [supplierFocus]);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['procurement', 'purchases', page, debounced, status, supplierFilter],
    queryFn: async () => (await get(`/procurement/purchases${buildQuery({ page, limit: 12, q: debounced, status, supplier: supplierFilter })}`)).data,
    placeholderData: keepPreviousData,
  });

  const { data: supplierData, isLoading: suppliersLoading, error: suppliersError, refetch: refetchSuppliers } = useQuery({
    queryKey: ['procurement', 'suppliers', supplierDebounced, supplierFocus],
    queryFn: async () => (await get(`/procurement/suppliers${buildQuery({ q: supplierFocus ? '' : supplierDebounced })}`)).data,
  });

  const { data: allSupplierData } = useQuery({
    queryKey: ['suppliers'],
    queryFn: async () => (await get('/procurement/suppliers')).data,
    staleTime: 120_000,
  });

  const { data: productData } = useQuery({
    queryKey: ['products', 'po-select'],
    queryFn: async () => (await get('/products?limit=100')).data,
    enabled: has('purchases.manage'),
    staleTime: 60_000,
  });

  const { data: detail, isLoading: detailLoading } = useQuery({
    queryKey: ['procurement', 'purchase', selectedId],
    queryFn: async () => (await get(`/procurement/purchases/${selectedId}`)).data,
    enabled: Boolean(selectedId),
  });

  const items = data?.items || [];
  const suppliers = (supplierData?.items || []).filter((supplier) => !supplierFocus || supplier._id === supplierFocus);
  const allSuppliers = allSupplierData?.items || supplierData?.items || [];
  const products = productData?.items || [];
  const summary = data?.summary || [];
  const poDetail = detail?.purchaseOrder;
  const receipts = detail?.receipts || [];

  const summaryFor = (key) => summary.find((row) => row._id === key) || { count: 0, value: 0 };
  const openCount = summaryFor('ordered').count + summaryFor('partial').count;
  const receivedCount = summaryFor('received').count;
  const totalValue = summary.reduce((sum, row) => sum + (row.value || 0), 0);
  const outstanding = allSuppliers.reduce((sum, supplier) => sum + (supplier.outstanding || 0), 0);

  const clearSupplierFocus = () => {
    const next = new URLSearchParams(params);
    next.delete('supplier');
    setParams(next, { replace: true });
  };

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['procurement'] });
    queryClient.invalidateQueries({ queryKey: ['suppliers'] });
    queryClient.invalidateQueries({ queryKey: ['inventory'] });
    queryClient.invalidateQueries({ queryKey: ['products'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const exportOrders = () => {
    csvDownload(`automora-purchase-orders-${new Date().toISOString().slice(0, 10)}.csv`, items.map((po) => ({
      po: po.poNumber,
      supplier: po.supplierSnapshot?.name,
      ordered: date(po.orderDate, 'yyyy-MM-dd'),
      expected: date(po.expectedDate, 'yyyy-MM-dd'),
      total: (po.total / 100).toFixed(2),
      status: po.status,
      received: po.items.reduce((sum, line) => sum + (line.receivedQty || 0), 0),
      orderedQty: po.items.reduce((sum, line) => sum + (line.quantity || 0), 0),
    })), [
      { key: 'po', label: 'Purchase order' }, { key: 'supplier', label: 'Supplier' }, { key: 'ordered', label: 'Ordered' },
      { key: 'expected', label: 'Expected' }, { key: 'total', label: 'Total INR' }, { key: 'status', label: 'Status' },
      { key: 'received', label: 'Received' }, { key: 'orderedQty', label: 'Ordered qty' },
    ]);
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="Operations · Sourcing"
        title={<>Purchase & <em>suppliers.</em></>}
        description="Raise purchase orders, receive stock against them, and keep every supplier balance in view."
        actions={has('purchases.manage') || has('suppliers.manage') ? (
          <div className="btn-row">
            {has('purchases.manage') ? <button type="button" className="btn btn--primary" onClick={() => setPoOpen(true)}><Plus size={14} /> New purchase order</button> : null}
            {has('suppliers.manage') ? <button type="button" className="btn btn--ghost" onClick={() => setSupplierModal({})}><Plus size={14} /> Supplier</button> : null}
          </div>
        ) : null}
      />

      <div className="stat-grid">
        <Stat label="Open orders" value={openCount} foot="Ordered or partially received" icon={Truck} />
        <Stat label="Received orders" value={receivedCount} foot="Fully landed" icon={PackageCheck} />
        <Stat label="Purchase value" value={money(totalValue)} foot="Across all statuses" icon={Wallet} />
        <Stat label="Supplier outstanding" value={money(outstanding)} foot={`${allSuppliers.length} suppliers`} icon={Building2} tone="var(--gold)" />
      </div>

      <div className="tabs" role="tablist" aria-label="Procurement views">
        <button type="button" role="tab" aria-selected={tab === 'purchases'} className={`tab ${tab === 'purchases' ? 'is-active' : ''}`} onClick={() => setTab('purchases')}>Purchase orders</button>
        <button type="button" role="tab" aria-selected={tab === 'suppliers'} className={`tab ${tab === 'suppliers' ? 'is-active' : ''}`} onClick={() => setTab('suppliers')}>Suppliers</button>
      </div>

      {tab === 'purchases' ? (
        <>
          <div className="card card--flush">
            <div className="filters">
              <div className="toolbar">
                <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Purchase order or supplier…" className="grow" />
                <select className="select input--sm" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} aria-label="Purchase order status" style={{ width: 150 }}>
                  <option value="">All statuses</option>
                  {['ordered', 'partial', 'received'].map((entry) => <option key={entry} value={entry}>{titleCase(entry)}</option>)}
                </select>
                <select className="select input--sm" value={supplierFilter} onChange={(event) => { setSupplierFilter(event.target.value); setPage(1); }} aria-label="Supplier" style={{ width: 190 }}>
                  <option value="">All suppliers</option>
                  {allSuppliers.map((supplier) => <option key={supplier._id} value={supplier._id}>{supplier.name}</option>)}
                </select>
                <button type="button" className="btn btn--ghost btn--sm" onClick={exportOrders} disabled={!items.length}><Download size={13} /> CSV</button>
              </div>
            </div>
          </div>
          <div className="card card--flush">
            {isLoading ? <TableSkeleton rows={7} columns={6} /> : error ? <ErrorState error={error} onRetry={refetch} /> : !items.length ? (
              <EmptyState title="No purchase orders in this view" description="Raise an order when cloth or stock needs replenishing." icon={Truck} />
            ) : (
              <>
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Purchase order</th><th>Supplier</th><th>Expected</th><th className="num">Lines</th><th>Receiving</th><th className="num">Total</th><th>Status</th></tr></thead>
                    <tbody>
                      {items.map((po) => {
                        const ordered = po.items.reduce((sum, line) => sum + line.quantity, 0);
                        const received = po.items.reduce((sum, line) => sum + line.receivedQty, 0);
                        return (
                          <tr key={po._id} className="clickable" onClick={() => setSelectedId(po._id)}>
                            <td><strong>{po.poNumber}</strong><div className="tiny faint">{date(po.orderDate)}</div></td>
                            <td>{po.supplierSnapshot?.name}<div className="tiny faint">{po.supplierSnapshot?.code}</div></td>
                            <td className="small muted">{date(po.expectedDate)}</td>
                            <td className="num">{po.items.length}</td>
                            <td>
                              <span className="tiny">{received}/{ordered} pcs</span>
                              <div className="meter-bar" style={{ width: 90 }}><i style={{ width: `${Math.round((received / Math.max(1, ordered)) * 100)}%` }} /></div>
                            </td>
                            <td className="num">{money(po.total)}</td>
                            <td><StatusBadge status={po.status} /></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <Pagination meta={data?.meta} page={page} onPage={setPage} />
              </>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="card card--flush">
            <div className="filters">
              <div className="toolbar">
                <SearchInput value={supplierSearch} onChange={setSupplierSearch} placeholder="Supplier name, code, city or GSTIN…" className="grow" />
                {supplierFocus ? <button type="button" className="btn btn--quiet btn--sm" onClick={clearSupplierFocus}>Clear search link</button> : null}
              </div>
              <span className="tiny faint">{suppliers.length} supplier{suppliers.length === 1 ? '' : 's'}</span>
            </div>
          </div>
          <div className="card card--flush">
            {suppliersLoading ? <TableSkeleton rows={6} columns={6} /> : suppliersError ? <ErrorState error={suppliersError} onRetry={refetchSuppliers} /> : !suppliers.length ? (
              <EmptyState title="No suppliers in this view" description="Add the houses and merchants the atelier buys from." icon={Building2} />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Supplier</th><th>Contact</th><th>GSTIN</th><th className="num">Purchased</th><th className="num">Paid</th><th className="num">Outstanding</th><th /></tr></thead>
                  <tbody>
                    {suppliers.map((supplier) => (
                      <tr key={supplier._id}>
                        <td><strong>{supplier.name}</strong><div className="tiny faint">{supplier.code} · {supplier.city}{supplier.fabricSupplier ? ' · Cloth' : ''}</div></td>
                        <td className="small muted">{supplier.contactPerson || '—'}<div className="tiny faint">{supplier.mobile || supplier.email}</div></td>
                        <td className="small muted mono">{supplier.gstin || '—'}</td>
                        <td className="num">{money(supplier.purchased)}</td>
                        <td className="num">{money(supplier.paid)}</td>
                        <td className="num" style={{ color: supplier.outstanding > 0 ? 'var(--gold)' : 'var(--sage)' }}>{money(supplier.outstanding)}</td>
                        <td className="right">
                          {has('suppliers.manage') ? <button type="button" className="btn btn--quiet btn--sm" onClick={() => setSupplierModal(supplier)}><Pencil size={12} /> Edit</button> : <StatusBadge status={supplier.active ? 'active' : 'inactive'} />}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      <Drawer
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        size="drawer--wide"
        title={poDetail?.poNumber || 'Purchase order'}
        description={poDetail ? `${poDetail.supplierSnapshot?.name} · ${titleCase(poDetail.status)}` : ''}
        footer={poDetail ? (
          <>
            {has('purchases.manage') && !['received', 'cancelled'].includes(poDetail.status) ? <button type="button" className="btn btn--primary" onClick={() => setReceiveOpen(true)}><PackageCheck size={13} /> Receive goods</button> : null}
            <button type="button" className="btn btn--quiet" onClick={() => setSelectedId(null)}>Close</button>
          </>
        ) : null}
      >
        {detailLoading ? <LoadingBlock lines={9} /> : poDetail ? (
          <div className="stack">
            <div className="meta-grid">
              <div><span>Supplier</span><strong>{poDetail.supplierSnapshot?.name}</strong></div>
              <div><span>Ordered</span><strong>{date(poDetail.orderDate)}</strong></div>
              <div><span>Expected</span><strong>{date(poDetail.expectedDate)}</strong></div>
              <div><span>Status</span><strong><StatusBadge status={poDetail.status} /></strong></div>
              <div><span>Created by</span><strong>{poDetail.createdByName}</strong></div>
              <div><span>Received</span><strong>{poDetail.receivedAt ? date(poDetail.receivedAt) : 'Pending'}</strong></div>
            </div>
            <div className="card card--flush">
              <div className="card__head"><h3>Lines</h3><span>{poDetail.items.length}</span></div>
              <div className="table-wrap">
                <table className="table table--mini">
                  <thead><tr><th>Piece</th><th className="num">Ordered</th><th className="num">Received</th><th className="num">Unit cost</th><th className="num">Line total</th></tr></thead>
                  <tbody>
                    {poDetail.items.map((line) => (
                      <tr key={line._id}>
                        <td><strong>{line.name}</strong><div className="tiny faint">{line.sku} · {line.size}/{line.color}</div></td>
                        <td className="num">{line.quantity}</td>
                        <td className="num">{line.receivedQty}</td>
                        <td className="num">{money(line.unitCost)}</td>
                        <td className="num">{money(line.lineTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ padding: 16 }}>
                <div className="totals-row"><span>Subtotal</span><strong>{money(poDetail.subtotal)}</strong></div>
                <div className="totals-row"><span>Tax</span><strong>{money(poDetail.taxTotal)}</strong></div>
                <div className="totals-row totals-row--grand"><span>Total</span><strong>{money(poDetail.total)}</strong></div>
              </div>
            </div>
            {poDetail.notes ? <div className="notice-banner">{poDetail.notes}</div> : null}
            <div className="card card--flush">
              <div className="card__head"><h3>Goods receipts</h3><span>{receipts.length}</span></div>
              {receipts.length ? receipts.map((receipt) => (
                <div className="ledger-row" key={receipt._id} style={{ padding: '10px 16px' }}>
                  <div className="ledger-row__main"><strong>{receipt.grnNumber}</strong><span>{date(receipt.receivedAt)} · {receipt.receivedByName}</span></div>
                  <div className="ledger-row__side"><strong>{receipt.items.reduce((sum, line) => sum + line.quantity, 0)} pcs</strong><span>{receipt.items.length} lines</span></div>
                </div>
              )) : <EmptyState title="No goods received" description="Receipts will be listed here once stock lands." icon={PackageCheck} />}
            </div>
          </div>
        ) : <EmptyState title="Purchase order unavailable" description="The record could not be read." icon={Truck} />}
      </Drawer>

      {poOpen ? (
        <PurchaseOrderModal
          suppliers={allSuppliers}
          products={products}
          defaultSupplier={supplierFilter}
          onClose={() => setPoOpen(false)}
          onSaved={(po) => {
            setPoOpen(false); invalidate();
            success('Purchase order raised', `${po.poNumber} is awaiting delivery.`);
            setSelectedId(po._id);
          }}
          onError={toastError}
        />
      ) : null}

      {supplierModal ? (
        <SupplierModal
          supplier={supplierModal._id ? supplierModal : null}
          onClose={() => setSupplierModal(null)}
          onSaved={(supplier) => {
            setSupplierModal(null); invalidate();
            success('Supplier saved', `${supplier.name} is ready for sourcing.`);
          }}
          onError={toastError}
        />
      ) : null}

      {receiveOpen && poDetail ? (
        <ReceiveModal
          purchaseOrder={poDetail}
          onClose={() => setReceiveOpen(false)}
          onSaved={() => {
            setReceiveOpen(false); invalidate();
            queryClient.invalidateQueries({ queryKey: ['procurement', 'purchase', selectedId] });
            success('Goods received', 'Stock and the purchase order have been reconciled.');
          }}
          onError={toastError}
        />
      ) : null}
    </div>
  );
}
