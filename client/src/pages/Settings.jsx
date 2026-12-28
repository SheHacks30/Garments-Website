import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Building2, Landmark, Percent, Save, ShieldAlert } from 'lucide-react';
import { get, patch } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { Field, LoadingBlock, PageHeader, Spinner, StatusBadge } from '../components/ui';

const SECTIONS = [
  ['house', 'House identity', Building2],
  ['billing', 'Billing & tax', Percent],
  ['discounts', 'Discount limits', ShieldAlert],
  ['bank', 'Bank & payments', Landmark],
  ['notifications', 'Notifications', BellRing],
];

const PAYMENT_MODES = [
  ['cash', 'Cash'],
  ['upi', 'UPI'],
  ['card', 'Card'],
  ['bank_transfer', 'Bank transfer'],
];

export default function Settings() {
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: async () => (await get('/admin/settings')).data,
  });

  if (isLoading) {
    return <div className="page"><PageHeader eyebrow="The House · Settings" title="Opening the house book…" /><div className="card"><LoadingBlock lines={10} /></div></div>;
  }
  if (error) {
    return <div className="page"><PageHeader eyebrow="The House · Settings" title="Settings unavailable." /><div className="card"><button type="button" className="btn btn--ghost" onClick={refetch}>Try again</button></div></div>;
  }

  return (
    <SettingsForm
      settings={data.settings}
      onError={toastError}
      onSaved={(saved) => {
        queryClient.setQueryData(['admin', 'settings'], { settings: saved });
        queryClient.invalidateQueries({ queryKey: ['admin', 'settings'] });
        queryClient.invalidateQueries({ queryKey: ['settings'] });
        success('House configuration saved', 'Invoices, tax and counter rules now follow the new settings.');
      }}
    />
  );
}

