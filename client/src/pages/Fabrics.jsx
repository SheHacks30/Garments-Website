import { lazy, Suspense, useMemo, useState } from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Layers, PackagePlus, Pencil, Plus, Rotate3D, Scissors, Truck } from 'lucide-react';
import { buildQuery, get, patch, post } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { date, money, titleCase } from '../lib/format';
import { fabricImage } from '../lib/imagery';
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

const Fabric3DModal = lazy(() => import('../components/Fabric3DModal'));

const FABRIC_TYPES = ['Wool', 'Linen', 'Cotton', 'Silk', 'Cashmere', 'Blend', 'Other'];
const PATTERNS = ['solid', 'stripe', 'check', 'herringbone', 'texture'];

function swatchStyle(fabric) {
  const base = fabric.colorHex || '#2d302b';
  const overlay = {
    solid: 'none',
    stripe: 'repeating-linear-gradient(90deg, transparent 0 13px, rgba(255,255,255,0.22) 13px 15px)',
    check: 'repeating-linear-gradient(90deg, transparent 0 18px, rgba(255,255,255,0.18) 18px 20px), repeating-linear-gradient(0deg, transparent 0 18px, rgba(0,0,0,0.16) 18px 20px)',
    herringbone: 'repeating-linear-gradient(45deg, transparent 0 8px, rgba(255,255,255,0.15) 8px 10px), repeating-linear-gradient(-45deg, transparent 0 8px, rgba(0,0,0,0.12) 8px 10px)',
    texture: 'repeating-linear-gradient(115deg, rgba(255,255,255,0.08) 0 1px, transparent 1px 4px)',
  }[fabric.pattern || 'solid'];
  return { '--swatch': base, backgroundImage: overlay };
}

