import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarClock, Check, Factory, Layers, MessageSquareText, Scissors, UserRound, Wallet } from 'lucide-react';
import { get, post } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { date, dateTime, money, PRODUCTION_STAGES, titleCase } from '../lib/format';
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

const stageIndex = (key) => PRODUCTION_STAGES.findIndex((stage) => stage.key === key);
const LABELS = Object.fromEntries(PRODUCTION_STAGES.map((stage) => [stage.key, stage.label]));
LABELS.cancelled = 'Cancelled';

export default function ProductionDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { has, user } = useAuth();
  const { success, error: toastError } = useToast();
  const [stageOpen, setStageOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['production', 'job', id],
    queryFn: async () => (await get(`/production/jobs/${id}`)).data,
    enabled: Boolean(id),
  });

  const { data: tailorData } = useQuery({
    queryKey: ['tailors'],
    queryFn: async () => (await get('/tailors')).data,
    staleTime: 120_000,
  });

  const job = data?.jobCard;
  const order = data?.order;
  const payments = data?.payments || [];
  const movements = data?.fabricMovements || [];
  const appointments = data?.appointments || [];
  const tailors = tailorData?.items || [];

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['production'] });
    queryClient.invalidateQueries({ queryKey: ['tailoring'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['tailors'] });
  };

  if (isLoading) {
    return <div className="page"><PageHeader eyebrow="The Atelier" title="Reading the job card…" /><div className="card"><LoadingBlock lines={9} /></div></div>;
  }
  if (error || !job || !order) {
    return (
      <div className="page">
        <PageHeader eyebrow="The Atelier" title="Job card unavailable." actions={<button type="button" className="btn btn--ghost" onClick={() => navigate('/production')}><ArrowLeft size={14} /> Production floor</button>} />
        <div className="card"><ErrorState error={error} onRetry={refetch} /></div>
      </div>
    );
  }

  const currentIndex = stageIndex(job.currentStage);
  const dueDays = Math.ceil((new Date(job.dueDate) - new Date()) / 86400000);
  const active = job.status === 'active';
  const forwardStages = PRODUCTION_STAGES.slice(currentIndex + 1).map((stage) => stage.key);
  const canUpdate = has('production.update') && active;

  return (
    <div className="page">
      <div className="row between" style={{ flexWrap: 'wrap' }}>
        <Link to="/production" className="link tiny">← Production floor</Link>
        <div className="btn-row">
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate(`/tailoring/${order._id}`)}><Scissors size={13} /> Commission</button>
          {user?.role === 'tailor' ? <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate(`/messages?order=${order._id}`)}><MessageSquareText size={13} /> Message client</button> : null}
          {has('tailors.manage') && active ? <button type="button" className="btn btn--ghost btn--sm" onClick={() => setAssignOpen(true)}><UserRound size={13} /> Assign tailor</button> : null}
          {canUpdate ? <button type="button" className="btn btn--primary btn--sm" onClick={() => setStageOpen(true)}><Factory size={13} /> Move stage</button> : null}
        </div>
      </div>

      <section className="client-hero">
        <span className="avatar avatar--xl" style={{ background: 'rgba(216,190,145,0.12)', color: 'var(--gold-bright)' }}><Factory size={24} /></span>
        <div className="client-hero__main">
          <span className="eyebrow">{job.jobNumber} · {job.orderNumber}</span>
          <h1>{LABELS[job.currentStage] || titleCase(job.currentStage)}</h1>
          <p>{job.customerName} · {job.garmentType} · {order.style?.name}</p>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <StatusBadge status={job.status} />
            {job.priority !== 'standard' ? <StatusBadge status={job.priority} /> : null}
            {order.fabric?.name ? <span className="tag">{order.fabric.name} · {order.fabric.color}</span> : null}
            {job.trialDate ? <span className="tag">Trial {date(job.trialDate)}</span> : null}
          </div>
        </div>
        <div className="client-hero__side">
          <div><strong style={{ color: dueDays < 0 && active ? 'var(--clay)' : undefined }}>{active ? (dueDays < 0 ? `${Math.abs(dueDays)}d late` : `${dueDays}d`) : date(job.dueDate, 'dd MMM')}</strong><span>To due date</span></div>
          <div><strong>{money(order.balance)}</strong><span>Balance</span></div>
          <div><strong>{job.tailorName || 'Unassigned'}</strong><span>On the bench</span></div>
        </div>
      </section>

      <div className="stat-grid">
        <Stat label="Current stage" value={LABELS[job.currentStage] || titleCase(job.currentStage)} foot={`Stage ${Math.max(1, currentIndex + 1)} of ${PRODUCTION_STAGES.length}`} icon={Factory} />
        <Stat label="Due" value={date(job.dueDate)} foot={active ? (dueDays < 0 ? `${Math.abs(dueDays)} days overdue` : `${dueDays} days remaining`) : 'Closed job card'} icon={CalendarClock} tone={dueDays < 0 && active ? 'var(--clay)' : undefined} />
        <Stat label="Collected" value={money(order.paid)} foot={`of ${money(order.total)}`} icon={Wallet} />
        <Stat label="Fabric issued" value={order.fabric?.name ? `${Number(order.fabric.issuedMeters || 0).toFixed(1)}m` : 'Not linked'} foot={order.fabric?.rollNumber || 'No roll'} icon={Layers} />
      </div>

      <div className="detail-grid">
        <div className="detail-main">
          <div className="card card--pad">
            <div className="section-title"><h2>Stage history</h2><span>{(job.stages || []).length} entries</span></div>
            <div className="stage-track">
              {(job.stages || []).map((entry, index) => (
                <div className={`stage-step is-done ${entry.key === job.currentStage ? 'is-current' : ''}`} key={`${entry.key}-${index}`}>
                  <div className="stage-step__rail"><span className="stage-step__dot" />{index < job.stages.length - 1 ? <span className="stage-step__line" /> : null}</div>
                  <div className="stage-step__body">
                    <strong>{entry.label || LABELS[entry.key] || titleCase(entry.key)}{entry.rework ? ' · rework' : ''}</strong>
                    <span>{dateTime(entry.enteredAt)} · {entry.enteredByName || 'House'}</span>
                    {entry.notes ? <p className="tiny faint" style={{ marginTop: 3 }}>{entry.notes}</p> : null}
                  </div>
                </div>
              ))}
            </div>
            {job.fittingNotes ? <div className="notice-banner" style={{ marginTop: 12 }}><Check size={14} /> <span><strong>Fitting:</strong> {job.fittingNotes}</span></div> : null}
            {job.qualityNotes ? <div className="notice-banner" style={{ marginTop: 8 }}><Check size={14} /> <span><strong>Quality:</strong> {job.qualityNotes}</span></div> : null}
          </div>

          <div className="card card--pad">
            <div className="section-title"><h2>Commission</h2><span>{order.orderNumber}</span></div>
            <div className="meta-grid">
              <div><span>Client</span><strong><Link className="link" to={`/customers/${order.customer}`}>{job.customerName}</Link></strong></div>
              <div><span>Garment</span><strong>{job.garmentType}</strong></div>
              <div><span>Style</span><strong>{order.style?.name}</strong></div>
              <div><span>Delivery</span><strong>{date(order.deliveryDate)}</strong></div>
              <div><span>Total</span><strong>{money(order.total)}</strong></div>
              <div><span>Balance</span><strong style={{ color: order.balance > 0 ? 'var(--gold)' : 'var(--sage)' }}>{money(order.balance)}</strong></div>
            </div>
            {order.instructions ? <p className="small muted" style={{ marginTop: 12 }}>{order.instructions}</p> : null}
          </div>

          <div className="card card--flush">
            <div className="card__head"><h3>Receipts</h3><span>{payments.length}</span></div>
            {payments.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Receipt</th><th>Date</th><th>Type</th><th>Method</th><th className="num">Amount</th></tr></thead>
                  <tbody>
                    {payments.map((payment) => (
                      <tr key={payment._id}><td className="strong">{payment.receiptNumber}</td><td className="small muted">{date(payment.date)}</td><td className="small muted">{titleCase(payment.type)}</td><td><StatusBadge status={payment.method} /></td><td className="num">{money(payment.amount)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <EmptyState title="No receipts" description="No payment has been collected against this commission." icon={Wallet} />}
          </div>

          <div className="card card--flush">
            <div className="card__head"><h3>Fabric movements</h3><span>{movements.length}</span></div>
            {movements.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Type</th><th>Roll</th><th>Date</th><th>By</th><th className="num">Metres</th></tr></thead>
                  <tbody>
                    {movements.map((movement) => (
                      <tr key={movement._id}><td><StatusBadge status={movement.type} /></td><td className="small muted">{movement.rollNumber}</td><td className="small muted">{date(movement.createdAt)}</td><td className="small muted">{movement.createdByName}</td><td className="num">{movement.quantity}m</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <EmptyState title="No fabric activity" description="Reservations and issues will appear here." icon={Layers} />}
          </div>
        </div>

        <div className="detail-side">
          <div className="card card--pad">
            <div className="section-title"><h2>Floor actions</h2></div>
            {canUpdate ? (
              <div className="stack-sm">
                <button type="button" className="btn btn--primary btn--block" onClick={() => setStageOpen(true)}>Move to next stage</button>
                {has('tailors.manage') ? <button type="button" className="btn btn--ghost btn--block" onClick={() => setAssignOpen(true)}>Assign or change tailor</button> : null}
              </div>
            ) : <p className="small muted">{job.status === 'active' ? 'Your role can view but not update production stages.' : 'This job card is closed.'}</p>}
            {order.balance > 0 ? <div className="notice-banner" style={{ marginTop: 12 }}>Delivery cannot be marked until {money(order.balance)} is collected.</div> : null}
          </div>

          <div className="card card--pad">
            <div className="section-title"><h2>At the bench</h2></div>
            <p style={{ fontFamily: 'var(--serif)', fontSize: 24 }}>{job.tailorName || 'Unassigned'}</p>
            <p className="tiny faint">{tailors.find((tailor) => tailor._id === job.tailor)?.specialities?.join(' · ') || 'Assigned from the atelier queue'}</p>
            {job.trialDate ? <div className="totals-row" style={{ marginTop: 12 }}><span>Trial date</span><strong>{dateTime(job.trialDate)}</strong></div> : null}
            <div className="totals-row" style={{ marginTop: 6 }}><span>Due date</span><strong>{date(job.dueDate)}</strong></div>
            <div className="side-photo">
              <img src={EDITORIAL.team} alt="The Automora atelier team at work" loading="lazy" />
              <span>The house atelier · Bombay</span>
            </div>
          </div>

          <div className="card card--pad">
            <div className="section-title"><h2>Fittings</h2><span>{appointments.length}</span></div>
            {appointments.length ? appointments.map((appointment) => (
              <div className="ledger-row" key={appointment._id}>
                <div className="ledger-row__main"><strong>{titleCase(appointment.type)}</strong><span>{dateTime(appointment.scheduledAt)}</span></div>
                <StatusBadge status={appointment.status} />
              </div>
            )) : <p className="small muted">No fitting is booked.</p>}
            {has('appointments.manage') ? <button type="button" className="btn btn--ghost btn--block btn--sm" style={{ marginTop: 10 }} onClick={() => navigate(`/appointments?customer=${order.customer}`)}>Book fitting</button> : null}
          </div>
        </div>
      </div>

      {stageOpen ? (
        <StageModal
          job={job}
          order={order}
          forwardStages={forwardStages}
          onClose={() => setStageOpen(false)}
          onDone={() => { setStageOpen(false); invalidate(); success('Production stage updated', 'The job card and order now reflect the floor.'); }}
          onError={toastError}
        />
      ) : null}
      {assignOpen ? (
        <AssignModal
          job={job}
          tailors={tailors}
          onClose={() => setAssignOpen(false)}
          onDone={() => { setAssignOpen(false); invalidate(); success('Tailor assigned', 'The bench and job card are aligned.'); }}
          onError={toastError}
        />
      ) : null}
    </div>
  );
}

function StageModal({ job, order, forwardStages, onClose, onDone, onError }) {
  const options = [...forwardStages, 'cancelled'];
  const [stage, setStage] = useState(options[0] || '');
  const [notes, setNotes] = useState('');
  const [trialDate, setTrialDate] = useState(job.trialDate ? String(job.trialDate).slice(0, 10) : '');
  const [qualityNotes, setQualityNotes] = useState(job.qualityNotes || '');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const needsNote = stage === 'alteration' || stage === 'cancelled' || stageIndex(stage) < stageIndex(job.currentStage);

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    if (!stage) { setFormError('Choose the next stage.'); return; }
    if (needsNote && notes.trim().length < 4) { setFormError('Record a clear note for this move.'); return; }
    setBusy(true);
    try {
      await post(`/production/jobs/${job._id}/stage`, {
        stage,
        notes,
        trialDate: trialDate ? new Date(`${trialDate}T12:00:00`).toISOString() : null,
        qualityNotes,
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
    <Modal open onClose={onClose} title="Move the job card" description={`${job.jobNumber} · currently ${LABELS[job.currentStage] || titleCase(job.currentStage)}`} footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="stage-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Record stage</button>
      </>
    }>
      <form id="stage-form" className="stack" onSubmit={submit}>
        <Field label="Next stage" required>
          <select className="select" value={stage} onChange={(event) => setStage(event.target.value)} required>
            {options.map((entry) => <option key={entry} value={entry}>{LABELS[entry] || titleCase(entry)}</option>)}
          </select>
        </Field>
        {stage === 'delivered' && order.balance > 0 ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>The server will refuse delivery while {money(order.balance)} remains outstanding.</div> : null}
        {stage === 'fabric_issued' && order.fabric?.roll ? <div className="notice-banner">Unissued cloth is released to the atelier on this move, if your role holds fabric permission.</div> : null}
        <Field label={needsNote ? 'Stage note' : 'Stage note (optional)'} required={needsNote} hint="Rework, alteration and cancellation require a note.">
          <textarea className="textarea" rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Waist taken in 1cm at trial, sleeve pitch adjusted…" />
        </Field>
        {stage === 'trial' ? <Field label="Trial date"><input className="input" type="date" value={trialDate} onChange={(event) => setTrialDate(event.target.value)} /></Field> : null}
        {['quality_check', 'ready', 'delivered'].includes(stage) ? <Field label="Quality notes"><textarea className="textarea" rows={2} value={qualityNotes} onChange={(event) => setQualityNotes(event.target.value)} /></Field> : null}
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}

function AssignModal({ job, tailors, onClose, onDone, onError }) {
  const eligible = tailors.filter((tailor) => tailor.active && tailor.skills?.includes(job.garmentType));
  const [tailorId, setTailorId] = useState(job.tailor || eligible[0]?._id || '');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    if (!tailorId) { setFormError('Choose a tailor.'); return; }
    setBusy(true);
    try {
      await post(`/production/jobs/${job._id}/assign`, { tailorId });
      onDone();
    } catch (error) {
      setFormError(error.message);
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Assign the bench" description={`${job.jobNumber} · ${job.garmentType}`} footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="assign-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Assign tailor</button>
      </>
    }>
      <form id="assign-form" className="stack" onSubmit={submit}>
        <Field label="Tailor" required hint={`Only tailors skilled for ${job.garmentType.toLowerCase()} work are listed.`}>
          <select className="select" value={tailorId} onChange={(event) => setTailorId(event.target.value)} required>
            <option value="">Choose tailor</option>
            {eligible.map((tailor) => <option key={tailor._id} value={tailor._id}>{tailor.name} · {tailor.activeJobs}/{tailor.capacity} active · {(tailor.specialities || []).join(', ')}</option>)}
          </select>
        </Field>
        {!eligible.length ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>No active tailor is skilled for this garment.</div> : null}
        <p className="tiny faint">Assignment checks capacity; a tailor at capacity will be refused by the server.</p>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}
