import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { CalendarCheck, CalendarClock, CalendarPlus, Check, Clock, X } from 'lucide-react';
import { buildQuery, get, patch, post } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { date, dateTime, dayLabel, timeOnly, titleCase } from '../lib/format';
import {
  EmptyState,
  ErrorState,
  Field,
  LoadingBlock,
  Modal,
  PageHeader,
  SearchInput,
  Spinner,
  Stat,
  StatusBadge,
} from '../components/ui';

const TYPES = ['trial', 'fitting', 'alteration', 'delivery'];
const STATUSES = ['scheduled', 'completed', 'cancelled', 'no_show'];
const DURATIONS = [30, 45, 60, 90];

function localInput(value) {
  const parsed = value ? new Date(value) : new Date(Date.now() + 86400000);
  const offset = parsed.getTimezoneOffset();
  return new Date(parsed.getTime() - offset * 60000).toISOString().slice(0, 16);
}

export default function Appointments() {
  const { has } = useAuth();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const customerFilter = params.get('customer') || '';
  const [status, setStatus] = useState('all');
  const [tailorId, setTailorId] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [createOpen, setCreateOpen] = useState(Boolean(params.get('customer')));

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['appointments', status, tailorId],
    queryFn: async () => (await get(`/appointments${buildQuery({ limit: 100, status, tailor: tailorId })}`)).data,
  });

  const { data: tailorData } = useQuery({
    queryKey: ['tailors'],
    queryFn: async () => (await get('/tailors')).data,
    staleTime: 120_000,
  });

  const { data: customerData } = useQuery({
    queryKey: ['customers', 'appointment-select'],
    queryFn: async () => (await get('/customers?limit=100&active=all')).data,
    staleTime: 60_000,
  });

  const { data: orderData } = useQuery({
    queryKey: ['tailoring', 'appointment-select'],
    queryFn: async () => (await get('/tailoring?limit=100')).data,
    enabled: has('tailoring.view'),
    staleTime: 60_000,
  });

  const tailors = tailorData?.items || [];
  const customers = customerData?.items || [];
  const orders = orderData?.items || [];
  const allItems = data?.items || [];
  // A tailor may only book clients on their own bench. Other roles with
  // customers.manage can book any client. Filtering here avoids a 403 after
  // the form has been filled in; the API remains the source of truth.
  const assignedCustomerIds = new Set(
    orders.map((order) => String(order.customer?._id || order.customer || '')).filter(Boolean),
  );
  const bookableCustomers = has('customers.manage')
    ? customers
    : customers.filter((customer) => assignedCustomerIds.has(String(customer._id)));

  const items = useMemo(() => {
    const query = search.trim().toLowerCase();
    return allItems.filter((item) => {
      if (customerFilter && item.customer !== customerFilter) return false;
      if (!query) return true;
      return [item.customerName, item.orderNumber, item.tailorName, item.appointmentNumber, item.notes]
        .filter(Boolean).some((value) => String(value).toLowerCase().includes(query));
    });
  }, [allItems, search, customerFilter]);

  const now = new Date();
  const stats = {
    scheduled: allItems.filter((item) => item.status === 'scheduled').length,
    completed: allItems.filter((item) => item.status === 'completed').length,
    cancelled: allItems.filter((item) => ['cancelled', 'no_show'].includes(item.status)).length,
    today: allItems.filter((item) => new Date(item.scheduledAt).toDateString() === now.toDateString()).length,
  };

  const groups = useMemo(() => {
    const map = new Map();
    items.forEach((item) => {
      const key = date(item.scheduledAt, 'yyyy-MM-dd');
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(item);
    });
    const todayKey = date(now, 'yyyy-MM-dd');
    const keys = [...map.keys()].sort((a, b) => {
      const aFuture = a >= todayKey;
      const bFuture = b >= todayKey;
      if (aFuture && bFuture) return a.localeCompare(b);
      if (!aFuture && !bFuture) return b.localeCompare(a);
      return aFuture ? -1 : 1;
    });
    return keys.map((key) => ({ key, label: dayLabel(`${key}T12:00:00`), items: map.get(key) }));
  }, [items]);

  const clearCustomer = () => {
    const next = new URLSearchParams(params);
    next.delete('customer');
    setParams(next, { replace: true });
  };

  const openCreate = () => {
    setEditing({ customerId: customerFilter });
    setCreateOpen(false);
  };

  const complete = async (appointment) => {
    setEditing({ ...appointment, status: 'completed' });
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="The Atelier · Diary"
        title={<>Fittings & <em>trials.</em></>}
        description="The house diary for trials, fittings, alterations and final deliveries. Every change is written to the audit trail."
        actions={has('appointments.manage') ? <button type="button" className="btn btn--primary" onClick={openCreate}><CalendarPlus size={14} /> New appointment</button> : null}
      />

      <div className="stat-grid">
        <Stat label="Scheduled" value={stats.scheduled} foot="Awaiting the client" icon={CalendarClock} />
        <Stat label="Completed" value={stats.completed} foot="This filtered diary" icon={CalendarCheck} />
        <Stat label="Today" value={stats.today} foot={date(now, 'EEEE, dd MMM')} icon={Clock} />
        <Stat label="Cancelled / no show" value={stats.cancelled} foot="Recorded attendance" icon={X} />
      </div>

      <div className="card card--flush">
        <div className="filters">
          <div className="toolbar">
            <SearchInput value={search} onChange={setSearch} placeholder="Client, order, tailor or appointment number…" className="grow" />
            <select className="select input--sm" value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Appointment status" style={{ width: 150 }}>
              <option value="all">All statuses</option>
              {STATUSES.map((entry) => <option key={entry} value={entry}>{titleCase(entry)}</option>)}
            </select>
            <select className="select input--sm" value={tailorId} onChange={(event) => setTailorId(event.target.value)} aria-label="Tailor" style={{ width: 170 }}>
              <option value="">All tailors</option>
              {tailors.map((tailor) => <option key={tailor._id} value={tailor._id}>{tailor.name}</option>)}
            </select>
          </div>
          {customerFilter ? (
            <div className="row" style={{ gap: 8 }}>
              <span className="tag">Client filter active</span>
              <button type="button" className="btn btn--quiet btn--sm" onClick={clearCustomer}>Clear</button>
            </div>
          ) : <span className="tiny faint">{items.length} appointment{items.length === 1 ? '' : 's'} in the diary</span>}
        </div>
      </div>

      {isLoading ? <div className="card"><LoadingBlock lines={8} /></div> : error ? (
        <div className="card"><ErrorState error={error} onRetry={refetch} /></div>
      ) : !groups.length ? (
        <div className="card"><EmptyState title="The diary is clear" description="No appointments match this view. Book the next fitting when the client is ready." icon={CalendarClock} /></div>
      ) : (
        <div className="agenda">
          {groups.map((group) => (
            <section className="agenda__day" key={group.key}>
              <div className="agenda__day-head"><strong>{group.label}</strong><span>{group.items.length} appointment{group.items.length === 1 ? '' : 's'}</span></div>
              {group.items.map((appointment) => (
                <article className="appointment" key={appointment._id}>
                  <div className="appointment__time"><strong>{timeOnly(appointment.scheduledAt)}</strong><span>{appointment.durationMinutes} min</span></div>
                  <span className="appointment__type" style={{ background: appointment.type === 'delivery' ? 'var(--sage)' : appointment.type === 'trial' ? 'var(--sky)' : 'var(--gold)' }} />
                  <div className="appointment__main">
                    <strong>{appointment.customerName} · {titleCase(appointment.type)}</strong>
                    <span>{appointment.appointmentNumber}{appointment.orderNumber ? ` · ${appointment.orderNumber}` : ''}{appointment.tailorName ? ` · ${appointment.tailorName}` : ''}</span>
                    {appointment.notes ? <span className="tiny faint">{appointment.notes}</span> : null}
                    {appointment.fittingNotes ? <span className="tiny faint">Fitting: {appointment.fittingNotes}</span> : null}
                  </div>
                  <div className="row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    <StatusBadge status={appointment.status} />
                    {has('appointments.manage') && appointment.status === 'scheduled' ? (
                      <>
                        <button type="button" className="btn btn--quiet btn--sm" onClick={() => complete(appointment)}><Check size={12} /> Complete</button>
                        <button type="button" className="btn btn--quiet btn--sm" onClick={() => setEditing(appointment)}>Manage</button>
                      </>
                    ) : has('appointments.manage') ? (
                      <button type="button" className="btn btn--quiet btn--sm" onClick={() => setEditing(appointment)}>Open</button>
                    ) : null}
                  </div>
                </article>
              ))}
            </section>
          ))}
        </div>
      )}

      {editing || createOpen ? (
        <AppointmentModal
          appointment={editing && editing._id ? editing : null}
          defaultCustomer={editing?._id ? '' : (editing?.customerId || customerFilter)}
          customers={bookableCustomers}
          orders={orders}
          tailors={tailors}
          onClose={() => { setEditing(null); setCreateOpen(false); }}
          onSaved={(isNew) => {
            setEditing(null);
            setCreateOpen(false);
            queryClient.invalidateQueries({ queryKey: ['appointments'] });
            queryClient.invalidateQueries({ queryKey: ['customer'] });
            queryClient.invalidateQueries({ queryKey: ['dashboard'] });
            success(isNew ? 'Appointment booked' : 'Diary updated', 'The fitting is written into the house record.');
          }}
          onError={toastError}
        />
      ) : null}
    </div>
  );
}

