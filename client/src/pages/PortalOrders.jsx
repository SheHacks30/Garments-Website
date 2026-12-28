import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import {
  CalendarClock,
  ChevronDown,
  Layers,
  MessageSquareText,
  PackageCheck,
  ReceiptText,
  Ruler,
  Scissors,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { get } from '../lib/api';
import {
  date,
  dateTime,
  GARMENT_FIELDS,
  money,
  PRODUCTION_STAGES,
  titleCase,
} from '../lib/format';
import {
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  StatusBadge,
} from '../components/ui';

const stageLabel = (key, fallback) =>
  PRODUCTION_STAGES.find((stage) => stage.key === key)?.label || fallback || titleCase(key);

function MeasurementGrid({ measurement }) {
  if (!measurement) return null;
  const known = GARMENT_FIELDS[measurement.garmentType] || [];
  const knownKeys = new Set(known.map(([key]) => key));
  const extra = Object.keys(measurement.values || {})
    .filter((key) => !knownKeys.has(key))
    .map((key) => [key, titleCase(key)]);
  const fields = [...known, ...extra].filter(([key]) => measurement.values?.[key] !== undefined);
  if (!fields.length) {
    return <p className="small muted">No measurement values are attached to this order.</p>;
  }
  return (
    <>
      <div className="portal-measure-grid">
        {fields.map(([key, label]) => (
          <div key={key}>
            <span>{label}</span>
            <strong>{measurement.values[key]} <small>{measurement.unit}</small></strong>
          </div>
        ))}
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
        <span className="tag">Version {measurement.version}</span>
        {measurement.fitPreference ? <span className="tag">Fit · {measurement.fitPreference}</span> : null}
        {measurement.recordedAt ? <span className="tag">Recorded {date(measurement.recordedAt)}</span> : null}
      </div>
      {measurement.notes ? <p className="small muted" style={{ marginTop: 10 }}>{measurement.notes}</p> : null}
    </>
  );
}

function OrderDetail({ order, customer }) {
  const job = order.jobCard;
  const currentKey = job?.currentStage || order.status;
  const currentIndex = PRODUCTION_STAGES.findIndex((stage) => stage.key === currentKey);
  const stageEntries = job?.stages || [];
  const unread = order.messageSummary?.unread || 0;
  const styleBits = [
    order.style?.collar ? `Collar · ${order.style.collar}` : '',
    order.style?.lapel ? `Lapel · ${order.style.lapel}` : '',
    order.style?.monogram ? `Monogram · ${order.style.monogram}` : '',
  ].filter(Boolean);

  return (
    <article className="card card--pad portal-detail-card" id={`order-${order._id}`}>
      <div className="row between" style={{ alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0, flex: '1 1 320px' }}>
          <span className="eyebrow">{order.orderNumber} · {order.garmentType} · Qty {order.quantity}</span>
          <h2 className="portal-detail-card__title">{order.style?.name || `${order.garmentType} commission`}</h2>
          {order.style?.description ? <p className="small muted" style={{ marginTop: 6, maxWidth: 680 }}>{order.style.description}</p> : null}
          <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
            <StatusBadge status={order.status} />
            {order.priority !== 'standard' ? <StatusBadge status={order.priority} /> : null}
            {order.tailor ? <span className="tag">Tailor · {order.tailor.name}</span> : <span className="tag">Tailor to be assigned</span>}
            {order.fabric?.name ? <span className="tag"><Layers size={11} /> {order.fabric.name}{order.fabric.color ? ` · ${order.fabric.color}` : ''}</span> : null}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <span className="tiny faint" style={{ display: 'block' }}>Order value</span>
          <strong className="portal-detail-card__total">{money(order.total)}</strong>
          <span className="tiny faint" style={{ display: 'block', marginTop: 4 }}>
            {order.balance > 0 ? `${money(order.balance)} balance remaining` : 'Paid in full'}
          </span>
          {order.canMessage ? (
            <Link className="btn btn--primary btn--sm" style={{ marginTop: 11 }} to={`/portal/messages?order=${order._id}`}>
              <MessageSquareText size={13} /> Message {order.tailor.name.split(' ')[0]}
              {unread > 0 ? ` · ${unread} new` : ''}
            </Link>
          ) : null}
        </div>
      </div>

      <div className="meta-grid portal-meta-grid">
        <div><span>Client</span><strong>{customer.name} · {customer.code}</strong></div>
        <div><span>Booked</span><strong>{date(order.bookingDate)}</strong></div>
        <div><span>Promised delivery</span><strong>{date(order.deliveryDate)}</strong></div>
        <div><span>Delivered</span><strong>{order.deliveredAt ? date(order.deliveredAt) : '—'}</strong></div>
        <div><span>Tailor assigned</span><strong>{order.tailor?.name || 'Atelier queue'}</strong></div>
        <div><span>Fabric</span><strong>{order.fabric?.name ? `${order.fabric.name}${order.fabric.color ? ` · ${order.fabric.color}` : ''}` : 'Client’s own / not linked'}</strong></div>
        <div><span>Job card</span><strong>{job?.jobNumber || 'Opens with production'}</strong></div>
        <div><span>Fit preference</span><strong>{order.measurement?.fitPreference || 'Classic'}</strong></div>
      </div>

      {styleBits.length || order.instructions ? (
        <div className="portal-detail-block">
          <h3>Style & instructions</h3>
          {styleBits.length ? (
            <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: order.instructions ? 8 : 0 }}>
              {styleBits.map((bit) => <span className="tag" key={bit}>{bit}</span>)}
            </div>
          ) : null}
          {order.instructions ? <p className="small muted">{order.instructions}</p> : null}
          {order.style?.notes && order.style.notes !== order.instructions ? <p className="small muted" style={{ marginTop: 6 }}>{order.style.notes}</p> : null}
        </div>
      ) : null}

      <div className="portal-detail-two">
        <section className="portal-detail-block">
          <h3><Ruler size={15} /> Measurements on this order</h3>
          <MeasurementGrid measurement={order.measurement} />
        </section>

        <section className="portal-detail-block">
          <h3><Wallet size={15} /> Price & payments</h3>
          <div className="portal-money-rows">
            <div><span>Price</span><strong>{money(order.price)}</strong></div>
            {order.discountAmount > 0 ? (
              <div><span>Discount{order.discountPercent ? ` (${order.discountPercent}%)` : ''}</span><strong>− {money(order.discountAmount)}</strong></div>
            ) : null}
            <div className="is-total"><span>Order total</span><strong>{money(order.total)}</strong></div>
            <div><span>Advance recorded</span><strong>{money(order.advance)}</strong></div>
            <div><span>Paid to date</span><strong>{money(order.paid)}</strong></div>
            <div className={order.balance > 0 ? 'is-due' : 'is-clear'}><span>Balance</span><strong>{money(order.balance)}</strong></div>
          </div>
          {order.payments?.length ? (
            <div className="portal-receipt-list">
              {order.payments.map((payment) => (
                <div key={payment._id}>
                  <div>
                    <strong>{payment.receiptNumber}</strong>
                    <span className="tiny faint" style={{ display: 'block' }}>{date(payment.date)} · {titleCase(payment.type)}</span>
                  </div>
                  <StatusBadge status={payment.method} />
                  <strong style={{ color: payment.amount < 0 ? 'var(--clay)' : undefined }}>{money(payment.amount)}</strong>
                </div>
              ))}
            </div>
          ) : (
            <p className="small muted" style={{ marginTop: 10 }}>No payment has been recorded against this order yet.</p>
          )}
        </section>
      </div>

      <div className="portal-detail-block">
        <div className="row between" style={{ gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}><Scissors size={15} /> The making journey</h3>
          {order.status !== 'cancelled' ? (
            <div className="portal-progress" style={{ flex: '1 1 210px', maxWidth: 340 }} aria-hidden="true">
              {PRODUCTION_STAGES.map((stage, index) => (
                <span
                  key={stage.key}
                  className={`portal-progress__step ${index <= Math.max(0, currentIndex) ? 'is-done' : ''} ${index === currentIndex ? 'is-current' : ''}`}
                />
              ))}
            </div>
          ) : null}
        </div>
        {stageEntries.length ? (
          <div className="stage-track">
            {stageEntries.map((entry, index) => (
              <div
                className={`stage-step is-done ${entry.key === currentKey ? 'is-current' : ''}`}
                key={entry._id || `${entry.key}-${index}`}
              >
                <div className="stage-step__rail">
                  <span className="stage-step__dot" />
                  {index < stageEntries.length - 1 ? <span className="stage-step__line" /> : null}
                </div>
                <div className="stage-step__body">
                  <strong>{entry.label || stageLabel(entry.key)}{entry.rework ? ' · rework' : ''}</strong>
                  <span>{dateTime(entry.enteredAt)}</span>
                  {entry.notes ? <p className="tiny faint" style={{ marginTop: 3 }}>{entry.notes}</p> : null}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="small muted">The job card has not entered the cutting floor yet. The first stage will appear here once work begins.</p>
        )}
        {job?.trialDate ? (
          <div className="notice-banner" style={{ marginTop: 12 }}>
            <CalendarClock size={14} />
            <span><strong>Trial fitting:</strong> {dateTime(job.trialDate)} {order.tailor ? `with ${order.tailor.name}` : ''}</span>
          </div>
        ) : null}
      </div>
    </article>
  );
}

function InvoiceBlock({ invoice }) {
  return (
    <details className="portal-invoice">
      <summary>
        <div style={{ minWidth: 0 }}>
          <strong>{invoice.invoiceNumber}</strong>
          <span className="tiny faint" style={{ display: 'block' }}>
            {date(invoice.invoiceDate)} · {invoice.items.length} {invoice.items.length === 1 ? 'item' : 'items'} · {invoice.items.map((item) => item.name).join(', ')}
          </span>
        </div>
        <div className="portal-invoice__summary-right">
          <strong>{money(invoice.total)}</strong>
          <span className="tiny faint" style={{ display: 'block' }}>Paid {money(invoice.paid)} · Balance {money(invoice.balance)}</span>
        </div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <StatusBadge status={invoice.paymentStatus} />
          {invoice.status !== 'posted' ? <StatusBadge status={invoice.status} /> : null}
        </div>
        <ChevronDown size={16} className="portal-invoice__chevron" />
      </summary>
      <div className="portal-invoice__body">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Item</th><th>Size / colour</th><th className="num">Qty</th><th className="num">Unit price</th><th className="num">Line total</th></tr>
            </thead>
            <tbody>
              {invoice.items.map((item) => (
                <tr key={item._id || item.sku}>
                  <td>
                    <strong>{item.name}</strong>
                    <span className="tiny faint" style={{ display: 'block' }}>{item.sku}{item.description ? ` · ${item.description}` : ''}</span>
                  </td>
                  <td className="small muted">{item.size} · {item.color}</td>
                  <td className="num">{item.quantity}</td>
                  <td className="num">{money(item.unitPrice)}</td>
                  <td className="num">{money(item.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="portal-invoice__totals">
          <div><span>Subtotal</span><strong>{money(invoice.subtotal)}</strong></div>
          {invoice.discountTotal > 0 ? <div><span>Discount</span><strong>− {money(invoice.discountTotal)}</strong></div> : null}
          <div><span>Taxable value</span><strong>{money(invoice.taxableValue)}</strong></div>
          {invoice.cgst ? <div><span>CGST</span><strong>{money(invoice.cgst)}</strong></div> : null}
          {invoice.sgst ? <div><span>SGST</span><strong>{money(invoice.sgst)}</strong></div> : null}
          {invoice.igst ? <div><span>IGST</span><strong>{money(invoice.igst)}</strong></div> : null}
          {invoice.roundOff ? <div><span>Round off</span><strong>{money(invoice.roundOff)}</strong></div> : null}
          <div className="is-total"><span>Invoice total</span><strong>{money(invoice.total)}</strong></div>
          <div><span>Paid</span><strong>{money(invoice.paid)}</strong></div>
          <div className={invoice.balance > 0 ? 'is-due' : 'is-clear'}><span>Balance</span><strong>{money(invoice.balance)}</strong></div>
        </div>
        {invoice.payments?.length ? (
          <div className="portal-receipt-list">
            {invoice.payments.map((payment) => (
              <div key={payment._id}>
                <div>
                  <strong>{titleCase(payment.mode)}</strong>
                  <span className="tiny faint" style={{ display: 'block' }}>{dateTime(payment.at)}{payment.reference ? ` · ${payment.reference}` : ''}</span>
                </div>
                <strong style={{ color: payment.amount < 0 ? 'var(--clay)' : undefined }}>{money(payment.amount)}</strong>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </details>
  );
}

export default function PortalOrders() {
  const location = useLocation();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['portal', 'overview'],
    queryFn: async () => (await get('/portal/overview')).data,
  });

  useEffect(() => {
    if (!data || !location.hash) return;
    const element = document.getElementById(location.hash.slice(1));
    if (element) element.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [data, location.hash]);

  if (isLoading) {
    return (
      <div className="page">
        <PageHeader eyebrow="Client Atelier · Order book" title="Reading your orders…" />
        <div className="card"><LoadingBlock lines={12} /></div>
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="page">
        <PageHeader eyebrow="Client Atelier · Order book" title="Your order book is unavailable." />
        <div className="card"><ErrorState error={error} onRetry={refetch} /></div>
      </div>
    );
  }

  const { customer, orders, invoices, payments, summary } = data;

  return (
    <div className="page">
      <PageHeader
        eyebrow={`Client Atelier · ${customer.code}`}
        title={<>Your orders, <em>in full.</em></>}
        description="Every bespoke commission and ready-to-wear purchase in one place — the style, cloth, measurements, tailor, making journey, price and every receipt."
        actions={
          <Link className="btn btn--ghost" to="/portal/messages">
            <MessageSquareText size={14} /> Messages with your tailor
          </Link>
        }
      />

      <div className="card card--pad portal-summary-strip">
        <div><span className="portal-label">Bespoke commissions</span><strong>{summary.orders}</strong></div>
        <div><span className="portal-label">Ready-to-wear purchases</span><strong>{summary.retailPurchases}</strong></div>
        <div><span className="portal-label">Account value</span><strong>{money(summary.totalValue)}</strong></div>
        <div><span className="portal-label">Paid to date</span><strong>{money(summary.totalPaid)}</strong></div>
        <div><span className="portal-label">Outstanding</span><strong style={{ color: summary.outstanding > 0 ? 'var(--gold-deep)' : 'var(--sage)' }}>{money(summary.outstanding)}</strong></div>
      </div>

      <div className="section-title">
        <h2>Bespoke commissions</h2>
        <span>{orders.length} on record</span>
      </div>
      {orders.length ? (
        <div className="stack" style={{ gap: 18 }}>
          {orders.map((order) => <OrderDetail key={order._id} order={order} customer={customer} />)}
        </div>
      ) : (
        <div className="card">
          <EmptyState
            icon={Scissors}
            title="No bespoke commissions yet"
            description="When you commission a shirt, blazer or trouser from the house, every detail will live here."
          />
        </div>
      )}

      <div className="section-title" style={{ marginTop: 8 }}>
        <h2>Ready-to-wear purchases</h2>
        <span>{invoices.length} {invoices.length === 1 ? 'invoice' : 'invoices'}</span>
      </div>
      <div className="card card--flush">
        {invoices.length ? (
          invoices.map((invoice) => <InvoiceBlock key={invoice._id} invoice={invoice} />)
        ) : (
          <EmptyState
            icon={PackageCheck}
            title="No ready-to-wear purchases yet"
            description="Catalogue pieces bought from the house will be listed here with their invoices and payment history."
          />
        )}
      </div>

      <div className="section-title" style={{ marginTop: 8 }}>
        <h2>Payment receipts</h2>
        <span>{payments.length} {payments.length === 1 ? 'receipt' : 'receipts'}</span>
      </div>
      <div className="card card--flush">
        {payments.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Receipt</th><th>Date</th><th>Against</th><th>Type</th><th>Method</th><th className="num">Amount</th></tr>
              </thead>
              <tbody>
                {payments.map((payment) => (
                  <tr key={payment._id}>
                    <td className="strong">{payment.receiptNumber}</td>
                    <td className="small muted">{date(payment.date)}</td>
                    <td className="small muted">{payment.orderNumber || payment.invoiceNumber || '—'}</td>
                    <td className="small muted">{titleCase(payment.type)}</td>
                    <td><StatusBadge status={payment.method} /></td>
                    <td className="num" style={{ color: payment.amount < 0 ? 'var(--clay)' : undefined }}>
                      {money(payment.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={ReceiptText}
            title="No receipts yet"
            description="Advances, balances and refunds will be listed here as they are recorded."
          />
        )}
      </div>

      <div className="card card--pad card--quiet">
        <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
          <Sparkles size={16} style={{ color: 'var(--gold-deep)', marginTop: 2 }} />
          <p className="tiny faint">
            A question about a measurement, a fitting or a balance? Open the order and message your tailor — every reply stays in your private atelier. Need a hand with something else? Call the house and quote {customer.code}.
          </p>
        </div>
      </div>
    </div>
  );
}
