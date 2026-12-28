import { useEffect, useState } from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowUpRight, BadgeIndianRupee, CalendarHeart, Check, Copy, KeyRound, Plus, Sparkles, Users } from 'lucide-react';
import { buildQuery, get } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { date, initials, money, relative } from '../lib/format';
import { EDITORIAL } from '../lib/imagery';
import ModuleBanner from '../components/ModuleBanner';
import {
  EmptyState,
  ErrorState,
  Modal,
  PageHeader,
  Pagination,
  SearchInput,
  Stat,
  TableSkeleton,
  useDebounced,
} from '../components/ui';
import ClientModal from '../components/ClientModal';

export default function Customers() {
  const { has } = useAuth();
  const { success } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [outstanding, setOutstanding] = useState(false);
  const [createOpen, setCreateOpen] = useState(Boolean(location.state?.create));
  const [portalInvite, setPortalInvite] = useState(null);
  const debounced = useDebounced(search, 280);
  const canSeeFinance = has('sales.view') || has('finance.view');

  useEffect(() => {
    if (location.state?.create) {
      setCreateOpen(true);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state, location.pathname, navigate]);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['customers', page, debounced, outstanding],
    queryFn: async () => (await get(`/customers${buildQuery({ page, limit: 12, q: debounced, hasOutstanding: canSeeFinance ? outstanding : false })}`)).data,
    placeholderData: keepPreviousData,
  });

  const items = data?.items || [];
  const pageOutstanding = items.reduce((sum, item) => sum + (item.stats?.outstanding || 0), 0);
  const pageValue = items.reduce((sum, item) => sum + (item.stats?.lifetimeValue || 0), 0);
  const withOrders = items.filter((item) => (item.stats?.orders || 0) > 0).length;
  const withPreferences = items.filter((item) => item.preferences?.length).length;
  const newThisMonth = items.filter((item) => {
    const created = new Date(item.createdAt);
    const monthAgo = new Date();
    monthAgo.setDate(monthAgo.getDate() - 30);
    return created >= monthAgo;
  }).length;
  const finance = canSeeFinance && data?.financialsRestricted !== true;

  return (
    <div className="page">
      <PageHeader
        eyebrow="The Clientele · CRM"
        title={<>Client <em>book.</em></>}
        description={canSeeFinance
          ? 'Every client, the garments they have taken, the fittings still to come and the balance they carry.'
          : 'The house client book — contact details, preferences and fittings. Financial and measurement detail stays with the roles responsible for it.'}
        actions={
          has('customers.manage') ? (
            <button type="button" className="btn btn--primary" onClick={() => setCreateOpen(true)}><Plus size={14} /> New client</button>
          ) : null
        }
      />

      <ModuleBanner
        image={EDITORIAL.fitting}
        eyebrow="The client book"
        title="Cloth remembers the client."
        copy={canSeeFinance
          ? 'Preferences, measurements, purchases, fittings and balances in one private record. Every visit makes the next garment better.'
          : 'Contact details, preferences and fittings in one private record. Sales and management keep the ledger and measurement detail.'}
        stat={data?.meta?.total || '—'}
        statLabel="clients on the book"
        action={<span className="tag">Fit · Preference · History</span>}
        position="center 30%"
      />

      <div className="stat-grid">
        <Stat label="Clients on the book" value={(data?.meta?.total || 0).toLocaleString('en-IN')} foot={debounced ? 'Matching this search' : 'Whole house'} icon={Users} />
        {finance ? (
          <>
            <Stat label="Value in view" value={money(pageValue)} foot="Lifetime purchases on this page" icon={BadgeIndianRupee} />
            <Stat label="Outstanding in view" value={money(pageOutstanding)} foot="Invoices and commissions" icon={CalendarHeart} tone="var(--gold)" />
            <Stat label="With bespoke history" value={withOrders} foot="Of the clients on this page" icon={ArrowUpRight} />
          </>
        ) : (
          <>
            <Stat label="On this page" value={items.length} foot="Visible client records" icon={Users} />
            <Stat label="With preferences" value={withPreferences} foot="Fit and style notes on file" icon={Sparkles} />
            <Stat label="New this month" value={newThisMonth} foot="Opened in the last 30 days" icon={ArrowUpRight} />
          </>
        )}
      </div>

      <div className="card card--flush">
        <div className="filters">
          <div className="toolbar">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Name, mobile, email or client code…" className="grow" />
            {canSeeFinance ? (
              <label className="check" style={{ whiteSpace: 'nowrap' }}>
                <input type="checkbox" checked={outstanding} onChange={(event) => { setOutstanding(event.target.checked); setPage(1); }} />
                With balance
              </label>
            ) : null}
          </div>
          <span className="tiny faint">{data?.meta ? `${data.meta.total} client${data.meta.total === 1 ? '' : 's'}` : 'Reading the book…'}</span>
        </div>
      </div>

      {isLoading ? (
        <div className="client-grid">
          {Array.from({ length: 6 }).map((_, index) => (
            <div className="client-card" key={index}><TableSkeleton rows={3} columns={2} /></div>
          ))}
        </div>
      ) : error ? (
        <div className="card"><ErrorState error={error} onRetry={refetch} /></div>
      ) : !items.length ? (
        <div className="card">
          <EmptyState
            title="No clients in this view"
            description="The book is quiet. Clear the search, or open a new client record."
            icon={Users}
            action={has('customers.manage') ? <button type="button" className="btn btn--ghost btn--sm" onClick={() => setCreateOpen(true)}>Open a client book</button> : null}
          />
        </div>
      ) : (
        <div className="client-grid">
          {items.map((customer) => (
            <article
              key={customer._id}
              className="client-card"
              tabIndex={0}
              role="button"
              onClick={() => navigate(`/customers/${customer._id}`)}
              onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); navigate(`/customers/${customer._id}`); } }}
            >
              <div className="client-card__head">
                <span className="avatar avatar--lg" style={{ background: 'rgba(216,190,145,0.12)', color: 'var(--gold-bright)' }}>{initials(customer.name)}</span>
                <div style={{ minWidth: 0 }}>
                  <strong>{customer.name}</strong>
                  <span>{customer.code} · {customer.mobile}</span>
                </div>
              </div>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap', minHeight: 20 }}>
                {(customer.preferences || []).slice(0, 3).map((preference) => <span className="tag" key={preference}>{preference}</span>)}
                {!customer.preferences?.length ? <span className="tiny faint">{customer.address?.city || 'No preferences recorded'}</span> : null}
              </div>
              <div className="client-card__stats">
                {finance ? (
                  <>
                    <div><strong>{customer.stats?.purchases || 0}</strong><span>Visits</span></div>
                    <div><strong>{money(customer.stats?.lifetimeValue || 0)}</strong><span>Value</span></div>
                    <div><strong style={{ color: customer.stats?.outstanding > 0 ? 'var(--gold)' : 'var(--sage)' }}>{money(customer.stats?.outstanding || 0)}</strong><span>Balance</span></div>
                  </>
                ) : (
                  <>
                    <div><strong>{customer.address?.city || '—'}</strong><span>City</span></div>
                    <div><strong>{customer.preferences?.length || 0}</strong><span>Preferences</span></div>
                    <div><strong>{date(customer.createdAt, 'MMM yyyy')}</strong><span>On the book</span></div>
                  </>
                )}
              </div>
              <div className="row between" style={{ fontSize: 9.5, color: 'var(--muted)' }}>
                <span>{finance
                  ? (customer.stats?.lastActivityAt ? `Last seen ${relative(customer.stats.lastActivityAt)}` : `Added ${date(customer.createdAt)}`)
                  : (customer.active ? 'Active client record' : 'Archived client record')}</span>
                <ArrowUpRight size={13} style={{ color: 'var(--gold)' }} />
              </div>
            </article>
          ))}
        </div>
      )}

      {data?.meta?.pages > 1 ? (
        <div className="card card--flush"><Pagination meta={data.meta} page={page} onPage={setPage} /></div>
      ) : null}

      {createOpen ? (
        <ClientModal
          open
          onClose={() => setCreateOpen(false)}
          onSaved={(customer, _isEdit, portal) => {
            setCreateOpen(false);
            queryClient.invalidateQueries({ queryKey: ['customers'] });
            queryClient.invalidateQueries({ queryKey: ['customer'] });
            queryClient.invalidateQueries({ queryKey: ['measurements'] });
            queryClient.invalidateQueries({ queryKey: ['dashboard'] });
            if (portal?.created && portal.password) {
              setPortalInvite({ customer, portal });
              success('Client book opened', `${customer.name} is now part of the house — portal access is ready.`);
              return;
            }
            success('Client book opened', `${customer.name} is now part of the house.`);
            navigate(`/customers/${customer._id}`);
          }}
        />
      ) : null}

      {portalInvite ? (
        <PortalInviteModal
          invite={portalInvite}
          onClose={() => {
            const customerId = portalInvite.customer._id;
            setPortalInvite(null);
            navigate(`/customers/${customerId}`);
          }}
        />
      ) : null}
    </div>
  );
}

