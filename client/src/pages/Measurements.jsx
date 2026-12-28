import { useMemo, useState } from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Plus, Ruler, Scissors, Shirt, Users } from 'lucide-react';
import { buildQuery, get, post } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { date, GARMENT_FIELDS, initials } from '../lib/format';
import { EDITORIAL } from '../lib/imagery';
import ModuleBanner from '../components/ModuleBanner';import {
  EmptyState,
  ErrorState,
  Field,
  LoadingBlock,
  Modal,
  PageHeader,
  SearchInput,
  Segmented,
  Spinner,
  Stat,
  useDebounced,
} from '../components/ui';

export default function Measurements() {
  const { has } = useAuth();
  const navigate = useNavigate();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [garmentType, setGarmentType] = useState('all');
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureCustomer, setCaptureCustomer] = useState('');
  const debounced = useDebounced(search, 260);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['measurements', debounced, garmentType],
    queryFn: async () => (await get(`/customers/measurements${buildQuery({ q: debounced, garmentType })}`)).data,
    placeholderData: keepPreviousData,
  });

  const items = data?.items || [];
  const awaiting = data?.awaiting || [];
  const stats = data?.stats || {};

  return (
    <div className="page">
      <PageHeader
        eyebrow="The Atelier · Measure"
        title={<>The measuring <em>book.</em></>}
        description="Separate shirt, blazer and trouser profiles. Every capture is a new immutable version, pinned to the commission it serves."
        actions={
          <div className="btn-row">
            {has('customers.view') ? (
              <button type="button" className="btn btn--ghost" onClick={() => navigate('/customers')}><Users size={14} /> Client book</button>
            ) : null}
            {has('measurements.manage') ? (
              <button type="button" className="btn btn--primary" onClick={() => { setCaptureCustomer(''); setCaptureOpen(true); }}><Plus size={14} /> Capture measurements</button>
            ) : null}
          </div>
        }
      />

      <ModuleBanner
        image={EDITORIAL.measuring}
        eyebrow="The measuring room"
        title="A measured conversation."
        copy="Every collar, shoulder and hem is recorded as a new, immutable version. The cloth can change; the history never does."
        stat={stats.profiles || '—'}
        statLabel="profiles on file"
        action={<span className="tag">Shirt · Blazer · Trouser</span>}
        position="center 36%"
      />

      <div className="stat-grid">
        <Stat label="Measurement profiles" value={stats.profiles || 0} foot={`${stats.clients || 0} clients · ${stats.awaiting || 0} awaiting`} icon={Ruler} />
        <Stat label="Shirt profiles" value={stats.shirt || 0} foot="Collar-to-cuff" icon={Shirt} />
        <Stat label="Blazer profiles" value={stats.blazer || 0} foot="Shoulder, chest, length" icon={Scissors} />
        <Stat label="Trouser profiles" value={stats.trouser || 0} foot="Waist, rise, hem" icon={Ruler} />
      </div>

      {awaiting.length ? (
        <div className="card card--pad">
          <div className="section-title">
            <h2>Awaiting first measurement</h2>
            <span>{awaiting.length} client{awaiting.length === 1 ? '' : 's'}</span>
          </div>
          <div className="awaiting-grid">
            {awaiting.map(({ customer }) => (
              <article className="awaiting-card" key={customer._id}>
                <div className="row" style={{ gap: 10, minWidth: 0 }}>
                  <span className="avatar" style={{ background: 'rgba(216,190,145,0.1)', color: 'var(--gold-bright)' }}>{initials(customer.name)}</span>
                  <div style={{ minWidth: 0 }}>
                    <strong>{customer.name}</strong>
                    <span className="tiny faint" style={{ display: 'block' }}>{customer.code} · {customer.mobile}</span>
                  </div>
                </div>
                <div className="row between" style={{ marginTop: 12, gap: 10, flexWrap: 'wrap' }}>
                  <span className="tiny faint">No profiles yet</span>
                  <div className="btn-row" style={{ flexWrap: 'wrap' }}>
                    {has('measurements.manage') ? (
                      <button
                        type="button"
                        className="btn btn--quiet btn--sm"
                        onClick={() => { setCaptureCustomer(customer._id); setCaptureOpen(true); }}
                      >
                        Capture first <Plus size={12} />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn--quiet btn--sm"
                      onClick={() => navigate(`/customers/${customer._id}`)}
                    >
                      Open record <ArrowUpRight size={12} />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      ) : null}

      <div className="card card--flush">
        <div className="filters">
          <div className="toolbar">
            <SearchInput value={search} onChange={setSearch} placeholder="Client name, mobile, email or code…" className="grow" />
            <Segmented
              label="Garment profile"
              value={garmentType}
              onChange={setGarmentType}
              options={[
                { value: 'all', label: 'All' },
                { value: 'Shirt', label: 'Shirt' },
                { value: 'Blazer', label: 'Blazer' },
                { value: 'Trouser', label: 'Trouser' },
              ]}
            />
          </div>
          <span className="tiny faint">{items.length} profile{items.length === 1 ? '' : 's'} in view</span>
        </div>
      </div>

      {isLoading ? (
        <div className="profile-grid"><div className="card"><LoadingBlock lines={7} /></div><div className="card"><LoadingBlock lines={7} /></div><div className="card"><LoadingBlock lines={7} /></div></div>
      ) : error ? (
        <div className="card"><ErrorState error={error} onRetry={refetch} /></div>
      ) : !items.length ? (
        <div className="card"><EmptyState title="No measurement profiles in this view" description="Capture a client's first profile, or adjust the filters." icon={Ruler} /></div>
      ) : (
        <div className="profile-grid">
          {items.map((profile) => {
            const latest = profile.latestVersion;
            return (
              <article className="measure-card" key={profile._id}>
                <div className="measure-card__head">
                  <div className="row" style={{ gap: 10, minWidth: 0 }}>
                    <span className="avatar" style={{ background: 'rgba(216,190,145,0.1)', color: 'var(--gold-bright)' }}>{initials(profile.customer?.name)}</span>
                    <div style={{ minWidth: 0 }}>
                      <h3>{profile.customer?.name}</h3>
                      <span className="tiny faint">{profile.customer?.code} · {profile.garmentType} · v{profile.currentVersion}</span>
                    </div>
                  </div>
                  <span className="badge badge--plain">{profile.versionCount} version{profile.versionCount === 1 ? '' : 's'}</span>
                </div>
                <div className="measure-card__body">
                  {GARMENT_FIELDS[profile.garmentType].slice(0, 6).map(([key, label]) => (
                    <div className="measure-value" key={key}>
                      <span>{label}</span>
                      <strong>{latest?.values?.[key] !== undefined ? `${latest.values[key]} ${latest.unit === 'cm' ? 'cm' : '″'}` : '—'}</strong>
                    </div>
                  ))}
                </div>
                <div className="measure-card__foot">
                  <div>
                    <span className="tiny" style={{ display: 'block' }}>{latest?.fitPreference || 'Classic'} · {latest?.recordedByName || 'House'}</span>
                    <span className="tiny faint">Updated {date(profile.updatedAt)}</span>
                  </div>
                  <button type="button" className="btn btn--quiet btn--sm" onClick={() => navigate(`/customers/${profile.customer?._id}?tab=measurements`)}>Open book <ArrowUpRight size={12} /></button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {captureOpen ? (
        <CaptureModal
          initialCustomerId={captureCustomer}
          onClose={() => { setCaptureOpen(false); setCaptureCustomer(''); }}
          onSaved={() => {
            setCaptureOpen(false);
            setCaptureCustomer('');
            queryClient.invalidateQueries({ queryKey: ['measurements'] });
            queryClient.invalidateQueries({ queryKey: ['customers'] });
            queryClient.invalidateQueries({ queryKey: ['customer'] });
            queryClient.invalidateQueries({ queryKey: ['dashboard'] });
            success('Measurements captured', 'A new immutable version has joined the client book.');
          }}
          onError={toastError}
        />
      ) : null}
    </div>
  );
}

function CaptureModal({ initialCustomerId = '', onClose, onSaved, onError }) {
  const [customerId, setCustomerId] = useState(initialCustomerId || '');
  const [garmentType, setGarmentType] = useState('Shirt');
  const [unit, setUnit] = useState('inch');
  const [fitPreference, setFitPreference] = useState('Classic');
  const [notes, setNotes] = useState('');
  const [values, setValues] = useState({});
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const { data: customerData, isLoading: clientsLoading } = useQuery({
    queryKey: ['customers', 'measure-select'],
    queryFn: async () => (await get('/customers?limit=100&active=all')).data,
  });
  const customers = useMemo(() => customerData?.items || [], [customerData]);
  const fields = GARMENT_FIELDS[garmentType];

  const setValue = (key, value) => setValues((current) => ({ ...current, [key]: value }));

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    if (!customerId) {
      setFormError('Choose the client this profile belongs to.');
      return;
    }
    const numbers = {};
    Object.entries(values).forEach(([key, value]) => {
      const number = Number(value);
      if (value !== '' && Number.isFinite(number) && number > 0) numbers[key] = number;
    });
    if (Object.keys(numbers).length < 3) {
      setFormError('Record at least three measurements.');
      return;
    }
    setBusy(true);
    try {
      await post(`/customers/${customerId}/measurements`, {
        garmentType,
        unit,
        values: numbers,
        fitPreference,
        notes,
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
      title="Capture measurements"
      description="The profile is tied to the client and garment. Three measurements minimum."
      footer={
        <>
          <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="capture-form" className="btn btn--primary" disabled={busy || clientsLoading}>{busy ? <Spinner /> : null} Save version</button>
        </>
      }
    >
      <form id="capture-form" className="stack" onSubmit={submit}>
        <div className="form-grid form-grid--3">
          <Field label="Client" required>
            <select className="select" value={customerId} onChange={(event) => setCustomerId(event.target.value)} required>
              <option value="">{clientsLoading ? 'Reading the book…' : 'Select client'}</option>
              {customers.map((customer) => <option key={customer._id} value={customer._id}>{customer.name} · {customer.mobile}</option>)}
            </select>
          </Field>
          <Field label="Garment">
            <select className="select" value={garmentType} onChange={(event) => { setGarmentType(event.target.value); setValues({}); }}>
              {Object.keys(GARMENT_FIELDS).map((garment) => <option key={garment} value={garment}>{garment}</option>)}
            </select>
          </Field>
          <Field label="Unit">
            <select className="select" value={unit} onChange={(event) => setUnit(event.target.value)}>
              <option value="inch">Inches</option>
              <option value="cm">Centimetres</option>
            </select>
          </Field>
        </div>
        <div className="form-grid form-grid--3">
          {fields.map(([key, label]) => (
            <Field key={key} label={label}>
              <input className="input" type="number" min="0" step="0.1" value={values[key] ?? ''} onChange={(event) => setValue(key, event.target.value)} placeholder="—" />
            </Field>
          ))}
        </div>
        <div className="form-grid">
          <Field label="Fit preference">
            <select className="select" value={fitPreference} onChange={(event) => setFitPreference(event.target.value)}>
              {['Classic', 'Relaxed', 'Clean and close', 'Structured', 'Soft'].map((fit) => <option key={fit} value={fit}>{fit}</option>)}
            </select>
          </Field>
          <Field label="Fitter">
            <input className="input" value="Recorded under your staff name" disabled />
          </Field>
        </div>
        <Field label="Notes">
          <textarea className="textarea" rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Posture, drop shoulder, preferred ease…" />
        </Field>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}
