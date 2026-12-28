import { useState } from 'react';
import { post } from '../lib/api';
import { money, titleCase } from '../lib/format';
import { Field, Modal, Spinner } from './ui';

const METHODS = ['cash', 'upi', 'card', 'bank_transfer'];

export function ExpenseModal({ categories, suppliers, onClose, onSaved, onError }) {
  const [form, setForm] = useState({
    category: 'other',
    amount: '',
    date: new Date().toISOString().slice(0, 10),
    paymentMethod: 'bank_transfer',
    payee: '',
    reference: '',
    notes: '',
    supplierId: '',
  });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const categoryOptions = categories?.length ? categories : ['rent', 'salaries', 'tailor_payout', 'materials', 'utilities', 'marketing', 'maintenance', 'travel', 'software', 'professional_fees', 'other'];

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await post('/finance/expenses', {
        category: form.category,
        amount: Math.round((Number(form.amount) || 0) * 100),
        date: new Date(`${form.date}T12:00:00`).toISOString(),
        paymentMethod: form.paymentMethod,
        payee: form.payee.trim(),
        reference: form.reference,
        notes: form.notes,
        supplierId: form.supplierId || null,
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
    <Modal open onClose={onClose} size="modal--wide" title="Record an expense" description="Every expense reduces the operating result for the selected period." footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="expense-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Post expense</button>
      </>
    }>
      <form id="expense-form" className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Category" required>
            <select className="select" value={form.category} onChange={(event) => set('category', event.target.value)} required>
              {categoryOptions.map((category) => <option key={category} value={category}>{titleCase(category)}</option>)}
            </select>
          </Field>
          <Field label="Amount ₹" required><input className="input" type="number" min="1" step="1" value={form.amount} onChange={(event) => set('amount', event.target.value)} required /></Field>
          <Field label="Date" required><input className="input" type="date" value={form.date} onChange={(event) => set('date', event.target.value)} required /></Field>
          <Field label="Payment method"><select className="select" value={form.paymentMethod} onChange={(event) => set('paymentMethod', event.target.value)}>{METHODS.map((method) => <option key={method} value={method}>{titleCase(method)}</option>)}</select></Field>
          <Field label="Payee" required className="span-2"><input className="input" value={form.payee} onChange={(event) => set('payee', event.target.value)} placeholder="Landlord, electricity board, tailor, agency…" required /></Field>
          <Field label="Reference"><input className="input" value={form.reference} onChange={(event) => set('reference', event.target.value)} /></Field>
          <Field label="Supplier" hint="Optional. Link a supplier bill.">
            <select className="select" value={form.supplierId} onChange={(event) => set('supplierId', event.target.value)}>
              <option value="">No supplier</option>
              {suppliers.map((supplier) => <option key={supplier._id} value={supplier._id}>{supplier.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Notes"><textarea className="textarea" rows={2} value={form.notes} onChange={(event) => set('notes', event.target.value)} /></Field>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}

export function SupplierPaymentModal({ supplier, onClose, onSaved, onError }) {
  const [amount, setAmount] = useState((supplier.outstanding / 100).toFixed(2));
  const [method, setMethod] = useState('bank_transfer');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    const paise = Math.round((Number(amount) || 0) * 100);
    if (paise > supplier.outstanding) { setFormError('The payment exceeds the outstanding balance.'); return; }
    setBusy(true);
    try {
      await post('/finance/supplier-payments', {
        supplierId: supplier.supplierId || supplier._id,
        amount: paise,
        method,
        reference,
        notes,
        date: new Date(`${date}T12:00:00`).toISOString(),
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
    <Modal open onClose={onClose} title="Pay supplier" description={`${supplier.name} · ${money(supplier.outstanding)} outstanding`} footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="supplier-payment-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Post payment</button>
      </>
    }>
      <form id="supplier-payment-form" className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Amount ₹" required><input className="input" type="number" min="0.01" step="0.01" max={(supplier.outstanding / 100).toFixed(2)} value={amount} onChange={(event) => setAmount(event.target.value)} required /></Field>
          <Field label="Method"><select className="select" value={method} onChange={(event) => setMethod(event.target.value)}>{METHODS.map((entry) => <option key={entry} value={entry}>{titleCase(entry)}</option>)}</select></Field>
          <Field label="Date"><input className="input" type="date" value={date} onChange={(event) => setDate(event.target.value)} /></Field>
          <Field label="Reference"><input className="input" value={reference} onChange={(event) => setReference(event.target.value)} /></Field>
        </div>
        <Field label="Notes"><input className="input" value={notes} onChange={(event) => setNotes(event.target.value)} /></Field>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}

export function TailorPayoutModal({ tailors, onClose, onSaved, onError }) {
  const [form, setForm] = useState({
    tailorId: tailors[0]?._id || '',
    amount: '',
    method: 'bank_transfer',
    date: new Date().toISOString().slice(0, 10),
    reference: '',
    notes: '',
    periodFrom: '',
    periodTo: '',
  });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event) => {
    event.preventDefault();
    if (!form.tailorId) {
      setFormError('Choose the tailor receiving this payout.');
      return;
    }
    setBusy(true);
    try {
      await post('/finance/tailor-payouts', {
        tailorId: form.tailorId,
        amount: Math.round((Number(form.amount) || 0) * 100),
        method: form.method,
        date: new Date(`${form.date}T12:00:00`).toISOString(),
        reference: form.reference,
        notes: form.notes,
        periodFrom: form.periodFrom ? new Date(`${form.periodFrom}T12:00:00`).toISOString() : null,
        periodTo: form.periodTo ? new Date(`${form.periodTo}T12:00:00`).toISOString() : null,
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
    <Modal open onClose={onClose} title="Record a tailor payout" description="The payout is written to the per-tailor ledger and to house expenses." footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="tailor-payout-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Post payout</button>
      </>
    }>
      <form id="tailor-payout-form" className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Tailor" required>
            <select className="select" value={form.tailorId} onChange={(event) => set('tailorId', event.target.value)} required>
              <option value="">Choose tailor</option>
              {tailors.map((tailor) => <option key={tailor._id} value={tailor._id}>{tailor.name}</option>)}
            </select>
          </Field>
          <Field label="Amount ₹" required><input className="input" type="number" min="1" step="1" value={form.amount} onChange={(event) => set('amount', event.target.value)} required /></Field>
          <Field label="Method"><select className="select" value={form.method} onChange={(event) => set('method', event.target.value)}>{METHODS.map((entry) => <option key={entry} value={entry}>{titleCase(entry)}</option>)}</select></Field>
          <Field label="Date" required><input className="input" type="date" value={form.date} onChange={(event) => set('date', event.target.value)} required /></Field>
          <Field label="Period from"><input className="input" type="date" value={form.periodFrom} onChange={(event) => set('periodFrom', event.target.value)} /></Field>
          <Field label="Period to"><input className="input" type="date" value={form.periodTo} onChange={(event) => set('periodTo', event.target.value)} /></Field>
          <Field label="Reference" className="span-2"><input className="input" value={form.reference} onChange={(event) => set('reference', event.target.value)} placeholder="Bank reference, voucher number…" /></Field>
        </div>
        <Field label="Notes"><textarea className="textarea" rows={2} value={form.notes} onChange={(event) => set('notes', event.target.value)} placeholder="Piece-work, period, job cards…" /></Field>
        <div className="notice-banner">A matching tailor-payout expense is posted automatically. Use this screen instead of a generic expense for tailor payments.</div>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}

export function ClosingModal({ latest, onClose, onSaved, onError }) {
  const [form, setForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    openingCash: latest ? (latest.countedCash / 100).toFixed(2) : '',
    countedCash: '',
    notes: '',
  });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await post('/finance/daily-closing', {
        date: new Date(`${form.date}T12:00:00`).toISOString(),
        openingCash: Math.round((Number(form.openingCash) || 0) * 100),
        countedCash: Math.round((Number(form.countedCash) || 0) * 100),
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
    <Modal open onClose={onClose} title="Close the day" description="Cash receipts, refunds and cash expenses are computed by the server for this date." footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="closing-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Post closing</button>
      </>
    }>
      <form id="closing-form" className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Date" required><input className="input" type="date" value={form.date} onChange={(event) => set('date', event.target.value)} required /></Field>
          <Field label="Opening cash ₹"><input className="input" type="number" min="0" step="0.01" value={form.openingCash} onChange={(event) => set('openingCash', event.target.value)} /></Field>
          <Field label="Counted cash ₹" required><input className="input" type="number" min="0" step="0.01" value={form.countedCash} onChange={(event) => set('countedCash', event.target.value)} required /></Field>
          <Field label="Note"><input className="input" value={form.notes} onChange={(event) => set('notes', event.target.value)} placeholder="Count witnessed by…" /></Field>
        </div>
        <div className="notice-banner">One closing per day. A duplicate date is refused by the server.</div>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}
