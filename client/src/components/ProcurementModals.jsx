import { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { patch, post } from '../lib/api';
import { money, titleCase } from '../lib/format';
import { Field, Modal, Spinner } from './ui';

export function SupplierModal({ supplier, onClose, onSaved, onError }) {
  const [form, setForm] = useState({
    name: supplier?.name || '',
    code: supplier?.code || '',
    gstin: supplier?.gstin || '',
    contactPerson: supplier?.contactPerson || '',
    mobile: supplier?.mobile || '',
    email: supplier?.email || '',
    address: supplier?.address || '',
    city: supplier?.city || '',
    state: supplier?.state || '',
    stateCode: supplier?.stateCode || '',
    pincode: supplier?.pincode || '',
    fabricSupplier: supplier?.fabricSupplier ?? true,
    notes: supplier?.notes || '',
    active: supplier?.active !== false,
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
      gstin: form.gstin.trim().toUpperCase(),
      contactPerson: form.contactPerson,
      mobile: form.mobile,
      email: form.email,
      address: form.address,
      city: form.city,
      state: form.state,
      stateCode: form.stateCode,
      pincode: form.pincode,
      fabricSupplier: form.fabricSupplier,
      notes: form.notes,
      active: form.active,
    };
    try {
      const { data } = supplier ? await patch(`/procurement/suppliers/${supplier._id}`, payload) : await post('/procurement/suppliers', payload);
      onSaved(data.supplier);
    } catch (error) {
      setFormError(error.message);
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} size="modal--wide" title={supplier ? 'Edit supplier' : 'Add a supplier'} description="GSTIN, contact and outstanding are held against the supplier ledger." footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="supplier-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} {supplier ? 'Save supplier' : 'Add supplier'}</button>
      </>
    }>
      <form id="supplier-form" className="stack" onSubmit={submit}>
        <div className="form-grid form-grid--3">
          <Field label="Supplier name" required className="span-2"><input className="input" value={form.name} onChange={(event) => set('name', event.target.value)} required /></Field>
          <Field label="Code" hint="Leave blank to generate."><input className="input" value={form.code} onChange={(event) => set('code', event.target.value.toUpperCase())} /></Field>
          <Field label="GSTIN"><input className="input" value={form.gstin} onChange={(event) => set('gstin', event.target.value.toUpperCase())} maxLength={15} /></Field>
          <Field label="Contact person"><input className="input" value={form.contactPerson} onChange={(event) => set('contactPerson', event.target.value)} /></Field>
          <Field label="Mobile"><input className="input" value={form.mobile} onChange={(event) => set('mobile', event.target.value)} /></Field>
          <Field label="Email"><input className="input" type="email" value={form.email} onChange={(event) => set('email', event.target.value)} /></Field>
          <Field label="Address" className="span-2"><input className="input" value={form.address} onChange={(event) => set('address', event.target.value)} /></Field>
          <Field label="City"><input className="input" value={form.city} onChange={(event) => set('city', event.target.value)} /></Field>
          <Field label="State"><input className="input" value={form.state} onChange={(event) => set('state', event.target.value)} /></Field>
          <Field label="State code"><input className="input" value={form.stateCode} onChange={(event) => set('stateCode', event.target.value.replace(/\D/g, '').slice(0, 2))} /></Field>
          <Field label="Pincode"><input className="input" value={form.pincode} onChange={(event) => set('pincode', event.target.value.replace(/\D/g, '').slice(0, 6))} /></Field>
          <Field label="Notes" className="span-2"><input className="input" value={form.notes} onChange={(event) => set('notes', event.target.value)} /></Field>
        </div>
        <div className="row" style={{ gap: 18 }}>
          <label className="check"><input type="checkbox" checked={form.fabricSupplier} onChange={(event) => set('fabricSupplier', event.target.checked)} /> Fabric supplier</label>
          <label className="check"><input type="checkbox" checked={form.active} onChange={(event) => set('active', event.target.checked)} /> Active supplier</label>
        </div>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}

export function PurchaseOrderModal({ suppliers, products, defaultSupplier, onClose, onSaved, onError }) {
  const [supplierId, setSupplierId] = useState(defaultSupplier || '');
  const [expectedDate, setExpectedDate] = useState(() => {
    const next = new Date();
    next.setDate(next.getDate() + 14);
    return next.toISOString().slice(0, 10);
  });
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState([{ productId: '', variantId: '', quantity: '1', unitCost: '' }]);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const setLine = (index, key, value) => setLines((current) => current.map((line, position) => (
    position === index ? { ...line, [key]: value, ...(key === 'productId' ? { variantId: '' } : {}) } : line
  )));
  const addLine = () => setLines((current) => [...current, { productId: '', variantId: '', quantity: '1', unitCost: '' }]);
  const removeLine = (index) => setLines((current) => current.filter((_, position) => position !== index));
  const productFor = (id) => products.find((product) => product._id === id);

  const total = useMemo(() => lines.reduce((sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.unitCost) || 0), 0), [lines]);

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    if (!supplierId) { setFormError('Choose the supplier.'); return; }
    const valid = lines.filter((line) => line.productId && line.variantId && Number(line.quantity) > 0 && Number(line.unitCost) >= 0);
    if (!valid.length) { setFormError('Add at least one complete purchase line.'); return; }
    setBusy(true);
    try {
      const { data } = await post('/procurement/purchases', {
        supplierId,
        expectedDate: new Date(`${expectedDate}T12:00:00`).toISOString(),
        items: valid.map((line) => ({
          productId: line.productId,
          variantId: line.variantId,
          quantity: Number(line.quantity),
          unitCost: Math.round((Number(line.unitCost) || 0) * 100),
        })),
        notes,
      });
      onSaved(data.purchaseOrder);
    } catch (error) {
      setFormError(error.message);
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} size="modal--xl" title="Raise a purchase order" description="Stock is only added when the order is received. Over-receipt is refused." footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="po-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Raise order · {money(Math.round(total * 100))}</button>
      </>
    }>
      <form id="po-form" className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Supplier" required>
            <select className="select" value={supplierId} onChange={(event) => setSupplierId(event.target.value)} required>
              <option value="">Select supplier</option>
              {suppliers.filter((supplier) => supplier.active).map((supplier) => <option key={supplier._id} value={supplier._id}>{supplier.name} · {supplier.code}</option>)}
            </select>
          </Field>
          <Field label="Expected date" required><input className="input" type="date" value={expectedDate} onChange={(event) => setExpectedDate(event.target.value)} required /></Field>
        </div>

        <div className="section-title"><h2>Purchase lines</h2><span>{lines.length} line{lines.length === 1 ? '' : 's'}</span></div>
        <div className="stack-sm">
          {lines.map((line, index) => {
            const product = productFor(line.productId);
            const variants = product?.variants || [];
            return (
              <div className="card card--pad card--quiet" key={index}>
                <div className="form-grid form-grid--3">
                  <Field label="Product">
                    <select className="select" value={line.productId} onChange={(event) => setLine(index, 'productId', event.target.value)}>
                      <option value="">Select product</option>
                      {products.map((entry) => <option key={entry._id} value={entry._id}>{entry.name} · {entry.code}</option>)}
                    </select>
                  </Field>
                  <Field label="Variant">
                    <select className="select" value={line.variantId} onChange={(event) => setLine(index, 'variantId', event.target.value)} disabled={!product}>
                      <option value="">Select variant</option>
                      {variants.map((variant) => <option key={variant._id} value={variant._id}>{variant.sku} · {variant.size}/{variant.color}</option>)}
                    </select>
                  </Field>
                  <Field label="Quantity">
                    <input className="input" type="number" min="1" value={line.quantity} onChange={(event) => setLine(index, 'quantity', event.target.value)} />
                  </Field>
                  <Field label="Unit cost ₹" hint="Entered in rupees, stored in paise.">
                    <input className="input" type="number" min="0" step="1" value={line.unitCost} onChange={(event) => setLine(index, 'unitCost', event.target.value)} />
                  </Field>
                  <Field label="Line total">
                    <div className="input" style={{ display: 'flex', alignItems: 'center' }}>{money(Math.round((Number(line.quantity) || 0) * (Number(line.unitCost) || 0) * 100))}</div>
                  </Field>
                  <div className="row" style={{ alignItems: 'flex-end', justifyContent: 'flex-end' }}>
                    <button type="button" className="btn btn--danger btn--sm" onClick={() => removeLine(index)} disabled={lines.length === 1}><Trash2 size={12} /> Remove</button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <button type="button" className="btn btn--ghost btn--sm" onClick={addLine} style={{ alignSelf: 'flex-start' }}><Plus size={13} /> Add line</button>
        <Field label="Order notes"><input className="input" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Delivery instructions, reference, season…" /></Field>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}

export function ReceiveModal({ purchaseOrder, onClose, onSaved, onError }) {
  const outstanding = purchaseOrder.items.filter((line) => line.receivedQty < line.quantity);
  const [quantities, setQuantities] = useState(() => Object.fromEntries(outstanding.map((line) => [line._id, String(line.quantity - line.receivedQty)])));
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    const items = Object.entries(quantities)
      .map(([lineId, value]) => ({ lineId, quantity: Number(value) }))
      .filter((item) => item.quantity > 0);
    if (!items.length) { setFormError('Enter at least one quantity to receive.'); return; }
    setBusy(true);
    try {
      await post(`/procurement/purchases/${purchaseOrder._id}/receive`, { items, notes });
      onSaved();
    } catch (error) {
      setFormError(error.message);
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} size="modal--wide" title="Receive goods" description={`${purchaseOrder.poNumber} · ${purchaseOrder.supplierSnapshot?.name}`} footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="receive-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Post receipt</button>
      </>
    }>
      <form id="receive-form" className="stack" onSubmit={submit}>
        <div className="table-wrap">
          <table className="table table--mini">
            <thead><tr><th>Piece</th><th className="num">Ordered</th><th className="num">Already received</th><th className="num">Remaining</th><th>Receiving now</th></tr></thead>
            <tbody>
              {outstanding.map((line) => {
                const remaining = line.quantity - line.receivedQty;
                return (
                  <tr key={line._id}>
                    <td><strong>{line.name}</strong><div className="tiny faint">{line.sku} · {line.size}/{line.color}</div></td>
                    <td className="num">{line.quantity}</td>
                    <td className="num">{line.receivedQty}</td>
                    <td className="num">{remaining}</td>
                    <td style={{ width: 100 }}><input className="input input--sm" type="number" min="0" max={remaining} value={quantities[line._id] ?? ''} onChange={(event) => setQuantities((current) => ({ ...current, [line._id]: event.target.value }))} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Field label="Receipt notes"><input className="input" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Condition, short delivery, invoice reference…" /></Field>
        <div className="notice-banner">Receiving posts stock movements and a goods receipt note. A partial receipt leaves the purchase order open.</div>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}