function AppointmentModal({ appointment, defaultCustomer, customers, orders, tailors, onClose, onSaved, onError }) {
  const isEdit = Boolean(appointment?._id);
  const [form, setForm] = useState(() => ({
    customerId: appointment?.customer || defaultCustomer || '',
    tailoringOrderId: appointment?.tailoringOrder || '',
    type: appointment?.type || 'trial',
    scheduledAt: localInput(appointment?.scheduledAt),
    durationMinutes: appointment?.durationMinutes || 45,
    tailorId: appointment?.tailor || '',
    status: appointment?.status || 'scheduled',
    notes: appointment?.notes || '',
    fittingNotes: appointment?.fittingNotes || '',
  }));
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const customerOrders = orders.filter((order) => !form.customerId || order.customer === form.customerId || order.customer?._id === form.customerId);
  const eligibleTailors = tailors.filter((tailor) => tailor.active !== false);

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    if (!form.customerId) {
      setFormError('Choose the client for this appointment.');
      return;
    }
    const iso = new Date(form.scheduledAt).toISOString();
    setBusy(true);
    try {
      if (isEdit) {
        await patch(`/appointments/${appointment._id}`, {
          status: form.status,
          scheduledAt: iso,
          durationMinutes: Number(form.durationMinutes),
          tailorId: form.tailorId || null,
          notes: form.notes,
          fittingNotes: form.fittingNotes,
        });
      } else {
        await post('/appointments', {
          customerId: form.customerId,
          tailoringOrderId: form.tailoringOrderId || null,
          type: form.type,
          scheduledAt: iso,
          durationMinutes: Number(form.durationMinutes),
          tailorId: form.tailorId || null,
          notes: form.notes,
        });
      }
      onSaved(!isEdit);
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
      title={isEdit ? 'Manage appointment' : 'Book an appointment'}
      description={isEdit ? `${appointment.appointmentNumber} · ${appointment.customerName}` : 'Trial, fitting, alteration or delivery. The tailor is checked for clashes.'}
      footer={
        <>
          <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="appointment-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} {isEdit ? 'Save diary' : 'Book appointment'}</button>
        </>
      }
    >
      <form id="appointment-form" className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Client" required>
            <select className="select" value={form.customerId} onChange={(event) => { set('customerId', event.target.value); set('tailoringOrderId', ''); }} disabled={isEdit} required>
              <option value="">Select client</option>
              {customers.map((customer) => <option key={customer._id} value={customer._id}>{customer.name} · {customer.mobile}</option>)}
            </select>
          </Field>
          <Field label="Type">
            <select className="select" value={form.type} onChange={(event) => set('type', event.target.value)} disabled={isEdit}>
              {TYPES.map((type) => <option key={type} value={type}>{titleCase(type)}</option>)}
            </select>
          </Field>
          {isEdit ? (
            <Field label="Status">
              <select className="select" value={form.status} onChange={(event) => set('status', event.target.value)}>
                {STATUSES.map((entry) => <option key={entry} value={entry}>{titleCase(entry)}</option>)}
              </select>
            </Field>
          ) : (
            <Field label="Bespoke order" hint="Optional. Links the fitting to a job card.">
              <select className="select" value={form.tailoringOrderId} onChange={(event) => set('tailoringOrderId', event.target.value)}>
                <option value="">No commission</option>
                {customerOrders.map((order) => <option key={order._id} value={order._id}>{order.orderNumber} · {order.garmentType} · {date(order.deliveryDate, 'dd MMM')}</option>)}
              </select>
            </Field>
          )}
          <Field label="Date & time" required>
            <input className="input" type="datetime-local" value={form.scheduledAt} onChange={(event) => set('scheduledAt', event.target.value)} required />
          </Field>
          <Field label="Duration">
            <select className="select" value={form.durationMinutes} onChange={(event) => set('durationMinutes', event.target.value)}>
              {DURATIONS.map((duration) => <option key={duration} value={duration}>{duration} minutes</option>)}
            </select>
          </Field>
          <Field label="Tailor">
            <select className="select" value={form.tailorId} onChange={(event) => set('tailorId', event.target.value)}>
              <option value="">House floor</option>
              {eligibleTailors.map((tailor) => <option key={tailor._id} value={tailor._id}>{tailor.name} · {(tailor.skills || []).join(', ')}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Notes for the diary">
          <textarea className="textarea" rows={2} value={form.notes} onChange={(event) => set('notes', event.target.value)} placeholder="What the client is coming in for, cloth to bring, fitting focus…" />
        </Field>
        {isEdit ? (
          <Field label="Fitting notes" hint="Written to the appointment and consultation record.">
            <textarea className="textarea" rows={3} value={form.fittingNotes} onChange={(event) => set('fittingNotes', event.target.value)} />
          </Field>
        ) : null}
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}
