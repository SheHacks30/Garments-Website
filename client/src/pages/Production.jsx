import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { CalendarClock, Factory, Pencil, Plus, TriangleAlert, Users } from 'lucide-react';
import { buildQuery, get, patch, post } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { date, money, PRODUCTION_STAGES } from '../lib/format';
import { EDITORIAL } from '../lib/imagery';
import ModuleBanner from '../components/ModuleBanner';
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
  useDebounced,
} from '../components/ui';

const BOARD_STAGES = PRODUCTION_STAGES.filter((stage) => stage.key !== 'delivered');

export default function Production() {
  const { has } = useAuth();
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [tailorId, setTailorId] = useState('');
  const [tailorModal, setTailorModal] = useState(null);
  const debounced = useDebounced(search, 260);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['production', 'board', debounced, tailorId],
    queryFn: async () => (await get(`/production/board${buildQuery({ q: debounced, tailorId })}`)).data,
  });

  const { data: tailorData } = useQuery({
    queryKey: ['tailors'],
    queryFn: async () => (await get('/tailors')).data,
    staleTime: 120_000,
  });

  const jobs = data?.jobs || [];
  const tailors = tailorData?.items || data?.tailors || [];
  const now = new Date();
  const weekAhead = new Date(now.getTime() + 7 * 86400000);
  const stats = {
    active: jobs.length,
    overdue: jobs.filter((job) => job.overdue).length,
    dueWeek: jobs.filter((job) => new Date(job.dueDate) >= now && new Date(job.dueDate) <= weekAhead).length,
    capacity: tailors.reduce((sum, tailor) => sum + (tailor.activeJobs || 0), 0),
  };

  const columns = useMemo(() => BOARD_STAGES.map((stage) => ({
    ...stage,
    jobs: jobs.filter((job) => job.currentStage === stage.key),
  })), [jobs]);

  const dueNext = useMemo(
    () => [...jobs].sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate)).slice(0, 6),
    [jobs],
  );

  return (
    <div className="page">
      <PageHeader
        eyebrow="The Atelier · Floor"
        title={<>The cutting <em>floor.</em></>}
        description="Every active job card, the tailor carrying it and the stage it stands at. Assignment is capacity-checked by skill."
        actions={has('tailors.manage') ? <button type="button" className="btn btn--primary" onClick={() => setTailorModal({})}><Plus size={14} /> Add tailor</button> : null}
      />

      <ModuleBanner
        image={EDITORIAL.sewing}
        eyebrow="The atelier floor"
        title="Every stitch, on record."
        copy="A live board for cutting, stitching, trials and finishing. Tailor assignment is checked against skill and capacity."
        stat={jobs.length || '—'}
        statLabel="active job cards"
        action={<span className="tag">Cut · Stitch · Press</span>}
        position="center 48%"
      />

      <div className="stat-grid">
        <Stat label="Active job cards" value={stats.active} foot={`${columns.filter((column) => column.jobs.length).length} stages in motion`} icon={Factory} />
        <Stat label="Overdue" value={stats.overdue} foot="Past the promised date" icon={TriangleAlert} tone="var(--clay)" />
        <Stat label="Due within 7 days" value={stats.dueWeek} foot="Needs a clear runway" icon={CalendarClock} tone="var(--gold)" />
        <Stat label="Atelier team" value={tailors.length} foot={`${stats.capacity} jobs on the bench`} icon={Users} />
      </div>

      <div className="card card--flush">
        <div className="filters">
          <div className="toolbar">
            <SearchInput value={search} onChange={setSearch} placeholder="Job card, order, client, tailor or garment…" className="grow" />
            <select className="select input--sm" value={tailorId} onChange={(event) => setTailorId(event.target.value)} aria-label="Filter by tailor" style={{ width: 180 }}>
              <option value="">All tailors</option>
              {tailors.map((tailor) => <option key={tailor._id} value={tailor._id}>{tailor.name} · {tailor.activeJobs}/{tailor.capacity}</option>)}
            </select>
          </div>
          <span className="tiny faint">Priority is ordered first, then due date.</span>
        </div>
      </div>

      {isLoading ? <div className="card"><LoadingBlock lines={8} /></div> : error ? (
        <div className="card"><ErrorState error={error} onRetry={refetch} /></div>
      ) : !jobs.length ? (
        <div className="card"><EmptyState title="The floor is clear" description="No active job cards match this view. Open a bespoke commission to start one." icon={Factory} /></div>
      ) : (
        <div className="board" aria-label="Production board">
          {columns.map((column) => (
            <section className="board__column" key={column.key}>
              <div className="board__column-head"><strong>{column.label}</strong><span>{column.jobs.length}</span></div>
              <div className="board__body">
                {column.jobs.length ? column.jobs.map((job) => {
                  const order = job.tailoringOrder || {};
                  return (
                    <button type="button" className={`job-card ${job.overdue ? 'is-overdue' : ''}`} key={job._id} onClick={() => navigate(`/production/${job._id}`)}>
                      <div className="job-card__top">
                        <strong>{job.garmentType}</strong>
                        {job.priority !== 'standard' ? <StatusBadge status={job.priority} /> : null}
                      </div>
                      <p style={{ color: 'var(--ivory-soft)' }}>{job.customerName}</p>
                      <p>{order.style?.name || job.orderNumber}</p>
                      <div className="job-card__foot">
                        <span>{job.tailorName || 'Unassigned'}</span>
                        <span style={{ color: job.overdue ? 'var(--clay)' : 'var(--muted)' }}>{job.overdue ? `${Math.abs(job.daysToDue)}d late` : `${job.daysToDue}d`}</span>
                      </div>
                      <div className="job-card__foot">
                        <span>{order.fabric?.color || 'No cloth'}</span>
                        <span>{money(order.balance || 0)} due</span>
                      </div>
                    </button>
                  );
                }) : <p className="tiny faint" style={{ padding: '8px 3px' }}>Nothing at this stage.</p>}
              </div>
            </section>
          ))}
        </div>
      )}

      <div className="grid-2">
        <div className="card card--flush">
          <div className="card__head"><h3>The atelier team</h3><span>{tailors.length} tailors</span></div>
          <div style={{ padding: '4px 16px 14px' }}>
            {tailors.length ? tailors.map((tailor) => (
              <div className="ledger-row" key={tailor._id}>
                <div className="ledger-row__main" style={{ flex: 1 }}>
                  <strong>{tailor.name}</strong>
                  <span>{(tailor.skills || []).join(' · ')} · {tailor.activeJobs}/{tailor.capacity} active</span>
                  <div className="meter-bar" style={{ maxWidth: 220 }}><i style={{ width: `${Math.min(100, Math.round(((tailor.activeJobs || 0) / Math.max(1, tailor.capacity)) * 100))}%` }} /></div>
                </div>
                {has('tailors.manage') ? <button type="button" className="btn btn--quiet btn--sm" onClick={() => setTailorModal(tailor)}><Pencil size={12} /> Edit</button> : <StatusBadge status={tailor.active ? 'active' : 'inactive'} />}
              </div>
            )) : <EmptyState title="No tailors on file" description="Add the atelier team before assigning job cards." icon={Users} />}
          </div>
        </div>

        <div className="card card--flush">
          <div className="card__head"><h3>Due next</h3><span>Priority and date</span></div>
          <div style={{ padding: '4px 16px 14px' }}>
            {dueNext.length ? dueNext.map((job) => (
              <button type="button" className="ledger-row" key={job._id} style={{ width: '100%', border: 0, borderBottom: '1px solid var(--line)', background: 'transparent', textAlign: 'left' }} onClick={() => navigate(`/production/${job._id}`)}>
                <div className="ledger-row__main">
                  <strong>{job.customerName} · {job.garmentType}</strong>
                  <span>{job.jobNumber} · {job.tailorName || 'Unassigned'}</span>
                </div>
                <div className="ledger-row__side">
                  <strong style={{ color: job.overdue ? 'var(--clay)' : undefined }}>{job.overdue ? `${Math.abs(job.daysToDue)}d late` : `in ${job.daysToDue}d`}</strong>
                  <span>{date(job.dueDate)}</span>
                </div>
              </button>
            )) : <EmptyState title="No work ahead" description="The floor has no active job cards." icon={CalendarClock} />}
          </div>
        </div>
      </div>

      {tailorModal ? (
        <TailorModal
          tailor={tailorModal._id ? tailorModal : null}
          onClose={() => setTailorModal(null)}
          onSaved={() => {
            setTailorModal(null);
            queryClient.invalidateQueries({ queryKey: ['production'] });
            queryClient.invalidateQueries({ queryKey: ['tailors'] });
            success('Atelier team updated', 'The tailor profile is ready for assignment.');
          }}
          onError={toastError}
        />
      ) : null}
    </div>
  );
}

