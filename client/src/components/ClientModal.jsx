import { useState } from 'react';
import { patch, post } from '../lib/api';
import { Field, Modal, Spinner } from './ui';

const CHANNELS = [
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'sms', label: 'SMS' },
  { key: 'email', label: 'Email' },
];

const emptyForm = {
  name: '',
  mobile: '',
  email: '',
  gstin: '',
  notes: '',
  preferences: '',
  line1: '',
  line2: '',
  city: 'Mumbai',
  state: 'Maharashtra',
  stateCode: '27',
  pincode: '',
  marketing: false,
  channels: [],
  birthday: '',
};

function fromCustomer(customer) {
  if (!customer) return emptyForm;
  return {
    name: customer.name || '',
    mobile: customer.mobile || '',
    email: customer.email || '',
    gstin: customer.gstin || '',
    notes: customer.notes || '',
    preferences: (customer.preferences || []).join(', '),
    line1: customer.address?.line1 || '',
    line2: customer.address?.line2 || '',
    city: customer.address?.city || '',
    state: customer.address?.state || '',
    stateCode: customer.address?.stateCode || '',
    pincode: customer.address?.pincode || '',
    marketing: Boolean(customer.consent?.marketing),
    channels: customer.consent?.channels || [],
    birthday: customer.birthday ? String(customer.birthday).slice(0, 10) : '',
  };
}

export default function ClientModal({ open, onClose, customer, onSaved }) {
  const [form, setForm] = useState(() => fromCustomer(customer));
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const toggleChannel = (channel) => setForm((current) => ({
    ...current,
    channels: current.channels.includes(channel)
      ? current.channels.filter((entry) => entry !== channel)
      : [...current.channels, channel],
  }));

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    setBusy(true);
    const payload = {
      name: form.name.trim(),
      mobile: form.mobile.trim(),
      email: form.email.trim(),
      gstin: form.gstin.trim().toUpperCase(),
      notes: form.notes,
      preferences: form.preferences.split(',').map((entry) => entry.trim()).filter(Boolean),
      address: {
        line1: form.line1,
        line2: form.line2,
        city: form.city,
        state: form.state,
        stateCode: form.stateCode,
        pincode: form.pincode,
        country: 'India',
      },
      consent: {
        marketing: form.marketing,
        channels: form.marketing ? form.channels : [],
      },
    };
    if (form.birthday) payload.birthday = form.birthday;
    try {
      const { data } = customer
        ? await patch(`/customers/${customer._id}`, payload)
        : await post('/customers', payload);
      onSaved(data.customer, Boolean(customer), data.portal);
    } catch (error) {
      setFormError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="modal--wide"
      title={customer ? 'Edit client book' : 'Open a client book'}
      description={customer ? `${customer.code} · ${customer.name}` : 'A private record for measurements, purchases and preferences.'}
      footer={
        <>
          <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="client-form" className="btn btn--primary" disabled={busy}>
            {busy ? <Spinner /> : null}
            {customer ? 'Save client' : 'Create client'}
          </button>
        </>
      }
    >
      <form id="client-form" className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Full name" required>
            <input className="input" value={form.name} onChange={(event) => set('name', event.target.value)} required minLength={2} />
          </Field>
          <Field label="Mobile" required>
            <input className="input" value={form.mobile} onChange={(event) => set('mobile', event.target.value)} required minLength={8} inputMode="tel" />
          </Field>
          <Field label="Email">
            <input className="input" type="email" value={form.email} onChange={(event) => set('email', event.target.value)} />
          </Field>
          <Field label="GSTIN" hint="Optional, for business orders.">
            <input className="input" value={form.gstin} onChange={(event) => set('gstin', event.target.value.toUpperCase())} maxLength={15} />
          </Field>
          <Field label="Birthday">
            <input className="input" type="date" value={form.birthday} onChange={(event) => set('birthday', event.target.value)} />
          </Field>
          <Field label="Preferences" hint="Comma separated, e.g. unlined jackets, blue shirting.">
            <input className="input" value={form.preferences} onChange={(event) => set('preferences', event.target.value)} />
          </Field>
        </div>

        <div className="section-title"><h2>Address</h2></div>
        <div className="form-grid">
          <Field label="Address line 1" className="span-2">
            <input className="input" value={form.line1} onChange={(event) => set('line1', event.target.value)} />
          </Field>
          <Field label="Address line 2" className="span-2">
            <input className="input" value={form.line2} onChange={(event) => set('line2', event.target.value)} />
          </Field>
          <Field label="City">
            <input className="input" value={form.city} onChange={(event) => set('city', event.target.value)} />
          </Field>
          <Field label="State">
            <input className="input" value={form.state} onChange={(event) => set('state', event.target.value)} />
          </Field>
          <Field label="State code">
            <input className="input" value={form.stateCode} onChange={(event) => set('stateCode', event.target.value.replace(/\D/g, '').slice(0, 2))} maxLength={2} />
          </Field>
          <Field label="Pincode">
            <input className="input" value={form.pincode} onChange={(event) => set('pincode', event.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" />
          </Field>
        </div>

        <Field label="Notes" hint="Fitting preferences, occasion, fabric sensitivities, anything the house should remember.">
          <textarea className="textarea" rows={3} value={form.notes} onChange={(event) => set('notes', event.target.value)} />
        </Field>

        <div className="card card--pad card--quiet">
          <label className="check">
            <input type="checkbox" checked={form.marketing} onChange={(event) => set('marketing', event.target.checked)} />
            Client consents to occasional house notes and collection previews.
          </label>
          {form.marketing ? (
            <div className="row" style={{ gap: 14, flexWrap: 'wrap', marginTop: 10 }}>
              {CHANNELS.map((channel) => (
                <label className="check" key={channel.key}>
                  <input type="checkbox" checked={form.channels.includes(channel.key)} onChange={() => toggleChannel(channel.key)} />
                  {channel.label}
                </label>
              ))}
            </div>
          ) : null}
          <p className="tiny faint" style={{ marginTop: 8 }}>Marketing sends are refused by the server unless consent and channel are both recorded.</p>
        </div>

        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}
