import { useMemo, useState } from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowUpRight, Clock3, Plus, Scissors, TriangleAlert, Wallet } from 'lucide-react';
import { buildQuery, get, post } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { date, GARMENT_FIELDS, money, PRODUCTION_STAGES, titleCase } from '../lib/format';
import { EDITORIAL } from '../lib/imagery';
import ModuleBanner from '../components/ModuleBanner';
import {
  EmptyState,
  ErrorState,
  Field,
  LoadingBlock,
  Modal,
  PageHeader,
  Pagination,
  SearchInput,
  Segmented,
  Spinner,
  Stat,
  StatusBadge,
  useDebounced,
} from '../components/ui';

const ORDER_STATUSES = ['booked', 'fabric_issued', 'cutting', 'stitching', 'trial', 'alteration', 'quality_check', 'ready', 'delivered', 'cancelled'];

export default function Tailoring() {
  const { has } = useAuth();
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [due, setDue] = useState('all');
  const debounced = useDebounced(search, 280);
  const createCustomer = params.get('new') || '';

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['tailoring', page, debounced, status, due],
    queryFn: async () => (await get(`/tailoring${buildQuery({ page, limit: 12, q: debounced, status, due })}`)).data,
    placeholderData: keepPreviousData,
  });

  const items = data?.items || [];
  const summary = data?.summary || {};

  const closeCreate = () => {
    const next = new URLSearchParams(params);
    next.delete('new');
    setParams(next, { replace: true });
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="The Atelier · Bespoke"
        title={<>Made to <em>measure.</em></>}
        description="Every commission from booking to delivery: cloth, measurement version, fittings, balance and the job card on the floor."
        actions={has('tailoring.manage') ? (
          <button type="button" className="btn btn--primary" onClick={() => {
            const next = new URLSearchParams(params);
            next.set('new', '1');
            setParams(next);
          }}><Plus size={14} /> New commission</button>
        ) : null}
      />

      <ModuleBanner
        image={EDITORIAL.fitting}
        eyebrow="The bespoke book"
        title="A commission, held in one thread."
        copy="Client, cloth, measurement version, fittings, deposit and delivery - the whole garment kept in a single record."
        stat={summary.active || '-'}
        statLabel="active commissions"
        action={<span className="tag">Cut · Fit · Finish</span>}
        position="center 36%"
      />

      <div className="stat-grid">
        <Stat label="Commission value" value={money(summary.value || 0)} foot="In this view" icon={Scissors} />
        <Stat label="Collected" value={money(summary.collected || 0)} foot={`${summary.active || 0} active order${summary.active === 1 ? '' : 's'}`} icon={Wallet} />
        <Stat label="Outstanding" value={money(summary.outstanding || 0)} foot="Balance before delivery" icon={Wallet} tone="var(--gold)" />
        <Stat label="Overdue" value={summary.overdue || 0} foot="Past the promised date" icon={TriangleAlert} tone="var(--clay)" />
      </div>

      <div className="card card--flush">
        <div className="filters">
          <div className="toolbar">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Order number, client, mobile or tailor…" className="grow" />
            <select className="select input--sm" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} aria-label="Commission status" style={{ width: 160 }}>
              <option value="all">All stages</option>
              {ORDER_STATUSES.map((entry) => <option key={entry} value={entry}>{titleCase(entry)}</option>)}
            </select>
            <Segmented
              label="Delivery window"
              value={due}
              onChange={(value) => { setDue(value); setPage(1); }}
              options={[{ value: 'all', label: 'All' }, { value: 'upcoming', label: 'Next 7 days' }, { value: 'overdue', label: 'Overdue' }]}
            />
          </div>
          <span className="tiny faint">{data?.meta ? `${data.meta.total} commission${data.meta.total === 1 ? '' : 's'}` : 'Reading the atelier…'}</span>
        </div>
      </div>

      {isLoading ? <div className="card"><LoadingBlock lines={8} /></div> : error ? (
        <div className="card"><ErrorState error={error} onRetry={refetch} /></div>
      ) : !items.length ? (
        <div className="card"><EmptyState title="No commissions in this view" description="Adjust the filters or open a new bespoke order." icon={Scissors} /></div>
      ) : (
        <div className="grid-2">
          {items.map((order) => {
            const stageIndex = PRODUCTION_STAGES.findIndex((entry) => entry.key === order.status);
            const progress = order.status === 'cancelled' ? 0 : order.status === 'delivered' ? 100 : Math.max(4, Math.round(((stageIndex + 1) / PRODUCTION_STAGES.length) * 100));
            const overdue = !['delivered', 'cancelled'].includes(order.status) && new Date(order.deliveryDate) < new Date();
            return (
              <article key={order._id} className="card card--pad" style={{ cursor: 'pointer', borderColor: overdue ? 'rgba(207,156,135,0.32)' : undefined }} onClick={() => navigate(`/tailoring/${order._id}`)}>
                <div className="row between">
                  <div>
                    <span className="eyebrow">{order.orderNumber}</span>
                    <h3 style={{ fontFamily: 'var(--serif)', fontSize: 24, fontWeight: 500, marginTop: 3 }}>{order.style?.name}</h3>
                  </div>
                  <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                    {order.priority !== 'standard' ? <StatusBadge status={order.priority} /> : null}
                    <StatusBadge status={order.status} />
                  </div>
                </div>
                <div className="row" style={{ gap: 12, marginTop: 10, flexWrap: 'wrap', color: 'var(--ivory-dim)', fontSize: 11 }}>
                  <span className="row" style={{ gap: 6 }}>
                    <span className="swatch" style={{ background: order.fabric?.color ? order.fabric.color : 'var(--line)' }} />
                    {order.customerSnapshot?.name} · {order.garmentType} × {order.quantity}
                  </span>
                  <span>·</span>
                  <span>{order.tailorName || 'Atelier queue'}</span>
                </div>
                <div className="meter-bar" style={{ marginTop: 12 }}><i style={{ width: `${progress}%` }} /></div>
                <div className="row between" style={{ marginTop: 8, fontSize: 9.5, color: 'var(--muted)' }}>
                  <span>{order.status === 'delivered' ? `Delivered ${date(order.deliveredAt)}` : `${overdue ? 'Overdue · ' : 'Delivery '}${date(order.deliveryDate)}`}</span>
                  <span>{order.measurementSnapshot ? `Measured v${order.measurementVersion} · ${order.measurementSnapshot.fitPreference}` : `Fabric ${order.fabric?.name || 'to select'}`}</span>
                </div>
                <div className="divider" />
                <div className="row between">
                  <div className="meta-grid" style={{ flex: 1 }}>
                    <div><span>Total</span><strong>{money(order.total)}</strong></div>
                    <div><span>Paid</span><strong>{money(order.paid)}</strong></div>
                    <div><span>Balance</span><strong style={{ color: order.balance > 0 ? 'var(--gold)' : 'var(--sage)' }}>{money(order.balance)}</strong></div>
                  </div>
                  <button type="button" className="btn btn--quiet btn--sm" onClick={(event) => { event.stopPropagation(); navigate(`/tailoring/${order._id}`); }}>Open <ArrowUpRight size={12} /></button>
                </div>
                {overdue ? <div className="tiny" style={{ color: 'var(--clay)', marginTop: 8 }}><Clock3 size={11} /> Past the promised delivery date.</div> : null}
              </article>
            );
          })}
        </div>
      )}

      {data?.meta?.pages > 1 ? <div className="card card--flush"><Pagination meta={data.meta} page={page} onPage={setPage} /></div> : null}

      {createCustomer ? (
        <CommissionModal
          initialCustomer={createCustomer !== '1' ? createCustomer : ''}
          onClose={closeCreate}
          onSaved={(order) => {
            closeCreate();
            queryClient.invalidateQueries({ queryKey: ['tailoring'] });
            queryClient.invalidateQueries({ queryKey: ['measurements'] });
            queryClient.invalidateQueries({ queryKey: ['dashboard'] });
            success('Commission opened', `${order.orderNumber} now has a job card on the floor.`);
            navigate(`/tailoring/${order._id}`);
          }}
          onError={toastError}
        />
      ) : null}
    </div>
  );
}

