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
  if (!response.ok) {
    const error = new Error(`${options.method || 'GET'} ${path} → ${response.status}: ${json.message || text}`);
    error.status = response.status;
    error.body = json;
    throw error;
  }
  return json;
}

async function login(email, password = 'Automora@2026') {
  cookies = '';
  return request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

const tests = [];
function pass(label, detail = '') {
  tests.push({ label, detail, ok: true });
  console.log(`✓ ${label}${detail ? ` — ${detail}` : ''}`);
}
function fail(label, error) {
  tests.push({ label, error: error.message, ok: false });
  console.error(`✗ ${label} — ${error.message}`);
}

async function check(label, action) {
  try {
    const result = await action();
    pass(label, typeof result === 'string' ? result : '');
    return result;
  } catch (error) {
    fail(label, error);
    return null;
  }
}

await check('health', async () => {
  const body = await request('/health');
  return body.data.environment;
});

await check('owner login', async () => {
  const body = await login('owner@automora.house');
  return `${body.data.user.name} · ${body.data.user.permissions.length} permissions`;
});

await check('/auth/me', async () => {
  const body = await request('/auth/me');
  return body.data.user.role;
});

await check('dashboard management', async () => {
  const body = await request('/dashboard');
  return `${body.data.mode} · ${body.data.kpis.retailInvoices} invoices · ${(body.data.kpis.revenue / 100).toFixed(0)} INR`;
});

await check('products', async () => {
  const body = await request('/products?limit=100');
  return `${body.data.meta.total} products`;
});

await check('inventory', async () => {
  const body = await request('/inventory?limit=100');
  return `${body.data.summary.skus} SKUs · ${body.data.summary.units} units`;
});

await check('customers', async () => {
  const body = await request('/customers?limit=100');
  return `${body.data.meta.total} clients`;
});

await check('invoices', async () => {
  const body = await request('/invoices?limit=5');
  return `${body.data.meta.total} invoices · ${body.data.summary.sales / 100} INR`;
});

const invoiceList = await request('/invoices?limit=1');
if (invoiceList.data.items[0]) {
  const invoiceId = invoiceList.data.items[0]._id;
  await check('invoice detail', async () => {
    const body = await request(`/invoices/${invoiceId}`);
    return `${body.data.invoice.invoiceNumber} · ${body.data.invoice.items.length} lines`;
  });
}

const customerList = await request('/customers?limit=1');
if (customerList.data.items[0]) {
  const customerId = customerList.data.items[0]._id;
  await check('customer 360', async () => {
    const body = await request(`/customers/${customerId}`);
    return `${body.data.measurementProfiles.length} measurement profiles`;
  });
}

await check('tailoring orders', async () => {
  const body = await request('/tailoring?limit=100');
  return `${body.data.meta.total} orders · ${body.data.summary.active} active`;
});

await check('production board', async () => {
  const body = await request('/production/board');
  return `${body.data.jobs.length} active jobs`;
});

await check('fabrics', async () => {
  const body = await request('/fabrics?limit=100');
  return `${body.data.meta.total} fabrics · ${body.data.summary.availableQty}m available`;
});

await check('suppliers', async () => {
  const body = await request('/procurement/suppliers');
  return `${body.data.items.length} suppliers`;
});

await check('purchase orders', async () => {
  const body = await request('/procurement/purchases');
  return `${body.data.meta.total} POs`;
});

await check('finance overview', async () => {
  const body = await request('/finance');
  return `${(body.data.summary.revenue / 100).toFixed(0)} INR revenue`;
});

await check('expenses', async () => {
  const body = await request('/finance/expenses?limit=5');
  return `${body.data.meta.total} expenses`;
});

await check('appointments', async () => {
  const body = await request('/appointments');
  return `${body.data.meta.total} appointments`;
});

await check('notifications', async () => {
  const body = await request('/notifications');
  return `${body.data.meta.total} logged`;
});

await check('reports', async () => {
  const body = await request('/reports');
  return `${body.data.mode} · ${body.data.stock.totals.units} units`;
});

await check('admin settings', async () => {
  const body = await request('/admin/settings');
  return body.data.settings.companyName;
});

await check('admin nested settings merge', async () => {
  const before = await request('/admin/settings');
  const tax = before.data.settings.tax;
  const body = await request('/admin/settings', {
    method: 'PATCH',
    body: JSON.stringify({ tax: { ...tax, defaultGstRate: tax.defaultGstRate } }),
  });
  if (!body.data.settings.address?.city) throw new Error('Nested address lost during tax merge');
  if (body.data.settings.tax.defaultGstRate !== tax.defaultGstRate) throw new Error('Tax merge did not persist');
  return `address kept · default GST ${body.data.settings.tax.defaultGstRate}%`;
});

await check('users & roles', async () => {
  const body = await request('/admin/users');
  return `${body.data.items.length} users · ${body.data.roles.length} roles`;
});

await check('audit log', async () => {
  const body = await request('/admin/audit?limit=5');
  return `${body.data.meta.total} audit events`;
});

await check('global search', async () => {
  const body = await request('/admin/search?q=ivory');
  return `${body.data.groups.length} groups`;
});

await check('refresh', async () => {
  const body = await request('/auth/refresh', { method: 'POST' });
  return body.data.user.role;
});

// Role boundaries
await check('inventory role login + dashboard isolation', async () => {
  await login('inventory@automora.house');
  const body = await request('/dashboard');
  const forbiddenFinances = ['revenue', 'retailSales', 'bespokeContracted', 'receivables', 'expenses'].filter(
    (key) => body.data.kpis[key] !== null && body.data.kpis[key] !== undefined,
  );
  if (body.data.mode !== 'inventory') throw new Error(`Expected inventory mode, received ${body.data.mode}`);
  if (forbiddenFinances.length) throw new Error(`Financial fields exposed: ${forbiddenFinances.join(', ')}`);
  if ((body.data.recentInvoices || []).length) throw new Error('Invoice history exposed to inventory role');
  return `${body.data.mode} · low stock ${body.data.kpis.lowStock}`;
});

await check('inventory role denied finance', async () => {
  try {
    await request('/finance');
    throw new Error('Finance endpoint unexpectedly allowed inventory role');
  } catch (error) {
    if (error.status !== 403) throw error;
    return '403 as expected';
  }
});

await check('tailor role scoped production', async () => {
  await login('tailor@automora.house');
  const board = await request('/production/board');
  const assigned = board.data.jobs.every((job) => job.tailorName === 'Imran Qureshi');
  if (!assigned) throw new Error('Tailor board contains work assigned to another tailor');
  return `${board.data.jobs.length} assigned jobs`;
});

const failures = tests.filter((test) => !test.ok);
console.log(`\n${tests.length - failures.length}/${tests.length} checks passed`);
if (failures.length) {
  console.error('\nFailures:');
  failures.forEach((entry) => console.error(` - ${entry.label}: ${entry.error}`));
  process.exit(1);
}
