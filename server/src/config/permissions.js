export const PERMISSION_GROUPS = [
  {
    key: 'overview',
    label: 'Overview',
    permissions: [{ key: 'dashboard.view', label: 'View dashboard', description: 'Role-scoped business overview' }],
  },
  {
    key: 'catalogue',
    label: 'Catalogue & stock',
    permissions: [
      { key: 'products.view', label: 'View products' },
      { key: 'products.manage', label: 'Manage products' },
      { key: 'inventory.view', label: 'View inventory' },
      { key: 'inventory.manage', label: 'Receive & adjust stock' },
      { key: 'inventory.approve', label: 'Approve stock adjustments' },
    ],
  },
  {
    key: 'sales',
    label: 'Retail & billing',
    permissions: [
      { key: 'pos.sell', label: 'Create POS invoices' },
      { key: 'sales.view', label: 'View invoices' },
      { key: 'sales.return', label: 'Approve returns & credit notes' },
    ],
  },
  {
    key: 'clients',
    label: 'Clients & bespoke',
    permissions: [
      { key: 'customers.view', label: 'View clients' },
      { key: 'customers.manage', label: 'Manage clients' },
      { key: 'measurements.view', label: 'View measurements' },
      { key: 'measurements.manage', label: 'Capture measurement versions' },
      { key: 'tailoring.view', label: 'View tailoring orders' },
      { key: 'tailoring.manage', label: 'Book & manage tailoring' },
      { key: 'appointments.manage', label: 'Trial & fitting appointments' },
    ],
  },
  {
    key: 'production',
    label: 'Atelier production',
    permissions: [
      { key: 'production.view', label: 'View production' },
      { key: 'production.update', label: 'Update production stages' },
      { key: 'tailors.manage', label: 'Manage tailors & assignment' },
    ],
  },
  {
    key: 'materials',
    label: 'Fabric & purchasing',
    permissions: [
      { key: 'fabrics.view', label: 'View fabrics' },
      { key: 'fabrics.manage', label: 'Manage fabric & rolls' },
      { key: 'suppliers.view', label: 'View suppliers' },
      { key: 'suppliers.manage', label: 'Manage suppliers' },
      { key: 'purchases.view', label: 'View purchase orders' },
      { key: 'purchases.manage', label: 'Create & receive purchase orders' },
    ],
  },
  {
    key: 'money',
    label: 'Finance',
    permissions: [
      { key: 'finance.view', label: 'View finance' },
      { key: 'finance.manage', label: 'Record payments & expenses' },
      { key: 'finance.approve', label: 'Authorise financial adjustments' },
    ],
  },
  {
    key: 'insight',
    label: 'Reports & voice',
    permissions: [
      { key: 'reports.view', label: 'View reports' },
      { key: 'notifications.manage', label: 'Send notifications' },
    ],
  },
  {
    key: 'control',
    label: 'House control',
    permissions: [
      { key: 'users.manage', label: 'Manage staff & permissions' },
      { key: 'settings.manage', label: 'Configure house & tax' },
      { key: 'audit.view', label: 'View audit trail' },
    ],
  },
];

export const ALL_PERMISSIONS = PERMISSION_GROUPS.flatMap((group) => group.permissions.map((p) => p.key));

export const ROLE_DEFINITIONS = [
  {
    key: 'owner',
    name: 'Owner',
    description: 'Full house visibility, financial control, configuration and approvals.',
    permissions: ALL_PERMISSIONS,
    maxDiscountPercent: 100,
    protected: true,
    accent: '#d6bc8f',
  },
  {
    key: 'manager',
    name: 'Manager',
    description: 'Operational oversight across sales, atelier, stock and client experience.',
    permissions: [
      'dashboard.view',
      'products.view', 'products.manage',
      'inventory.view', 'inventory.manage', 'inventory.approve',
      'pos.sell', 'sales.view', 'sales.return',
      'customers.view', 'customers.manage', 'measurements.view', 'measurements.manage',
      'tailoring.view', 'tailoring.manage', 'appointments.manage',
      'production.view', 'production.update', 'tailors.manage',
      'fabrics.view', 'fabrics.manage', 'suppliers.view', 'suppliers.manage',
      'purchases.view', 'purchases.manage',
      'finance.view', 'reports.view', 'notifications.manage',
    ],
    maxDiscountPercent: 25,
    accent: '#b6c5b0',
  },
  {
    key: 'sales',
    name: 'Sales Executive',
    description: 'Client experience, POS, invoices, bespoke intake and measurement capture.',
    permissions: [
      'dashboard.view', 'products.view', 'inventory.view',
      'pos.sell', 'sales.view',
      'customers.view', 'customers.manage', 'measurements.view', 'measurements.manage',
      'tailoring.view', 'tailoring.manage', 'appointments.manage',
      'fabrics.view', 'notifications.manage',
    ],
    maxDiscountPercent: 5,
    accent: '#d9b7a0',
  },
  {
    key: 'inventory',
    name: 'Inventory Manager',
    description: 'Catalogue, receiving, counting, fabric rolls and sourcing, with approval guardrails.',
    permissions: [
      'dashboard.view', 'products.view', 'products.manage',
      'inventory.view', 'inventory.manage',
      'customers.view',
      'fabrics.view', 'fabrics.manage',
      'suppliers.view', 'suppliers.manage', 'purchases.view', 'purchases.manage',
      'reports.view', 'notifications.manage',
    ],
    maxDiscountPercent: 0,
    accent: '#b8b7a5',
  },
  {
    key: 'tailor',
    name: 'Tailor / Production',
    description: 'Assigned job cards, making stages, trials and alterations only.',
    permissions: [
      'customers.view',
      'tailoring.view', 'measurements.view',
      'production.view', 'production.update',
      'appointments.manage',
    ],
    maxDiscountPercent: 0,
    accent: '#c5a9a0',
  },
  {
    key: 'accountant',
    name: 'Accountant',
    description: 'Customer and supplier ledgers, payments, expenses and financial reporting.',
    permissions: [
      'dashboard.view', 'products.view', 'inventory.view',
      'sales.view', 'customers.view',
      'tailoring.view',
      'suppliers.view', 'purchases.view',
      'finance.view', 'finance.manage', 'finance.approve',
      'reports.view', 'notifications.manage',
    ],
    maxDiscountPercent: 0,
    accent: '#a9bcc6',
  },
];

export const DISCOUNT_LIMITS = Object.fromEntries(ROLE_DEFINITIONS.map((r) => [r.key, r.maxDiscountPercent]));

export const hasPermission = (permissions = [], permission) => permissions.includes(permission);