function CommissionModal({ initialCustomer, onClose, onSaved, onError }) {
  const { has } = useAuth();
  const [form, setForm] = useState({
    customerId: initialCustomer || '',
    garmentType: 'Shirt',
    styleName: '',
    styleDescription: '',
    quantity: 1,
    measurementMode: 'existing',
    profileId: '',
    version: '',
    unit: 'inch',
    fitPreference: 'Classic',
    measureNotes: '',
    fabricId: '',
    rollId: '',
    fabricMeters: '',
    tailorId: '',
    price: '',
    discountPercent: '0',
    advance: '',
    paymentMode: 'cash',
    paymentReference: '',
    deliveryDate: '',
    instructions: '',
    priority: 'standard',
  });
  const [measureValues, setMeasureValues] = useState({});
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const { data: customerData } = useQuery({
    queryKey: ['customers', 'commission-select'],
    queryFn: async () => (await get('/customers?limit=100&active=all')).data,
    staleTime: 60_000,
  });
  const { data: tailorData } = useQuery({
    queryKey: ['tailors'],
    queryFn: async () => (await get('/tailors')).data,
    staleTime: 120_000,
  });
  const { data: fabricData } = useQuery({
    queryKey: ['fabrics', 'commission-select'],
    queryFn: async () => (await get('/fabrics?limit=100&active=all')).data,
    enabled: has('fabrics.view'),
    staleTime: 60_000,
  });
  const { data: profileData, isLoading: profilesLoading } = useQuery({
    queryKey: ['measurement-options', form.customerId],
    queryFn: async () => (await get(`/tailoring/measurement-options/${form.customerId}`)).data,
    enabled: Boolean(form.customerId),
  });
  const { data: fabricDetail, isLoading: rollsLoading } = useQuery({
    queryKey: ['fabric', form.fabricId],
    queryFn: async () => (await get(`/fabrics/${form.fabricId}`)).data,
    enabled: Boolean(form.fabricId) && has('fabrics.view'),
  });

  const customers = customerData?.items || [];
  const tailors = (tailorData?.items || []).filter((tailor) => tailor.active && tailor.skills?.includes(form.garmentType));
  const fabrics = fabricData?.items || [];
  const rolls = (fabricDetail?.rolls || []).filter((roll) => roll.availableQty > 0);
  const profiles = useMemo(
    () => (profileData?.profiles || []).filter((profile) => profile.garmentType === form.garmentType),
    [profileData, form.garmentType],
  );
  const selectedProfile = profiles.find((profile) => profile._id === form.profileId);
  const selectedRoll = rolls.find((roll) => roll._id === form.rollId);
  const pricePaise = Math.round((Number(form.price) || 0) * 100);
  const discountPaise = Math.round((pricePaise * (Number(form.discountPercent) || 0)) / 100);
  const totalPaise = pricePaise - discountPaise;

  const chooseCustomer = (customerId) => {
    set('customerId', customerId);
    set('profileId', '');
    set('version', '');
    set('measurementMode', 'existing');
  };

  const chooseGarment = (garmentType) => {
    set('garmentType', garmentType);
    set('profileId', '');
    set('version', '');
    set('tailorId', '');
    setMeasureValues({});
  };

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    if (!form.customerId) { setFormError('Choose the client commissioning the garment.'); return; }
    if (!form.styleName.trim()) { setFormError('Name the commission.'); return; }
    if (!form.deliveryDate) { setFormError('Set the promised delivery date.'); return; }
    if (pricePaise <= 0) { setFormError('Set the tailoring price.'); return; }
    if (Number(form.advance || 0) * 100 > totalPaise) { setFormError('The advance cannot exceed the discounted total.'); return; }
    if (form.fabricId && !form.rollId) { setFormError('Choose the fabric roll that will be reserved.'); return; }
    if (form.fabricId && !(Number(form.fabricMeters) > 0)) { setFormError('Enter the metres to reserve from the roll.'); return; }

    let newMeasurement = null;
    let profileId = form.profileId;
    let measurementVersion = form.version ? Number(form.version) : null;
    if (form.measurementMode === 'new') {
      const numbers = {};
      Object.entries(measureValues).forEach(([key, value]) => {
        const number = Number(value);
        if (value !== '' && Number.isFinite(number) && number > 0) numbers[key] = number;
      });
      if (Object.keys(numbers).length < 3) { setFormError('Capture at least three measurements.'); return; }
      newMeasurement = { unit: form.unit, values: numbers, fitPreference: form.fitPreference, notes: form.measureNotes };
      profileId = '';
      measurementVersion = null;
    } else if (!profileId) {
      setFormError('Choose the measurement version this garment will be cut against.');
      return;
    }

    setBusy(true);
    try {
      const { data } = await post('/tailoring', {
        customerId: form.customerId,
        garmentType: form.garmentType,
        style: {
          name: form.styleName.trim(),
          description: form.styleDescription,
          collar: '',
          lapel: '',
          monogram: '',
          notes: form.instructions,
        },
        quantity: Number(form.quantity) || 1,
        measurementProfileId: profileId || null,
        measurementVersion: measurementVersion || null,
        newMeasurement,
        fabricRollId: form.fabricId ? form.rollId : null,
        fabricMeters: form.fabricId ? Number(form.fabricMeters) : null,
        tailorId: form.tailorId || null,
        price: pricePaise,
        discountPercent: Number(form.discountPercent) || 0,
        advance: Math.round((Number(form.advance) || 0) * 100),
        paymentMode: form.paymentMode,
        paymentReference: form.paymentReference,
        deliveryDate: new Date(`${form.deliveryDate}T12:00:00`).toISOString(),
        instructions: form.instructions,
        priority: form.priority,
      });
      onSaved(data.order);
    } catch (error) {
      setFormError(error.message);
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  const setMeasure = (key, value) => setMeasureValues((current) => ({ ...current, [key]: value }));

  return (
    <Modal
      open
      onClose={onClose}
      size="modal--xl"
      title="Open a bespoke commission"
      description="One client, one garment, one exact measurement version. Cloth is reserved against the order."
      footer={
        <>
          <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="commission-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Open commission</button>
        </>
      }
    >
      <form id="commission-form" className="stack" onSubmit={submit}>
        <div className="form-grid form-grid--3">
          <Field label="Client" required>
            <select className="select" value={form.customerId} onChange={(event) => chooseCustomer(event.target.value)} required>
              <option value="">Select client</option>
              {customers.map((customer) => <option key={customer._id} value={customer._id}>{customer.name} · {customer.mobile}</option>)}
            </select>
          </Field>
          <Field label="Garment" required>
            <select className="select" value={form.garmentType} onChange={(event) => chooseGarment(event.target.value)}>
              {Object.keys(GARMENT_FIELDS).map((garment) => <option key={garment} value={garment}>{garment}</option>)}
            </select>
          </Field>
          <Field label="Quantity">
            <input className="input" type="number" min="1" max="20" value={form.quantity} onChange={(event) => set('quantity', event.target.value)} />
          </Field>
          <Field label="Commission name" required className="span-2">
            <input className="input" value={form.styleName} onChange={(event) => set('styleName', event.target.value)} placeholder="The Bombay evening jacket" required />
          </Field>
          <Field label="Priority">
            <select className="select" value={form.priority} onChange={(event) => set('priority', event.target.value)}>
              <option value="standard">Standard</option>
              <option value="priority">Priority</option>
              <option value="urgent">Urgent</option>
            </select>
          </Field>
          <Field label="Style notes" className="span-3">
            <input className="input" value={form.styleDescription} onChange={(event) => set('styleDescription', event.target.value)} placeholder="Cloth, lapel, shoulder, lining, buttons…" />
          </Field>
        </div>

        <div className="card card--pad card--quiet">
          <div className="row between" style={{ flexWrap: 'wrap' }}>
            <div className="section-title" style={{ marginBottom: 0 }}><h2>Measurements</h2><span>Pinned to the job card</span></div>
            <Segmented
              label="Measurement source"
              value={form.measurementMode}
              onChange={(value) => set('measurementMode', value)}
              options={[{ value: 'existing', label: 'Existing version' }, { value: 'new', label: 'Capture new' }]}
            />
          </div>
          {!form.customerId ? <p className="small muted" style={{ marginTop: 12 }}>Choose a client to see their measurement profiles.</p> : profilesLoading ? <LoadingBlock lines={3} /> : form.measurementMode === 'existing' ? (
            profiles.length ? (
              <div className="form-grid" style={{ marginTop: 12 }}>
                <Field label="Profile" required>
                  <select className="select" value={form.profileId} onChange={(event) => {
                    const profile = profiles.find((entry) => entry._id === event.target.value);
                    set('profileId', event.target.value);
                    set('version', profile?.currentVersion ? String(profile.currentVersion) : '');
                  }}>
                    <option value="">Select {form.garmentType.toLowerCase()} profile</option>
                    {profiles.map((profile) => <option key={profile._id} value={profile._id}>v{profile.currentVersion} · {profile.versions?.length || 0} version{(profile.versions?.length || 0) === 1 ? '' : 's'} · {date(profile.updatedAt)}</option>)}
                  </select>
                </Field>
                <Field label="Version" required>
                  <select className="select" value={form.version} onChange={(event) => set('version', event.target.value)} disabled={!selectedProfile}>
                    <option value="">Choose version</option>
                    {(selectedProfile?.versions || []).map((version) => <option key={version.version} value={version.version}>v{version.version} · {version.fitPreference} · {date(version.recordedAt)}</option>)}
                  </select>
                </Field>
              </div>
            ) : (
              <div className="notice-banner" style={{ marginTop: 12 }}>This client has no {form.garmentType.toLowerCase()} profile. Switch to “Capture new” to take measurements now.</div>
            )
          ) : (
            <div className="stack" style={{ marginTop: 12 }}>
              <div className="form-grid form-grid--3">
                <Field label="Unit">
                  <select className="select" value={form.unit} onChange={(event) => set('unit', event.target.value)}>
                    <option value="inch">Inches</option>
                    <option value="cm">Centimetres</option>
                  </select>
                </Field>
                <Field label="Fit">
                  <select className="select" value={form.fitPreference} onChange={(event) => set('fitPreference', event.target.value)}>
                    {['Classic', 'Relaxed', 'Clean and close', 'Structured', 'Soft'].map((fit) => <option key={fit} value={fit}>{fit}</option>)}
                  </select>
                </Field>
                <Field label="Fitter's note">
                  <input className="input" value={form.measureNotes} onChange={(event) => set('measureNotes', event.target.value)} placeholder="Optional" />
                </Field>
              </div>
              <div className="form-grid form-grid--3">
                {GARMENT_FIELDS[form.garmentType].map(([key, label]) => (
                  <Field key={key} label={label}>
                    <input className="input" type="number" min="0" step="0.1" value={measureValues[key] ?? ''} onChange={(event) => setMeasure(key, event.target.value)} placeholder="—" />
                  </Field>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="form-grid form-grid--3">
          <Field label="Cloth" hint={has('fabrics.view') ? 'Optional. Reserves metres from a roll.' : 'Cloth requires fabric permission.'}>
            <select className="select" value={form.fabricId} onChange={(event) => { set('fabricId', event.target.value); set('rollId', ''); }} disabled={!has('fabrics.view')}>
              <option value="">No cloth linked</option>
              {fabrics.map((fabric) => <option key={fabric._id} value={fabric._id}>{fabric.name} · {fabric.color}</option>)}
            </select>
          </Field>
          <Field label="Roll" hint={form.fabricId ? (rollsLoading ? 'Reading rolls…' : `${rolls.length} roll${rolls.length === 1 ? '' : 's'} with balance`) : 'Choose cloth first'}>
            <select className="select" value={form.rollId} onChange={(event) => set('rollId', event.target.value)} disabled={!form.fabricId || !rolls.length}>
              <option value="">Select roll</option>
              {rolls.map((roll) => <option key={roll._id} value={roll._id}>{roll.rollNumber} · {roll.availableQty}m available</option>)}
            </select>
          </Field>
          <Field label="Metres to reserve" hint={selectedRoll ? `${selectedRoll.availableQty}m available on the roll` : ''}>
            <input className="input" type="number" min="0.1" step="0.1" value={form.fabricMeters} onChange={(event) => set('fabricMeters', event.target.value)} disabled={!form.rollId} />
          </Field>
          <Field label="Tailor" hint={tailors.length ? 'Skilled for this garment' : `No tailor is skilled for ${form.garmentType.toLowerCase()}`}>
            <select className="select" value={form.tailorId} onChange={(event) => set('tailorId', event.target.value)}>
              <option value="">Atelier queue</option>
              {tailors.map((tailor) => <option key={tailor._id} value={tailor._id}>{tailor.name} · {tailor.activeJobs}/{tailor.capacity} active</option>)}
            </select>
          </Field>
          <Field label="Promised delivery" required>
            <input className="input" type="date" value={form.deliveryDate} onChange={(event) => set('deliveryDate', event.target.value)} required />
          </Field>
          <Field label="Priority note">
            <input className="input" value={form.instructions} onChange={(event) => set('instructions', event.target.value)} placeholder="Delivery instructions, monogram, turn-up…" />
          </Field>
        </div>

        <div className="form-grid form-grid--3">
          <Field label="Commission price ₹" required>
            <input className="input" type="number" min="1" step="1" value={form.price} onChange={(event) => set('price', event.target.value)} required />
          </Field>
          <Field label="Discount %">
            <input className="input" type="number" min="0" max="100" step="0.5" value={form.discountPercent} onChange={(event) => set('discountPercent', event.target.value)} />
          </Field>
          <Field label="Advance collected ₹">
            <input className="input" type="number" min="0" step="1" value={form.advance} onChange={(event) => set('advance', event.target.value)} />
          </Field>
          <Field label="Payment mode">
            <select className="select" value={form.paymentMode} onChange={(event) => set('paymentMode', event.target.value)}>
              {['cash', 'upi', 'card', 'bank_transfer'].map((mode) => <option key={mode} value={mode}>{titleCase(mode)}</option>)}
            </select>
          </Field>
          <Field label="Payment reference">
            <input className="input" value={form.paymentReference} onChange={(event) => set('paymentReference', event.target.value)} placeholder="Optional" />
          </Field>
          <Field label="Commission total">
            <div className="input" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span>{money(totalPaise)}</span>
              <span className="tiny faint">Balance {money(Math.max(0, totalPaise - Math.round((Number(form.advance) || 0) * 100)))}</span>
            </div>
          </Field>
        </div>

        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}
