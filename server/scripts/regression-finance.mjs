/**
 * Financial regression suite — returns, refunds, balances and GST place of supply.
 *
 * Run against a seeded development API:
 *   npm run seed
 *   node server/scripts/regression-finance.mjs
 *   npm run seed   (restores the demo ledger afterwards)
 */
const API = process.env.API_URL || 'http://localhost:5000/api';
let passed = 0;
let failed = 0;

function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`PASS  ${name}${detail ? ` · ${detail}` : ''}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${name}${detail ? ` · ${detail}` : ''}`);
  }
}

function money(paise) {
  return `₹${(Number(paise || 0) / 100).toFixed(2)}`;
}

class Client {
  constructor() {
    this.cookies = new Map();
  }

  cookieHeader() {
    return [...this.cookies.entries()].map(([key, value]) => `${key}=${value}`).join('; ');
  }

  async req(path, { method = 'GET', body } = {}) {
    const response = await fetch(`${API}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        cookie: this.cookieHeader(),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    for (const cookie of response.headers.getSetCookie?.() || []) {
      const pair = cookie.split(';')[0];
      const index = pair.indexOf('=');
      if (index > 0) this.cookies.set(pair.slice(0, index), pair.slice(index + 1));
    }
    let json = null;
    try {
      json = await response.json();
    } catch {
      json = null;
    }
    return { status: response.status, ok: response.ok, json };
  }
}

const stamp = Date.now();
const owner = new Client();
const login = await owner.req('/auth/login', {
  method: 'POST',
  body: { email: 'owner@automora.house', password: 'Automora@2026' },
});
check('owner login', login.status === 200 && login.json?.data?.user?.role === 'owner', `${login.status}`);

const products = (await owner.req('/products?limit=100')).json?.data?.items || [];
const product = products.find(
  (entry) => entry.active && entry.variants?.some((variant) => variant.active && variant.stock >= 10),
);
const variant = product?.variants.find((entry) => entry.active && entry.stock >= 10);
check('stock fixture available', Boolean(product && variant), product ? `${product.name} · ${variant?.sku} · ${variant?.stock} in stock` : 'no variant with 10 units');

const settings = (await owner.req('/admin/settings')).json?.data?.settings || {};
const sellerCode = String(settings?.address?.stateCode || '').padStart(2, '0');
const otherCode = sellerCode === '24' ? '27' : '24';
const otherState = otherCode === '24' ? 'Gujarat' : 'Maharashtra';
const sellerState = settings?.address?.state || 'Maharashtra';

let mobileSequence = Number(String(stamp).slice(-6));
function nextMobile() {
  mobileSequence += 1;
  return `9${String(mobileSequence).padStart(9, '0')}`.slice(0, 10);
}

async function makeCustomer({ name, gstin = '', stateCode = otherCode, state = otherState }) {
  const response = await owner.req('/customers', {
    method: 'POST',
    body: {
      name: `${name} ${stamp}`,
      mobile: nextMobile(),
      email: `regression.${stamp}.${mobileSequence}@example.com`,
      gstin,
      address: { line1: 'Regression address', city: state, state, stateCode, pincode: '380001', country: 'India' },
      notes: 'Financial regression fixture',
    },
  });
  return response.json?.data?.customer;
}

const quote = async (customerId, quantity = 1) =>
  owner.req('/invoices/quote', {
    method: 'POST',
    body: {
      customerId,
      items: [{ productId: product._id, variantId: variant._id, quantity }],
      discountPercent: 0,
    },
  });

async function createInvoice(customerId, { quantity = 1, payments = [], notes = 'Financial regression invoice' } = {}) {
  const response = await owner.req('/invoices', {
    method: 'POST',
    body: {
      customerId,
      items: [{ productId: product._id, variantId: variant._id, quantity }],
      discountPercent: 0,
      payments,
      notes,
    },
  });
  return response.json?.data?.invoice;
}

async function ret(invoice, quantity, refundMethod = 'cash', invoiceItemId = invoice?.items?.[0]?._id) {
  return owner.req(`/invoices/${invoice._id}/returns`, {
    method: 'POST',
    body: {
      items: [{ invoiceItemId, quantity, condition: 'resellable', restock: true }],
      reason: 'Financial regression return',
      refundMethod,
      refundReference: `REG-${stamp}`,
    },
  });
}

async function paymentsFor(returnId) {
  const items = (await owner.req('/finance/payments?limit=100')).json?.data?.items || [];
  return items.filter((entry) => String(entry.salesReturn) === String(returnId));
}

/* ------------------------------------------------------------------ */
/* A. GST place of supply                                             */
/* ------------------------------------------------------------------ */
if (product && variant) {
  const b2cInter = await makeCustomer({ name: 'Regression B2C inter', gstin: '', stateCode: otherCode, state: otherState });
  if (b2cInter) {
    const quoteResponse = await quote(b2cInter._id, 1);
    const data = quoteResponse.json?.data;
    check(
      'B2C inter-state quote uses IGST only',
      quoteResponse.status === 200 && data?.taxMode === 'inter' && data?.igst > 0 && data?.cgst === 0 && data?.sgst === 0,
      `seller ${sellerCode} → buyer ${otherCode} · ${data?.taxMode} · IGST ${money(data?.igst)} · CGST ${money(data?.cgst)} · SGST ${money(data?.sgst)}`,
    );
  } else {
    check('B2C inter-state customer created', false, 'customer creation failed');
  }

  const b2cIntra = await makeCustomer({ name: 'Regression B2C intra', gstin: '', stateCode: sellerCode, state: sellerState });
  if (b2cIntra) {
    const quoteResponse = await quote(b2cIntra._id, 1);
    const data = quoteResponse.json?.data;
    check(
      'B2C intra-state quote uses CGST and SGST',
      quoteResponse.status === 200 && data?.taxMode === 'intra' && data?.igst === 0 && data?.cgst > 0 && data?.sgst > 0,
      `${data?.taxMode} · CGST ${money(data?.cgst)} · SGST ${money(data?.sgst)}`,
    );
  }

  const b2bInter = await makeCustomer({
    name: 'Regression B2B inter',
    gstin: `${otherCode}ABCDE1234F1Z5`,
    stateCode: sellerCode,
    state: sellerState,
  });
  if (b2bInter) {
    const quoteResponse = await quote(b2bInter._id, 1);
    const data = quoteResponse.json?.data;
    check(
      'B2B GSTIN state overrides a different delivery state',
      quoteResponse.status === 200 && data?.taxMode === 'inter' && data?.igst > 0,
      `GSTIN ${otherCode} / address ${sellerCode} · ${data?.taxMode} · IGST ${money(data?.igst)}`,
    );
  }

  const b2bIntra = await makeCustomer({
    name: 'Regression B2B intra',
    gstin: `${sellerCode}ABCDE1234F1Z5`,
    stateCode: sellerCode,
    state: sellerState,
  });
  if (b2bIntra) {
    const quoteResponse = await quote(b2bIntra._id, 1);
    const data = quoteResponse.json?.data;
    check(
      'B2B seller-state GSTIN stays intra-state',
      quoteResponse.status === 200 && data?.taxMode === 'intra' && data?.igst === 0,
      `${data?.taxMode} · CGST ${money(data?.cgst)} · SGST ${money(data?.sgst)}`,
    );
  }
}

/* ------------------------------------------------------------------ */
/* B. Partial-paid full return                                        */
/* ------------------------------------------------------------------ */
if (product && variant) {
  const customer = await makeCustomer({ name: 'Regression partial return' });
  const quoted = (await quote(customer._id, 1)).json?.data;
  const total = quoted?.total || 0;
  const paid = Math.max(1, Math.floor(total / 2));
  const invoice = await createInvoice(customer._id, {
    quantity: 1,
    payments: [{ mode: 'cash', amount: paid, reference: `REG-${stamp}` }],
    notes: 'Regression partial-paid return',
  });
  check('partial-paid invoice created', invoice?.paymentStatus === 'partial', `${invoice?.invoiceNumber} · ${money(paid)} of ${money(total)}`);

  const response = await ret(invoice, 1, 'cash');
  const credit = response.json?.data?.salesReturn;
  const refreshed = response.json?.data?.invoice;
  const refunds = credit ? await paymentsFor(credit._id) : [];
  check('partial-paid return posted', response.status === 201, `${response.status} · ${credit?.creditNoteNumber || ''}`);
  check(
    'refund is capped at the amount actually paid',
    refunds.length === 1 && refunds[0].amount === -paid && credit?.refundAmount === paid,
    refunds.length ? `${money(refunds[0].amount)} against ${money(paid)} paid` : 'no refund payment found',
  );
  check(
    'partial-paid return clears the invoice balance',
    refreshed?.balance === 0 && refreshed?.paid === 0,
    `balance ${money(refreshed?.balance)} · paid ${money(refreshed?.paid)} · returned ${money(refreshed?.returnedAmount)}`,
  );
  check(
    'partial-paid return is no longer partial',
    refreshed?.paymentStatus === 'paid' && refreshed?.status === 'returned',
    `${refreshed?.paymentStatus} · ${refreshed?.status}`,
  );
  const overReturn = await ret(refreshed, 1, 'cash');
  check('second full return is rejected', overReturn.status === 409, `${overReturn.status}`);
}

/* ------------------------------------------------------------------ */
/* C. Unpaid invoice full return                                      */
/* ------------------------------------------------------------------ */
if (product && variant) {
  const customer = await makeCustomer({ name: 'Regression unpaid return' });
  const invoice = await createInvoice(customer._id, { quantity: 1, payments: [], notes: 'Regression unpaid return' });
  check('unpaid invoice created', invoice?.paymentStatus === 'unpaid', `${invoice?.invoiceNumber} · balance ${money(invoice?.balance)}`);

  const response = await ret(invoice, 1, 'cash');
  const credit = response.json?.data?.salesReturn;
  const refreshed = response.json?.data?.invoice;
  const refunds = credit ? await paymentsFor(credit._id) : [];
  check('unpaid return posted without a cash refund', response.status === 201 && refunds.length === 0, `${response.status} · refunds ${refunds.length}`);
  check(
    'unpaid return leaves no phantom receivable',
    refreshed?.balance === 0 && refreshed?.paid === 0 && refreshed?.status === 'returned',
    `balance ${money(refreshed?.balance)} · paid ${money(refreshed?.paid)} · ${refreshed?.status}`,
  );
}

/* ------------------------------------------------------------------ */
/* D. Fully paid, sequential partial returns                          */
/* ------------------------------------------------------------------ */
if (product && variant) {
  const customer = await makeCustomer({ name: 'Regression sequential return' });
  const quoted = (await quote(customer._id, 2)).json?.data;
  const total = quoted?.total || 0;
  const invoice = await createInvoice(customer._id, {
    quantity: 2,
    payments: [{ mode: 'upi', amount: total, reference: `REG-${stamp}` }],
    notes: 'Regression sequential returns',
  });
  check('fully paid two-piece invoice created', invoice?.paymentStatus === 'paid', `${invoice?.invoiceNumber} · ${money(total)}`);

  const first = await ret(invoice, 1, 'cash');
  const afterFirst = first.json?.data?.invoice;
  const firstCredit = first.json?.data?.salesReturn;
  check(
    'first partial return refunds its value',
    first.status === 201 && firstCredit?.refundAmount > 0 && afterFirst?.status === 'partially_returned',
    `refund ${money(firstCredit?.refundAmount)} · status ${afterFirst?.status}`,
  );

  const second = await ret(afterFirst, 1, 'cash');
  const afterSecond = second.json?.data?.invoice;
  const secondCredit = second.json?.data?.salesReturn;
  check(
    'second return refunds only the remaining cash',
    second.status === 201 && secondCredit?.refundAmount === afterFirst.paid && afterSecond?.paid === 0,
    `refund ${money(secondCredit?.refundAmount)} · paid before ${money(afterFirst?.paid)} · paid after ${money(afterSecond?.paid)}`,
  );
  check(
    'sequential returns leave a zero balance and full return status',
    afterSecond?.balance === 0 && afterSecond?.paymentStatus === 'paid' && afterSecond?.status === 'returned',
    `balance ${money(afterSecond?.balance)} · ${afterSecond?.paymentStatus} · ${afterSecond?.status}`,
  );
  check(
    'cumulative refunds never exceed the original collection',
    firstCredit.refundAmount + secondCredit.refundAmount <= total,
    `${money(firstCredit.refundAmount)} + ${money(secondCredit.refundAmount)} <= ${money(total)}`,
  );

  const overReturn = await ret(afterSecond, 1, 'cash');
  check('return after full return is rejected', overReturn.status === 409, `${overReturn.status}`);
}

/* ------------------------------------------------------------------ */
/* E. Partial return followed by collection                           */
/* ------------------------------------------------------------------ */
if (product && variant) {
  const customer = await makeCustomer({ name: 'Regression collect after return' });
  const quoted = (await quote(customer._id, 2)).json?.data;
  const total = quoted?.total || 0;
  const invoice = await createInvoice(customer._id, {
    quantity: 2,
    payments: [{ mode: 'cash', amount: Math.floor(total / 2), reference: `REG-${stamp}` }],
    notes: 'Regression collect after return',
  });
  const returned = await ret(invoice, 1, 'cash');
  const afterReturn = returned.json?.data?.invoice;
  check(
    'partial return reduces net cash and leaves a collectable balance',
    returned.status === 201 && afterReturn?.balance > 0 && ['partial', 'unpaid'].includes(afterReturn?.paymentStatus),
    `balance ${money(afterReturn?.balance)} · paid ${money(afterReturn?.paid)} · ${afterReturn?.paymentStatus}`,
  );

  const collection = await owner.req(`/finance/invoice-payments/${afterReturn._id}`, {
    method: 'POST',
    body: { amount: afterReturn.balance, method: 'upi', reference: `REG-COL-${stamp}`, notes: 'Collect after return' },
  });
  const settled = collection.json?.data?.invoice;
  check(
    'collection after a return settles the net balance',
    collection.status === 201 && settled?.balance === 0 && settled?.paymentStatus === 'paid',
    `${collection.status} · balance ${money(settled?.balance)} · ${settled?.paymentStatus}`,
  );
  check(
    'collection after a return keeps the ledger formula intact',
    settled?.total - settled?.returnedAmount - settled?.paid === 0,
    `${money(settled?.total)} − ${money(settled?.returnedAmount)} − ${money(settled?.paid)} = 0`,
  );
}

/* ------------------------------------------------------------------ */
/* F. Store credit                                                    */
/* ------------------------------------------------------------------ */
if (product && variant) {
  const customer = await makeCustomer({ name: 'Regression store credit' });
  const quoted = (await quote(customer._id, 1)).json?.data;
  const total = quoted?.total || 0;
  const invoice = await createInvoice(customer._id, {
    quantity: 1,
    payments: [{ mode: 'card', amount: total, reference: `REG-${stamp}` }],
    notes: 'Regression store credit return',
  });
  const response = await ret(invoice, 1, 'store_credit');
  const credit = response.json?.data?.salesReturn;
  const refreshed = response.json?.data?.invoice;
  const refunds = credit ? await paymentsFor(credit._id) : [];
  check(
    'store credit issues no cash refund',
    response.status === 201 && credit?.refundAmount === 0 && refunds.length === 0,
    `${response.status} · refund ${money(credit?.refundAmount)} · payments ${refunds.length}`,
  );
  check(
    'store credit keeps collected cash and clears the invoice',
    refreshed?.paid === total && refreshed?.balance === 0,
    `paid ${money(refreshed?.paid)} · balance ${money(refreshed?.balance)}`,
  );
}

/* ------------------------------------------------------------------ */
/* G. Finance overview consistency                                    */
/* ------------------------------------------------------------------ */
{
  const finance = (await owner.req('/finance')).json?.data;
  const summary = finance?.summary;
  check(
    'finance overview exposes returned value and receivables',
    Number(summary?.returns || 0) > 0 && Number(summary?.receivables || 0) >= 0,
    `returns ${money(summary?.returns)} · receivables ${money(summary?.receivables)}`,
  );
  check(
    'finance net operating result is revenue less expenses',
    Number(summary?.netOperating) ===
      Number(summary?.invoiceSales) - Number(summary?.returns) + Number(summary?.tailoringDelivered) - Number(summary?.expenses),
    `net ${money(summary?.netOperating)}`,
  );
}

console.log(`\n${passed} passed · ${failed} failed`);
console.log('Re-seed the demo data with: npm run seed');
process.exit(failed ? 1 : 0);
