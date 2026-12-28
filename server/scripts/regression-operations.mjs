/**
 * Operational regression suite — fabric returns, exchanges and tailor payouts.
 *
 * Run against a seeded API with a replica set for true transaction coverage:
 *   API_URL=http://localhost:5002/api node server/scripts/regression-operations.mjs
 * Re-seed afterwards.
 */
const API = process.env.API_URL || 'http://localhost:5000/api';
let cookies = '';
let passed = 0;
let failed = 0;

function check(name, ok, detail = '') {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` · ${detail}` : ''}`);
}

const money = (paise) => `₹${(Number(paise || 0) / 100).toFixed(2)}`;

async function req(path, { method = 'GET', body } = {}) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(cookies ? { cookie: cookies } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const setCookies = response.headers.getSetCookie?.() || [];
  if (setCookies.length) cookies = setCookies.map((row) => row.split(';')[0]).join('; ');
  let json = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  return { status: response.status, ok: response.ok, json };
}

const login = await req('/auth/login', {
  method: 'POST',
  body: { email: 'owner@automora.house', password: 'Automora@2026' },
});
check('owner login', login.status === 200, `${login.status}`);

const stamp = Date.now();
let mobileSeed = Number(String(stamp).slice(-6));
const mobile = () => `7${String((mobileSeed += 1)).padStart(9, '0')}`.slice(0, 10);
const future = (days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString();
};

const customers = (await req('/customers?limit=100')).json?.data?.items || [];
const measurements = (await req('/customers/measurements')).json?.data?.items || [];
const seededProfile = measurements.find((profile) => profile.customer?.address || !profile.customer?.gstin);
const baseCustomer = customers.find((customer) => String(customer._id) === String(seededProfile?.customer?._id)) || customers[0];
const baseProfile = measurements.find(
  (profile) => String(profile.customer?._id || profile.customer) === String(baseCustomer?._id),
);
const garmentType = baseProfile?.garmentType || 'Shirt';
check('client and measurement fixture', Boolean(baseCustomer), `${baseCustomer?.code || 'none'} · ${garmentType}`);

/* ------------------------------------------------------------------ */
/* A. Issued fabric returns to stock                                  */
/* ------------------------------------------------------------------ */
const fabrics = (await req('/fabrics?limit=100')).json?.data?.items || [];
let fabric = null;
let roll = null;
for (const candidate of fabrics) {
  const detail = (await req(`/fabrics/${candidate._id}`)).json?.data;
  const open = (detail?.rolls || []).find((entry) => entry.status === 'open' && entry.availableQty >= 6);
  if (open) {
    fabric = candidate;
    roll = open;
    break;
  }
}
check('open fabric roll fixture', Boolean(roll), roll ? `${roll.rollNumber} · ${roll.availableQty}m` : 'none');

let fabricOrder = null;
if (baseCustomer && roll) {
  const created = await req('/tailoring', {
    method: 'POST',
    body: {
      customerId: baseCustomer._id,
      garmentType,
      style: {
        name: `Fabric return probe ${stamp}`,
        description: 'Operations regression fixture',
        collar: 'Cutaway',
        lapel: '',
        monogram: 'RET',
        notes: '',
      },
      quantity: 1,
      ...(baseProfile
        ? { measurementProfileId: baseProfile._id, measurementVersion: baseProfile.currentVersion }
        : {
            newMeasurement: {
              unit: 'inch',
              values: { chest: 40, waist: 34, length: 30 },
              fitPreference: 'Classic',
              notes: 'Fabric return probe',
            },
          }),
      fabricRollId: roll._id,
      fabricMeters: 4,
      price: 100000,
      discountPercent: 0,
      advance: 0,
      paymentMode: 'cash',
      deliveryDate: future(14),
      instructions: 'Fabric return regression — safe to remove',
      priority: 'standard',
    },
  });
  fabricOrder = created.json?.data?.order;
  check('tailoring order with reserved fabric', created.status === 201 && Boolean(fabricOrder), `${created.status}`);

  if (fabricOrder) {
    const issued = await req(`/tailoring/${fabricOrder._id}/fabric/issue`, {
      method: 'POST',
      body: { quantity: 3, notes: 'Operations probe issue' },
    });
    check(
      'three metres issued to the commission',
      issued.status === 200 && issued.json?.data?.order?.fabric?.issuedMeters === 3,
      `issued ${issued.json?.data?.order?.fabric?.issuedMeters}m`,
    );

    const returned = await req(`/tailoring/${fabricOrder._id}/fabric/return`, {
      method: 'POST',
      body: { quantity: 1, notes: 'Operations probe return' },
    });
    const returnedOrder = returned.json?.data?.order;
    const returnedRoll = returned.json?.data?.roll;
    check(
      'one issued metre returned to stock',
      returned.status === 200 &&
        returnedOrder?.fabric?.issuedMeters === 3 &&
        returnedOrder?.fabric?.returnedMeters === 1 &&
        returnedRoll?.returnedQty === (roll.returnedQty || 0) + 1,
      `issued ${returnedOrder?.fabric?.issuedMeters}m · returned ${returnedOrder?.fabric?.returnedMeters}m · roll returned ${returnedRoll?.returnedQty}m`,
    );

    const invariant =
      Math.abs(
        returnedRoll.purchasedQty -
          (returnedRoll.availableQty + returnedRoll.reservedQty + returnedRoll.issuedQty - returnedRoll.returnedQty),
      ) < 0.001;
    check(
      'fabric roll balances after return',
      invariant,
      `purchased ${returnedRoll.purchasedQty} = available ${returnedRoll.availableQty} + reserved ${returnedRoll.reservedQty} + issued ${returnedRoll.issuedQty} − returned ${returnedRoll.returnedQty}`,
    );

    const overReturn = await req(`/tailoring/${fabricOrder._id}/fabric/return`, {
      method: 'POST',
      body: { quantity: 2.5, notes: 'Operations over-return probe' },
    });
    check('over-return beyond issued fabric is rejected', overReturn.status === 409, `${overReturn.status}`);

    const finalReturn = await req(`/tailoring/${fabricOrder._id}/fabric/return`, {
      method: 'POST',
      body: { quantity: 2, notes: 'Operations final return' },
    });
    check(
      'remaining issued fabric returns leaving nil outstanding',
      finalReturn.status === 200 &&
        finalReturn.json?.data?.order?.fabric?.issuedMeters === 3 &&
        finalReturn.json?.data?.order?.fabric?.returnedMeters === 3,
      `returned ${finalReturn.json?.data?.order?.fabric?.returnedMeters}m of ${finalReturn.json?.data?.order?.fabric?.issuedMeters}m`,
    );
    const finalOverReturn = await req(`/tailoring/${fabricOrder._id}/fabric/return`, {
      method: 'POST',
      body: { quantity: 0.5, notes: 'Operations post-return probe' },
    });
    check('return after full reconciliation is rejected', finalOverReturn.status === 409, `${finalOverReturn.status}`);
  }
}

/* ------------------------------------------------------------------ */
/* B. Exchange with a fully paid invoice                              */
/* ------------------------------------------------------------------ */
const products = (await req('/products?limit=100')).json?.data?.items || [];
const product = products.find((entry) => entry.active && entry.variants?.some((variant) => variant.active && variant.stock >= 6));
const variant = product?.variants?.find((entry) => entry.active && entry.stock >= 6);
check('exchange stock fixture', Boolean(product && variant), product ? `${product.name} · ${variant?.sku}` : 'none');

const makeCustomer = async (label) => {
  const response = await req('/customers', {
    method: 'POST',
    body: {
      name: `${label} ${stamp}`,
      mobile: mobile(),
      email: `operations.${stamp}.${mobileSeed}@example.com`,
      address: { line1: 'Operations', city: 'Mumbai', state: 'Maharashtra', stateCode: '27', pincode: '400001', country: 'India' },
    },
  });
  return response.json?.data?.customer;
};

const quote = (customerId, quantity) =>
  req('/invoices/quote', {
    method: 'POST',
    body: { customerId, items: [{ productId: product._id, variantId: variant._id, quantity }], discountPercent: 0 },
  });

const createInvoice = (customerId, quantity, payments = []) =>
  req('/invoices', {
    method: 'POST',
    body: {
      customerId,
      items: [{ productId: product._id, variantId: variant._id, quantity }],
      discountPercent: 0,
      payments,
      notes: 'Operations exchange fixture',
    },
  });

if (product && variant) {
  const customer = await makeCustomer('Operations exchange');
  const quoted = (await quote(customer._id, 2)).json?.data;
  const invoice = (await createInvoice(customer._id, 2, [{ mode: 'cash', amount: quoted.total }])).json?.data?.invoice;
  check('fully paid invoice fixture', invoice?.paymentStatus === 'paid', `${invoice?.invoiceNumber} · ${money(invoice?.total)}`);

  const stockBefore = (await req(`/products/${product._id}`)).json?.data?.product?.variants?.find(
    (entry) => String(entry._id) === String(variant._id),
  )?.stock;

  const exchanged = await req(`/invoices/${invoice._id}/exchanges`, {
    method: 'POST',
    body: {
      returnItems: [{ invoiceItemId: invoice.items[0]._id, quantity: 1, condition: 'resellable', restock: true }],
      exchangeItems: [{ productId: product._id, variantId: variant._id, quantity: 1 }],
      reason: 'Operations regression exchange',
      refundMethod: 'cash',
    },
  });
  const credit = exchanged.json?.data?.salesReturn;
  const original = exchanged.json?.data?.invoice;
  const replacement = exchanged.json?.data?.exchangeInvoice;
  const settlement = exchanged.json?.data?.settlement;
  check('exchange posted', exchanged.status === 201 && Boolean(credit && replacement), `${exchanged.status} · ${credit?.creditNoteNumber || ''}`);

  if (credit && original && replacement && settlement) {
    check(
      'exchange credit note links the replacement invoice',
      String(credit.exchangeInvoice) === String(replacement._id) && credit.exchangeCredit === settlement.creditApplied,
      `credit ${money(settlement.creditApplied)} → ${replacement.invoiceNumber}`,
    );
    check(
      'original invoice ledger stays balanced after exchange',
      original.total - original.returnedAmount - original.paid === original.balance && original.balance === 0,
      `total ${money(original.total)} − returned ${money(original.returnedAmount)} − paid ${money(original.paid)} = ${money(original.balance)}`,
    );
    check(
      'replacement invoice ledger is balanced',
      replacement.total - replacement.returnedAmount - replacement.paid === replacement.balance,
      `total ${money(replacement.total)} − paid ${money(replacement.paid)} = ${money(replacement.balance)}`,
    );
    check(
      'exchange never invents cash',
      original.paid + replacement.paid + settlement.refundAmount === invoice.paid,
      `original ${money(original.paid)} + replacement ${money(replacement.paid)} + refund ${money(settlement.refundAmount)} = prior paid ${money(invoice.paid)}`,
    );
    const stockAfter = (await req(`/products/${product._id}`)).json?.data?.product?.variants?.find(
      (entry) => String(entry._id) === String(variant._id),
    )?.stock;
    check('exchange restocks the return and issues the replacement', stockAfter === stockBefore, `${stockBefore} → ${stockAfter}`);
  }

  // Partial-paid exchange must not create a cash refund.
  const partialCustomer = await makeCustomer('Operations partial exchange');
  const partialQuote = (await quote(partialCustomer._id, 2)).json?.data;
  const partialInvoice = (
    await createInvoice(partialCustomer._id, 2, [{ mode: 'cash', amount: Math.floor(partialQuote.total / 2) }])
  ).json?.data?.invoice;
  const partialExchange = await req(`/invoices/${partialInvoice._id}/exchanges`, {
    method: 'POST',
    body: {
      returnItems: [{ invoiceItemId: partialInvoice.items[0]._id, quantity: 1, condition: 'resellable', restock: true }],
      exchangeItems: [{ productId: product._id, variantId: variant._id, quantity: 1 }],
      reason: 'Operations partial exchange',
      refundMethod: 'cash',
    },
  });
  check(
    'partial-paid exchange issues no cash refund',
    partialExchange.status === 201 && partialExchange.json?.data?.settlement?.refundAmount === 0,
    `refund ${money(partialExchange.json?.data?.settlement?.refundAmount)}`,
  );
}

/* ------------------------------------------------------------------ */
/* C. Dedicated tailor payout ledger                                  */
/* ------------------------------------------------------------------ */
const tailors = (await req('/tailors')).json?.data?.items || (await req('/tailors')).json?.data || [];
const tailor = (Array.isArray(tailors) ? tailors : []).find((entry) => entry.active);
check('tailor fixture', Boolean(tailor), tailor?.name || 'none');

if (tailor) {
  const amount = 125000;
  const payout = await req('/finance/tailor-payouts', {
    method: 'POST',
    body: {
      tailorId: tailor._id,
      amount,
      method: 'bank_transfer',
      reference: `OPS-${stamp}`,
      notes: 'Operations regression payout',
    },
  });
  const ledger = payout.json?.data?.payout;
  const expense = payout.json?.data?.expense;
  check(
    'tailor payout recorded with an expense',
    payout.status === 201 && ledger?.amount === amount && expense?.category === 'tailor_payout' && String(expense.tailor) === String(tailor._id),
    `${ledger?.payoutNumber || ''} · ${money(ledger?.amount)} · ${expense?.expenseNumber || ''}`,
  );

  const listed = await req(`/finance/tailor-payouts?tailor=${tailor._id}&limit=100`);
  const rows = listed.json?.data?.items || [];
  check(
    'payout appears in the tailor ledger and summary',
    listed.status === 200 &&
      rows.some((row) => String(row._id) === String(ledger?._id)) &&
      (listed.json?.data?.summary?.tailors || []).some((row) => String(row._id) === String(tailor._id)),
    `${rows.length} payout(s)`,
  );

  const wrongJob = await req('/finance/tailor-payouts', {
    method: 'POST',
    body: {
      tailorId: tailor._id,
      amount: 1000,
      method: 'cash',
      jobCardIds: ['000000000000000000000000'],
    },
  });
  check('payout rejects job cards from another bench', wrongJob.status === 409, `${wrongJob.status}`);
}

/* ------------------------------------------------------------------ */
/* D. Ledger-wide balance verification                                */
/* ------------------------------------------------------------------ */
const invoices = (await req('/invoices?limit=100')).json?.data?.items || [];
const badInvoices = invoices.filter((invoice) => {
  if (invoice.status === 'cancelled') return false;
  const balanced = invoice.total - invoice.returnedAmount - invoice.paid === invoice.balance;
  const statusOk =
    invoice.balance === 0
      ? invoice.paymentStatus === 'paid'
      : invoice.paid > 0
        ? invoice.paymentStatus === 'partial'
        : invoice.paymentStatus === 'unpaid';
  return !balanced || !statusOk;
});
check('every invoice satisfies total − returned − paid = balance', badInvoices.length === 0, `${badInvoices.length} drift(s) across ${invoices.length}`);

const orders = (await req('/tailoring?limit=100')).json?.data?.items || [];
const badOrders = orders.filter(
  (order) => order.status !== 'cancelled' && order.total - order.paid !== order.balance,
);
check('every tailoring order satisfies total − paid = balance', badOrders.length === 0, `${badOrders.length} drift(s) across ${orders.length}`);

const finance = (await req('/finance')).json?.data?.summary;
check(
  'finance operating result excludes refunds from revenue',
  Number(finance?.netOperating) ===
    Number(finance?.invoiceSales) - Number(finance?.returns) + Number(finance?.tailoringDelivered) - Number(finance?.expenses),
  `net ${money(finance?.netOperating)}`,
);

const fabricChecks = [];
for (const candidate of fabrics) {
  const detail = (await req(`/fabrics/${candidate._id}`)).json?.data;
  for (const entry of detail?.rolls || []) {
    const balanced =
      Math.abs(entry.purchasedQty - (entry.availableQty + entry.reservedQty + entry.issuedQty - (entry.returnedQty || 0))) < 0.001;
    const reconcilable = entry.issuedQty >= (entry.consumedQty || 0) + (entry.wastageQty || 0) + (entry.returnedQty || 0) - 0.001;
    if (!balanced || !reconcilable) fabricChecks.push(entry.rollNumber);
  }
}
check('every fabric roll balances and reconciles', fabricChecks.length === 0, `${fabricChecks.length} drift(s)`);

console.log(`\n${passed} passed · ${failed} failed`);
console.log('Re-seed the demo data with: npm run seed');
process.exit(failed ? 1 : 0);
