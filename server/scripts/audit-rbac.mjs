/**
 * SRS audit harness — read-only except for one scoped appointment probe.
 * Exercises every role against every module, discount ceilings, tailor data
 * scope, cookie handling, refresh replay, logout invalidation and validation.
 * Run with the API on :5000: node server/scripts/audit-rbac.mjs
 */
const base = process.env.API_URL || 'http://localhost:5000/api';
const PASSWORD = process.env.SEED_DEMO_PASSWORD || 'Automora@2026';
const roles = ['owner', 'manager', 'sales', 'inventory', 'tailor', 'accountant'];
const emailFor = (role) => `${role === 'accountant' ? 'accounts' : role}@automora.house`;

class Session {
  constructor(label = '') {
    this.label = label;
    this.cookies = new Map();
  }
  header(explicit) {
    if (explicit) return explicit;
    return [...this.cookies.entries()].map(([key, value]) => `${key}=${value}`).join('; ');
  }
  async req(path, { method = 'GET', body, headers = {}, cookie } = {}) {
    const sent = { 'Content-Type': 'application/json', ...headers };
    const cookieHeader = this.header(cookie);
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
      json = { raw: text.slice(0, 200) };
    }
    return { status: response.status, ok: response.ok, json, headers: response.headers, setCookies };
  }
}

