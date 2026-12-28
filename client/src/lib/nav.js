import {
  LayoutDashboard,
  Shirt,
  ScanLine,
  ReceiptText,
  Users,
  Ruler,
  CalendarClock,
  Scissors,
  Factory,
  Layers,
  Boxes,
  Truck,
  Landmark,
  ChartNoAxesCombined,
  MessageSquareText,
  ShieldCheck,
  ScrollText,
  Settings,
} from 'lucide-react';

export const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [{ to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, permission: 'dashboard.view' }],
  },
  {
    label: 'Retail',
    items: [
      { to: '/products', label: 'Catalogue', icon: Shirt, permission: 'products.view' },
      { to: '/pos', label: 'Point of sale', icon: ScanLine, permission: 'pos.sell' },
      { to: '/invoices', label: 'Invoices', icon: ReceiptText, permission: 'sales.view' },
    ],
  },
  {
    label: 'Clientele',
    items: [
      { to: '/customers', label: 'Clients', icon: Users, permission: 'customers.view' },
      { to: '/measurements', label: 'Measurements', icon: Ruler, permission: 'measurements.view' },
      { to: '/appointments', label: 'Appointments', icon: CalendarClock, permission: 'appointments.manage' },
    ],
  },
  {
    label: 'Atelier',
    items: [
      { to: '/tailoring', label: 'Bespoke orders', icon: Scissors, permission: 'tailoring.view' },
      { to: '/production', label: 'Production', icon: Factory, permission: 'production.view' },
      { to: '/messages', label: 'Messages', icon: MessageSquareText, roles: ['tailor'] },
      { to: '/fabrics', label: 'Cloth library', icon: Layers, permission: 'fabrics.view' },
    ],
  },
  {
    label: 'Operations',
    items: [
      { to: '/inventory', label: 'Inventory', icon: Boxes, permission: 'inventory.view' },
      { to: '/procurement', label: 'Procurement', icon: Truck, permission: 'purchases.view', any: ['purchases.view', 'suppliers.view'] },
    ],
  },
  {
    label: 'Finance',
    items: [
      { to: '/finance', label: 'Ledger', icon: Landmark, permission: 'finance.view' },
      { to: '/reports', label: 'Reports', icon: ChartNoAxesCombined, permission: 'reports.view' },
    ],
  },
  {
    label: 'House',
    items: [
      { to: '/notifications', label: 'Notifications', icon: MessageSquareText, permission: 'notifications.manage' },
      { to: '/users', label: 'Staff & roles', icon: ShieldCheck, permission: 'users.manage' },
      { to: '/audit', label: 'Audit trail', icon: ScrollText, permission: 'audit.view' },
      { to: '/settings', label: 'House settings', icon: Settings, permission: 'settings.manage' },
    ],
  },
];

export function visibleNav(permissions = [], role = '') {
  const has = (permission) => permissions.includes(permission);
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      if (item.roles) return item.roles.includes(role);
      return item.any ? item.any.some(has) : has(item.permission);
    }),
  })).filter((group) => group.items.length);
}

export function homeFor(permissions = []) {
  if (permissions.includes('portal.view')) return '/portal';
  if (permissions.includes('dashboard.view')) return '/dashboard';
  if (permissions.includes('production.view')) return '/production';
  if (permissions.includes('pos.sell')) return '/pos';
  return '/products';
}
