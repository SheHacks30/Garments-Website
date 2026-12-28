/**
 * SRS workflow audit — custom tailoring, fabric reconciliation, returns and tax.
 * Writes demo records; re-seed afterwards with `npm --prefix server run seed`.
 * Run with the API on :5000: node server/scripts/audit-workflows.mjs
 */
const base = process.env.API_URL || 'http://localhost:5000/api';
const PASSWORD = process.env.SEED_DEMO_PASSWORD || 'Automora@2026';

class Session {
  constructor(label = '') {
    this.label = label;
    this.cookies = new Map();
  }
  header() {
    return [...this.cookies.entries()].map(([key, value]) => `${key}=${value}`).join('; ');
  }
  async req(path, { method = 'GET', body, headers = {} } = {}) {
    const sent = { 'Content-Type': 'application/json', ...headers };
    const cookieHeader = this.header();
    if (cookieHeader) sent.Cookie = cookieHeader;
    const response = await fetch(base + path, {
      method,
      headers: sent,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookies = response.headers.getSetCookie?.() || [];
    for (const row of setCookies) {
      const pair = row.split(';')[0];
      const index = pair.indexOf('=');
      if (index < 1) continue;
      const name = pair.slice(0, index);
      const value = pair.slice(index + 1);
      if (!value) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    const text = await response.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { raw: text.slice(0, 300) };
    }
    return { status: response.status, ok: response.ok, json };
  }
}

const results = [];
function record(section, label, pass, detail = '') {
  results.push({ section, label, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  [${section}] ${label}${detail ? ` — ${detail}` : ''}`);
}
const money = (paise) => `₹${(Number(paise || 0) / 100).toFixed(2)}`;

const owner = new Session('owner');
const login = await owner.req('/auth/login', {
  method: 'POST',
  body: { email: 'owner@automora.house', password: PASSWORD },
});
record('setup', 'owner sign-in', login.ok, login.ok ? login.json.data.user.name : `${login.status}`);
if (!login.ok) process.exit(1);

const stamp = Date.now().toString().slice(-8);
const future = (days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString();
};

/* ------------------------------------------------------------------ */
/* A. Custom tailoring: reservation → issue → stages → balance → delivery */
/* ------------------------------------------------------------------ */
const customerList = await owner.req('/customers?limit=100');
const customers = customerList.json?.data?.items || [];
let pickedCustomer = null;
let pickedProfile = null;
for (const customer of customers) {
  const detail = await owner.req(`/customers/${customer._id}`);
  const profiles = detail.json?.data?.measurementProfiles || [];
  const profile = profiles.find((entry) => entry.garmentType === 'Shirt' && entry.currentVersion > 0 && entry.versions?.length);
  if (profile) {
    pickedCustomer = detail.json.data.customer;
    pickedProfile = profile;
    break;
  }
}
if (!pickedCustomer && customers.length) {
  pickedCustomer = customers[0];
  const detail = await owner.req(`/customers/${pickedCustomer._id}`);
  const profiles = detail.json?.data?.measurementProfiles || [];
  pickedProfile = profiles.find((entry) => entry.garmentType === 'Shirt') || null;
}
record('tailoring', 'client with Shirt measurement history found', Boolean(pickedCustomer), pickedCustomer?.name || 'none');
record(
  'tailoring',
  'existing measurement version available',
  Boolean(pickedProfile?.currentVersion),
  pickedProfile ? `v${pickedProfile.currentVersion}` : 'will capture new',
);

const tailorResponse = await owner.req('/tailors?active=all');
const tailors = tailorResponse.json?.data?.items || [];
const tailor =
  tailors.find((entry) => entry.active && entry.skills?.includes('Shirt') && entry.capacityPercent < 100) ||
  tailors.find((entry) => entry.active && entry.skills?.includes('Shirt')) ||
  null;
record('tailoring', 'Shirt tailor available', Boolean(tailor), tailor ? `${tailor.name} · ${tailor.capacityPercent}% load` : 'none');

const fabricResponse = await owner.req('/fabrics?limit=100');
const fabrics = (fabricResponse.json?.data?.items || []).filter((entry) => entry.availableQty >= 6);
let fabric = null;
let roll = null;
for (const entry of fabrics) {
  const detail = await owner.req(`/fabrics/${entry._id}`);
  const candidate = (detail.json?.data?.rolls || []).find(
    (item) => item.status === 'open' && item.availableQty >= 6,
  );
  if (candidate) {
    fabric = detail.json.data.fabric;
    roll = candidate;
    break;
  }
}
record('tailoring', 'open fabric roll with 6m available', Boolean(roll), roll ? `${roll.rollNumber} · ${roll.availableQty}m` : 'none');

const measurementPayload = pickedProfile?.currentVersion
  ? {
      measurementProfileId: pickedProfile._id,
      measurementVersion: pickedProfile.currentVersion,
    }
  : {
      newMeasurement: {
        unit: 'inch',
        values: { chest: 40, waist: 34, length: 30 },
        fitPreference: 'Classic',
        notes: 'Audit capture',
      },
    };

const orderPayload = {
  customerId: pickedCustomer._id,
  garmentType: 'Shirt',
  style: {
    name: `Audit Commission ${stamp}`,
    description: 'SRS audit probe — safe to remove',
    collar: 'Cutaway',
    lapel: '',
    monogram: 'AUD',
    notes: '',
  },
  quantity: 1,
  ...measurementPayload,
  ...(roll ? { fabricRollId: roll._id, fabricMeters: 4 } : {}),
  ...(tailor ? { tailorId: tailor._id } : {}),
  price: 1200000,
  discountPercent: 0,
  advance: 300000,
  paymentMode: 'cash',
  deliveryDate: future(14),
  instructions: 'SRS workflow audit — safe to remove',
  priority: 'standard',
};

const rollBefore = roll ? { availableQty: roll.availableQty, reservedQty: roll.reservedQty, issuedQty: roll.issuedQty } : null;
const created = await owner.req('/tailoring', { method: 'POST', body: orderPayload });
const order = created.json?.data?.order;
const jobCard = created.json?.data?.jobCard;
record('tailoring', 'commission created with advance', created.status === 201, created.status === 201 ? order.orderNumber : `${created.status} ${created.json?.message || ''}`);
if (!order) {
  console.log('\nCannot continue tailoring workflow without an order.');
} else {
  record('tailoring', 'advance and balance recorded', order.paid === 300000 && order.balance === 900000, `paid ${money(order.paid)} · balance ${money(order.balance)}`);
  record(
    'tailoring',
    'job card raised at Booked',
    Boolean(jobCard) && jobCard.currentStage === 'booked' && jobCard.status === 'active',
    jobCard?.jobNumber || 'missing',
  );

  if (roll) {
    const rollAfterReserve = (await owner.req(`/fabrics/${fabric._id}`)).json?.data?.rolls?.find(
      (entry) => String(entry._id) === String(roll._id),
    );
    record(
      'fabric',
      'reservation moves available → reserved',
      rollAfterReserve?.availableQty === rollBefore.availableQty - 4 &&
        rollAfterReserve?.reservedQty === rollBefore.reservedQty + 4,
      `available ${rollAfterReserve?.availableQty}m · reserved ${rollAfterReserve?.reservedQty}m`,
    );
  }

  // Measurement history: create a new version, original order snapshot must not change.
  const versionBefore = order.measurementVersion;
  const added = await owner.req(`/customers/${pickedCustomer._id}/measurements`, {
    method: 'POST',
    body: {
      garmentType: 'Shirt',
      unit: 'inch',
      values: { chest: 41, waist: 35, length: 31 },
      fitPreference: 'Classic',
      notes: 'SRS audit version probe',
    },
  });
  record('measurements', 'new version appended', added.status === 201, added.status === 201 ? `v${added.json.data.profile.currentVersion}` : `${added.status}`);
  const orderAfterVersion = await owner.req(`/tailoring/${order._id}`);
  record(
    'measurements',
    'existing order keeps its measurement snapshot',
    orderAfterVersion.json?.data?.order?.measurementVersion === versionBefore &&
      orderAfterVersion.json?.data?.order?.measurementSnapshot?.version === versionBefore,
    `order remains v${orderAfterVersion.json?.data?.order?.measurementVersion}`,
  );

  const jobId = jobCard?._id || order.jobCard;
  const stage = async (key, notes = `Audit ${key}`) =>
    owner.req(`/production/jobs/${jobId}/stage`, {
      method: 'POST',
      body: { stage: key, notes },
    });

  const prematureDelivery = await stage('delivered', 'Audit premature delivery probe');
  record(
    'tailoring',
    'delivery blocked while balance outstanding',
    prematureDelivery.status === 409 && /remaining|balance|Collect/i.test(prematureDelivery.json?.message || ''),
    `${prematureDelivery.status} · ${prematureDelivery.json?.message || ''}`,
  );

  const issued = await stage('fabric_issued', 'Materials released for audit commission');
  record('tailoring', 'stage → Fabric Issued', issued.status === 200, `${issued.status}`);
  record(
    'fabric',
    'issue moves reserved → issued',
    issued.json?.data?.order?.fabric?.issuedMeters === 4,
    `issued ${issued.json?.data?.order?.fabric?.issuedMeters}m`,
  );

  const cutting = await stage('cutting', 'Pattern laid — audit');
  record('tailoring', 'stage → Cutting', cutting.status === 200, `${cutting.status}`);

  const backward = await stage('booked', 'Illegal backward probe');
  record('tailoring', 'backward stage move rejected', backward.status === 409, `${backward.status} · ${backward.json?.message || ''}`);

  record('tailoring', 'stage → Stitching', (await stage('stitching', 'Stitching — audit')).status === 200);
  record('tailoring', 'stage → Trial', (await stage('trial', 'First fitting completed — audit')).status === 200);

  const reworkWithoutNote = await stage('alteration', '');
  record(
    'tailoring',
    'alteration requires a rework note',
    reworkWithoutNote.status === 409,
    `${reworkWithoutNote.status} · ${reworkWithoutNote.json?.message || ''}`,
  );
  record('tailoring', 'stage → Alteration', (await stage('alteration', 'Take in waist 1cm — audit')).status === 200);
  record('tailoring', 'stage → Quality Check', (await stage('quality_check', 'QC passed — audit')).status === 200);
  const ready = await stage('ready', 'Pressed and ready — audit');
  record('tailoring', 'stage → Ready', ready.status === 200, `${ready.status}`);

  if (roll) {
    const consumption = await owner.req(`/tailoring/${order._id}/fabric/use`, {
      method: 'POST',
      body: { type: 'consumption', quantity: 2.5, notes: 'Audit consumption' },
    });
    record('fabric', 'consumption recorded', consumption.status === 200, `rolled ${consumption.json?.data?.roll?.consumedQty}m`);
    const wastage = await owner.req(`/tailoring/${order._id}/fabric/use`, {
      method: 'POST',
      body: { type: 'wastage', quantity: 1, notes: 'Audit wastage' },
    });
    record('fabric', 'wastage recorded', wastage.status === 200, `waste ${wastage.json?.data?.roll?.wastageQty}m`);
    const overReconcile = await owner.req(`/tailoring/${order._id}/fabric/use`, {
      method: 'POST',
      body: { type: 'consumption', quantity: 0.75, notes: 'Audit over-reconcile probe' },
    });
    record(
      'fabric',
      'reconciliation cannot exceed issued metres',
      overReconcile.status === 409,
      `${overReconcile.status} · ${overReconcile.json?.message || ''}`,
    );
    const finalUse = await owner.req(`/tailoring/${order._id}/fabric/use`, {
      method: 'POST',
      body: { type: 'consumption', quantity: 0.5, notes: 'Audit final reconciliation' },
    });
    record('fabric', 'remaining issued metres reconciled', finalUse.status === 200, `${finalUse.status}`);
    const detail = await owner.req(`/tailoring/${order._id}`);
    const movementTypes = new Set((detail.json?.data?.fabricMovements || []).map((entry) => entry.type));
    record(
      'fabric',
      'movement ledger links reservation, issue, consumption and wastage',
      ['reservation', 'issue', 'consumption', 'wastage'].every((type) => movementTypes.has(type)),
      [...movementTypes].join(', '),
    );
  }

  const readyNotice = await owner.req(`/notifications?q=${encodeURIComponent(order.orderNumber)}&limit=50`);
  const notices = readyNotice.json?.data?.items || [];
  record(
    'notifications',
    'ready-for-delivery notice logged',
    notices.some((entry) => entry.type === 'ready_for_delivery'),
    `${notices.length} log(s) for ${order.orderNumber}`,
  );

  const blockedDelivery = await stage('delivered', 'Audit delivery probe before settlement');
  record(
    'tailoring',
    'delivery still blocked at Ready with balance',
    blockedDelivery.status === 409,
    `${blockedDelivery.status} · ${blockedDelivery.json?.message || ''}`,
  );

  const collection = await owner.req(`/tailoring/${order._id}/payments`, {
    method: 'POST',
    body: { amount: 900000, method: 'cash', reference: 'AUDIT', notes: 'Balance for audit commission' },
  });
  record('finance', 'tailoring balance collected', collection.status === 201, `${collection.status} · remaining ${money(collection.json?.data?.order?.balance)}`);

  const overCollection = await owner.req(`/tailoring/${order._id}/payments`, {
    method: 'POST',
    body: { amount: 100, method: 'cash', reference: 'AUDIT', notes: 'Over-collection probe' },
  });
  record(
    'finance',
    'tailoring over-collection rejected',
    overCollection.status === 409,
    `${overCollection.status} · ${overCollection.json?.message || ''}`,
  );

  const delivered = await stage('delivered', 'Handed over — audit');
  record('tailoring', 'stage → Delivered after settlement', delivered.status === 200, `${delivered.status}`);
  record(
    'tailoring',
    'delivery closes order and job card',
    delivered.json?.data?.order?.status === 'delivered' && delivered.json?.data?.jobCard?.status === 'completed',
    `order ${delivered.json?.data?.order?.status} · job ${delivered.json?.data?.jobCard?.status}`,
  );
  const afterDelivery = await stage('ready', 'Post-delivery probe');
  record('tailoring', 'post-delivery stage change rejected', afterDelivery.status === 409, `${afterDelivery.status}`);
}

/* ------------------------------------------------------------------ */
/* B. Cancellation releases reserved fabric                            */
/* ------------------------------------------------------------------ */
if (pickedCustomer && roll && fabric) {
  const rollBeforeCancel = (await owner.req(`/fabrics/${fabric._id}`)).json?.data?.rolls?.find(
    (entry) => String(entry._id) === String(roll._id),
  );
  const cancelOrder = await owner.req('/tailoring', {
    method: 'POST',
    body: {
      customerId: pickedCustomer._id,
      garmentType: 'Shirt',
      style: {
        name: `Audit Cancellation ${stamp}`,
        description: 'Cancellation probe',
        collar: 'Cutaway',
        lapel: '',
        monogram: '',
        notes: '',
      },
      quantity: 1,
      ...(pickedProfile
        ? { measurementProfileId: pickedProfile._id, measurementVersion: pickedProfile.currentVersion }
        : {
            newMeasurement: {
              unit: 'inch',
              values: { chest: 40, waist: 34, length: 30 },
              fitPreference: 'Classic',
              notes: 'Audit capture',
            },
          }),
      fabricRollId: roll._id,
      fabricMeters: 2,
      price: 500000,
      discountPercent: 0,
      advance: 0,
      deliveryDate: future(10),
      instructions: 'Cancellation probe',
      priority: 'standard',
    },
  });
  const cancelJob = cancelOrder.json?.data?.jobCard;
  record('tailoring', 'second commission booked for cancellation test', cancelOrder.status === 201, `${cancelOrder.status}`);
  if (cancelJob) {
    const cancelled = await owner.req(`/production/jobs/${cancelJob._id}/stage`, {
      method: 'POST',
      body: { stage: 'cancelled', notes: 'Client cancelled — audit probe' },
    });
    record('tailoring', 'commission cancelled', cancelled.status === 200, `${cancelled.status} · ${cancelled.json?.data?.order?.status}`);
    const rollAfterCancel = (await owner.req(`/fabrics/${fabric._id}`)).json?.data?.rolls?.find(
      (entry) => String(entry._id) === String(roll._id),
    );
    record(
      'fabric',
      'cancellation releases unused reservation',
      rollAfterCancel?.availableQty === rollBeforeCancel.availableQty &&
        rollAfterCancel?.reservedQty === rollBeforeCancel.reservedQty,
      `available ${rollAfterCancel?.availableQty}m · reserved ${rollAfterCancel?.reservedQty}m`,
    );
  }
}

/* ------------------------------------------------------------------ */
/* C. Return ledger: partial-paid invoice and unpaid invoice           */
/* ------------------------------------------------------------------ */
const productResponse = await owner.req('/products?limit=100');
const product = (productResponse.json?.data?.items || [])
  .filter((entry) => entry.active)
  .find((entry) => entry.variants?.some((variant) => variant.active && variant.stock >= 2));
const variant = product?.variants?.find((entry) => entry.active && entry.stock >= 2);
const returnCustomer = pickedCustomer || customers[0];

const quoteFor = async (customerId) => {
  const response = await owner.req('/invoices/quote', {
    method: 'POST',
    body: {
      customerId,
      items: [{ productId: product._id, variantId: variant._id, quantity: 1 }],
      discountPercent: 0,
    },
  });
  return response.json?.data?.total;
};

if (product && variant && returnCustomer) {
  const total = await quoteFor(returnCustomer._id);
  const paid = Math.max(1, Math.floor(total / 2));
  const partialInvoice = await owner.req('/invoices', {
    method: 'POST',
    body: {
      customerId: returnCustomer._id,
      items: [{ productId: product._id, variantId: variant._id, quantity: 1 }],
      discountPercent: 0,
      payments: [{ mode: 'cash', amount: paid, reference: 'AUDIT' }],
      notes: 'Audit partial-paid return probe',
    },
  });
  const invoice = partialInvoice.json?.data?.invoice;
  record(
    'returns',
    'partial-paid invoice created',
    partialInvoice.status === 201 && invoice?.paymentStatus === 'partial',
    `${invoice?.invoiceNumber || partialInvoice.status} · paid ${money(invoice?.paid)} of ${money(invoice?.total)}`,
  );

  if (invoice) {
    const firstReturn = await owner.req(`/invoices/${invoice._id}/returns`, {
      method: 'POST',
      body: {
        items: [{ invoiceItemId: invoice.items[0]._id, quantity: 1, condition: 'resellable', restock: true }],
        reason: 'Audit partial-paid return probe',
        refundMethod: 'cash',
        refundReference: 'AUDIT',
      },
    });
    const returnId = firstReturn.json?.data?.salesReturn?._id;
    record('returns', 'partial-paid return posted', firstReturn.status === 201, `${firstReturn.status} · ${firstReturn.json?.data?.salesReturn?.creditNoteNumber || ''}`);

    if (returnId) {
      const refreshed = (await owner.req(`/invoices/${invoice._id}`)).json?.data?.invoice;
      const payments = (await owner.req('/finance/payments?limit=100')).json?.data?.items || [];
      const refund = payments.find((entry) => String(entry.salesReturn) === String(returnId));
      record(
        'returns',
        'refund capped at amount actually paid',
        refund && Math.abs(refund.amount) <= paid,
        refund ? `refund ${money(refund.amount)} against ${money(paid)} paid` : 'no refund payment found',
      );
      record(
        'returns',
        'return clears the invoice balance',
        refreshed?.balance === 0,
        `balance remains ${money(refreshed?.balance)} after returning ${money(refreshed?.returnedAmount)}`,
      );
      record(
        'returns',
        'returned invoice leaves partial payment status',
        refreshed?.paymentStatus !== 'partial',
        `status ${refreshed?.paymentStatus} · invoice ${refreshed?.status}`,
      );
    }
  }

  // Unpaid invoice: a cash refund must not be issued when nothing was collected.
  const unpaidInvoice = await owner.req('/invoices', {
    method: 'POST',
    body: {
      customerId: returnCustomer._id,
      items: [{ productId: product._id, variantId: variant._id, quantity: 1 }],
      discountPercent: 0,
      payments: [],
      notes: 'Audit unpaid return probe',
    },
  });
  const unpaid = unpaidInvoice.json?.data?.invoice;
  record(
    'returns',
    'unpaid invoice created for return probe',
    unpaidInvoice.status === 201 && unpaid?.paymentStatus === 'unpaid',
    `${unpaid?.invoiceNumber || unpaidInvoice.status} · balance ${money(unpaid?.balance)}`,
  );
  if (unpaid) {
    const unpaidReturn = await owner.req(`/invoices/${unpaid._id}/returns`, {
      method: 'POST',
      body: {
        items: [{ invoiceItemId: unpaid.items[0]._id, quantity: 1, condition: 'resellable', restock: true }],
        reason: 'Audit unpaid return probe',
        refundMethod: 'cash',
        refundReference: 'AUDIT',
      },
    });
    const unpaidReturnId = unpaidReturn.json?.data?.salesReturn?._id;
    const payments = (await owner.req('/finance/payments?limit=100')).json?.data?.items || [];
    const unpaidRefund = payments.find((entry) => String(entry.salesReturn) === String(unpaidReturnId));
    record(
      'returns',
      'unpaid return does not issue a cash refund',
      unpaidReturn.status === 201 && !unpaidRefund,
      unpaidRefund ? `refund ${money(unpaidRefund.amount)} issued on an unpaid invoice` : `${unpaidReturn.status} · no refund`,
    );
    const refreshedUnpaid = (await owner.req(`/invoices/${unpaid._id}`)).json?.data?.invoice;
    record(
      'returns',
      'unpaid return does not leave phantom receivable',
      refreshedUnpaid?.balance === 0,
      `balance remains ${money(refreshedUnpaid?.balance)}`,
    );
  }

  const finance = (await owner.req('/finance')).json?.data;
  record(
    'finance',
    'finance overview reflects returned value',
    Number(finance?.summary?.returns || 0) > 0,
    `returns ${money(finance?.summary?.returns)} · receivables ${money(finance?.summary?.receivables)}`,
  );
}

/* ------------------------------------------------------------------ */
/* D. GST: B2C inter-state should use IGST, not CGST/SGST              */
/* ------------------------------------------------------------------ */
if (product && variant) {
  const settingsResponse = await owner.req('/admin/settings');
  const settings = settingsResponse.json?.data?.settings || settingsResponse.json?.data;
  const sellerCode = String(settings?.address?.stateCode || '').padStart(2, '0');
  const buyerCode = sellerCode === '24' ? '27' : '24';
  const buyerState = buyerCode === '24' ? 'Gujarat' : 'Maharashtra';
  const mobileBase = `9${String(Date.now()).slice(-9)}`;

  const b2c = await owner.req('/customers', {
    method: 'POST',
    body: {
      name: `Audit B2C ${stamp}`,
      mobile: mobileBase,
      email: `audit.b2c.${stamp}@example.com`,
      address: { line1: 'Audit address', city: buyerCode === '24' ? 'Ahmedabad' : 'Mumbai', state: buyerState, stateCode: buyerCode, pincode: '380001', country: 'India' },
      gstin: '',
      notes: 'SRS GST audit probe',
    },
  });
  const b2cCustomer = b2c.json?.data?.customer;
  if (b2cCustomer) {
    const quote = await owner.req('/invoices/quote', {
      method: 'POST',
      body: {
        customerId: b2cCustomer._id,
        items: [{ productId: product._id, variantId: variant._id, quantity: 1 }],
        discountPercent: 0,
      },
    });
    const data = quote.json?.data;
    record(
      'tax',
      'inter-state B2C sale uses IGST',
      quote.status === 200 && data?.taxMode === 'inter' && data?.igst > 0,
      `seller ${sellerCode} → buyer ${buyerCode} · mode ${data?.taxMode} · IGST ${money(data?.igst)} · CGST ${money(data?.cgst)} · SGST ${money(data?.sgst)}`,
    );
  } else {
    record('tax', 'B2C guest created for tax probe', false, `${b2c.status} · ${b2c.json?.message || ''}`);
  }

  const mobileB2B = `8${String(Date.now()).slice(-9)}`;
  const b2b = await owner.req('/customers', {
    method: 'POST',
    body: {
      name: `Audit B2B ${stamp}`,
      mobile: mobileB2B,
      email: `audit.b2b.${stamp}@example.com`,
      address: { line1: 'Audit address', city: buyerCode === '24' ? 'Ahmedabad' : 'Mumbai', state: buyerState, stateCode: buyerCode, pincode: '380001', country: 'India' },
      gstin: `${buyerCode}AACCT5510H1Z2`,
      notes: 'SRS GST audit probe',
    },
  });
  const b2bCustomer = b2b.json?.data?.customer;
  if (b2bCustomer) {
    const quote = await owner.req('/invoices/quote', {
      method: 'POST',
      body: {
        customerId: b2bCustomer._id,
        items: [{ productId: product._id, variantId: variant._id, quantity: 1 }],
        discountPercent: 0,
      },
    });
    record(
      'tax',
      'inter-state B2B sale uses IGST',
      quote.status === 200 && quote.json?.data?.taxMode === 'inter',
      `mode ${quote.json?.data?.taxMode} · IGST ${money(quote.json?.data?.igst)}`,
    );
  }
}

const failures = results.filter((entry) => !entry.pass);
console.log(`\n${results.length - failures.length}/${results.length} workflow checks passed`);
if (failures.length) {
  console.log('\nFailures:');
  for (const failure of failures) console.log(` - [${failure.section}] ${failure.label}: ${failure.detail}`);
  process.exitCode = 1;
}
