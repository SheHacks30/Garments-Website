import { useState } from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { AlertTriangle, Mail, MessageSquareText, Phone, Send, Smartphone } from 'lucide-react';
import { buildQuery, get, post } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { date, dateTime, relative, titleCase } from '../lib/format';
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
  useDebounced,
} from '../components/ui';

const TYPES = ['order_confirmation', 'payment_receipt', 'production_update', 'trial_reminder', 'ready_for_delivery', 'payment_reminder', 'custom'];
const CHANNELS = ['whatsapp', 'sms', 'email', 'in_app'];
const CHANNEL_ICONS = { whatsapp: MessageSquareText, sms: Smartphone, email: Mail, in_app: Phone };

export default function Notifications() {
  const { has } = useAuth();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [channel, setChannel] = useState('');
  const [status, setStatus] = useState('');
  const [composeOpen, setComposeOpen] = useState(false);
  const [selected, setSelected] = useState(null);
  const debounced = useDebounced(search, 260);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['notifications', page, debounced, type, channel, status],
    queryFn: async () => (await get(`/notifications${buildQuery({ page, limit: 15, q: debounced, type, channel, status })}`)).data,
    placeholderData: keepPreviousData,
  });

  const items = data?.items || [];
  const stats = data?.stats || {};
  const providerConfigured = Boolean(data?.providerConfigured);
  const channelIcon = (value) => CHANNEL_ICONS[value] || MessageSquareText;

  return (
    <div className="page">
      <PageHeader
        eyebrow="The House · Voice"
        title={<>Notes to the <em>client.</em></>}
        description="Order confirmations, receipts, fitting reminders and delivery notes. Delivery is simulated until a provider is configured."
        actions={has('notifications.manage') ? <button type="button" className="btn btn--primary" onClick={() => setComposeOpen(true)}><Send size={14} /> Compose message</button> : null}
      />

      {!providerConfigured ? (
        <div className="notice-banner">
          <AlertTriangle size={15} />
          <div>
            <strong>Simulated delivery.</strong> No WhatsApp, SMS or email provider is configured. Messages are logged with status <span className="mono">simulated</span> and are not sent outside the house.
          </div>
        </div>
      ) : null}

      <div className="stat-grid">
        <Stat label="Simulated" value={stats.simulated || 0} foot="Queued in the house log" icon={MessageSquareText} />
        <Stat label="Queued" value={stats.queued || 0} foot="Awaiting provider" icon={Send} />
        <Stat label="Sent" value={stats.sent || 0} foot="Provider accepted" icon={Mail} />
        <Stat label="Failed" value={stats.failed || 0} foot="Provider refused" icon={AlertTriangle} tone="var(--clay)" />
      </div>

      <div className="card card--flush">
        <div className="filters">
          <div className="toolbar">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Client, recipient, message or order reference…" className="grow" />
            <select className="select input--sm" value={type} onChange={(event) => { setType(event.target.value); setPage(1); }} aria-label="Message type" style={{ width: 180 }}>
              <option value="">All types</option>
              {TYPES.map((entry) => <option key={entry} value={entry}>{titleCase(entry)}</option>)}
            </select>
            <select className="select input--sm" value={channel} onChange={(event) => { setChannel(event.target.value); setPage(1); }} aria-label="Channel" style={{ width: 130 }}>
              <option value="">All channels</option>
              {CHANNELS.map((entry) => <option key={entry} value={entry}>{titleCase(entry)}</option>)}
            </select>
            <select className="select input--sm" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} aria-label="Delivery status" style={{ width: 140 }}>
              <option value="">All statuses</option>
              {['simulated', 'queued', 'sent', 'failed'].map((entry) => <option key={entry} value={entry}>{titleCase(entry)}</option>)}
            </select>
          </div>
          <span className="tiny faint">{data?.meta ? `${data.meta.total} message${data.meta.total === 1 ? '' : 's'}` : 'Reading the log…'}</span>
        </div>
      </div>

      <div className="card card--flush">
        {isLoading ? <LoadingBlock lines={8} /> : error ? <ErrorState error={error} onRetry={refetch} /> : !items.length ? (
          <EmptyState title="No messages in this view" description="Compose an order confirmation or adjust the filters." icon={MessageSquareText} />
        ) : (
          <>
            {items.map((notification) => {
              const Icon = channelIcon(notification.channel);
              return (
                <button type="button" className="notification-row" key={notification._id} style={{ width: '100%', border: 0, borderBottom: '1px solid var(--line)', background: 'transparent', textAlign: 'left' }} onClick={() => setSelected(notification)}>
                  <span className="notification-row__icon"><Icon size={15} /></span>
                  <div className="notification-row__main">
                    <p>{notification.message}</p>
                    <div className="notification-row__meta">
                      <span>{notification.customerName}</span>
                      <span>·</span>
                      <span>{titleCase(notification.channel)}</span>
                      <span>·</span>
                      <span>{titleCase(notification.type)}</span>
                      {notification.orderReference ? <><span>·</span><span>{notification.orderReference}</span></> : null}
                      <span>·</span>
                      <span>{relative(notification.createdAt)}</span>
                    </div>
                  </div>
                  <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                    <StatusBadge status={notification.status} />
                  </div>
                </button>
              );
            })}
            <Pagination meta={data?.meta} page={page} onPage={setPage} />
          </>
        )}
      </div>

      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Delivery record"
        description={selected ? `${selected.customerName} · ${titleCase(selected.channel)}` : ''}
        footer={<button type="button" className="btn btn--quiet" onClick={() => setSelected(null)}>Close</button>}
      >
        {selected ? (
          <div className="stack">
            <div className="meta-grid">
              <div><span>Status</span><strong><StatusBadge status={selected.status} /></strong></div>
              <div><span>Channel</span><strong>{titleCase(selected.channel)}</strong></div>
              <div><span>Type</span><strong>{titleCase(selected.type)}</strong></div>
              <div><span>Recipient</span><strong>{selected.recipient || '—'}</strong></div>
              <div><span>Reference</span><strong>{selected.orderReference || '—'}</strong></div>
              <div><span>Consent basis</span><strong>{titleCase(selected.consentBasis)}</strong></div>
              <div><span>Provider</span><strong>{selected.provider || '—'}</strong></div>
              <div><span>Created</span><strong>{dateTime(selected.createdAt)}</strong></div>
            </div>
            <div className="card card--pad card--quiet">
              <p className="small" style={{ lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{selected.message}</p>
            </div>
            {selected.providerResponse ? <div className="notice-banner">{selected.providerResponse}</div> : null}
            {selected.error ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{selected.error}</div> : null}
            <p className="tiny faint">Logged by {selected.createdByName || 'House'} on {date(selected.createdAt)}. Records are append-only.</p>
          </div>
        ) : null}
      </Drawer>

      {composeOpen ? (
        <ComposeModal
          onClose={() => setComposeOpen(false)}
          onSaved={() => {
            setComposeOpen(false);
            queryClient.invalidateQueries({ queryKey: ['notifications'] });
            success('Message logged', providerConfigured ? 'The provider has accepted the message.' : 'The message is simulated until a provider is configured.');
          }}
          onError={toastError}
        />
      ) : null}
    </div>
  );
}

