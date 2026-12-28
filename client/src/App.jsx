import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { homeFor } from './lib/nav';
import BrandLogo from './components/BrandLogo';
import AppShell from './components/AppShell';

const Login = lazy(() => import('./pages/Login'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Products = lazy(() => import('./pages/Products'));
const ProductDetail = lazy(() => import('./pages/ProductDetail'));
const POS = lazy(() => import('./pages/POS'));
const Invoices = lazy(() => import('./pages/Invoices'));
const Customers = lazy(() => import('./pages/Customers'));
const CustomerDetail = lazy(() => import('./pages/CustomerDetail'));
const Measurements = lazy(() => import('./pages/Measurements'));
const Appointments = lazy(() => import('./pages/Appointments'));
const Tailoring = lazy(() => import('./pages/Tailoring'));
const TailoringDetail = lazy(() => import('./pages/TailoringDetail'));
const Production = lazy(() => import('./pages/Production'));
const ProductionDetail = lazy(() => import('./pages/ProductionDetail'));
const Fabrics = lazy(() => import('./pages/Fabrics'));
const Inventory = lazy(() => import('./pages/Inventory'));
const Procurement = lazy(() => import('./pages/Procurement'));
const Finance = lazy(() => import('./pages/Finance'));
const Reports = lazy(() => import('./pages/Reports'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Users = lazy(() => import('./pages/Users'));
const Audit = lazy(() => import('./pages/Audit'));
const Settings = lazy(() => import('./pages/Settings'));
const NotFound = lazy(() => import('./pages/NotFound'));
const PortalShell = lazy(() => import('./components/PortalShell'));
const PortalOverview = lazy(() => import('./pages/PortalOverview'));
const PortalOrders = lazy(() => import('./pages/PortalOrders'));
const PortalMessages = lazy(() => import('./pages/PortalMessages'));
const Messages = lazy(() => import('./pages/Messages'));

function BootScreen() {
  return (
    <div className="loading-screen">
      <div className="loading-screen__mark">
        <BrandLogo />
        <span className="skeleton" style={{ width: 130, height: 3 }} />
      </div>
    </div>
  );
}

function RequireAuth({ children }) {
  const { status } = useAuth();
  if (status === 'loading') return <BootScreen />;
  if (status !== 'authenticated') return <Navigate to="/login" replace />;
  return children;
}

function Guard({ permission, any, roles, children }) {
  const { user, has, hasAny } = useAuth();
  const allowed = roles ? roles.includes(user?.role) : permission ? has(permission) : any ? hasAny(any) : true;
  if (!allowed) return <Navigate to={homeFor(user?.permissions || [])} replace />;
  return children;
}

function RootEntry() {
  const { status, user } = useAuth();
  if (status === 'loading') return <BootScreen />;
  if (status === 'authenticated') return <Navigate to={homeFor(user?.permissions || [])} replace />;
  return <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <Suspense fallback={<BootScreen />}>
      <Routes>
        <Route path="/" element={<RootEntry />} />
        <Route path="/login" element={<Login />} />
        <Route
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route path="dashboard" element={<Guard permission="dashboard.view"><Dashboard /></Guard>} />
          <Route path="products" element={<Guard permission="products.view"><Products /></Guard>} />
          <Route path="products/:id" element={<Guard permission="products.view"><ProductDetail /></Guard>} />
          <Route path="pos" element={<Guard permission="pos.sell"><POS /></Guard>} />
          <Route path="invoices" element={<Guard permission="sales.view"><Invoices /></Guard>} />
          <Route path="customers" element={<Guard permission="customers.view"><Customers /></Guard>} />
          <Route path="customers/:id" element={<Guard permission="customers.view"><CustomerDetail /></Guard>} />
          <Route path="measurements" element={<Guard permission="measurements.view"><Measurements /></Guard>} />
          <Route path="appointments" element={<Guard permission="appointments.manage"><Appointments /></Guard>} />
          <Route path="tailoring" element={<Guard permission="tailoring.view"><Tailoring /></Guard>} />
          <Route path="tailoring/:id" element={<Guard permission="tailoring.view"><TailoringDetail /></Guard>} />
          <Route path="production" element={<Guard permission="production.view"><Production /></Guard>} />
          <Route path="production/:id" element={<Guard permission="production.view"><ProductionDetail /></Guard>} />
          <Route path="messages" element={<Guard roles={['tailor']}><Messages /></Guard>} />
          <Route path="fabrics" element={<Guard permission="fabrics.view"><Fabrics /></Guard>} />
          <Route path="inventory" element={<Guard permission="inventory.view"><Inventory /></Guard>} />
          <Route path="procurement" element={<Guard any={['purchases.view', 'suppliers.view']}><Procurement /></Guard>} />
          <Route path="finance" element={<Guard permission="finance.view"><Finance /></Guard>} />
          <Route path="reports" element={<Guard permission="reports.view"><Reports /></Guard>} />
          <Route path="notifications" element={<Guard permission="notifications.manage"><Notifications /></Guard>} />
          <Route path="users" element={<Guard permission="users.manage"><Users /></Guard>} />
          <Route path="audit" element={<Guard permission="audit.view"><Audit /></Guard>} />
          <Route path="settings" element={<Guard permission="settings.manage"><Settings /></Guard>} />
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route
          path="/portal"
          element={
            <RequireAuth>
              <Guard permission="portal.view">
                <PortalShell />
              </Guard>
            </RequireAuth>
          }
        >
          <Route index element={<PortalOverview />} />
          <Route path="orders" element={<PortalOrders />} />
          <Route path="messages" element={<PortalMessages />} />
          <Route path="*" element={<Navigate to="/portal" replace />} />
        </Route>
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </Suspense>
  );
}