function PortalInviteModal({ invite, onClose }) {
  const { customer, portal } = invite;
  const [copied, setCopied] = useState('');
  const [copyError, setCopyError] = useState('');

  const copy = async (field, value) => {
    setCopyError('');
    try {
      await navigator.clipboard.writeText(value);
      setCopied(field);
    } catch {
      setCopyError('Copy failed — select the value and copy it manually.');
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Client portal access ready"
      description={`${customer.name} · ${customer.code}`}
      footer={<button type="button" className="btn btn--primary" onClick={onClose}>Open client record</button>}
    >
      <div className="stack">
        <p className="small muted">
          A private client atelier login was created automatically for {customer.name}. Share these credentials with the client so they can follow their orders, payments and messages with their tailor.
        </p>

        <div className="portal-credential">
          <div className="portal-credential__row">
            <span>Login</span>
            <strong>{portal.login}</strong>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => copy('login', portal.login)}>
              {copied === 'login' ? <Check size={13} /> : <Copy size={13} />}
              {copied === 'login' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <div className="portal-credential__row">
            <span>Temporary password</span>
            <strong className="mono">{portal.password}</strong>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => copy('password', portal.password)}>
              {copied === 'password' ? <Check size={13} /> : <Copy size={13} />}
              {copied === 'password' ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>

        <div className="notice-banner">
          <KeyRound size={15} />
          <span>The password is shown once and stored only as a secure hash. The client signs in on the same login page and lands in their own order book.</span>
        </div>

        <p className="tiny faint">
          Demo delivery: simulated {portal.deliveryChannel} invite logged ({portal.deliveryStatus || 'simulated'}). In production this is sent automatically to the client’s {portal.deliveryChannel === 'email' ? 'email address' : 'mobile number'}.
        </p>
        {copyError ? <div className="field__error" role="alert">{copyError}</div> : null}
      </div>
    </Modal>
  );
}