const results = [];
function record(section, label, pass, detail = '') {
  results.push({ section, label, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  [${section}] ${label}${detail ? ` — ${detail}` : ''}`);
}

async function login(role) {
  const session = new Session(role);
  const response = await session.req('/auth/login', {
    method: 'POST',
    body: { email: emailFor(role), password: PASSWORD },
  });
  record('auth', `${role} login`, response.ok, response.ok ? `${response.json.data.user.permissions.length} permissions` : `${response.status}`);
  return { session, response };
}

const getMatrix = [
  ['dashboard', '/dashboard', ['owner', 'manager', 'sales', 'inventory', 'accountant']],
  ['products', '/products?limit=1', ['owner', 'manager', 'sales', 'inventory', 'accountant']],
  ['inventory', '/inventory?limit=1', ['owner', 'manager', 'sales', 'inventory', 'accountant']],
  ['invoices', '/invoices?limit=1', ['owner', 'manager', 'sales', 'accountant']],
  ['customers', '/customers?limit=1', ['owner', 'manager', 'sales', 'inventory', 'tailor', 'accountant']],
  ['measurements', '/customers/measurements', ['owner', 'manager', 'sales', 'tailor']],
  ['appointments', '/appointments', ['owner', 'manager', 'sales', 'tailor']],
  ['tailoring', '/tailoring?limit=1', ['owner', 'manager', 'sales', 'tailor', 'accountant']],
  ['production', '/production/board', ['owner', 'manager', 'tailor']],
  ['fabrics', '/fabrics?limit=1', ['owner', 'manager', 'sales', 'inventory']],
  ['suppliers', '/procurement/suppliers', ['owner', 'manager', 'inventory', 'accountant']],
  ['purchases', '/procurement/purchases', ['owner', 'manager', 'inventory', 'accountant']],
  ['finance', '/finance', ['owner', 'manager', 'accountant']],
  ['tailor payouts', '/finance/tailor-payouts', ['owner', 'manager', 'accountant']],
  ['reports', '/reports', ['owner', 'manager', 'inventory', 'accountant']],
  ['notifications', '/notifications', ['owner', 'manager', 'sales', 'inventory', 'accountant']],
  ['users', '/admin/users', ['owner']],
  ['audit', '/admin/audit', ['owner']],
  ['settings', '/admin/settings', ['owner']],
];

const writeMatrix = [
  ['pos quote', 'POST', '/invoices/quote', {}, ['owner', 'manager', 'sales']],
  ['product create', 'POST', '/products', {}, ['owner', 'manager', 'inventory']],
  ['return approval', 'POST', '/invoices/000000000000000000000000/returns', {}, ['owner', 'manager']],
  ['exchange approval', 'POST', '/invoices/000000000000000000000000/exchanges', {}, ['owner', 'manager']],
  ['fabric return', 'POST', '/tailoring/000000000000000000000000/fabric/return', {}, ['owner', 'manager', 'inventory']],
  ['tailor payout', 'POST', '/finance/tailor-payouts', {}, ['owner', 'accountant']],
  ['stock request', 'POST', '/inventory/adjustments', {}, ['owner', 'manager', 'inventory']],
  ['stock approval', 'POST', '/inventory/adjustments/000000000000000000000000/decide', {}, ['owner', 'manager']],
  ['expense', 'POST', '/finance/expenses', {}, ['owner', 'accountant']],
  ['supplier create', 'POST', '/procurement/suppliers', {}, ['owner', 'manager', 'inventory']],
  ['purchase create', 'POST', '/procurement/purchases', {}, ['owner', 'manager', 'inventory']],
  ['appointment create', 'POST', '/appointments', {}, ['owner', 'manager', 'sales', 'tailor']],
  ['notification send', 'POST', '/notifications', {}, ['owner', 'manager', 'sales', 'inventory', 'accountant']],
  ['fabric roll', 'POST', '/fabrics/000000000000000000000000/rolls', {}, ['owner', 'manager', 'inventory']],
  ['stage update', 'POST', '/production/jobs/000000000000000000000000/stage', {}, ['owner', 'manager', 'tailor']],
  ['tailor assignment', 'POST', '/production/jobs/000000000000000000000000/assign', {}, ['owner', 'manager']],
  ['tailoring create', 'POST', '/tailoring', {}, ['owner', 'manager', 'sales']],
  ['user create', 'POST', '/admin/users', {}, ['owner']],
  ['settings update', 'PATCH', '/admin/settings', {}, ['owner']],
];

const sessions = {};
for (const role of roles) {
  sessions[role] = await login(role);
}

for (const [moduleName, path, allowed] of getMatrix) {
  for (const role of roles) {
    const response = await sessions[role].session.req(path);
    const expectAllowed = allowed.includes(role);
    const pass = expectAllowed ? response.status === 200 : response.status === 403;
    record('module access', `${role} → ${moduleName}`, pass, `${response.status}${expectAllowed ? ' (allowed)' : ' (blocked)'}`);
  }
}

for (const [action, method, path, body, allowed] of writeMatrix) {
  for (const role of roles.filter((entry) => !allowed.includes(entry))) {
    const response = await sessions[role].session.req(path, { method, body });
    record('write guards', `${role} → ${action}`, response.status === 403, `${response.status} (blocked)`);
  }
}

// Discount ceilings.
const owner = sessions.owner.session;
const productResponse = await owner.req('/products?limit=100');
const product = productResponse.json.data.items.find((item) =>
  item.variants.some((variant) => variant.active && variant.stock > 2),
);
const variant = product.variants.find((entry) => entry.active && entry.stock > 2);
const quote = (session, discountPercent) =>
  session.req('/invoices/quote', {
    method: 'POST',
    body: { customerId: null, items: [{ productId: product._id, variantId: variant._id, quantity: 1 }], discountPercent },
  });

for (const [role, ceiling] of [['owner', 100], ['manager', 25], ['sales', 5]]) {
  const atCeiling = await quote(sessions[role].session, ceiling);
  record('discounts', `${role} at ${ceiling}%`, atCeiling.status === 200, `${atCeiling.status}`);
  const overCeiling = await quote(sessions[role].session, ceiling + 0.5);
  // Above 100% is rejected by request validation; lower ceilings are policy conflicts.
  const expected = ceiling >= 100 ? 400 : 409;
  record('discounts', `${role} above ${ceiling}%`, overCeiling.status === expected, `${overCeiling.status}`);
}
for (const role of ['inventory', 'tailor', 'accountant']) {
  const denied = await quote(sessions[role].session, 0);
  record('discounts', `${role} cannot quote/sell`, denied.status === 403, `${denied.status}`);
}

// Negative-stock guard is a failed mutation: quote must reject without changing stock.
const overStock = await owner.req('/invoices/quote', {
  method: 'POST',
  body: {
    customerId: null,
    items: [{ productId: product._id, variantId: variant._id, quantity: 50 }],
    discountPercent: 0,
  },
});
record('integrity', 'oversell rejected at quote', overStock.status === 409, `${overStock.status}`);

// Tailor scope.
const tailor = sessions.tailor.session;
const ownerBoard = await owner.req('/production/board');
const tailorBoard = await tailor.req('/production/board');
const assignedIds = new Set(tailorBoard.json.data.jobs.map((job) => String(job.tailor)));
record('tailor scope', 'board contains assigned work only', assignedIds.size === 1, `${tailorBoard.json.data.jobs.length} jobs / ${assignedIds.size} bench`);
const unassignedJob = ownerBoard.json.data.jobs.find((job) => !assignedIds.has(String(job.tailor)));
if (unassignedJob) {
  const denied = await tailor.req(`/production/jobs/${unassignedJob._id}`);
  record('tailor scope', 'unassigned job card blocked', denied.status === 403, `${denied.status}`);
}
const allOrders = await owner.req('/tailoring?limit=100');
const tailorOrders = await tailor.req('/tailoring?limit=100');
record(
  'tailor scope',
  'order list narrowed',
  tailorOrders.json.data.meta.total < allOrders.json.data.meta.total,
  `${tailorOrders.json.data.meta.total} of ${allOrders.json.data.meta.total}`,
);
const unassignedOrder = allOrders.json.data.items.find(
  (order) => !tailorOrders.json.data.items.some((entry) => String(entry._id) === String(order._id)),
);
if (unassignedOrder) {
  const denied = await tailor.req(`/tailoring/${unassignedOrder._id}`);
  record('tailor scope', 'unassigned commission blocked', denied.status === 404, `${denied.status}`);
}
const assignedCustomers = new Set(
  tailorOrders.json.data.items.map((order) => String(order.customer?._id || order.customer)),
);
const measurementList = await tailor.req('/customers/measurements');
const visibleCustomers = new Set(measurementList.json.data.items.map((item) => String(item.customer?._id || item.customer)));
const leakedCustomers = [...visibleCustomers].filter((id) => !assignedCustomers.has(id));
record(
  'tailor scope',
  'global measurement list narrowed',
  leakedCustomers.length === 0,
  `${visibleCustomers.size} clients visible, ${assignedCustomers.size} assigned, ${leakedCustomers.length} unassigned`,
);
const appointments = await tailor.req('/appointments');
const foreignAppointments = appointments.json.data.items.filter(
  (appointment) => !assignedIds.has(String(appointment.tailor)),
);
record('tailor scope', 'appointment diary narrowed', foreignAppointments.length === 0, `${foreignAppointments.length} foreign`);

// Appointment creation is permission-gated but not data-scoped. Probe once, then cancel as owner.
const foreignCustomer = allOrders.json.data.items.find(
  (order) => !assignedCustomers.has(String(order.customer?._id || order.customer)),
);
if (foreignCustomer) {
  const scheduledAt = new Date(Date.now() + 45 * 24 * 60 * 60 * 1000);
  scheduledAt.setHours(11, 0, 0, 0);
  const created = await tailor.req('/appointments', {
    method: 'POST',
    body: {
      customerId: foreignCustomer.customer?._id || foreignCustomer.customer,
      type: 'fitting',
      scheduledAt: scheduledAt.toISOString(),
      durationMinutes: 30,
      notes: 'Scoping probe — safe to remove',
    },
  });
  record(
    'tailor scope',
    'appointment creation restricted to assigned clients',
    created.status === 403,
    created.status === 201 ? '201 — arbitrary client accepted (probe cancelled)' : `${created.status}`,
  );
  const probeId = created.json?.data?.appointment?._id;
  if (probeId) {
    await owner.req(`/appointments/${probeId}`, { method: 'PATCH', body: { status: 'cancelled', notes: 'Audit probe' } });
  }
}

// Explicit six-role negative authorization checks: every role is denied at
// least one action outside its remit (or, for Owner, an immutable surface).
const negativeReads = [
  ['owner', 'PATCH', '/admin/audit', {}, 404, 'audit trail is immutable'],
  ['manager', 'GET', '/admin/users', undefined, 403, 'staff administration'],
  ['sales', 'GET', '/finance', undefined, 403, 'finance ledger'],
  ['inventory', 'GET', '/invoices?limit=1', undefined, 403, 'sales ledger'],
  ['tailor', 'GET', '/invoices?limit=1', undefined, 403, 'sales ledger'],
  ['accountant', 'GET', '/customers/measurements', undefined, 403, 'measurement book'],
];
for (const [role, method, path, body, expected, label] of negativeReads) {
  const response = await sessions[role].session.req(path, { method, body });
  record('negative authz', `${role} denied ${label}`, response.status === expected, `${response.status}`);
}
const negativeWrites = [
  ['owner', {}], // owner validation guard is exercised below
  ['manager', { email: 'blocked@automora.house', name: 'Blocked', role: 'sales' }],
  ['sales', { category: 'other', amount: 100, description: 'Blocked probe' }],
  ['inventory', { items: [] }],
  ['tailor', { customerId: '000000000000000000000000' }],
  ['accountant', { productId: '000000000000000000000000', variantId: '000000000000000000000000', quantity: 1 }],
];
const negativeWritePaths = {
  owner: ['POST', '/invoices/quote'],
  manager: ['POST', '/admin/users'],
  sales: ['POST', '/finance/expenses'],
  inventory: ['POST', '/invoices/quote'],
  tailor: ['POST', '/tailoring'],
  accountant: ['POST', '/inventory/adjustments'],
};
for (const [role, body] of negativeWrites) {
  const [method, path] = negativeWritePaths[role];
  const expected = role === 'owner' ? 400 : 403;
  const response = await sessions[role].session.req(path, { method, body });
  record('negative authz', `${role} denied ${path}`, response.status === expected, `${response.status}`);
}

// Measurement confidentiality through the customer 360 view.
const accountantCustomer = allOrders.json.data.items[0]?.customer;
const accountantCustomerId = accountantCustomer?._id || accountantCustomer;
if (accountantCustomerId) {
  const detail = await sessions.accountant.session.req(`/customers/${accountantCustomerId}`);
  const leakedProfiles = detail.json?.data?.measurementProfiles?.length || 0;
  record(
    'negative authz',
    'accountant customer 360 hides measurement values',
    detail.status === 200 && leakedProfiles === 0 && detail.json?.data?.measurementsRestricted === true,
    `${detail.status} · ${leakedProfiles} profiles`,
  );
  const direct = await sessions.accountant.session.req(`/customers/${accountantCustomerId}/measurements`);
  record('negative authz', 'accountant cannot open measurement endpoint', direct.status === 403, `${direct.status}`);
}
if (foreignCustomer) {
  const foreignMeasurements = await tailor.req(
    `/customers/${foreignCustomer.customer?._id || foreignCustomer.customer}/measurements`,
  );
  record('negative authz', 'tailor cannot read unassigned measurements by id', foreignMeasurements.status === 403, `${foreignMeasurements.status}`);
}

// Client visibility across roles: the directory is shared, financial detail is not.
const ownerCustomers = await owner.req('/customers?limit=100&active=all');
const tailorCustomers = await sessions.tailor.session.req('/customers?limit=100&active=all');
const inventoryCustomers = await sessions.inventory.session.req('/customers?limit=100&active=all');
record(
  'client visibility',
  'tailor and inventory see the full client book',
  tailorCustomers.status === 200 &&
    inventoryCustomers.status === 200 &&
    tailorCustomers.json?.data?.meta?.total === ownerCustomers.json?.data?.meta?.total &&
    inventoryCustomers.json?.data?.meta?.total === ownerCustomers.json?.data?.meta?.total,
  `${tailorCustomers.json?.data?.meta?.total} tailor / ${inventoryCustomers.json?.data?.meta?.total} inventory / ${ownerCustomers.json?.data?.meta?.total} owner`,
);
const exposedStats = [
  ...(tailorCustomers.json?.data?.items || []),
  ...(inventoryCustomers.json?.data?.items || []),
].filter((item) => item.stats);
record(
  'client visibility',
  'directory omits financial stats for non-commercial roles',
  exposedStats.length === 0,
  `${exposedStats.length} exposed`,
);

const stableCustomer = ownerCustomers.json?.data?.items?.[0];
if (stableCustomer) {
  const patched = await owner.req(`/customers/${stableCustomer._id}`, {
    method: 'PATCH',
    body: { name: stableCustomer.name },
  });
  const saved = patched.json?.data?.customer;
  record(
    'client visibility',
    'partial update keeps omitted client fields',
    patched.status === 200 &&
      saved?.email === stableCustomer.email &&
      saved?.mobile === stableCustomer.mobile &&
      saved?.address?.city === stableCustomer.address?.city &&
      saved?.notes === stableCustomer.notes &&
      (saved?.preferences?.length || 0) === (stableCustomer.preferences?.length || 0),
    `${patched.status} · email=${saved?.email ? 'kept' : 'blank'} · city=${saved?.address?.city ? 'kept' : 'blank'}`,
  );

  // A client edit made by Sales must be visible to every role without widening
  // financial or unassigned-measurement access. The update is reverted after
  // the probe so the demo record keeps its notes.
  const visibilityMarker = `RBAC visibility ${Date.now()}`;
  const originalNotes = stableCustomer.notes || '';
  const updated = await sessions.sales.session.req(`/customers/${stableCustomer._id}`, {
    method: 'PATCH',
    body: { notes: visibilityMarker },
  });
  const visibleTo = [];
  for (const role of roles) {
    const detail = await sessions[role].session.req(`/customers/${stableCustomer._id}`);
    if (detail.status === 200 && detail.json?.data?.customer?.notes === visibilityMarker) {
      visibleTo.push(role);
    }
  }
  const restore = await sessions.sales.session.req(`/customers/${stableCustomer._id}`, {
    method: 'PATCH',
    body: { notes: originalNotes },
  });
  record(
    'client visibility',
    'client update is visible to all six roles',
    updated.status === 200 && visibleTo.length === roles.length && restore.status === 200,
    `${visibleTo.length}/${roles.length} roles · update ${updated.status} · restore ${restore.status}`,
  );
}

const foreignCustomerId = foreignCustomer?.customer?._id || foreignCustomer?.customer;
if (foreignCustomerId) {
  const detail = await tailor.req(`/customers/${foreignCustomerId}`);
  const leakedInvoices = detail.json?.data?.invoices?.length || 0;
  const leakedPayments = detail.json?.data?.payments?.length || 0;
  const leakedProfiles = detail.json?.data?.measurementProfiles?.length || 0;
  const leakedOrders = detail.json?.data?.tailoringOrders?.length || 0;
  record(
    'client visibility',
    'tailor opens any client without measurements or money',
    detail.status === 200 &&
      detail.json?.data?.measurementsRestricted === true &&
      detail.json?.data?.financialsRestricted === true &&
      detail.json?.data?.assignedToTailor === false &&
      detail.json?.data?.stats === null &&
      leakedInvoices === 0 &&
      leakedPayments === 0 &&
      leakedProfiles === 0 &&
      leakedOrders === 0,
    `${detail.status} · ${leakedProfiles} profiles · ${leakedOrders} unassigned orders · ${leakedInvoices + leakedPayments} financial records`,
  );
}
const assignedCustomerId = tailorOrders.json?.data?.items?.[0]?.customer?._id || tailorOrders.json?.data?.items?.[0]?.customer;
if (assignedCustomerId) {
  const detail = await tailor.req(`/customers/${assignedCustomerId}`);
  const assignedOrders = detail.json?.data?.tailoringOrders || [];
  const leakedOrderMoney = assignedOrders.some((order) =>
    ['total', 'subtotal', 'balance', 'paid', 'payments', 'discount'].some((key) => order[key] !== undefined),
  );
  record(
    'client visibility',
    'tailor assigned client keeps measurements but not money',
    detail.status === 200 &&
      detail.json?.data?.measurementsRestricted === false &&
      detail.json?.data?.financialsRestricted === true &&
      detail.json?.data?.assignedToTailor === true &&
      detail.json?.data?.stats === null &&
      assignedOrders.length > 0 &&
      !leakedOrderMoney &&
      (detail.json?.data?.invoices?.length || 0) === 0 &&
      (detail.json?.data?.payments?.length || 0) === 0,
    `${detail.status} · ${assignedOrders.length} orders · order money ${leakedOrderMoney ? 'leaked' : 'omitted'}`,
  );
}
const inventoryCustomerId = ownerCustomers.json?.data?.items?.[0]?._id;
if (inventoryCustomerId) {
  const detail = await sessions.inventory.session.req(`/customers/${inventoryCustomerId}`);
  record(
    'client visibility',
    'inventory client record hides financial and measurement detail',
    detail.status === 200 &&
      detail.json?.data?.financialsRestricted === true &&
      detail.json?.data?.stats === null &&
      (detail.json?.data?.invoices?.length || 0) === 0 &&
      (detail.json?.data?.payments?.length || 0) === 0 &&
      (detail.json?.data?.tailoringOrders?.length || 0) === 0 &&
      (detail.json?.data?.measurementProfiles?.length || 0) === 0,
    `${detail.status} · ${detail.json?.data?.invoices?.length || 0} invoices · ${detail.json?.data?.payments?.length || 0} receipts`,
  );
}

// Client portal: isolated client session, scoped data and messaging.
const clientSession = new Session('client');
const clientLogin = await clientSession.req('/auth/login', {
  method: 'POST',
  body: { email: 'ayaan.mehta@example.com', password: PASSWORD },
});
const clientUser = clientLogin.json?.data?.user;
record(
  'client portal',
  'seeded client login',
  clientLogin.ok && clientUser?.role === 'client' && clientUser?.permissions?.includes('portal.view'),
  `${clientLogin.status} · ${clientUser?.role || 'no role'}`,
);

if (clientLogin.ok) {
  const overview = await clientSession.req('/portal/overview');
  const overviewText = JSON.stringify(overview.json?.data || {});
  const leakedNames = ['Mira Kapoor', 'Zoya Qureshi', 'Farhan Merchant', 'Rehan Sheikh'].filter((name) =>
    overviewText.includes(name),
  );
  const ownOrderIds = new Set((overview.json?.data?.orders || []).map((order) => String(order._id)));
  record(
    'client portal',
    'client sees only their own order book',
    overview.status === 200 &&
      overview.json?.data?.customer?.email === 'ayaan.mehta@example.com' &&
      ownOrderIds.size > 0 &&
      leakedNames.length === 0,
    `${overview.status} · ${ownOrderIds.size} orders · ${leakedNames.length} foreign names`,
  );

  const portalMessages = await clientSession.req('/portal/messages');
  const messageOrders = (portalMessages.json?.data?.items || []).map((item) => String(item.order?._id || ''));
  const foreignMessages = messageOrders.filter((id) => !ownOrderIds.has(id)).length;
  record(
    'client portal',
    'client messages stay inside their own orders',
    portalMessages.status === 200 && messageOrders.length > 0 && foreignMessages === 0,
    `${portalMessages.status} · ${messageOrders.length} messages · ${foreignMessages} foreign`,
  );

  const clientStaffRead = await clientSession.req('/customers?limit=1');
  const clientThreadsRead = await clientSession.req('/messages/threads');
  record(
    'client portal',
    'client cannot open staff endpoints',
    clientStaffRead.status === 403 && clientThreadsRead.status === 403,
    `${clientStaffRead.status} / ${clientThreadsRead.status}`,
  );

  const foreignOrder = (allOrders.json?.data?.items || []).find(
    (order) => String(order.customer?._id || order.customer) !== String(clientUser.customerId),
  );
  if (foreignOrder) {
    const probe = await clientSession.req('/portal/messages', {
      method: 'POST',
      body: { orderId: foreignOrder._id, body: 'Scope probe' },
    });
    record(
      'client portal',
      'client cannot message on another client’s order',
      probe.status === 404 || probe.status === 403,
      `${probe.status}`,
    );
  }

  const clientRefreshToken = clientSession.cookies.get('atelier_refresh');
  if (clientRefreshToken) {
    const replay = new Session('client-replay');
    const first = await replay.req('/auth/refresh', {
      method: 'POST',
      cookie: `atelier_refresh=${clientRefreshToken}`,
    });
    const second = await replay.req('/auth/refresh', {
      method: 'POST',
      cookie: `atelier_refresh=${clientRefreshToken}`,
    });
    record(
      'client portal',
      'client refresh rotates and replays are rejected',
      first.status === 200 && first.json?.data?.user?.role === 'client' && second.status === 401,
      `${first.status} then ${second.status}`,
    );
  }

  const staffToPortal = await owner.req('/portal/overview');
  record('client portal', 'staff token cannot open the client portal API', staffToPortal.status === 403, `${staffToPortal.status}`);

  const ownerThreads = await owner.req('/messages/threads');
  const salesThreads = await sessions.sales.session.req('/messages/threads');
  record(
    'client portal',
    'only tailors can open the staff message desk',
    ownerThreads.status === 403 && salesThreads.status === 403,
    `${ownerThreads.status} / ${salesThreads.status}`,
  );

  const tailorThreads = await tailor.req('/messages/threads');
  const assignedOrderIdSet = new Set((tailorOrders.json?.data?.items || []).map((order) => String(order._id)));
  const threadOrderIds = (tailorThreads.json?.data?.threads || []).map((thread) => String(thread.order?._id));
  const foreignThreads = threadOrderIds.filter((id) => !assignedOrderIdSet.has(id)).length;
  record(
    'client portal',
    'tailor message threads are scoped to assigned orders',
    tailorThreads.status === 200 && threadOrderIds.length > 0 && foreignThreads === 0,
    `${tailorThreads.status} · ${threadOrderIds.length} threads · ${foreignThreads} foreign`,
  );
}

// Inventory cannot approve any adjustment, including its own.
const inventoryApproval = await sessions.inventory.session.req(
  '/inventory/adjustments/000000000000000000000000/decide',
  { method: 'POST', body: { decision: 'approved', note: '' } },
);
record('stock separation', 'inventory cannot approve adjustments', inventoryApproval.status === 403, `${inventoryApproval.status}`);

// Security: unauthenticated endpoints.
for (const path of ['/dashboard', '/invoices', '/admin/audit', '/finance']) {
  const anonymous = new Session('anon');
  const response = await anonymous.req(path);
  record('security', `anonymous ${path}`, response.status === 401, `${response.status}`);
}

// Cookie flags.
const loginSet = sessions.owner.response.setCookies.join(' | ');
record('security', 'access cookie HttpOnly', /atelier_access=[^;]+;[^|]*HttpOnly/i.test(loginSet), '');
record('security', 'access cookie SameSite=Strict', /atelier_access=[^|]*SameSite=Strict/i.test(loginSet), '');
record('security', 'refresh cookie path scoped', /atelier_refresh=[^|]*Path=\/api\/auth/i.test(loginSet), '');

// Refresh replay: the same refresh token should not remain usable after rotation.
const refreshToken = sessions.manager.session.cookies.get('atelier_refresh');
if (refreshToken) {
  const replaySession = new Session('replay');
  const first = await replaySession.req('/auth/refresh', {
    method: 'POST',
    cookie: `atelier_refresh=${refreshToken}`,
  });
  const second = await replaySession.req('/auth/refresh', {
    method: 'POST',
    cookie: `atelier_refresh=${refreshToken}`,
  });
  record('security', 'refresh rotation invalidates old token', second.status === 401, `old token replay → ${second.status}`);
  record('security', 'refresh response keeps access token out of body', !first.json?.data?.accessToken, first.json?.data?.accessToken ? 'accessToken returned' : '');
} else {
  record('security', 'refresh cookie present', false, 'missing');
}

// Validation, headers, public dev endpoint.
const invalidLogin = await new Session('invalid').req('/auth/login', {
  method: 'POST',
  body: { email: 'not-an-email', password: 'x' },
});
record('security', 'invalid login rejected', invalidLogin.status === 400 || invalidLogin.status === 422, `${invalidLogin.status}`);
record('security', 'rate-limit headers present', Boolean(invalidLogin.headers.get('ratelimit') || invalidLogin.headers.get('x-ratelimit-limit')), '');
const invalidQuote = await owner.req('/invoices/quote', { method: 'POST', body: { items: [] } });
record('security', 'invalid quote rejected', invalidQuote.status === 400 || invalidQuote.status === 422, `${invalidQuote.status}`);
const demo = await new Session('demo').req('/auth/demo-accounts');
record(
  'security',
  'demo credentials not exposed publicly',
  demo.status === 404 || demo.json?.data?.accounts?.every((account) => !account.password),
  demo.status === 200 ? `200 — ${demo.json?.data?.accounts?.length || 0} accounts disclosed in development` : `${demo.status}`,
);
const evil = await new Session('cors').req('/health', { headers: { Origin: 'https://evil.example' } });
const corsHeader = evil.headers.get('access-control-allow-origin');
record('security', 'CORS rejects unknown origin', !corsHeader || !corsHeader.includes('evil.example'), corsHeader || 'none');
const framed = await new Session('headers').req('/health');
record('security', 'nosniff header', framed.headers.get('x-content-type-options') === 'nosniff', '');
record('security', 'frame protection', Boolean(framed.headers.get('x-frame-options')), framed.headers.get('x-frame-options') || '');
record('security', 'audit endpoint is not mutable', (await owner.req('/admin/audit', { method: 'PATCH', body: {} })).status === 404, 'no update route');
record('security', 'audit endpoint is not deletable', (await owner.req('/admin/audit', { method: 'DELETE' })).status === 404, 'no delete route');

// Local latency baseline (not a load test).
const perfTargets = ['/dashboard', '/products?limit=100', '/invoices?limit=50', '/customers/measurements', '/production/board', '/reports', '/finance'];
for (const path of perfTargets) {
  const samples = [];
  for (let index = 0; index < 12; index += 1) {
    const started = performance.now();
    await owner.req(path);
    samples.push(performance.now() - started);
  }
  samples.sort((a, b) => a - b);
  const average = samples.reduce((sum, value) => sum + value, 0) / samples.length;
  const p95 = samples[Math.floor(samples.length * 0.95) - 1];
  record('performance', `${path} local latency`, p95 < 2000, `avg ${average.toFixed(0)}ms · p95 ${p95.toFixed(0)}ms`);
}

// Logout invalidates the presented access token. Run last because it bumps the owner session generation.
const logoutSession = new Session('logout');
await logoutSession.req('/auth/login', { method: 'POST', body: { email: emailFor('owner'), password: PASSWORD } });
const accessToken = logoutSession.cookies.get('atelier_access');
await logoutSession.req('/auth/logout', { method: 'POST' });
const afterLogout = await new Session('after-logout').req('/dashboard', { cookie: `atelier_access=${accessToken}` });
record('security', 'logout invalidates access cookie', afterLogout.status === 401, `${afterLogout.status}`);

const failures = results.filter((entry) => !entry.pass);
console.log(`\n${results.length - failures.length}/${results.length} audit checks passed`);
if (failures.length) {
  console.log('\nFailures:');
  for (const failure of failures) console.log(` - [${failure.section}] ${failure.label}: ${failure.detail}`);
  process.exitCode = 1;
}