function TailorModal({ tailor, onClose, onSaved, onError }) {
  const [form, setForm] = useState({
    name: tailor?.name || '',
    phone: tailor?.phone || '',
    email: tailor?.email || '',
    skills: tailor?.skills || [],
    specialities: (tailor?.specialities || []).join(', '),
    capacity: tailor?.capacity || 5,
    notes: tailor?.notes || '',
    active: tailor?.active !== false,
  });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const toggleSkill = (skill) => setForm((current) => ({
    ...current,
    skills: current.skills.includes(skill) ? current.skills.filter((entry) => entry !== skill) : [...current.skills, skill],
  }));

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    if (!form.skills.length) { setFormError('Choose at least one garment skill.'); return; }
    setBusy(true);
    const payload = {
      name: form.name.trim(),
      phone: form.phone,
      email: form.email,
      skills: form.skills,
      specialities: form.specialities.split(',').map((entry) => entry.trim()).filter(Boolean),
      capacity: Number(form.capacity) || 5,
      notes: form.notes,
      active: form.active,
    };
    try {
      if (tailor) await patch(`/tailors/${tailor._id}`, payload);
      else await post('/tailors', payload);
      onSaved();
    } catch (error) {
      setFormError(error.message);
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} size="modal--wide" title={tailor ? 'Edit tailor' : 'Add a tailor'} description="Skills are checked before a job card can be assigned." footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="tailor-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} {tailor ? 'Save tailor' : 'Add tailor'}</button>
      </>
    }>
      <form id="tailor-form" className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Name" required><input className="input" value={form.name} onChange={(event) => set('name', event.target.value)} required /></Field>
          <Field label="Phone"><input className="input" value={form.phone} onChange={(event) => set('phone', event.target.value)} /></Field>
          <Field label="Email"><input className="input" type="email" value={form.email} onChange={(event) => set('email', event.target.value)} /></Field>
          <Field label="Active capacity" hint="Maximum simultaneous job cards."><input className="input" type="number" min="1" max="50" value={form.capacity} onChange={(event) => set('capacity', event.target.value)} /></Field>
        </div>
        <Field label="Skills" required>
          <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
            {['Shirt', 'Blazer', 'Trouser'].map((skill) => (
              <label className="check" key={skill}><input type="checkbox" checked={form.skills.includes(skill)} onChange={() => toggleSkill(skill)} /> {skill}</label>
            ))}
          </div>
        </Field>
        <Field label="Specialities" hint="Comma separated."><input className="input" value={form.specialities} onChange={(event) => set('specialities', event.target.value)} placeholder="Full canvas, hand-finished buttonholes…" /></Field>
        <Field label="Notes"><textarea className="textarea" rows={2} value={form.notes} onChange={(event) => set('notes', event.target.value)} /></Field>
        {tailor ? <label className="check"><input type="checkbox" checked={form.active} onChange={(event) => set('active', event.target.checked)} /> Tailor is active on the floor</label> : null}
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}