function SettingsForm({ settings, onSaved, onError }) {
  const [section, setSection] = useState('house');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState(() => ({
    companyName: settings.companyName || '',
    legalName: settings.legalName || '',
    tagline: settings.tagline || '',
    gstin: settings.gstin || '',
    pan: settings.pan || '',
    phone: settings.phone || '',
    email: settings.email || '',
    website: settings.website || '',
    line1: settings.address?.line1 || '',
    line2: settings.address?.line2 || '',
    city: settings.address?.city || '',
    state: settings.address?.state || '',
    stateCode: settings.address?.stateCode || '',
    pincode: settings.address?.pincode || '',
    country: settings.address?.country || 'India',
    branchName: settings.branch?.name || '',
    branchCode: settings.branch?.code || '',
    fyStart: settings.financialYear?.start || '04-01',
    fyLabel: settings.financialYear?.currentLabel || '',
    invoicePrefix: settings.invoicePrefix || '',
    creditNotePrefix: settings.creditNotePrefix || '',
    orderPrefix: settings.orderPrefix || '',
    gstEnabled: settings.tax?.gstEnabled !== false,
    pricesIncludeTax: Boolean(settings.tax?.pricesIncludeTax),
    defaultGstRate: settings.tax?.defaultGstRate ?? 5,
    rates: (settings.tax?.rates || [0, 5, 12, 18, 28]).join(', '),
    placeOfSupply: settings.tax?.placeOfSupply || '',
    roundOffInvoice: settings.tax?.roundOffInvoice !== false,
    invoiceTerms: settings.invoiceTerms || '',
    invoiceFooter: settings.invoiceFooter || '',
    allowNegativeStock: Boolean(settings.allowNegativeStock),
    lowStockAlerts: settings.lowStockAlerts !== false,
    discountOwner: settings.discountLimits?.owner ?? 100,
    discountManager: settings.discountLimits?.manager ?? 25,
    discountSales: settings.discountLimits?.sales ?? 5,
    paymentModes: settings.paymentModes || ['cash', 'upi', 'card', 'bank_transfer'],
    bankName: settings.bank?.name || '',
    accountName: settings.bank?.accountName || '',
    accountNumber: settings.bank?.accountNumber || '',
    ifsc: settings.bank?.ifsc || '',
    whatsapp: settings.notificationProviders?.whatsapp || '',
    sms: settings.notificationProviders?.sms || '',
    notificationEmail: settings.notificationProviders?.email || '',
    notificationsEnabled: Boolean(settings.notificationProviders?.enabled),
  }));
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const togglePayment = (mode) => setForm((current) => ({
    ...current,
    paymentModes: current.paymentModes.includes(mode) ? current.paymentModes.filter((entry) => entry !== mode) : [...current.paymentModes, mode],
  }));

  const save = async (event) => {
    event.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      const { data } = await patch('/admin/settings', {
        companyName: form.companyName.trim(),
        legalName: form.legalName.trim(),
        tagline: form.tagline,
        gstin: form.gstin.trim().toUpperCase(),
        pan: form.pan.trim().toUpperCase(),
        phone: form.phone,
        email: form.email,
        website: form.website,
        address: {
          line1: form.line1,
          line2: form.line2,
          city: form.city,
          state: form.state,
          stateCode: form.stateCode,
          pincode: form.pincode,
          country: form.country,
        },
        branch: { name: form.branchName, code: form.branchCode },
        financialYear: { start: form.fyStart, currentLabel: form.fyLabel },
        invoicePrefix: form.invoicePrefix,
        creditNotePrefix: form.creditNotePrefix,
        orderPrefix: form.orderPrefix,
        tax: {
          gstEnabled: form.gstEnabled,
          pricesIncludeTax: form.pricesIncludeTax,
          defaultGstRate: Number(form.defaultGstRate),
          rates: form.rates.split(',').map((entry) => Number(entry.trim())).filter((entry) => Number.isFinite(entry)),
          placeOfSupply: form.placeOfSupply,
          roundOffInvoice: form.roundOffInvoice,
        },
        discountLimits: {
          owner: Number(form.discountOwner),
          manager: Number(form.discountManager),
          sales: Number(form.discountSales),
        },
        paymentModes: form.paymentModes,
        allowNegativeStock: form.allowNegativeStock,
        lowStockAlerts: form.lowStockAlerts,
        invoiceTerms: form.invoiceTerms,
        invoiceFooter: form.invoiceFooter,
        bank: {
          name: form.bankName,
          accountName: form.accountName,
          accountNumber: form.accountNumber,
          ifsc: form.ifsc,
        },
        notificationProviders: {
          whatsapp: form.whatsapp,
          sms: form.sms,
          email: form.notificationEmail,
          enabled: form.notificationsEnabled,
        },
      });
      onSaved(data.settings);
    } catch (error) {
      setFormError(error.message);
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="page" onSubmit={save}>
      <PageHeader
        eyebrow="The House · Settings"
        title={<>House <em>rules.</em></>}
        description="Identity, statutory tax, invoice series, discount guardrails and the counter's payment modes."
        actions={<button type="submit" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Save configuration</button>}
      />

      <div className="notice-banner">
        <ShieldAlert size={15} />
        <div>Statutory values must be confirmed with the house CA before production. Notification providers remain simulated until credentials and a delivery contract are configured.</div>
      </div>

      <div className="settings-grid">
        <nav className="settings-nav" aria-label="Settings sections">
          {SECTIONS.map(([key, label, Icon]) => (
            <button key={key} type="button" className={section === key ? 'is-active' : ''} onClick={() => setSection(key)}>
              <span className="row" style={{ gap: 8 }}><Icon size={14} /> {label}</span>
            </button>
          ))}
        </nav>

        <div className="card card--pad">
          {section === 'house' ? (
            <section className="settings-section">
              <div className="settings-section__head">
                <div><h2>House identity</h2><p>The name, GSTIN and address printed on every document.</p></div>
                <StatusBadge status={settings.updatedAt ? 'active' : 'pending'} plain label={`Updated ${new Date(settings.updatedAt).toLocaleDateString('en-IN')}`} />
              </div>
              <div className="form-grid">
                <Field label="Trading name" required><input className="input" value={form.companyName} onChange={(event) => set('companyName', event.target.value)} required /></Field>
                <Field label="Legal entity" required><input className="input" value={form.legalName} onChange={(event) => set('legalName', event.target.value)} required /></Field>
                <Field label="Tagline" className="span-2"><input className="input" value={form.tagline} onChange={(event) => set('tagline', event.target.value)} /></Field>
                <Field label="GSTIN" hint="15 characters. Confirm with the CA."><input className="input" value={form.gstin} onChange={(event) => set('gstin', event.target.value.toUpperCase())} maxLength={15} /></Field>
                <Field label="PAN"><input className="input" value={form.pan} onChange={(event) => set('pan', event.target.value.toUpperCase())} maxLength={10} /></Field>
                <Field label="Phone"><input className="input" value={form.phone} onChange={(event) => set('phone', event.target.value)} /></Field>
                <Field label="Email"><input className="input" type="email" value={form.email} onChange={(event) => set('email', event.target.value)} /></Field>
                <Field label="Website"><input className="input" value={form.website} onChange={(event) => set('website', event.target.value)} /></Field>
                <Field label="Branch name"><input className="input" value={form.branchName} onChange={(event) => set('branchName', event.target.value)} /></Field>
                <Field label="Branch code"><input className="input" value={form.branchCode} onChange={(event) => set('branchCode', event.target.value.toUpperCase())} /></Field>
                <Field label="Address line 1" className="span-2"><input className="input" value={form.line1} onChange={(event) => set('line1', event.target.value)} /></Field>
                <Field label="Address line 2" className="span-2"><input className="input" value={form.line2} onChange={(event) => set('line2', event.target.value)} /></Field>
                <Field label="City"><input className="input" value={form.city} onChange={(event) => set('city', event.target.value)} /></Field>
                <Field label="State"><input className="input" value={form.state} onChange={(event) => set('state', event.target.value)} /></Field>
                <Field label="State code"><input className="input" value={form.stateCode} onChange={(event) => set('stateCode', event.target.value.replace(/\D/g, '').slice(0, 2))} /></Field>
                <Field label="Pincode"><input className="input" value={form.pincode} onChange={(event) => set('pincode', event.target.value.replace(/\D/g, '').slice(0, 6))} /></Field>
              </div>
            </section>
          ) : null}

          {section === 'billing' ? (
            <section className="settings-section">
              <div className="settings-section__head"><div><h2>Billing & tax</h2><p>Financial year, document series and GST behaviour.</p></div></div>
              <div className="form-grid form-grid--3">
                <Field label="FY start (MM-DD)" hint="Indian financial year begins 04-01."><input className="input" value={form.fyStart} onChange={(event) => set('fyStart', event.target.value)} /></Field>
                <Field label="FY label"><input className="input" value={form.fyLabel} onChange={(event) => set('fyLabel', event.target.value)} placeholder="2026-27" /></Field>
                <Field label="Invoice prefix"><input className="input" value={form.invoicePrefix} onChange={(event) => set('invoicePrefix', event.target.value)} /></Field>
                <Field label="Credit note prefix"><input className="input" value={form.creditNotePrefix} onChange={(event) => set('creditNotePrefix', event.target.value)} /></Field>
                <Field label="Job card prefix"><input className="input" value={form.orderPrefix} onChange={(event) => set('orderPrefix', event.target.value)} /></Field>
                <Field label="Place of supply"><input className="input" value={form.placeOfSupply} onChange={(event) => set('placeOfSupply', event.target.value)} /></Field>
                <Field label="Default GST rate"><input className="input" type="number" min="0" max="100" value={form.defaultGstRate} onChange={(event) => set('defaultGstRate', event.target.value)} /></Field>
                <Field label="GST rates" hint="Comma separated." className="span-2"><input className="input" value={form.rates} onChange={(event) => set('rates', event.target.value)} /></Field>
              </div>
              <div className="row" style={{ gap: 20, flexWrap: 'wrap' }}>
                <label className="check"><input type="checkbox" checked={form.gstEnabled} onChange={(event) => set('gstEnabled', event.target.checked)} /> GST enabled</label>
                <label className="check"><input type="checkbox" checked={form.pricesIncludeTax} onChange={(event) => set('pricesIncludeTax', event.target.checked)} /> Catalogue prices include tax</label>
                <label className="check"><input type="checkbox" checked={form.roundOffInvoice} onChange={(event) => set('roundOffInvoice', event.target.checked)} /> Round off invoices</label>
                <label className="check"><input type="checkbox" checked={form.allowNegativeStock} onChange={(event) => set('allowNegativeStock', event.target.checked)} /> Allow negative stock</label>
                <label className="check"><input type="checkbox" checked={form.lowStockAlerts} onChange={(event) => set('lowStockAlerts', event.target.checked)} /> Low stock alerts</label>
              </div>
              <Field label="Invoice terms"><textarea className="textarea" rows={4} value={form.invoiceTerms} onChange={(event) => set('invoiceTerms', event.target.value)} /></Field>
              <Field label="Invoice footer"><input className="input" value={form.invoiceFooter} onChange={(event) => set('invoiceFooter', event.target.value)} /></Field>
            </section>
          ) : null}

          {section === 'discounts' ? (
            <section className="settings-section">
              <div className="settings-section__head"><div><h2>Discount guardrails</h2><p>Server-enforced ceilings by role. A higher discount is refused.</p></div></div>
              <div className="form-grid form-grid--3">
                <Field label="Owner max %"><input className="input" type="number" min="0" max="100" value={form.discountOwner} onChange={(event) => set('discountOwner', event.target.value)} /></Field>
                <Field label="Manager max %"><input className="input" type="number" min="0" max="100" value={form.discountManager} onChange={(event) => set('discountManager', event.target.value)} /></Field>
                <Field label="Sales max %"><input className="input" type="number" min="0" max="100" value={form.discountSales} onChange={(event) => set('discountSales', event.target.value)} /></Field>
              </div>
              <div className="notice-banner">Role-level discount ceilings are also held on each role. Keep both in agreement; the stricter server check wins.</div>
            </section>
          ) : null}

          {section === 'bank' ? (
            <section className="settings-section">
              <div className="settings-section__head"><div><h2>Bank & payments</h2><p>Collection modes at the counter and the house account printed on demand.</p></div></div>
              <div className="row" style={{ gap: 18, flexWrap: 'wrap' }}>
                {PAYMENT_MODES.map(([key, label]) => (
                  <label className="check" key={key}><input type="checkbox" checked={form.paymentModes.includes(key)} onChange={() => togglePayment(key)} /> {label}</label>
                ))}
              </div>
              <div className="divider" />
              <div className="form-grid">
                <Field label="Bank name"><input className="input" value={form.bankName} onChange={(event) => set('bankName', event.target.value)} /></Field>
                <Field label="Account name"><input className="input" value={form.accountName} onChange={(event) => set('accountName', event.target.value)} /></Field>
                <Field label="Account number"><input className="input" value={form.accountNumber} onChange={(event) => set('accountNumber', event.target.value)} /></Field>
                <Field label="IFSC"><input className="input" value={form.ifsc} onChange={(event) => set('ifsc', event.target.value.toUpperCase())} /></Field>
              </div>
            </section>
          ) : null}

          {section === 'notifications' ? (
            <section className="settings-section">
              <div className="settings-section__head"><div><h2>Notification providers</h2><p>Credentials for live delivery. Until then every message is simulated.</p></div><StatusBadge status={form.notificationsEnabled ? 'active' : 'inactive'} plain label={form.notificationsEnabled ? 'Enabled' : 'Simulation'} /></div>
              <div className="notice-banner">Do not paste production credentials into a demo workspace. Provider contracts, sender IDs and template approvals need client confirmation first.</div>
              <div className="form-grid">
                <Field label="WhatsApp provider key"><input className="input" value={form.whatsapp} onChange={(event) => set('whatsapp', event.target.value)} placeholder="Not configured" /></Field>
                <Field label="SMS provider key"><input className="input" value={form.sms} onChange={(event) => set('sms', event.target.value)} placeholder="Not configured" /></Field>
                <Field label="Email provider key"><input className="input" value={form.notificationEmail} onChange={(event) => set('notificationEmail', event.target.value)} placeholder="Not configured" /></Field>
                <Field label="Delivery"><div className="input" style={{ display: 'flex', alignItems: 'center' }}>{form.notificationsEnabled ? 'Live provider requested' : 'Simulation only'}</div></Field>
              </div>
              <label className="check"><input type="checkbox" checked={form.notificationsEnabled} onChange={(event) => set('notificationsEnabled', event.target.checked)} /> Send through the configured provider when credentials are present</label>
              <div className="notice-banner">Marketing messages are always checked against recorded client consent before the API writes a log.</div>
            </section>
          ) : null}

          {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)', marginTop: 16 }}>{formError}</div> : null}

          <div className="divider" />
          <div className="row between">
            <span className="tiny faint">Changes are audited. Existing invoices retain their original tax snapshots.</span>
            <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : <Save size={14} />} Save configuration</button>
          </div>
        </div>
      </div>
    </form>
  );
}
