import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarClock,
  CalendarPlus,
  CreditCard,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Ruler,
  Scissors,
  ShoppingBag,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { get, post } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { date, dateTime, GARMENT_FIELDS, initials, money, relative, titleCase } from '../lib/format';
import {
  EmptyState,
  ErrorState,
  Field,
  LoadingBlock,
  Modal,
  PageHeader,
  Spinner,
  Stat,
  StatusBadge,
} from '../components/ui';
import ClientModal from '../components/ClientModal';

const TABS = [
  ['overview', 'The client'],
  ['measurements', 'Measurements'],
  ['purchases', 'Purchases'],
  ['bespoke', 'Bespoke'],
  ['payments', 'Payments'],
  ['appointments', 'Appointments'],
];

const emptyMeasurement = (garmentType, latest) => {
  const values = {};
  GARMENT_FIELDS[garmentType].forEach(([key]) => {
    values[key] = latest?.values?.[key] !== undefined ? String(latest.values[key]) : '';
  });
  return {
    garmentType,
    unit: latest?.unit || 'inch',
    fitPreference: latest?.fitPreference || 'Classic',
    notes: '',
    values,
  };
};

export default function CustomerDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { has } = useAuth();
  const { success, error: toastError } = useToast();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'overview';
  const [editOpen, setEditOpen] = useState(false);
  const [measureOpen, setMeasureOpen] = useState(false);
  const [measureGarment, setMeasureGarment] = useState('Shirt');
  const [selectedVersions, setSelectedVersions] = useState({});

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['customer', id],
    queryFn: async () => (await get(`/customers/${id}`)).data,
    enabled: Boolean(id),
  });

  const customer = data?.customer;
  const portal = data?.portal;
  const stats = data?.stats || {};
  const profiles = data?.measurementProfiles || [];
  const measurementsRestricted = Boolean(data?.measurementsRestricted);
  const invoices = data?.invoices || [];
  const orders = data?.tailoringOrders || [];
  const payments = data?.payments || [];
  const appointments = data?.appointments || [];
  const canSeeFinance = has('sales.view') || has('finance.view');
  const canSeeMeasurements = has('measurements.view');
  const canSeeTailoring = has('tailoring.view');
  const canSeeAppointments = has('appointments.manage');
  const canBookForClient = canSeeAppointments && data?.assignedToTailor !== false;
  const measurementsBlockedByBench = canSeeMeasurements && data?.assignedToTailor === false;
  const visibleTabs = TABS.filter(([key]) => {
    if (key === 'measurements') return canSeeMeasurements;
    if (key === 'purchases' || key === 'payments') return canSeeFinance;
    if (key === 'bespoke') return canSeeTailoring;
    if (key === 'appointments') return canSeeAppointments;
    return true;
  });
  const activeTab = visibleTabs.some(([key]) => key === tab) ? tab : 'overview';

  const upcoming = useMemo(
    () => appointments.filter((item) => item.status === 'scheduled' && new Date(item.scheduledAt) >= new Date()).sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt)),
    [appointments],
  );
  const activeOrders = orders.filter((order) => !['delivered', 'cancelled'].includes(order.status));
  const latestPayment = payments[0];

  const setTab = (next) => {
    const updated = new URLSearchParams(params);
    updated.set('tab', next);
    setParams(updated, { replace: true });
  };

  const openMeasurements = (garmentType) => {
    setMeasureGarment(garmentType);
    setMeasureOpen(true);
  };

  if (isLoading) {
    return <div className="page"><PageHeader eyebrow="The Clientele" title="Reading the client book…" /><div className="card"><LoadingBlock lines={10} /></div></div>;
  }

  if (error || !customer) {
    return (
      <div className="page">
        <PageHeader eyebrow="The Clientele" title="Client book unavailable." actions={<button type="button" className="btn btn--ghost" onClick={() => navigate('/customers')}><ArrowLeft size={14} /> Client book</button>} />
        <div className="card"><ErrorState error={error} onRetry={refetch} /></div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="row between" style={{ flexWrap: 'wrap' }}>
        <Link to="/customers" className="link tiny">← The client book</Link>
        <div className="btn-row">
          {canBookForClient ? (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate(`/appointments?customer=${customer._id}`)}><CalendarPlus size={13} /> Appointment</button>
          ) : null}
          {has('tailoring.manage') ? (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate(`/tailoring?new=${customer._id}`)}><Scissors size={13} /> Commission</button>
          ) : null}
          {has('customers.manage') ? (
            <button type="button" className="btn btn--primary btn--sm" onClick={() => setEditOpen(true)}><Pencil size={13} /> Edit</button>
          ) : null}
        </div>
      </div>

      <section className="client-hero">
        <span className="avatar avatar--xl" style={{ background: 'rgba(216,190,145,0.14)', color: 'var(--gold-bright)' }}>{initials(customer.name)}</span>
        <div className="client-hero__main">
          <span className="eyebrow">{customer.code} · Client since {date(customer.createdAt, 'MMM yyyy')}</span>
          <h1>{customer.name}</h1>
          <div className="row" style={{ gap: 14, flexWrap: 'wrap', color: 'var(--ivory-dim)', fontSize: 11.5 }}>
            <span className="row" style={{ gap: 5 }}><Phone size={12} /> {customer.mobile}</span>
            {customer.email ? <span className="row" style={{ gap: 5 }}><Mail size={12} /> {customer.email}</span> : null}
            {customer.address?.city ? <span className="row" style={{ gap: 5 }}><MapPin size={12} /> {customer.address.city}{customer.address.state ? `, ${customer.address.state}` : ''}</span> : null}
          </div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
            {(customer.preferences || []).map((preference) => <span className="tag" key={preference}>{preference}</span>)}
            {customer.gstin ? <span className="tag">GSTIN {customer.gstin}</span> : null}
            <span className={`badge badge--${customer.consent?.marketing ? 'sage' : 'plain'}`}>{customer.consent?.marketing ? 'Marketing consented' : 'No marketing consent'}</span>
          </div>
        </div>
        <div className="client-hero__side">
          {canSeeFinance ? (
            <>
              <div><strong>{money(stats.lifetimeValue || 0)}</strong><span>Lifetime value</span></div>
              <div><strong>{money(stats.outstanding || 0)}</strong><span>Open balance</span></div>
              <div><strong>{stats.orders || 0}</strong><span>Commissions</span></div>
            </>
          ) : (
            <>
              {canSeeTailoring ? <div><strong>{orders.length}</strong><span>Commissions</span></div> : null}
              <div><strong>{customer.preferences?.length || 0}</strong><span>Preferences</span></div>
              <div><strong>{date(customer.createdAt, 'MMM yyyy')}</strong><span>Client since</span></div>
            </>
          )}
        </div>
      </section>

      <div className="stat-grid">
        {canSeeFinance ? (
          <>
            <Stat label="Collected" value={money(stats.collected || 0)} foot={`${stats.invoices || 0} invoice${stats.invoices === 1 ? '' : 's'} · ${stats.purchases || 0} visit${stats.purchases === 1 ? '' : 's'}`} icon={Wallet} />
            <Stat label="Outstanding" value={money(stats.outstanding || 0)} foot={stats.outstanding > 0 ? 'Follow up at the next fitting' : 'Account in good order'} icon={CreditCard} tone="var(--gold)" />
            <Stat label="Measurement profiles" value={measurementsRestricted ? '—' : profiles.length} foot={measurementsRestricted ? 'Not included in this role' : upcoming.length ? `${upcoming.length} fitting${upcoming.length === 1 ? '' : 's'} ahead` : 'No fitting scheduled'} icon={Ruler} />
            <Stat label="Last activity" value={stats.lastActivityAt ? relative(stats.lastActivityAt) : '—'} foot={stats.lastActivityAt ? date(stats.lastActivityAt) : 'No activity recorded'} icon={Sparkles} />
          </>
        ) : (
          <>
            {canSeeMeasurements ? (
              <Stat label="Measurement profiles" value={measurementsRestricted ? '—' : profiles.length} foot={measurementsRestricted ? 'Only assigned clients are measured' : upcoming.length ? `${upcoming.length} fitting${upcoming.length === 1 ? '' : 's'} ahead` : 'No fitting scheduled'} icon={Ruler} />
            ) : null}
            {canSeeTailoring ? (
              <Stat label="Commissions" value={orders.length} foot={activeOrders.length ? `${activeOrders.length} in the atelier` : 'No commission in progress'} icon={Scissors} />
            ) : null}
            {canSeeAppointments ? (
              <Stat label="Upcoming fittings" value={upcoming.length} foot={upcoming.length ? 'On the fitting diary' : 'No fitting scheduled'} icon={CalendarClock} />
            ) : null}
            {!canSeeMeasurements && !canSeeTailoring ? (
              <>
                <Stat label="Preferences" value={customer.preferences?.length || 0} foot="Fit and style notes on file" icon={Sparkles} />
                <Stat label="City" value={customer.address?.city || '—'} foot={customer.address?.state || 'Address on file'} icon={MapPin} />
              </>
            ) : null}
            <Stat label="Client since" value={date(customer.createdAt, 'MMM yyyy')} foot={customer.active ? 'Active client record' : 'Archived client record'} icon={Sparkles} />
          </>
        )}
      </div>

      <div className="tabs" role="tablist" aria-label="Client record">
        {visibleTabs.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={activeTab === key} className={`tab ${activeTab === key ? 'is-active' : ''}`} onClick={() => setTab(key)}>
            {label}{key === 'measurements' && profiles.length ? ` · ${profiles.length}` : ''}{key === 'bespoke' && orders.length ? ` · ${orders.length}` : ''}
          </button>
        ))}
      </div>

      {activeTab === 'overview' ? (
        <div className="detail-grid">
          <div className="detail-main">
            <div className="card card--pad">
              <div className="section-title"><h2>House notes</h2></div>
              <p className="small muted" style={{ lineHeight: 1.7 }}>{customer.notes || 'No private notes have been written for this client.'}</p>
              <div className="divider" />
              <div className="meta-grid">
                <div><span>Mobile</span><strong>{customer.mobile}</strong></div>
                <div><span>Email</span><strong>{customer.email || '—'}</strong></div>
                <div><span>Birthday</span><strong>{customer.birthday ? date(customer.birthday) : 'Not recorded'}</strong></div>
                <div><span>GSTIN</span><strong>{customer.gstin || '—'}</strong></div>
              </div>
              <div className="divider" />
              <div className="meta-grid">
                <div><span>Address</span><strong>{customer.address?.line1 || '—'}</strong></div>
                <div><span>City</span><strong>{customer.address?.city || '—'}</strong></div>
                <div><span>State</span><strong>{customer.address?.state || '—'} {customer.address?.stateCode ? `(${customer.address.stateCode})` : ''}</strong></div>
                <div><span>Pincode</span><strong>{customer.address?.pincode || '—'}</strong></div>
              </div>
            </div>

            {canSeeFinance ? (
              <div className="card card--flush">
                <div className="card__head"><h3>Recent purchases</h3><button type="button" className="link tiny" onClick={() => setTab('purchases')}>All invoices</button></div>
                {invoices.length ? (
                  <div className="table-wrap">
                    <table className="table">
                      <thead><tr><th>Invoice</th><th>Date</th><th className="num">Total</th><th className="num">Balance</th><th>Status</th></tr></thead>
                      <tbody>
                        {invoices.slice(0, 5).map((invoice) => (
                          <tr key={invoice._id} className="clickable" onClick={() => navigate(`/invoices?invoice=${invoice._id}`)}>
                            <td className="strong">{invoice.invoiceNumber}</td>
                            <td className="small muted">{date(invoice.invoiceDate)}</td>
                            <td className="num">{money(invoice.total)}</td>
                            <td className="num" style={{ color: invoice.balance > 0 ? 'var(--gold)' : 'var(--sage)' }}>{money(invoice.balance)}</td>
                            <td><StatusBadge status={invoice.status} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : <EmptyState title="No purchases yet" description="Ready-made pieces will appear here once the first invoice is posted." icon={ShoppingBag} />}
              </div>
            ) : null}
          </div>

          <div className="detail-side">
            {has('customers.manage') && portal ? (
              <div className="card card--pad">
                <div className="section-title"><h2>Client portal</h2><StatusBadge status={portal.active ? 'active' : 'inactive'} /></div>
                <span className="portal-label" style={{ marginBottom: 3 }}>Login</span>
                <strong style={{ display: 'block', fontSize: 12.5, color: 'var(--ink)', overflowWrap: 'anywhere' }}>{portal.login}</strong>
                <span className="portal-label" style={{ margin: '11px 0 3px' }}>Last visit</span>
                <strong style={{ display: 'block', fontSize: 12, color: 'var(--ink)' }}>{portal.lastLoginAt ? relative(portal.lastLoginAt) : 'Not yet'}</strong>
                <p className="tiny faint" style={{ marginTop: 10 }}>
                  The client signs in on the same login page. Demo password: Client@ + the last four digits of the client’s mobile.
                </p>
              </div>
            ) : null}

            {canSeeAppointments ? (
              <div className="card card--pad">
                <div className="section-title"><h2>Next fitting</h2>{upcoming.length ? <span>{upcoming.length} ahead</span> : null}</div>
                {upcoming.length ? upcoming.slice(0, 3).map((appointment) => (
                  <div className="ledger-row" key={appointment._id}>
                    <div className="ledger-row__main">
                      <strong>{titleCase(appointment.type)}</strong>
                      <span>{dateTime(appointment.scheduledAt)}{appointment.tailorName ? ` · ${appointment.tailorName}` : ''}</span>
                    </div>
                    <StatusBadge status={appointment.status} />
                  </div>
                )) : (
                  <div className="stack-sm">
                    <p className="small muted">No fitting is on the book.</p>
                    {canBookForClient ? <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate(`/appointments?customer=${customer._id}`)}><CalendarPlus size={13} /> Book a fitting</button> : null}
                  </div>
                )}
              </div>
            ) : null}

            {canSeeTailoring ? (
              <div className="card card--pad">
                <div className="section-title"><h2>Atelier</h2><span>{activeOrders.length} active</span></div>
                {orders.length ? orders.slice(0, 4).map((order) => (
                  <button key={order._id} type="button" className="ledger-row" style={{ width: '100%', background: 'transparent', border: 0, borderBottom: '1px solid var(--line)', textAlign: 'left' }} onClick={() => navigate(`/tailoring/${order._id}`)}>
                    <div className="ledger-row__main">
                      <strong>{order.orderNumber}</strong>
                      <span>{order.garmentType} · {order.style?.name}</span>
                    </div>
                    <div className="ledger-row__side">
                      {canSeeFinance ? <strong>{money(order.balance)}</strong> : <StatusBadge status={order.status} />}
                      <span>{date(order.deliveryDate, 'dd MMM')}</span>
                    </div>
                  </button>
                )) : <p className="small muted">No bespoke commissions on this client&apos;s bench.</p>}
              </div>
            ) : null}

            {canSeeFinance ? (
              <div className="card card--pad">
                <div className="section-title"><h2>Latest receipt</h2></div>
                {latestPayment ? (
                  <>
                    <p className="small muted">{latestPayment.receiptNumber}</p>
                    <div className="row between" style={{ marginTop: 8 }}>
                      <strong style={{ fontFamily: 'var(--serif)', fontSize: 24 }}>{money(latestPayment.amount)}</strong>
                      <StatusBadge status={latestPayment.method} />
                    </div>
                    <p className="tiny faint" style={{ marginTop: 4 }}>{date(latestPayment.date)} · {latestPayment.type?.replaceAll('_', ' ')}</p>
                  </>
                ) : <p className="small muted">No receipts yet.</p>}
              </div>
            ) : null}

            <div className="card card--pad">
              <div className="section-title"><h2>Consent</h2></div>
              <p className="small muted">{customer.consent?.marketing ? `Marketing consented on ${(customer.consent.channels || []).map(titleCase).join(', ') || 'no channel recorded'}.` : 'The client has not consented to marketing.'}</p>
              <p className="tiny faint" style={{ marginTop: 6 }}>Updated {customer.consent?.updatedAt ? relative(customer.consent.updatedAt) : '—'}</p>
            </div>
          </div>
        </div>
      ) : null}

      {activeTab === 'measurements' ? (
        <div className="stack">
          <div className="row between">
            <p className="small muted">Each version is immutable. Orders pin the exact version they were cut against.</p>
            {!measurementsRestricted && has('measurements.manage') ? <button type="button" className="btn btn--primary btn--sm" onClick={() => openMeasurements(profiles[0]?.garmentType || 'Shirt')}><Plus size={13} /> New version</button> : null}
          </div>
          {profiles.length ? (
            <div className="profile-grid">
              {profiles.map((profile) => {
                const activeVersion = selectedVersions[profile.garmentType] ?? profile.currentVersion;
                const version = profile.versions.find((entry) => entry.version === activeVersion) || profile.versions[profile.versions.length - 1];
                return (
                  <article className="measure-card" key={profile._id}>
                    <div className="measure-card__head">
                      <div>
                        <h3>{profile.garmentType}</h3>
                        <span className="tiny faint">{profile.versions.length} version{profile.versions.length === 1 ? '' : 's'} · {version?.unit}</span>
                      </div>
                      <div className="version-pills">
                        {profile.versions.map((entry) => (
                          <button key={entry.version} type="button" className={`version-pill ${entry.version === activeVersion ? 'is-active' : ''}`} onClick={() => setSelectedVersions((current) => ({ ...current, [profile.garmentType]: entry.version }))}>v{entry.version}</button>
                        ))}
                      </div>
                    </div>
                    <div className="measure-card__body">
                      {GARMENT_FIELDS[profile.garmentType].map(([key, label]) => (
                        <div className="measure-value" key={key}><span>{label}</span><strong>{version?.values?.[key] !== undefined ? `${version.values[key]} ${version.unit === 'cm' ? 'cm' : '″'}` : '—'}</strong></div>
                      ))}
                    </div>
                    <div className="measure-card__foot">
                      <div>
                        <span className="tiny" style={{ display: 'block' }}>{version?.fitPreference || 'Classic'} · {version?.recordedByName || 'House'}</span>
                        <span className="tiny faint">{version ? date(version.recordedAt) : '—'}</span>
                      </div>
                      {has('measurements.manage') ? (
                        <button type="button" className="btn btn--quiet btn--sm" onClick={() => openMeasurements(profile.garmentType)}><Pencil size={12} /> New version</button>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="card"><EmptyState title={measurementsBlockedByBench ? 'Not on your bench' : measurementsRestricted ? 'Measurements are restricted' : 'The measuring tape is untouched'} description={measurementsBlockedByBench ? 'This client is not assigned to your bench. The measurement record stays with the atelier that holds the job card.' : measurementsRestricted ? 'Your role does not include access to client measurement records.' : 'Capture the first profile before booking a commission.'} icon={Ruler} action={!measurementsRestricted && has('measurements.manage') ? <button type="button" className="btn btn--ghost btn--sm" onClick={() => setMeasureOpen(true)}>Capture measurements</button> : null} /></div>
          )}
        </div>
      ) : null}

      {activeTab === 'purchases' ? (
        <div className="card card--flush">
          <div className="card__head"><h3>Invoice history</h3><span>{invoices.length} latest records</span></div>
          {invoices.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Invoice</th><th>Date</th><th>Items</th><th className="num">Total</th><th className="num">Paid</th><th className="num">Balance</th><th>Status</th><th>Payment</th></tr></thead>
                <tbody>
                  {invoices.map((invoice) => (
                    <tr key={invoice._id} className="clickable" onClick={() => navigate(`/invoices?invoice=${invoice._id}`)}>
                      <td className="strong">{invoice.invoiceNumber}</td>
                      <td className="small muted">{date(invoice.invoiceDate)}</td>
                      <td className="small muted">{invoice.items?.length || 0}</td>
                      <td className="num">{money(invoice.total)}</td>
                      <td className="num">{money(invoice.paid)}</td>
                      <td className="num" style={{ color: invoice.balance > 0 ? 'var(--gold)' : 'var(--sage)' }}>{money(invoice.balance)}</td>
                      <td><StatusBadge status={invoice.status} /></td>
                      <td><StatusBadge status={invoice.paymentStatus} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState title="No invoices yet" description="The ledger is empty for this client." icon={ShoppingBag} />}
        </div>
      ) : null}

      {activeTab === 'bespoke' ? (
        <div className="card card--flush">
          <div className="card__head"><h3>Bespoke commissions</h3><span>{orders.length} latest records</span></div>
          {orders.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Order</th><th>Garment</th><th>Delivery</th><th>Tailor</th>{canSeeFinance ? <><th className="num">Total</th><th className="num">Balance</th></> : null}<th>Status</th></tr></thead>
                <tbody>
                  {orders.map((order) => (
                    <tr key={order._id} className="clickable" onClick={() => navigate(`/tailoring/${order._id}`)}>
                      <td className="strong">{order.orderNumber}<div className="tiny faint">{order.style?.name}</div></td>
                      <td className="small">{order.garmentType} · {order.quantity}</td>
                      <td className="small muted">{date(order.deliveryDate)}</td>
                      <td className="small muted">{order.tailorName || 'Atelier queue'}</td>
                      {canSeeFinance ? (
                        <>
                          <td className="num">{money(order.total)}</td>
                          <td className="num" style={{ color: order.balance > 0 ? 'var(--gold)' : 'var(--sage)' }}>{money(order.balance)}</td>
                        </>
                      ) : null}
                      <td><StatusBadge status={order.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState title="No commissions yet" description="Bespoke orders will appear here with their delivery dates and balances." icon={Scissors} />}
        </div>
      ) : null}

      {activeTab === 'payments' ? (
        <div className="card card--flush">
          <div className="card__head"><h3>Payments & receipts</h3><span>{payments.length} latest records</span></div>
          {payments.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Receipt</th><th>Date</th><th>Type</th><th>Against</th><th>Method</th><th className="num">Amount</th></tr></thead>
                <tbody>
                  {payments.map((payment) => (
                    <tr key={payment._id}>
                      <td className="strong">{payment.receiptNumber}</td>
                      <td className="small muted">{date(payment.date)}</td>
                      <td className="small muted">{titleCase(payment.type)}</td>
                      <td className="small muted">{payment.invoiceNumber || payment.orderNumber || '—'}</td>
                      <td><StatusBadge status={payment.method} /></td>
                      <td className="num" style={{ color: payment.amount < 0 ? 'var(--clay)' : 'var(--ivory)' }}>{money(payment.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState title="No receipts yet" description="Payments and advances will be listed here." icon={Wallet} />}
        </div>
      ) : null}

      {activeTab === 'appointments' ? (
        <div className="card card--flush">
          <div className="card__head"><h3>Fitting diary</h3><span>{appointments.length} latest records</span></div>
          {appointments.length ? (
            <div className="stack" style={{ padding: 16 }}>
              {appointments.map((appointment) => (
                <div className="appointment" key={appointment._id}>
                  <div className="appointment__time"><strong>{date(appointment.scheduledAt, 'dd MMM')}</strong><span>{date(appointment.scheduledAt, 'h:mm a')}</span></div>
                  <div className="appointment__main">
                    <strong>{titleCase(appointment.type)} · {appointment.appointmentNumber}</strong>
                    <span>{appointment.orderNumber || 'Client fitting'}{appointment.tailorName ? ` · ${appointment.tailorName}` : ''}</span>
                    {appointment.notes ? <span className="tiny faint">{appointment.notes}</span> : null}
                  </div>
                  <StatusBadge status={appointment.status} />
                </div>
              ))}
            </div>
          ) : <EmptyState title="No fittings on record" description="Book a trial or fitting from the client header." icon={CalendarClock} />}
        </div>
      ) : null}

      {editOpen ? (
        <ClientModal
          open
          customer={customer}
          onClose={() => setEditOpen(false)}
          onSaved={() => {
            setEditOpen(false);
            queryClient.invalidateQueries({ queryKey: ['customer', id] });
            queryClient.invalidateQueries({ queryKey: ['customers'] });
            queryClient.invalidateQueries({ queryKey: ['measurements'] });
            queryClient.invalidateQueries({ queryKey: ['dashboard'] });
            success('Client book updated', 'The record has been rewritten without losing history.');
          }}
        />
      ) : null}

      {measureOpen ? (
        <MeasurementModal
          customerId={customer._id}
          defaultGarment={measureGarment}
          profiles={profiles}
          onClose={() => setMeasureOpen(false)}
          onSaved={() => {
            setMeasureOpen(false);
            queryClient.invalidateQueries({ queryKey: ['customer', id] });
            queryClient.invalidateQueries({ queryKey: ['customers'] });
            queryClient.invalidateQueries({ queryKey: ['measurements'] });
            success('Measurement version captured', 'The new version is immutable and ready to be pinned to a commission.');
          }}
          onError={toastError}
        />
      ) : null}
    </div>
  );
}

function MeasurementModal({ customerId, defaultGarment, profiles, onClose, onSaved, onError }) {
  const latestFor = (garment) => {
    const profile = profiles.find((entry) => entry.garmentType === garment);
    return profile?.versions?.[profile.versions.length - 1] || null;
  };
  const [garmentType, setGarmentType] = useState(defaultGarment);
  const [form, setForm] = useState(() => emptyMeasurement(defaultGarment, latestFor(defaultGarment)));
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const changeGarment = (garment) => {
    setGarmentType(garment);
    setForm(emptyMeasurement(garment, latestFor(garment)));
  };

  const setValue = (key, value) => setForm((current) => ({ ...current, values: { ...current.values, [key]: value } }));

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    const values = {};
    Object.entries(form.values).forEach(([key, value]) => {
      const number = Number(value);
      if (value !== '' && Number.isFinite(number) && number > 0) values[key] = number;
    });
    if (Object.keys(values).length < 3) {
      setFormError('Record at least three measurements.');
      return;
    }
    setBusy(true);
    try {
      await post(`/customers/${customerId}/measurements`, {
        garmentType,
        unit: form.unit,
        values,
        fitPreference: form.fitPreference,
        notes: form.notes,
      });
      onSaved();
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
      title="Capture a measurement version"
      description="A new version is appended. Previous versions remain untouched."
      footer={
        <>
          <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="measurement-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Save version</button>
        </>
      }
    >
      <form id="measurement-form" className="stack" onSubmit={submit}>
        <div className="form-grid form-grid--3">
          <Field label="Garment">
            <select className="select" value={garmentType} onChange={(event) => changeGarment(event.target.value)}>
              {['Shirt', 'Blazer', 'Trouser'].map((garment) => <option key={garment} value={garment}>{garment}</option>)}
            </select>
          </Field>
          <Field label="Unit">
            <select className="select" value={form.unit} onChange={(event) => setForm((current) => ({ ...current, unit: event.target.value }))}>
              <option value="inch">Inches</option>
              <option value="cm">Centimetres</option>
            </select>
          </Field>
          <Field label="Fit preference">
            <select className="select" value={form.fitPreference} onChange={(event) => setForm((current) => ({ ...current, fitPreference: event.target.value }))}>
              {['Classic', 'Relaxed', 'Clean and close', 'Structured', 'Soft'].map((fit) => <option key={fit} value={fit}>{fit}</option>)}
            </select>
          </Field>
        </div>
        <div className="form-grid form-grid--3">
          {GARMENT_FIELDS[garmentType].map(([key, label]) => (
            <Field key={key} label={label}>
              <input className="input" type="number" min="0" step="0.1" value={form.values[key] ?? ''} onChange={(event) => setValue(key, event.target.value)} placeholder="—" />
            </Field>
          ))}
        </div>
        <Field label="Fitter's note">
          <textarea className="textarea" rows={2} value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} placeholder="Posture, shoulder drop, preferred ease…" />
        </Field>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}
