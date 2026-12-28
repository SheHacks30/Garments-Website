import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarPlus,
  Factory,
  Layers,
  Pencil,
  Ruler,
  Scissors,
  Sparkles,
  Undo2,
  Wallet,
} from 'lucide-react';
import { get, patch, post } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { date, dateTime, GARMENT_FIELDS, money, PRODUCTION_STAGES, titleCase } from '../lib/format';
import { EDITORIAL } from '../lib/imagery';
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

export default function TailoringDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { has } = useAuth();
  const { success, error: toastError } = useToast();
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);
  const [useOpen, setUseOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['tailoring', id],
    queryFn: async () => (await get(`/tailoring/${id}`)).data,
    enabled: Boolean(id),
  });

  const order = data?.order;
  const jobCard = data?.jobCard;
  const payments = data?.payments || [];
  const movements = data?.fabricMovements || [];
  const appointments = data?.appointments || [];

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['tailoring', id] });
    queryClient.invalidateQueries({ queryKey: ['tailoring'] });
    queryClient.invalidateQueries({ queryKey: ['production'] });
    queryClient.invalidateQueries({ queryKey: ['fabrics'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['customer'] });
  };

  if (isLoading) {
    return <div className="page"><PageHeader eyebrow="The Atelier" title="Reading the commission…" /><div className="card"><LoadingBlock lines={10} /></div></div>;
  }
  if (error || !order) {
    return (
      <div className="page">
        <PageHeader eyebrow="The Atelier" title="Commission unavailable." actions={<button type="button" className="btn btn--ghost" onClick={() => navigate('/tailoring')}><ArrowLeft size={14} /> All commissions</button>} />
        <div className="card"><ErrorState error={error} onRetry={refetch} /></div>
      </div>
    );
  }

  const days = Math.ceil((new Date(order.deliveryDate) - new Date()) / 86400000);
  const active = !['delivered', 'cancelled'].includes(order.status);
  const stageIndex = PRODUCTION_STAGES.findIndex((stage) => stage.key === (jobCard?.currentStage || order.status));
  const progress = order.status === 'cancelled' ? 0 : order.status === 'delivered' ? 100 : Math.max(4, Math.round(((stageIndex + 1) / PRODUCTION_STAGES.length) * 100));
  const reservedRemaining = Math.max(0, Number(order.fabric?.reservedMeters || 0) - Number(order.fabric?.issuedMeters || 0));
  const issuedRemaining = Math.max(
    0,
    Number(order.fabric?.issuedMeters || 0) -
      Number(order.fabric?.consumedMeters || 0) -
      Number(order.fabric?.wastageMeters || 0) -
      Number(order.fabric?.returnedMeters || 0),
  );
  const measurement = order.measurementSnapshot;
  const canCollect = order.balance > 0 && (has('tailoring.manage') || has('finance.manage') || has('pos.sell'));

  return (
    <div className="page">
      <div className="row between" style={{ flexWrap: 'wrap' }}>
        <Link to="/tailoring" className="link tiny">← All commissions</Link>
        <div className="btn-row">
          {jobCard && has('production.view') ? <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate(`/production/${jobCard._id}`)}><Factory size={13} /> Job card</button> : null}
          {has('appointments.manage') ? <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate(`/appointments?customer=${order.customer}`)}><CalendarPlus size={13} /> Fitting</button> : null}
          {canCollect ? <button type="button" className="btn btn--primary btn--sm" onClick={() => setPaymentOpen(true)}><Wallet size={13} /> Collect balance</button> : null}
        </div>
      </div>

      <section className="client-hero">
        <span className="avatar avatar--xl" style={{ background: 'rgba(216,190,145,0.12)', color: 'var(--gold-bright)' }}><Scissors size={24} /></span>
        <div className="client-hero__main">
          <span className="eyebrow">{order.orderNumber} · Booked {date(order.bookingDate)}</span>
          <h1>{order.style?.name}</h1>
          <p>{order.customerSnapshot?.name} · {order.garmentType} × {order.quantity} · {order.tailorName || 'Atelier queue'}</p>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <StatusBadge status={order.status} />
            {order.priority !== 'standard' ? <StatusBadge status={order.priority} /> : null}
            {order.fabric?.name ? <span className="tag">{order.fabric.name} · {order.fabric.color}</span> : null}
            {measurement ? <span className="tag">Measured v{order.measurementVersion}</span> : null}
          </div>
        </div>
        <div className="client-hero__side">
          <div><strong>{money(order.total)}</strong><span>Commission</span></div>
          <div><strong>{money(order.balance)}</strong><span>Balance</span></div>
          <div><strong>{active ? (days < 0 ? `${Math.abs(days)}d late` : `in ${days}d`) : date(order.deliveryDate, 'dd MMM')}</strong><span>Delivery</span></div>
        </div>
      </section>

      <div className="stat-grid">
        <Stat label="Collected" value={money(order.paid)} foot={`${payments.length} receipt${payments.length === 1 ? '' : 's'}`} icon={Wallet} />
        <Stat label="Outstanding" value={money(order.balance)} foot={order.balance > 0 ? 'Settle before delivery' : 'Cleared for handover'} icon={Wallet} tone="var(--gold)" />
        <Stat label="Measurements" value={measurement ? `v${order.measurementVersion}` : '—'} foot={measurement?.fitPreference || 'No snapshot'} icon={Ruler} />
        <Stat label="Fabric" value={order.fabric?.name ? `${Number(order.fabric.issuedMeters || 0).toFixed(1)}m` : 'Not linked'} foot={order.fabric?.rollNumber || 'No roll reserved'} icon={Layers} />
      </div>

      <div className="detail-grid">
        <div className="detail-main">
          <div className="card card--pad">
            <div className="row between">
              <div className="section-title" style={{ marginBottom: 0 }}><h2>The commission</h2><span>{order.garmentType} · {order.quantity} piece{order.quantity === 1 ? '' : 's'}</span></div>
              {has('tailoring.manage') && active ? <button type="button" className="btn btn--quiet btn--sm" onClick={() => setScheduleOpen(true)}><Pencil size={12} /> Reschedule</button> : null}
            </div>
            <div className="divider" />
            <div className="meta-grid">
              <div><span>Client</span><strong><Link className="link" to={`/customers/${order.customer}`}>{order.customerSnapshot?.name}</Link></strong></div>
              <div><span>Contact</span><strong>{order.customerSnapshot?.mobile}</strong></div>
              <div><span>Booking</span><strong>{date(order.bookingDate)}</strong></div>
              <div><span>Delivery</span><strong>{date(order.deliveryDate)}</strong></div>
              <div><span>Tailor</span><strong>{order.tailorName || 'Atelier queue'}</strong></div>
              <div><span>Created by</span><strong>{order.createdByName || 'House'}</strong></div>
            </div>
            {order.style?.description ? <p className="small muted" style={{ marginTop: 14, lineHeight: 1.7 }}>{order.style.description}</p> : null}
            {order.instructions ? <div className="notice-banner" style={{ marginTop: 14 }}><Sparkles size={14} /> {order.instructions}</div> : null}
          </div>

          <div className="card card--pad">
            <div className="section-title"><h2>Atelier progress</h2><span>{titleCase(jobCard?.currentStage || order.status)}</span></div>
            <div className="meter-bar" style={{ marginBottom: 16 }}><i style={{ width: `${progress}%` }} /></div>
            {jobCard ? (
              <div className="stage-track">
                {PRODUCTION_STAGES.filter((stage) => stage.key !== 'booked' || jobCard.stages?.some((entry) => entry.key === 'booked')).map((stage) => {
                  const currentIndex = PRODUCTION_STAGES.findIndex((entry) => entry.key === jobCard.currentStage);
                  const thisIndex = PRODUCTION_STAGES.findIndex((entry) => entry.key === stage.key);
                  const done = thisIndex <= currentIndex && jobCard.currentStage !== 'cancelled';
                  const entry = [...(jobCard.stages || [])].reverse().find((item) => item.key === stage.key);
                  return (
                    <div className={`stage-step ${done ? 'is-done' : ''} ${stage.key === jobCard.currentStage ? 'is-current' : ''}`} key={stage.key}>
                      <div className="stage-step__rail"><span className="stage-step__dot" />{stage.key !== 'delivered' ? <span className="stage-step__line" /> : null}</div>
                      <div className="stage-step__body">
                        <strong>{stage.label}{entry?.rework ? ' · rework' : ''}</strong>
                        <span>{entry ? `${dateTime(entry.enteredAt)} · ${entry.enteredByName || 'House'}` : 'Not reached'}</span>
                        {entry?.notes ? <p className="tiny faint" style={{ marginTop: 3 }}>{entry.notes}</p> : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : <p className="small muted">No job card has been created for this commission.</p>}
            {jobCard?.qualityNotes ? <div className="notice-banner" style={{ marginTop: 12 }}><Sparkles size={14} /> <span><strong>Quality:</strong> {jobCard.qualityNotes}</span></div> : null}
          </div>

          {measurement ? (
            <div className="card card--pad">
              <div className="section-title"><h2>Measurements cut against</h2><span>Version {order.measurementVersion} · {measurement.unit}</span></div>
              <div className="form-grid form-grid--3">
                {GARMENT_FIELDS[measurement.garmentType]?.map(([key, label]) => (
                  <div className="measure-value" key={key}><span>{label}</span><strong>{measurement.values?.[key] !== undefined ? `${measurement.values[key]} ${measurement.unit === 'cm' ? 'cm' : '″'}` : '—'}</strong></div>
                ))}
              </div>
              <div className="divider" />
              <div className="row between" style={{ fontSize: 10.5 }}>
                <span className="muted">{measurement.fitPreference} · recorded by {measurement.recordedByName || 'House'}</span>
                <span className="faint">{date(measurement.recordedAt)}</span>
              </div>
            </div>
          ) : null}

          <div className="card card--pad">
            <div className="section-title"><h2>Cloth & materials</h2><span>{order.fabric?.name || 'No cloth linked'}</span></div>
            {order.fabric?.name ? (
              <>
                <div className="meta-grid">
                  <div><span>Fabric</span><strong>{order.fabric.name}</strong></div>
                  <div><span>Colour</span><strong>{order.fabric.color}</strong></div>
                  <div><span>Roll</span><strong>{order.fabric.rollNumber}</strong></div>
                  <div><span>Reserved</span><strong>{Number(order.fabric.reservedMeters || 0).toFixed(1)}m</strong></div>
                  <div><span>Issued</span><strong>{Number(order.fabric.issuedMeters || 0).toFixed(1)}m</strong></div>
                  <div><span>Consumed</span><strong>{Number(order.fabric.consumedMeters || 0).toFixed(1)}m</strong></div>
                  <div><span>Wastage</span><strong>{Number(order.fabric.wastageMeters || 0).toFixed(2)}m</strong></div>
                  <div><span>Returned</span><strong>{Number(order.fabric.returnedMeters || 0).toFixed(2)}m</strong></div>
                </div>
                <div className="meter-bar" style={{ marginTop: 12 }}><i style={{ width: `${Math.min(100, (Number(order.fabric.issuedMeters || 0) / Math.max(1, Number(order.fabric.reservedMeters || 1))) * 100)}%` }} /></div>
                <div className="btn-row" style={{ marginTop: 12 }}>
                  {has('fabrics.manage') && reservedRemaining > 0 ? <button type="button" className="btn btn--ghost btn--sm" onClick={() => setIssueOpen(true)}><Layers size={12} /> Issue {reservedRemaining.toFixed(1)}m</button> : null}
                  {has('fabrics.manage') ? <button type="button" className="btn btn--quiet btn--sm" onClick={() => setUseOpen(true)}>Record consumption</button> : null}
                  {has('fabrics.manage') && issuedRemaining > 0 ? <button type="button" className="btn btn--ghost btn--sm" onClick={() => setReturnOpen(true)}><Undo2 size={12} /> Return {issuedRemaining.toFixed(2)}m</button> : null}
                </div>
              </>
            ) : <p className="small muted">This commission was booked without a linked fabric roll.</p>}
          </div>

          <div className="card card--flush">
            <div className="card__head"><h3>Receipts</h3><span>{payments.length} payments</span></div>
            {payments.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Receipt</th><th>Date</th><th>Type</th><th>Method</th><th className="num">Amount</th></tr></thead>
                  <tbody>
                    {payments.map((payment) => (
                      <tr key={payment._id}>
                        <td className="strong">{payment.receiptNumber}</td>
                        <td className="small muted">{date(payment.date)}</td>
                        <td className="small muted">{titleCase(payment.type)}</td>
                        <td><StatusBadge status={payment.method} /></td>
                        <td className="num">{money(payment.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <EmptyState title="No receipts yet" description="Advance and balance collections will appear here." icon={Wallet} />}
          </div>

          <div className="card card--flush">
            <div className="card__head"><h3>Fabric movements</h3><span>{movements.length} records</span></div>
            {movements.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Type</th><th>Roll</th><th>Date</th><th>By</th><th className="num">Metres</th></tr></thead>
                  <tbody>
                    {movements.map((movement) => (
                      <tr key={movement._id}>
                        <td><StatusBadge status={movement.type} /></td>
                        <td className="small muted">{movement.rollNumber}</td>
                        <td className="small muted">{date(movement.createdAt)}</td>
                        <td className="small muted">{movement.createdByName}</td>
                        <td className="num">{movement.quantity}m</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <EmptyState title="No material movements" description="Reservations, issues and consumption are tracked here." icon={Layers} />}
          </div>
        </div>

        <div className="detail-side">
          <div className="card card--pad">
            <div className="section-title"><h2>Balance</h2><Wallet size={15} style={{ color: 'var(--gold)' }} /></div>
            <div className="stack-sm">
              <div className="totals-row"><span>Commission</span><strong>{money(order.total)}</strong></div>
              <div className="totals-row"><span>Collected</span><strong>{money(order.paid)}</strong></div>
              <div className="totals-row totals-row--grand"><span>Balance</span><strong>{money(order.balance)}</strong></div>
            </div>
            {order.balance > 0 ? <div className="notice-banner" style={{ marginTop: 12 }}>Delivery is blocked while {money(order.balance)} remains outstanding.</div> : <p className="tiny faint" style={{ marginTop: 10 }}>The commission is cleared for delivery.</p>}
            {canCollect ? <button type="button" className="btn btn--primary btn--block" style={{ marginTop: 12 }} onClick={() => setPaymentOpen(true)}>Collect payment</button> : null}
          </div>

          <div className="card card--pad">
            <div className="section-title"><h2>Schedule</h2><span>{titleCase(order.priority)}</span></div>
            <div className="stack-sm">
              <div className="totals-row"><span>Booked</span><strong>{date(order.bookingDate)}</strong></div>
              <div className="totals-row"><span>Promised</span><strong>{date(order.deliveryDate)}</strong></div>
              {jobCard?.trialDate ? <div className="totals-row"><span>Trial</span><strong>{dateTime(jobCard.trialDate)}</strong></div> : null}
              {order.deliveredAt ? <div className="totals-row"><span>Delivered</span><strong>{date(order.deliveredAt)}</strong></div> : null}
            </div>
            <div className="btn-row" style={{ marginTop: 12 }}>
              {has('tailoring.manage') && active ? <button type="button" className="btn btn--ghost btn--sm" onClick={() => setScheduleOpen(true)}>Reschedule</button> : null}
              {jobCard && has('production.view') ? <button type="button" className="btn btn--quiet btn--sm" onClick={() => navigate(`/production/${jobCard._id}`)}>Open job <ArrowUpRight size={12} /></button> : null}
            </div>
          </div>

          <div className="card card--pad">
            <div className="section-title"><h2>Fittings</h2><span>{appointments.length} on record</span></div>
            {appointments.length ? appointments.map((appointment) => (
              <div className="ledger-row" key={appointment._id}>
                <div className="ledger-row__main">
                  <strong>{titleCase(appointment.type)}</strong>
                  <span>{dateTime(appointment.scheduledAt)}{appointment.tailorName ? ` · ${appointment.tailorName}` : ''}</span>
                </div>
                <StatusBadge status={appointment.status} />
              </div>
            )) : <p className="small muted">No fitting has been booked against this commission.</p>}
            {has('appointments.manage') ? <button type="button" className="btn btn--ghost btn--block btn--sm" style={{ marginTop: 10 }} onClick={() => navigate(`/appointments?customer=${order.customer}`)}><CalendarPlus size={12} /> Book fitting</button> : null}
          </div>

          <div className="card card--pad">
            <div className="section-title"><h2>House note</h2></div>
            <p className="small muted" style={{ lineHeight: 1.7 }}>Alterations and rework are recorded through the production job card. Stage timestamps and notes are permanent.</p>
            <div className="side-photo">
              <img src={EDITORIAL.mannequin} alt="A commissioned jacket on the atelier mannequin" loading="lazy" />
              <span>Cut in the house · Bombay</span>
            </div>
          </div>
        </div>
      </div>

      {paymentOpen ? (
        <PaymentModal
          order={order}
          onClose={() => setPaymentOpen(false)}
          onDone={() => { setPaymentOpen(false); invalidate(); success('Payment collected', 'A receipt has been added to the commission.'); }}
          onError={toastError}
        />
      ) : null}
      {scheduleOpen ? (
        <ScheduleModal
          order={order}
          onClose={() => setScheduleOpen(false)}
          onDone={() => { setScheduleOpen(false); invalidate(); success('Commission rescheduled', 'The job card due date follows the order.'); }}
          onError={toastError}
        />
      ) : null}
      {issueOpen ? (
        <FabricIssueModal
          order={order}
          remaining={reservedRemaining}
          onClose={() => setIssueOpen(false)}
          onDone={() => { setIssueOpen(false); invalidate(); success('Fabric issued', 'The roll and the commission are reconciled.'); }}
          onError={toastError}
        />
      ) : null}
      {useOpen ? (
        <FabricUseModal
          order={order}
          onClose={() => setUseOpen(false)}
          onDone={() => { setUseOpen(false); invalidate(); success('Fabric use recorded', 'Consumption or wastage has been written to the roll history.'); }}
          onError={toastError}
        />
      ) : null}
      {returnOpen ? (
        <FabricReturnModal
          order={order}
          remaining={issuedRemaining}
          onClose={() => setReturnOpen(false)}
          onDone={() => { setReturnOpen(false); invalidate(); success('Fabric returned', 'Unused cloth is back on the roll and the movement ledger is balanced.'); }}
          onError={toastError}
        />
      ) : null}
    </div>
  );
}

function PaymentModal({ order, onClose, onDone, onError }) {
  const [amount, setAmount] = useState((order.balance / 100).toFixed(2));
  const [method, setMethod] = useState('cash');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    const paise = Math.round(Number(amount) * 100);
    if (!paise || paise > order.balance) { setFormError('Enter an amount within the outstanding balance.'); return; }
    setBusy(true);
    try {
      await post(`/tailoring/${order._id}/payments`, { amount: paise, method, reference, notes });
      onDone();
    } catch (error) {
      setFormError(error.message);
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Collect commission payment" description={`${order.orderNumber} · ${money(order.balance)} outstanding`} footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="tailor-payment" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Post receipt</button>
      </>
    }>
      <form id="tailor-payment" className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Amount ₹" required><input className="input" type="number" min="0.01" step="0.01" max={(order.balance / 100).toFixed(2)} value={amount} onChange={(event) => setAmount(event.target.value)} required /></Field>
          <Field label="Method"><select className="select" value={method} onChange={(event) => setMethod(event.target.value)}>{['cash', 'upi', 'card', 'bank_transfer'].map((mode) => <option key={mode} value={mode}>{titleCase(mode)}</option>)}</select></Field>
          <Field label="Reference"><input className="input" value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Optional" /></Field>
          <Field label="Note"><input className="input" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional" /></Field>
        </div>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}

function ScheduleModal({ order, onClose, onDone, onError }) {
  const [deliveryDate, setDeliveryDate] = useState(String(order.deliveryDate).slice(0, 10));
  const [priority, setPriority] = useState(order.priority || 'standard');
  const [instructions, setInstructions] = useState(order.instructions || '');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await patch(`/tailoring/${order._id}/schedule`, {
        deliveryDate: new Date(`${deliveryDate}T12:00:00`).toISOString(),
        priority,
        instructions,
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
    <Modal open onClose={onClose} title="Reschedule commission" description={`${order.orderNumber} · currently promised ${date(order.deliveryDate)}`} footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="schedule-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Save schedule</button>
      </>
    }>
      <form id="schedule-form" className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Promised delivery" required><input className="input" type="date" value={deliveryDate} onChange={(event) => setDeliveryDate(event.target.value)} required /></Field>
          <Field label="Priority"><select className="select" value={priority} onChange={(event) => setPriority(event.target.value)}><option value="standard">Standard</option><option value="priority">Priority</option><option value="urgent">Urgent</option></select></Field>
        </div>
        <Field label="Instructions"><textarea className="textarea" rows={3} value={instructions} onChange={(event) => setInstructions(event.target.value)} /></Field>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}

function FabricIssueModal({ order, remaining, onClose, onDone, onError }) {
  const [quantity, setQuantity] = useState(remaining.toFixed(2));
  const [notes, setNotes] = useState('Issued to the atelier');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await post(`/tailoring/${order._id}/fabric/issue`, { quantity: Number(quantity), notes });
      onDone();
    } catch (error) {
      setFormError(error.message);
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Issue fabric to the atelier" description={`${order.fabric?.name} · ${remaining.toFixed(2)}m reserved but not issued`} footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="issue-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Issue fabric</button>
      </>
    }>
      <form id="issue-form" className="stack" onSubmit={submit}>
        <Field label="Metres to issue" required hint={`Available to issue: up to ${remaining.toFixed(2)}m`}><input className="input" type="number" min="0.1" step="0.01" max={remaining} value={quantity} onChange={(event) => setQuantity(event.target.value)} required /></Field>
        <Field label="Note"><input className="input" value={notes} onChange={(event) => setNotes(event.target.value)} /></Field>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}

function FabricReturnModal({ order, remaining, onClose, onDone, onError }) {
  const [quantity, setQuantity] = useState(remaining.toFixed(2));
  const [notes, setNotes] = useState('Unused cloth returned to stock');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await post(`/tailoring/${order._id}/fabric/return`, { quantity: Number(quantity), notes });
      onDone();
    } catch (error) {
      setFormError(error.message);
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Return unused fabric" description={`${order.fabric?.name} · ${remaining.toFixed(2)}m issued but not reconciled`} footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="return-fabric-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Return to stock</button>
      </>
    }>
      <form id="return-fabric-form" className="stack" onSubmit={submit}>
        <Field label="Metres to return" required hint={`Issued and not yet consumed or returned: up to ${remaining.toFixed(2)}m`}><input className="input" type="number" min="0.001" step="0.001" max={remaining} value={quantity} onChange={(event) => setQuantity(event.target.value)} required /></Field>
        <Field label="Note"><input className="input" value={notes} onChange={(event) => setNotes(event.target.value)} /></Field>
        <div className="notice-banner">The roll's available stock increases and the movement is recorded as a return. Consumption and wastage already posted cannot be returned.</div>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}

function FabricUseModal({ order, onClose, onDone, onError }) {
  const [type, setType] = useState('consumption');
  const [quantity, setQuantity] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await post(`/tailoring/${order._id}/fabric/use`, { type, quantity: Number(quantity), notes });
      onDone();
    } catch (error) {
      setFormError(error.message);
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Record fabric use" description={`${order.fabric?.name} · ${order.fabric?.rollNumber}`} footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="use-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Record use</button>
      </>
    }>
      <form id="use-form" className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Movement"><select className="select" value={type} onChange={(event) => setType(event.target.value)}><option value="consumption">Consumption</option><option value="wastage">Wastage</option></select></Field>
          <Field label="Metres" required><input className="input" type="number" min="0.001" step="0.001" value={quantity} onChange={(event) => setQuantity(event.target.value)} required /></Field>
        </div>
        <Field label="Note"><input className="input" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Cutting yield, defect, offcuts…" /></Field>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}