function ComposeModal({ onClose, onSaved, onError }) {
  const [form, setForm] = useState({
    customerId: '',
    type: 'custom',
    channel: 'whatsapp',
    purpose: 'transactional',
    orderReference: '',
    message: '',
  });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const { data: customerData } = useQuery({
    queryKey: ['customers', 'notification-select'],
    queryFn: async () => (await get('/customers?limit=100&active=all')).data,
    staleTime: 60_000,
  });
  const customers = customerData?.items || [];

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    if (!form.customerId) { setFormError('Choose a client.'); return; }
    setBusy(true);
    try {
      await post('/notifications', {
        customerId: form.customerId,
        type: form.type,
        channel: form.channel,
        purpose: form.purpose,
        orderReference: form.orderReference,
        message: form.message.trim(),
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
    <Modal open onClose={onClose} size="modal--wide" title="Compose a client message" description="Marketing messages require recorded consent on the chosen channel." footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="compose-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Log message</button>
      </>
    }>
      <form id="compose-form" className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Client" required>
            <select className="select" value={form.customerId} onChange={(event) => set('customerId', event.target.value)} required>
              <option value="">Select client</option>
              {customers.map((customer) => <option key={customer._id} value={customer._id}>{customer.name} · {customer.mobile}{customer.email ? ` · ${customer.email}` : ''}</option>)}
            </select>
          </Field>
          <Field label="Channel">
            <select className="select" value={form.channel} onChange={(event) => set('channel', event.target.value)}>{CHANNELS.map((entry) => <option key={entry} value={entry}>{titleCase(entry)}</option>)}</select>
          </Field>
          <Field label="Message type">
            <select className="select" value={form.type} onChange={(event) => set('type', event.target.value)}>{TYPES.map((entry) => <option key={entry} value={entry}>{titleCase(entry)}</option>)}</select>
          </Field>
          <Field label="Purpose">
            <select className="select" value={form.purpose} onChange={(event) => set('purpose', event.target.value)}><option value="transactional">Transactional</option><option value="marketing">Marketing</option></select>
          </Field>
          <Field label="Order or invoice reference" className="span-2"><input className="input" value={form.orderReference} onChange={(event) => set('orderReference', event.target.value)} placeholder="Optional" /></Field>
        </div>
        <Field label="Message" required hint={`${form.message.length}/2000`}>
          <textarea className="textarea" rows={5} maxLength={2000} value={form.message} onChange={(event) => set('message', event.target.value)} placeholder="Dear client, your commission is ready for its first fitting…" required />
        </Field>
        <div className="notice-banner">Without provider credentials this is written to the delivery log as simulated. It will not leave the house.</div>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}
