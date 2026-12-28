const base = process.env.API_URL || 'http://localhost:5000/api';
let cookies = '';

async function request(path, options = {}) {
  const response = await fetch(base + path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(cookies ? { Cookie: cookies } : {}),
      ...(options.headers || {}),
    },
  });
  const setCookies = response.headers.getSetCookie?.() || [];
  if (setCookies.length) cookies = setCookies.map((row) => row.split(';')[0]).join('; ');
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 300) };
  }
  return { ok: response.ok, status: response.status, json };
}

function assert(condition, label, detail = '') {
  if (!condition) throw new Error(`${label}${detail ? ` — ${detail}` : ''}`);
  console.log(`✓ ${label}${detail ? ` — ${detail}` : ''}`);
}

const login = await request('/auth/login', {
  method: 'POST',
  body: JSON.stringify({ email: 'owner@automora.house', password: 'Automora@2026' }),
});
assert(login.ok, 'owner sign-in', login.json.data?.user?.name);

const products = await request('/products?limit=100');
const items = products.json.data.items;
const choice = items
  .flatMap((product) =>
    product.variants
      .filter((variant) => variant.stock >= 3 && variant.active)
      .map((variant) => ({ product, variant })),
  )[0];
assert(Boolean(choice), 'stocked variant found', `${choice.product.name} · ${choice.variant.sku}`);
const stockBefore = choice.variant.stock;

const customers = await request('/customers?limit=5');
const customer = customers.json.data.items[0];
assert(Boolean(customer), 'client found', customer.name);

const quote = await request('/invoices/quote', {
  method: 'POST',
  body: JSON.stringify({
    customerId: customer._id,
    items: [{ productId: choice.product._id, variantId: choice.variant._id, quantity: 1 }],
    discountPercent: 0,
  }),
});
assert(quote.ok, 'invoice quote', `total ${(quote.json.data.total / 100).toFixed(2)} INR · tax ${(quote.json.data.taxTotal / 100).toFixed(2)}`);
assert(quote.json.data.lines.length === 1 && quote.json.data.lines[0].taxableValue > 0, 'quote computes GST line');
const quoteTotal = quote.json.data.total;

const idempotencyKey = `lifecycle-${Date.now()}`;
const invoicePayload = {
  customerId: customer._id,
  items: [{ productId: choice.product._id, variantId: choice.variant._id, quantity: 1 }],
  discountPercent: 0,
  payments: [{ mode: 'upi', amount: quoteTotal, reference: 'LIFECYCLE-UPI' }],
  notes: 'Lifecycle verification sale',
};
const invoiceRes = await request('/invoices', {
  method: 'POST',
  headers: { 'Idempotency-Key': idempotencyKey },
  body: JSON.stringify(invoicePayload),
});
assert(invoiceRes.ok, 'invoice posted', invoiceRes.json.data?.invoice?.invoiceNumber);
const invoice = invoiceRes.json.data.invoice;
assert(invoice.total === quoteTotal, 'posted total matches quote', `${invoice.total}`);
assert(invoice.paymentStatus === 'paid', 'invoice settled in full');

const productAfter = await request(`/products?limit=100`);
const variantAfter = productAfter.json.data.items
  .find((product) => String(product._id) === String(choice.product._id))
  .variants.find((variant) => String(variant._id) === String(choice.variant._id));
assert(variantAfter.stock === stockBefore - 1, 'stock decremented', `${stockBefore} → ${variantAfter.stock}`);

const repeat = await request('/invoices', {
  method: 'POST',
  headers: { 'Idempotency-Key': idempotencyKey },
  body: JSON.stringify(invoicePayload),
});
assert(repeat.ok && repeat.json.data.idempotent === true, 'idempotent replay returns original');
assert(repeat.json.data.invoice.invoiceNumber === invoice.invoiceNumber, 'no duplicate invoice number');

const overCollect = await request(`/finance/invoice-payments/${invoice._id}`, {
  method: 'POST',
  body: JSON.stringify({ amount: 10000, method: 'cash', reference: '', notes: '' }),
});
assert(!overCollect.ok && overCollect.status === 409, 'settled invoice rejects extra collection');

const settings = await request('/admin/settings');
const creditPrefix = settings.json.data.settings.creditNotePrefix;

const returnRes = await request(`/invoices/${invoice._id}/returns`, {
  method: 'POST',
  body: JSON.stringify({
    items: [{ invoiceItemId: invoice.items[0]._id, quantity: 1, condition: 'resellable', restock: true }],
    reason: 'Fit reviewed at collection — lifecycle verification return',
    refundMethod: 'upi',
    refundReference: 'LIFECYCLE-REFUND',
  }),
});
assert(returnRes.ok, 'return posted', returnRes.json.data?.salesReturn?.creditNoteNumber);
const creditNote = returnRes.json.data.salesReturn;
assert(creditNote.creditNoteNumber.startsWith(creditPrefix), 'credit note uses house prefix', creditNote.creditNoteNumber);

const stockRestored = await request(`/products?limit=100`);
const variantRestored = stockRestored.json.data.items
  .find((product) => String(product._id) === String(choice.product._id))
  .variants.find((variant) => String(variant._id) === String(choice.variant._id));
assert(variantRestored.stock === stockBefore, 'return restocked piece', `${variantAfter.stock} → ${variantRestored.stock}`);

const tailors = await request('/tailors');
const tailor = tailors.json.data.items?.[0] || null;
const scheduledAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
const appointmentRes = await request('/appointments', {
  method: 'POST',
  body: JSON.stringify({
    customerId: customer._id,
    type: 'fitting',
    scheduledAt,
    durationMinutes: 30,
    tailorId: tailor?._id || null,
    notes: 'Lifecycle verification appointment',
  }),
});
assert(appointmentRes.ok, 'appointment booked', appointmentRes.json.data?.appointment?.appointmentNumber);
const appointment = appointmentRes.json.data.appointment;
const expectedNumber = `ATL/APT/${new Date().getFullYear()}/0008`;
assert(appointment.appointmentNumber === expectedNumber, 'appointment sequence continues after seed', appointment.appointmentNumber);

const cancelled = await request(`/appointments/${appointment._id}`, {
  method: 'PATCH',
  body: JSON.stringify({ status: 'cancelled', notes: 'Lifecycle verification — released' }),
});
assert(cancelled.ok && cancelled.json.data.appointment.status === 'cancelled', 'appointment released');

console.log('\nAll write workflows verified. Re-seed to restore the demonstration dataset.');
