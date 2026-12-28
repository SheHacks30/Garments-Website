import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Download, FileWarning, IndianRupee, Printer, ReceiptText, Repeat, RotateCcw, Search } from 'lucide-react';
import { buildQuery, get, post } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { csvDownload, date, money, relative } from '../lib/format';
import {
  Drawer,
  EmptyState,
  ErrorState,
  Field,
  LoadingBlock,
  Modal,
  PageHeader,
  Pagination,
  SearchInput,
  Spinner,
  Stat,
  StatusBadge,
  TableSkeleton,
  useDebounced,
} from '../components/ui';
import InvoiceDocument from '../components/InvoiceDocument';

const REFUND_METHODS = ['cash', 'upi', 'card', 'bank_transfer', 'store_credit'];

export default function Invoices() {
  const { has } = useAuth();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const debounced = useDebounced(search, 280);
  const selectedId = params.get('invoice');
  const [returnOpen, setReturnOpen] = useState(false);
  const [exchangeOpen, setExchangeOpen] = useState(false);
  const [collectOpen, setCollectOpen] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['invoices', page, debounced, status, paymentStatus, from, to],
    queryFn: async () => (await get(`/invoices${buildQuery({ page, limit: 12, q: debounced, status, paymentStatus, from, to })}`)).data,
    placeholderData: keepPreviousData,
  });

  const { data: detail, isLoading: detailLoading } = useQuery({
    queryKey: ['invoice', selectedId],
    queryFn: async () => (await get(`/invoices/${selectedId}`)).data,
    enabled: Boolean(selectedId),
  });

  const items = data?.items || [];
  const summary = data?.summary;

  const openInvoice = (id) => {
    const next = new URLSearchParams(params);
    next.set('invoice', id);
    setParams(next);
  };
  const closeInvoice = () => {
    const next = new URLSearchParams(params);
    next.delete('invoice');
    setParams(next, { replace: true });
  };

  const printInvoice = () => {
    document.body.classList.add('printing-invoice');
    const cleanup = () => {
      document.body.classList.remove('printing-invoice');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
  };

  const exportRows = () => {
    csvDownload(
      `automora-invoices-${new Date().toISOString().slice(0, 10)}.csv`,
      items.map((invoice) => ({
        number: invoice.invoiceNumber,
        date: date(invoice.invoiceDate, 'yyyy-MM-dd'),
        client: invoice.customerSnapshot?.name || 'Walk-in',
        mobile: invoice.customerSnapshot?.mobile || '',
        total: (invoice.total / 100).toFixed(2),
        paid: (invoice.paid / 100).toFixed(2),
        balance: (invoice.balance / 100).toFixed(2),
        payment: invoice.paymentStatus,
        status: invoice.status,
      })),
      [
        { key: 'number', label: 'Invoice' },
        { key: 'date', label: 'Date' },
        { key: 'client', label: 'Client' },
        { key: 'mobile', label: 'Mobile' },
        { key: 'total', label: 'Total INR' },
        { key: 'paid', label: 'Paid INR' },
        { key: 'balance', label: 'Balance INR' },
        { key: 'payment', label: 'Payment' },
        { key: 'status', label: 'Status' },
      ],
    );
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="The ledger · Sales"
        title={<>Invoices & <em>returns.</em></>}
        description="Every retail sale, the GST written against it, the balance outstanding and the credit notes issued."
        actions={
          <button type="button" className="btn btn--ghost" onClick={exportRows} disabled={!items.length}><Download size={14} /> Export page</button>
        }
      />

      <div className="stat-grid">
        <Stat label="Net sales" value={money(summary?.sales || 0)} foot="Selected period" icon={ReceiptText} />
        <Stat label="Collected" value={money(summary?.collected || 0)} foot="Receipts against invoices" icon={IndianRupee} />
        <Stat label="Outstanding" value={money(summary?.outstanding || 0)} foot="Open balances" icon={FileWarning} tone="var(--gold)" />
        <Stat label="Credit notes" value={money(summary?.returns || 0)} foot="Value returned" icon={RotateCcw} />
      </div>

      <div className="card card--flush">
        <div className="filters">
          <div className="toolbar">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Invoice number, client or mobile…" className="grow" />
            <select className="select input--sm" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} aria-label="Invoice status" style={{ width: 150 }}>
              <option value="">All statuses</option>
              <option value="posted">Posted</option>
              <option value="partially_returned">Partially returned</option>
              <option value="cancelled">Cancelled</option>
            </select>
            <select className="select input--sm" value={paymentStatus} onChange={(event) => { setPaymentStatus(event.target.value); setPage(1); }} aria-label="Payment status" style={{ width: 150 }}>
              <option value="">All payments</option>
              <option value="paid">Paid</option>
              <option value="partial">Partial</option>
              <option value="unpaid">Unpaid</option>
            </select>
          </div>
          <div className="toolbar">
            <span className="field__label">From</span>
            <input className="input input--sm" type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} style={{ width: 150 }} aria-label="From date" />
            <span className="field__label">To</span>
            <input className="input input--sm" type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} style={{ width: 150 }} aria-label="To date" />
            {(from || to || status || paymentStatus || search) ? (
              <button type="button" className="btn btn--quiet btn--sm" onClick={() => { setFrom(''); setTo(''); setStatus(''); setPaymentStatus(''); setSearch(''); setPage(1); }}>Clear filters</button>
            ) : null}
          </div>
        </div>
      </div>

      <div className="card card--flush">
        {isLoading ? <TableSkeleton rows={7} columns={6} /> : error ? <ErrorState error={error} onRetry={refetch} /> : !items.length ? (
          <EmptyState title="No invoices in this view" description="Adjust the filters, or post the first sale from the counter." icon={ReceiptText} />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Invoice</th><th>Client</th><th>Date</th><th className="num">Lines</th><th className="num">Total</th><th className="num">Balance</th><th>Status</th><th>Payment</th></tr></thead>
                <tbody>
                  {items.map((invoice) => (
                    <tr key={invoice._id} className="clickable" onClick={() => openInvoice(invoice._id)}>
                      <td><strong>{invoice.invoiceNumber}</strong><div className="tiny faint">{invoice.taxMode === 'inter' ? 'IGST' : 'CGST + SGST'}</div></td>
                      <td>{invoice.customerSnapshot?.name || 'Walk-in'}<div className="tiny faint">{invoice.customerSnapshot?.mobile}</div></td>
                      <td className="small muted nowrap">{date(invoice.invoiceDate)}</td>
                      <td className="num">{invoice.items.length}</td>
                      <td className="num">{money(invoice.total)}</td>
                      <td className="num" style={{ color: invoice.balance > 0 ? 'var(--gold)' : 'var(--sage)' }}>{money(invoice.balance)}</td>
                      <td><StatusBadge status={invoice.status} /></td>
                      <td><StatusBadge status={invoice.paymentStatus} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination meta={data.meta} page={page} onPage={setPage} />
          </>
        )}
      </div>

      <Drawer
        open={Boolean(selectedId)}
        onClose={closeInvoice}
        size="drawer--wide"
        title="Invoice"
        description={detail?.invoice?.invoiceNumber || 'Reading the record…'}
        footer={
          detail?.invoice ? (
            <>
              {has('sales.return') && ['posted', 'partially_returned'].includes(detail.invoice.status) ? (
                <button type="button" className="btn btn--danger" onClick={() => setReturnOpen(true)}><RotateCcw size={13} /> Return</button>
              ) : null}
              {has('sales.return') && ['posted', 'partially_returned'].includes(detail.invoice.status) ? (
                <button type="button" className="btn btn--ghost" onClick={() => setExchangeOpen(true)}><Repeat size={13} /> Exchange</button>
              ) : null}
              {detail.invoice.balance > 0 && has('pos.sell') ? (
                <button type="button" className="btn btn--ghost" onClick={() => setCollectOpen(true)}>Collect balance</button>
              ) : null}
              <button type="button" className="btn btn--ghost" onClick={printInvoice}><Printer size={13} /> Print</button>
              <button type="button" className="btn btn--quiet" onClick={closeInvoice}>Close</button>
            </>
          ) : null
        }
      >
        {detailLoading ? <LoadingBlock lines={9} /> : detail?.invoice ? (
          <div className="stack">
            <InvoiceDocument invoice={detail.invoice} />
            {detail.returns?.length ? (
              <div className="card card--flush">
                <div className="card__head"><h3>Credit notes</h3><span>{detail.returns.length} issued</span></div>
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Credit note</th><th>Date</th><th>Reason</th><th>Refund</th><th className="num">Total</th></tr></thead>
                    <tbody>
                      {detail.returns.map((note) => (
                        <tr key={note._id}>
                          <td className="strong">{note.creditNoteNumber}</td>
                          <td className="small muted">{date(note.createdAt)}</td>
                          <td className="small muted">{note.reason}</td>
                          <td><StatusBadge status={note.refundMethod} /></td>
                          <td className="num">{money(note.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </div>
        ) : <EmptyState title="Invoice unavailable" description="The record could not be read." icon={ReceiptText} />}
      </Drawer>

      {returnOpen && detail?.invoice ? (
        <ReturnModal
          invoice={detail.invoice}
          returns={detail.returns || []}
          onClose={() => setReturnOpen(false)}
          onDone={() => {
            setReturnOpen(false);
            queryClient.invalidateQueries({ queryKey: ['invoice', selectedId] });
            queryClient.invalidateQueries({ queryKey: ['invoices'] });
            queryClient.invalidateQueries({ queryKey: ['dashboard'] });
            queryClient.invalidateQueries({ queryKey: ['products'] });
            success('Credit note issued', 'The return is posted and the ledger is balanced.');
          }}
          onError={toastError}
        />
      ) : null}

      {exchangeOpen && detail?.invoice ? (
        <ExchangeModal
          invoice={detail.invoice}
          returns={detail.returns || []}
          onClose={() => setExchangeOpen(false)}
          onDone={() => {
            setExchangeOpen(false);
            queryClient.invalidateQueries({ queryKey: ['invoice', selectedId] });
            queryClient.invalidateQueries({ queryKey: ['invoices'] });
            queryClient.invalidateQueries({ queryKey: ['dashboard'] });
            queryClient.invalidateQueries({ queryKey: ['products'] });
            queryClient.invalidateQueries({ queryKey: ['finance'] });
            success('Exchange posted', 'A credit note and replacement invoice have been written to the ledger.');
          }}
          onError={toastError}
        />
      ) : null}

      {collectOpen && detail?.invoice ? (
        <CollectModal
          invoice={detail.invoice}
          onClose={() => setCollectOpen(false)}
          onDone={() => {
            setCollectOpen(false);
            queryClient.invalidateQueries({ queryKey: ['invoice', selectedId] });
            queryClient.invalidateQueries({ queryKey: ['invoices'] });
            queryClient.invalidateQueries({ queryKey: ['finance'] });
            queryClient.invalidateQueries({ queryKey: ['dashboard'] });
            success('Balance collected', 'A receipt has been written to the ledger.');
          }}
          onError={toastError}
        />
      ) : null}
    </div>
  );
}

function ReturnModal({ invoice, returns, onClose, onDone, onError }) {
  const returned = useMemo(() => {
    const map = new Map();
    returns.forEach((note) => note.items.forEach((item) => {
      const key = String(item.invoiceItemId);
      map.set(key, (map.get(key) || 0) + item.quantity);
    }));
    return map;
  }, [returns]);
  const [lines, setLines] = useState(() => invoice.items.map((item) => ({
    invoiceItemId: item._id,
    name: item.name,
    size: item.size,
    colour: item.color,
    purchased: item.quantity,
    remaining: item.quantity - (returned.get(String(item._id)) || 0),
    quantity: 0,
    condition: 'resellable',
    restock: true,
  })));
  const [reason, setReason] = useState('');
  const [refundMethod, setRefundMethod] = useState('cash');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const selected = lines.filter((line) => line.quantity > 0);

  const update = (id, key, value) => setLines((current) => current.map((line) => (line.invoiceItemId === id ? { ...line, [key]: value } : line)));

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    if (!selected.length) {
      setFormError('Choose at least one piece to return.');
      return;
    }
    if (reason.trim().length < 4) {
      setFormError('Record a reason for the return.');
      return;
    }
    setBusy(true);
    try {
      await post(`/invoices/${invoice._id}/returns`, {
        items: selected.map((line) => ({
          invoiceItemId: line.invoiceItemId,
          quantity: line.quantity,
          condition: line.condition,
          restock: line.restock,
        })),
        reason,
        refundMethod,
        refundReference: reference,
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
    <Modal
      open
      onClose={onClose}
      size="modal--wide"
      title="Return & credit note"
      description={`${invoice.invoiceNumber} · ${invoice.customerSnapshot?.name || 'Walk-in'}`}
      footer={
        <>
          <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="return-form" className="btn btn--danger" disabled={busy}>{busy ? <Spinner /> : null} Issue credit note</button>
        </>
      }
    >
      <form id="return-form" className="stack" onSubmit={submit}>
        <div className="card card--flush">
          <div className="table-wrap">
            <table className="table table--mini">
              <thead><tr><th>Piece</th><th className="num">Purchased</th><th className="num">Returnable</th><th>Return qty</th><th>Condition</th><th>Restock</th></tr></thead>
              <tbody>
                {lines.map((line) => (
                  <tr key={line.invoiceItemId} style={{ opacity: line.remaining ? 1 : 0.4 }}>
                    <td><strong>{line.name}</strong><div className="tiny faint">{line.size} / {line.colour}</div></td>
                    <td className="num">{line.purchased}</td>
                    <td className="num">{line.remaining}</td>
                    <td style={{ width: 84 }}>
                      <input className="input input--sm" type="number" min="0" max={line.remaining} value={line.quantity} disabled={!line.remaining} onChange={(event) => update(line.invoiceItemId, 'quantity', Math.max(0, Math.min(line.remaining, Number(event.target.value) || 0)))} />
                    </td>
                    <td>
                      <select className="select select--sm" value={line.condition} onChange={(event) => update(line.invoiceItemId, 'condition', event.target.value)} disabled={!line.remaining} style={{ width: 112 }}>
                        <option value="resellable">Resellable</option>
                        <option value="damaged">Damaged</option>
                        <option value="dispose">Dispose</option>
                      </select>
                    </td>
                    <td>
                      <label className="check"><input type="checkbox" checked={line.restock} disabled={line.condition !== 'resellable'} onChange={(event) => update(line.invoiceItemId, 'restock', event.target.checked)} /> Restock</label>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <Field label="Reason" required hint="This is written to the audit trail and the credit note.">
          <input className="input" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Fit reviewed, piece returned in original condition" />
        </Field>
        <div className="form-grid">
          <Field label="Refund method">
            <select className="select" value={refundMethod} onChange={(event) => setRefundMethod(event.target.value)}>
              {REFUND_METHODS.map((method) => <option key={method} value={method}>{method.replace('_', ' ')}</option>)}
            </select>
          </Field>
          <Field label="Reference" hint="Optional transfer, UPI or card reference.">
            <input className="input" value={reference} onChange={(event) => setReference(event.target.value)} />
          </Field>
        </div>
        <div className="notice-banner">Only resellable pieces are returned to stock. The credit note amount is calculated by the server against the original tax snapshot.</div>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}

function ExchangeModal({ invoice, returns, onClose, onDone, onError }) {
  const returned = useMemo(() => {
    const map = new Map();
    returns.forEach((note) => note.items.forEach((item) => {
      const key = String(item.invoiceItemId);
      map.set(key, (map.get(key) || 0) + item.quantity);
    }));
    return map;
  }, [returns]);
  const [lines, setLines] = useState(() => invoice.items.map((item) => ({
    invoiceItemId: item._id,
    name: item.name,
    size: item.size,
    colour: item.color,
    purchased: item.quantity,
    remaining: item.quantity - (returned.get(String(item._id)) || 0),
    quantity: 0,
    condition: 'resellable',
    restock: true,
  })));
  const [replacements, setReplacements] = useState([{ productId: '', variantId: '', quantity: 1 }]);
  const [reason, setReason] = useState('');
  const [refundMethod, setRefundMethod] = useState('cash');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const { data: products = [], isLoading } = useQuery({
    queryKey: ['products', 'exchange'],
    queryFn: async () => (await get('/products?limit=100')).data.items,
  });

  const selected = lines.filter((line) => line.quantity > 0);
  const chosen = replacements.filter((line) => line.productId && line.variantId && Number(line.quantity) > 0);

  const updateLine = (id, key, value) => setLines((current) => current.map((line) => (line.invoiceItemId === id ? { ...line, [key]: value } : line)));
  const updateReplacement = (index, patch) => setReplacements((current) => current.map((line, position) => (position === index ? { ...line, ...patch } : line)));
  const chooseProduct = (index, productId) => {
    const product = products.find((entry) => String(entry._id) === String(productId));
    const variant = product?.variants?.find((entry) => entry.active && entry.stock > 0);
    updateReplacement(index, { productId, variantId: variant ? variant._id : '', quantity: 1 });
  };

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    if (!selected.length) {
      setFormError('Choose at least one piece to return.');
      return;
    }
    if (!chosen.length) {
      setFormError('Choose at least one replacement piece.');
      return;
    }
    if (reason.trim().length < 4) {
      setFormError('Record a reason for the exchange.');
      return;
    }
    setBusy(true);
    try {
      await post(`/invoices/${invoice._id}/exchanges`, {
        returnItems: selected.map((line) => ({
          invoiceItemId: line.invoiceItemId,
          quantity: line.quantity,
          condition: line.condition,
          restock: line.restock,
        })),
        exchangeItems: chosen.map((line) => ({
          productId: line.productId,
          variantId: line.variantId,
          quantity: Number(line.quantity),
        })),
        reason,
        refundMethod,
        refundReference: reference,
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
    <Modal
      open
      onClose={onClose}
      size="modal--wide"
      title="Exchange & credit note"
      description={`${invoice.invoiceNumber} · ${invoice.customerSnapshot?.name || 'Walk-in'}`}
      footer={
        <>
          <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="exchange-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Post exchange</button>
        </>
      }
    >
      <form id="exchange-form" className="stack" onSubmit={submit}>
        <div className="card card--flush">
          <div className="card__head"><h3>Pieces returned</h3><span>Credit note value</span></div>
          <div className="table-wrap">
            <table className="table table--mini">
              <thead><tr><th>Piece</th><th className="num">Purchased</th><th className="num">Returnable</th><th>Return qty</th><th>Condition</th><th>Restock</th></tr></thead>
              <tbody>
                {lines.map((line) => (
                  <tr key={line.invoiceItemId} style={{ opacity: line.remaining ? 1 : 0.4 }}>
                    <td><strong>{line.name}</strong><div className="tiny faint">{line.size} / {line.colour}</div></td>
                    <td className="num">{line.purchased}</td>
                    <td className="num">{line.remaining}</td>
                    <td style={{ width: 84 }}>
                      <input className="input input--sm" type="number" min="0" max={line.remaining} value={line.quantity} disabled={!line.remaining} onChange={(event) => updateLine(line.invoiceItemId, 'quantity', Math.max(0, Math.min(line.remaining, Number(event.target.value) || 0)))} />
                    </td>
                    <td>
                      <select className="select select--sm" value={line.condition} onChange={(event) => updateLine(line.invoiceItemId, 'condition', event.target.value)} disabled={!line.remaining} style={{ width: 112 }}>
                        <option value="resellable">Resellable</option>
                        <option value="damaged">Damaged</option>
                        <option value="dispose">Dispose</option>
                      </select>
                    </td>
                    <td>
                      <label className="check"><input type="checkbox" checked={line.restock} disabled={line.condition !== 'resellable'} onChange={(event) => updateLine(line.invoiceItemId, 'restock', event.target.checked)} /> Restock</label>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="stack">
          <div className="row between">
            <p className="small muted">Replacement pieces leave stock and are billed as a fresh invoice.</p>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setReplacements((current) => [...current, { productId: '', variantId: '', quantity: 1 }])} disabled={busy}>Add piece</button>
          </div>
          {replacements.map((line, index) => {
            const product = products.find((entry) => String(entry._id) === String(line.productId));
            const variants = (product?.variants || []).filter((entry) => entry.active && entry.stock > 0);
            const variant = variants.find((entry) => String(entry._id) === String(line.variantId));
            return (
              <div className="form-grid" key={index} style={{ gridTemplateColumns: '1.6fr 1.4fr 80px auto', alignItems: 'end' }}>
                <Field label="Replacement piece">
                  <select className="select" value={line.productId} onChange={(event) => chooseProduct(index, event.target.value)} disabled={busy}>
                    <option value="">{isLoading ? 'Loading catalogue…' : 'Choose piece'}</option>
                    {products.map((entry) => (
                      <option key={entry._id} value={entry._id} disabled={!entry.variants?.some((option) => option.active && option.stock > 0)}>{entry.name}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Size / colour">
                  <select className="select" value={line.variantId} onChange={(event) => updateReplacement(index, { variantId: event.target.value, quantity: 1 })} disabled={!product || busy}>
                    <option value="">Choose variant</option>
                    {variants.map((option) => (
                      <option key={option._id} value={option._id}>{option.size} / {option.color} · {money(option.sellingPrice)}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Qty">
                  <input className="input" type="number" min="1" max={variant?.stock || 50} value={line.quantity} onChange={(event) => updateReplacement(index, { quantity: Math.max(1, Math.min(variant?.stock || 50, Number(event.target.value) || 1)) })} disabled={busy} />
                </Field>
                <button type="button" className="btn btn--quiet btn--sm" onClick={() => setReplacements((current) => current.filter((_, position) => position !== index))} disabled={busy || replacements.length === 1}>Remove</button>
              </div>
            );
          })}
        </div>

        <Field label="Reason" required hint="Written to the credit note and audit trail.">
          <input className="input" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Size changed at collection — replacement selected" />
        </Field>
        <div className="form-grid">
          <Field label="Excess refund method" hint="Used only if the replacement is cheaper than the credit.">
            <select className="select" value={refundMethod} onChange={(event) => setRefundMethod(event.target.value)}>
              {REFUND_METHODS.map((method) => <option key={method} value={method}>{method.replace('_', ' ')}</option>)}
            </select>
          </Field>
          <Field label="Reference">
            <input className="input" value={reference} onChange={(event) => setReference(event.target.value)} />
          </Field>
        </div>
        <div className="notice-banner">The server prices the replacement against the current catalogue and the original GST context, applies any paid cash as exchange credit, and only refunds a genuine excess.</div>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}

function CollectModal({ invoice, onClose, onDone, onError }) {
  const [amount, setAmount] = useState((invoice.balance / 100).toFixed(2));
  const [method, setMethod] = useState('cash');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      await post(`/finance/invoice-payments/${invoice._id}`, {
        amount: Math.round(Number(amount) * 100),
        method,
        reference,
        notes,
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
    <Modal
      open
      onClose={onClose}
      title="Collect balance"
      description={`${invoice.invoiceNumber} · ${money(invoice.balance)} outstanding`}
      footer={
        <>
          <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="collect-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Post receipt</button>
        </>
      }
    >
      <form id="collect-form" className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Amount ₹" required>
            <input className="input" type="number" min="0.01" step="0.01" max={(invoice.balance / 100).toFixed(2)} value={amount} onChange={(event) => setAmount(event.target.value)} required />
          </Field>
          <Field label="Method">
            <select className="select" value={method} onChange={(event) => setMethod(event.target.value)}>
              {['cash', 'upi', 'card', 'bank_transfer'].map((mode) => <option key={mode} value={mode}>{mode.replace('_', ' ')}</option>)}
            </select>
          </Field>
          <Field label="Reference" className="span-2">
            <input className="input" value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Optional bank, UPI or card reference" />
          </Field>
          <Field label="Note" className="span-2">
            <input className="input" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional internal note" />
          </Field>
        </div>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}