export default function Fabrics() {
  const { has } = useAuth();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [fabricType, setFabricType] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [editFabric, setEditFabric] = useState(null);
  const [rollOpen, setRollOpen] = useState(false);
  const [useRoll, setUseRoll] = useState(null);
  const [view3d, setView3d] = useState(false);
  const debounced = useDebounced(search, 280);
  const selectedId = params.get('fabric');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['fabrics', page, debounced, fabricType],
    queryFn: async () => (await get(`/fabrics${buildQuery({ page, limit: 12, q: debounced, fabricType })}`)).data,
    placeholderData: keepPreviousData,
  });

  const { data: detail, isLoading: detailLoading } = useQuery({
    queryKey: ['fabric', selectedId],
    queryFn: async () => (await get(`/fabrics/${selectedId}`)).data,
    enabled: Boolean(selectedId),
  });

  const { data: supplierData } = useQuery({
    queryKey: ['suppliers'],
    queryFn: async () => (await get('/procurement/suppliers')).data,
    enabled: has('suppliers.view'),
    staleTime: 120_000,
  });

  const { data: orderData } = useQuery({
    queryKey: ['tailoring', 'fabric-use'],
    queryFn: async () => (await get('/tailoring?limit=100')).data,
    enabled: has('tailoring.view'),
    staleTime: 60_000,
  });

  const items = data?.items || [];
  const summary = data?.summary || {};
  const suppliers = supplierData?.items || [];
  const orders = orderData?.items || [];
  const fabric = detail?.fabric;
  const rolls = detail?.rolls || [];
  const movements = detail?.movements || [];

  const closeDetail = () => {
    const next = new URLSearchParams(params);
    next.delete('fabric');
    setParams(next, { replace: true });
  };
  const openDetail = (id) => {
    const next = new URLSearchParams(params);
    next.set('fabric', id);
    setParams(next);
  };

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['fabrics'] });
    queryClient.invalidateQueries({ queryKey: ['fabric', selectedId] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const types = useMemo(() => [...new Set([...FABRIC_TYPES, ...items.map((item) => item.fabricType).filter(Boolean)])], [items]);

  return (
    <div className="page">
      <PageHeader
        eyebrow="The Atelier · Cloth"
        title={<>The cloth <em>library.</em></>}
        description="Bolts, rolls and lots. Availability is held in metres; reservations, issues, consumption and wastage are tracked on each roll."
        actions={has('fabrics.manage') ? <button type="button" className="btn btn--primary" onClick={() => setCreateOpen(true)}><Plus size={14} /> New fabric</button> : null}
      />

      <div className="stat-grid">
        <Stat label="Available cloth" value={`${Number(summary.availableQty || 0).toFixed(1)}m`} foot={`${summary.rollCount || 0} rolls in the library`} icon={Layers} />
        <Stat label="Reserved" value={`${Number(summary.reservedQty || 0).toFixed(1)}m`} foot="Held for commissions" icon={Scissors} />
        <Stat label="Consumed" value={`${Number(summary.consumedQty || 0).toFixed(1)}m`} foot={`${Number(summary.wastageQty || 0).toFixed(2)}m wastage recorded`} icon={Scissors} />
        <Stat label="Stock value" value={money(summary.stockValue || 0)} foot="At landed cost" icon={Truck} />
      </div>

      <div className="card card--flush">
        <div className="filters">
          <div className="toolbar">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Fabric name, code, colour or composition…" className="grow" />
            <select className="select input--sm" value={fabricType} onChange={(event) => { setFabricType(event.target.value); setPage(1); }} aria-label="Fabric type" style={{ width: 160 }}>
              <option value="">All cloth types</option>
              {types.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </div>
          <span className="tiny faint">{data?.meta ? `${data.meta.total} fabric${data.meta.total === 1 ? '' : 's'}` : 'Reading the cloth room…'}</span>
        </div>
      </div>

      {isLoading ? <div className="card"><LoadingBlock lines={8} /></div> : error ? (
        <div className="card"><ErrorState error={error} onRetry={refetch} /></div>
      ) : !items.length ? (
        <div className="card"><EmptyState title="No cloth in this view" description="Adjust the filters or add the first fabric to the library." icon={Layers} /></div>
      ) : (
        <div className="fabric-grid">
          {items.map((entry) => (
            <article key={entry._id} className="fabric-card" role="button" tabIndex={0} onClick={() => openDetail(entry._id)} onKeyDown={(event) => { if (event.key === 'Enter') openDetail(entry._id); }}>
              <div className="fabric-card__swatch" style={swatchStyle(entry)}>
                <img src={fabricImage(entry)} alt={`${entry.name} cloth`} loading="lazy" className="fabric-card__photo" />
                <span className="fabric-card__shade" />
                <span className="fabric-card__code">{entry.code}</span>
              </div>
              <div className="fabric-card__body">
                <div className="row between">
                  <span className="eyebrow">{entry.fabricType}</span>
                  {entry.low ? <span className="badge badge--clay">Low</span> : null}
                </div>
                <h3>{entry.name}</h3>
                <p>{entry.color} · {entry.widthCm}cm · {entry.rollCount || 0} roll{entry.rollCount === 1 ? '' : 's'}</p>
                <p style={{ color: 'var(--ivory-dim)' }}>{entry.composition || 'Composition not recorded'}</p>
                <div className="fabric-card__meta">
                  <span>{Number(entry.availableQty || 0).toFixed(1)}m available</span>
                  <span>{money(entry.costPerMetre)}/m</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {data?.meta?.pages > 1 ? <div className="card card--flush"><Pagination meta={data.meta} page={page} onPage={setPage} /></div> : null}

      <Drawer
        open={Boolean(selectedId)}
        onClose={closeDetail}
        size="drawer--wide"
        title={fabric?.name || 'Reading the cloth…'}
        description={fabric ? `${fabric.code} · ${fabric.color} · ${fabric.fabricType}` : ''}
        footer={fabric ? (
          <>
            <button type="button" className="btn btn--ghost" onClick={() => setView3d(true)}><Rotate3D size={13} /> 3D drape</button>
            {has('fabrics.manage') ? <button type="button" className="btn btn--ghost" onClick={() => setEditFabric(fabric)}><Pencil size={13} /> Edit fabric</button> : null}
            {has('fabrics.manage') ? <button type="button" className="btn btn--primary" onClick={() => setRollOpen(true)}><PackagePlus size={13} /> Receive roll</button> : null}
            <button type="button" className="btn btn--quiet" onClick={closeDetail}>Close</button>
          </>
        ) : null}
      >
        {detailLoading ? <LoadingBlock lines={9} /> : fabric ? (
          <div className="stack">
            <div className="fabric-detail-photo">
              <img src={fabricImage(fabric)} alt={`${fabric.name} cloth detail`} />
              <span className="fabric-detail-photo__shade" />
              <div><span className="eyebrow">{fabric.code} · {fabric.fabricType}</span><strong>{fabric.color}</strong></div>
            </div>
            <div className="meta-grid">
              <div><span>Composition</span><strong>{fabric.composition || '—'}</strong></div>
              <div><span>Width</span><strong>{fabric.widthCm} cm</strong></div>
              <div><span>Supplier</span><strong>{fabric.supplierName || '—'}</strong></div>
              <div><span>HSN / GST</span><strong>{fabric.hsn || '—'} · {fabric.gstRate}%</strong></div>
              <div><span>Cost</span><strong>{money(fabric.costPerMetre)}/m</strong></div>
              <div><span>Retail</span><strong>{money(fabric.sellingPricePerMetre)}/m</strong></div>
              <div><span>Reorder level</span><strong>{fabric.reorderLevel}m</strong></div>
              <div><span>Pattern</span><strong>{titleCase(fabric.pattern)}</strong></div>
            </div>
            {fabric.notes ? <p className="small muted">{fabric.notes}</p> : null}

            <div className="card card--flush">
              <div className="card__head"><h3>Rolls</h3><span>{rolls.length} in stock</span></div>
              <div className="stack" style={{ padding: '4px 16px 14px' }}>
                {rolls.length ? rolls.map((roll) => {
                  const reconcilable = Math.max(0, Number(roll.issuedQty || 0) - Number(roll.consumedQty || 0) - Number(roll.wastageQty || 0));
                  return (
                    <div className="roll-row" key={roll._id}>
                      <div>
                        <strong>{roll.rollNumber}</strong>
                        <span>Lot {roll.lotNumber} · received {date(roll.receivedAt)}</span>
                        <div className="meter-bar" style={{ maxWidth: 220 }}><i style={{ width: `${Math.min(100, (roll.availableQty / Math.max(1, roll.purchasedQty)) * 100)}%` }} /></div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <strong style={{ display: 'block', fontSize: 11 }}>{Number(roll.availableQty).toFixed(1)}m free</strong>
                        <span>{Number(roll.reservedQty).toFixed(1)} reserved · {Number(roll.issuedQty).toFixed(1)} issued</span>
                        {has('fabrics.manage') && reconcilable > 0.0001 ? (
                          <button type="button" className="btn btn--quiet btn--sm" style={{ marginTop: 5 }} onClick={() => setUseRoll(roll)}>Record use</button>
                        ) : has('fabrics.manage') ? (
                          <span className="tiny faint" style={{ display: 'block', marginTop: 5 }}>Nothing issued to reconcile</span>
                        ) : null}
                      </div>
                    </div>
                  );
                }) : <p className="small muted">No rolls have been received against this fabric.</p>}
              </div>
            </div>

            <div className="card card--flush">
              <div className="card__head"><h3>Movement history</h3><span>{movements.length} latest</span></div>
              {movements.length ? (
                <div className="table-wrap">
                  <table className="table table--mini">
                    <thead><tr><th>Type</th><th>Roll</th><th>Date</th><th>By</th><th className="num">Metres</th></tr></thead>
                    <tbody>
                      {movements.map((movement) => (
                        <tr key={movement._id}><td><StatusBadge status={movement.type} /></td><td className="small muted">{movement.rollNumber}</td><td className="small muted">{date(movement.createdAt)}</td><td className="small muted">{movement.createdByName}</td><td className="num">{movement.quantity}m</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <EmptyState title="No movements" description="Receipts, reservations and consumption will appear here." icon={Layers} />}
            </div>
          </div>
        ) : <EmptyState title="Fabric unavailable" description="The cloth record could not be read." icon={Layers} />}
      </Drawer>

      {createOpen || editFabric ? (
        <FabricModal
          fabric={editFabric}
          suppliers={suppliers}
          canUseSuppliers={has('suppliers.view')}
          onClose={() => { setCreateOpen(false); setEditFabric(null); }}
          onSaved={(saved) => {
            setCreateOpen(false); setEditFabric(null); invalidate();
            success(editFabric ? 'Fabric updated' : 'Fabric added', `${saved.name} is now in the cloth library.`);
          }}
          onError={toastError}
        />
      ) : null}

      {rollOpen && fabric ? (
        <RollModal
          fabric={fabric}
          suppliers={suppliers}
          canUseSuppliers={has('suppliers.view')}
          onClose={() => setRollOpen(false)}
          onSaved={() => { setRollOpen(false); invalidate(); success('Roll received', 'The cloth balance has been increased.'); }}
          onError={toastError}
        />
      ) : null}

      {useRoll ? (
        <UseModal
          roll={useRoll}
          fabric={fabric}
          orders={orders}
          onClose={() => setUseRoll(null)}
          onSaved={() => { setUseRoll(null); invalidate(); success('Cloth use recorded', 'Consumption or wastage has been written to the roll.'); }}
          onError={toastError}
        />
      ) : null}

      {view3d && fabric ? (
        <Suspense fallback={null}>
          <Fabric3DModal fabric={fabric} image={fabricImage(fabric)} onClose={() => setView3d(false)} />
        </Suspense>
      ) : null}
    </div>
  );
}

function FabricModal({ fabric, suppliers, canUseSuppliers, onClose, onSaved, onError }) {
  const [form, setForm] = useState({
    name: fabric?.name || '',
    code: fabric?.code || '',
    composition: fabric?.composition || '',
    color: fabric?.color || '',
    colorHex: fabric?.colorHex || '#2d302b',
    fabricType: fabric?.fabricType || 'Wool',
    widthCm: fabric?.widthCm || 150,
    unit: fabric?.unit || 'metre',
    hsn: fabric?.hsn || '',
    gstRate: fabric?.gstRate ?? 5,
    supplierId: fabric?.supplier || '',
    costPerMetre: fabric ? (fabric.costPerMetre / 100).toString() : '',
    sellingPricePerMetre: fabric ? (fabric.sellingPricePerMetre / 100).toString() : '',
    reorderLevel: fabric?.reorderLevel ?? 10,
    pattern: fabric?.pattern || 'solid',
    notes: fabric?.notes || '',
    active: fabric?.active !== false,
  });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    const payload = {
      name: form.name.trim(),
      ...(form.code.trim() ? { code: form.code.trim() } : {}),
      composition: form.composition,
      color: form.color,
      colorHex: form.colorHex,
      fabricType: form.fabricType,
      widthCm: Number(form.widthCm),
      unit: form.unit,
      hsn: form.hsn,
      gstRate: Number(form.gstRate),
      supplierId: form.supplierId || null,
      costPerMetre: Math.round((Number(form.costPerMetre) || 0) * 100),
      sellingPricePerMetre: Math.round((Number(form.sellingPricePerMetre) || 0) * 100),
      reorderLevel: Number(form.reorderLevel),
      pattern: form.pattern,
      notes: form.notes,
      active: form.active,
    };
    try {
      const { data } = fabric ? await patch(`/fabrics/${fabric._id}`, payload) : await post('/fabrics', payload);
      onSaved(data.fabric);
    } catch (error) {
      setFormError(error.message);
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} size="modal--wide" title={fabric ? 'Edit fabric' : 'Add a fabric'} description="Width, composition and landed cost live with the cloth, not the roll." footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="fabric-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} {fabric ? 'Save fabric' : 'Add fabric'}</button>
      </>
    }>
      <form id="fabric-form" className="stack" onSubmit={submit}>
        <div className="form-grid form-grid--3">
          <Field label="Fabric name" required className="span-2"><input className="input" value={form.name} onChange={(event) => set('name', event.target.value)} required /></Field>
          <Field label="Code" hint="Leave blank to generate."><input className="input" value={form.code} onChange={(event) => set('code', event.target.value.toUpperCase())} /></Field>
          <Field label="Composition"><input className="input" value={form.composition} onChange={(event) => set('composition', event.target.value)} placeholder="100% worsted wool" /></Field>
          <Field label="Colour" required><input className="input" value={form.color} onChange={(event) => set('color', event.target.value)} required /></Field>
          <Field label="Colour swatch"><input className="input" type="color" value={form.colorHex} onChange={(event) => set('colorHex', event.target.value)} style={{ padding: 4, height: 38 }} /></Field>
          <Field label="Cloth type"><select className="select" value={form.fabricType} onChange={(event) => set('fabricType', event.target.value)}>{FABRIC_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}</select></Field>
          <Field label="Pattern"><select className="select" value={form.pattern} onChange={(event) => set('pattern', event.target.value)}>{PATTERNS.map((pattern) => <option key={pattern} value={pattern}>{titleCase(pattern)}</option>)}</select></Field>
          <Field label="Width cm"><input className="input" type="number" min="30" max="400" value={form.widthCm} onChange={(event) => set('widthCm', event.target.value)} /></Field>
          <Field label="HSN"><input className="input" value={form.hsn} onChange={(event) => set('hsn', event.target.value)} /></Field>
          <Field label="GST %"><input className="input" type="number" min="0" max="100" value={form.gstRate} onChange={(event) => set('gstRate', event.target.value)} /></Field>
          <Field label="Cost per metre ₹"><input className="input" type="number" min="0" step="1" value={form.costPerMetre} onChange={(event) => set('costPerMetre', event.target.value)} /></Field>
          <Field label="Retail per metre ₹"><input className="input" type="number" min="0" step="1" value={form.sellingPricePerMetre} onChange={(event) => set('sellingPricePerMetre', event.target.value)} /></Field>
          <Field label="Reorder level m"><input className="input" type="number" min="0" step="0.5" value={form.reorderLevel} onChange={(event) => set('reorderLevel', event.target.value)} /></Field>
          <Field label="Supplier" hint={canUseSuppliers ? '' : 'Requires supplier permission.'}>
            <select className="select" value={form.supplierId} onChange={(event) => set('supplierId', event.target.value)} disabled={!canUseSuppliers}>
              <option value="">No supplier</option>
              {suppliers.map((supplier) => <option key={supplier._id} value={supplier._id}>{supplier.name}</option>)}
            </select>
          </Field>
          <Field label="Notes" className="span-2"><input className="input" value={form.notes} onChange={(event) => set('notes', event.target.value)} /></Field>
        </div>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}

function RollModal({ fabric, suppliers, canUseSuppliers, onClose, onSaved, onError }) {
  const [form, setForm] = useState({ rollNumber: '', lotNumber: '', quantity: '', costPerMetre: (fabric.costPerMetre / 100).toString(), supplierId: fabric.supplier || '', receivedAt: new Date().toISOString().slice(0, 10), notes: '' });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await post(`/fabrics/${fabric._id}/rolls`, {
        rollNumber: form.rollNumber.trim(),
        lotNumber: form.lotNumber.trim(),
        quantity: Number(form.quantity),
        costPerMetre: Math.round((Number(form.costPerMetre) || 0) * 100),
        supplierId: form.supplierId || null,
        receivedAt: new Date(`${form.receivedAt}T12:00:00`).toISOString(),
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
    <Modal open onClose={onClose} title="Receive a roll" description={`${fabric.name} · ${fabric.color}`} footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="roll-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Receive roll</button>
      </>
    }>
      <form id="roll-form" className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Roll number" required><input className="input" value={form.rollNumber} onChange={(event) => set('rollNumber', event.target.value)} required /></Field>
          <Field label="Lot number" required><input className="input" value={form.lotNumber} onChange={(event) => set('lotNumber', event.target.value)} required /></Field>
          <Field label="Metres received" required><input className="input" type="number" min="0.1" step="0.1" value={form.quantity} onChange={(event) => set('quantity', event.target.value)} required /></Field>
          <Field label="Cost per metre ₹"><input className="input" type="number" min="0" step="1" value={form.costPerMetre} onChange={(event) => set('costPerMetre', event.target.value)} /></Field>
          <Field label="Received on"><input className="input" type="date" value={form.receivedAt} onChange={(event) => set('receivedAt', event.target.value)} /></Field>
          <Field label="Supplier"><select className="select" value={form.supplierId} onChange={(event) => set('supplierId', event.target.value)} disabled={!canUseSuppliers}><option value="">Use fabric supplier</option>{suppliers.map((supplier) => <option key={supplier._id} value={supplier._id}>{supplier.name}</option>)}</select></Field>
        </div>
        <Field label="Notes"><input className="input" value={form.notes} onChange={(event) => set('notes', event.target.value)} /></Field>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}

function UseModal({ roll, fabric, orders, onClose, onSaved, onError }) {
  const [type, setType] = useState('consumption');
  const [quantity, setQuantity] = useState('');
  const [orderId, setOrderId] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const reconcilable = Math.max(0, Number(roll.issuedQty || 0) - Number(roll.consumedQty || 0) - Number(roll.wastageQty || 0));

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await post(`/fabrics/rolls/${roll._id}/use`, { type, quantity: Number(quantity), orderId: orderId || null, notes });
      onSaved();
    } catch (error) {
      setFormError(error.message);
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Record cloth use" description={`${fabric?.name} · ${roll.rollNumber} · ${Number(roll.availableQty).toFixed(1)}m free`} footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="roll-use-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Record use</button>
      </>
    }>
      <form id="roll-use-form" className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Movement"><select className="select" value={type} onChange={(event) => setType(event.target.value)}><option value="consumption">Consumption</option><option value="wastage">Wastage</option></select></Field>
          <Field label="Metres" required hint={`Up to ${reconcilable.toFixed(3)} issued metre${reconcilable === 1 ? '' : 's'} can be reconciled.`}>
            <input className="input" type="number" min="0.001" max={reconcilable} step="0.001" value={quantity} onChange={(event) => setQuantity(event.target.value)} required />
          </Field>
        </div>
        <Field label="Against commission" hint="Optional. Links the movement to a job card."><select className="select" value={orderId} onChange={(event) => setOrderId(event.target.value)}><option value="">No commission</option>{orders.filter((order) => !['delivered', 'cancelled'].includes(order.status)).map((order) => <option key={order._id} value={order._id}>{order.orderNumber} · {order.customerSnapshot?.name}</option>)}</select></Field>
        <Field label="Note"><input className="input" value={notes} onChange={(event) => setNotes(event.target.value)} /></Field>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}
