import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronDown,
  Download,
  KeyRound,
  LogOut,
  Menu,
  Search,
  Sparkles,
  UserRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { homeFor, NAV_GROUPS } from '../lib/nav';
import { date, initials } from '../lib/format';
import { get, patch } from '../lib/api';
import BrandLogo from './BrandLogo';
import { Field, Modal, Spinner } from './ui';
import SearchOverlay from './SearchOverlay';

const TITLES = [
  ['/dashboard', 'Overview'],
  ['/products', 'Catalogue'],
  ['/pos', 'Point of sale'],
  ['/invoices', 'Invoices'],
  ['/customers', 'Clients'],
  ['/measurements', 'Measurements'],
  ['/appointments', 'Appointments'],
  ['/tailoring', 'Bespoke orders'],
  ['/production', 'Production'],
  ['/messages', 'Messages'],
  ['/fabrics', 'Cloth library'],
  ['/inventory', 'Inventory'],
  ['/procurement', 'Procurement'],
  ['/finance', 'Ledger'],
  ['/reports', 'Reports'],
  ['/notifications', 'Notifications'],
  ['/users', 'Staff & roles'],
  ['/audit', 'Audit trail'],
  ['/settings', 'House settings'],
];

function navTitle(pathname) {
  const match = TITLES.find(([path]) => pathname === path || pathname.startsWith(`${path}/`));
  return match ? match[1] : 'The House';
}

export default function AppShell() {
  const { user, logout } = useAuth();
  const { success, error: toastError } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const menuRef = useRef(null);

  const navGroups = useMemo(() => visibleGroups(user), [user]);
  const { data: inbox } = useQuery({
    queryKey: ['messages', 'threads'],
    queryFn: async () => (await get('/messages/threads')).data,
    enabled: user?.role === 'tailor',
    staleTime: 15_000,
  });
  const unreadMessages = inbox?.unread || 0;

  useEffect(() => {
    setMobileOpen(false);
    setUserMenu(false);
  }, [location.pathname]);

  useEffect(() => {
    const handler = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => {
    const handler = (event) => {
      if (!menuRef.current?.contains(event.target)) setUserMenu(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    const handler = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const closeSearch = useCallback(() => setSearchOpen(false), []);

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const install = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') success('Automora installed', 'The house now lives on your device.');
    setInstallPrompt(null);
  };

  return (
    <div className="shell">
      <aside className={`sidebar ${mobileOpen ? 'is-open' : ''}`} aria-label="Main navigation">
        <div className="sidebar__brand">
          <BrandLogo />
        </div>
        <nav className="nav">
          {navGroups.map((group) => (
            <div className="nav__group" key={group.label}>
              <div className="nav__label">{group.label}</div>
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) => `nav__link ${isActive ? 'is-active' : ''}`}
                    onClick={() => setMobileOpen(false)}
                  >
                    <Icon size={16} strokeWidth={1.55} />
                    {item.label}
                    {item.to === '/messages' && unreadMessages > 0 ? (
                      <span className="nav__badge" aria-label={`${unreadMessages} unread`}>{unreadMessages}</span>
                    ) : null}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar__footer">
          <strong>The House — Flagship</strong>
          <span>Bombay · {date(new Date(), 'yyyy')}</span>
        </div>
      </aside>

      {mobileOpen ? <button type="button" className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} /> : null}

      <div className="shell__main">
        <header className="topbar">
          <div className="topbar__left">
            <button type="button" className="icon-button menu-toggle" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
              <Menu size={17} />
            </button>
            <div className="topbar__context">
              <span>{user?.roleName || 'The House'}</span>
              <strong>{navTitle(location.pathname)}</strong>
            </div>
          </div>
          <div className="topbar__right">
            <span className="topbar__date">{date(new Date(), 'EEEE · dd MMMM')}</span>
            <button type="button" className="topbar__search" onClick={() => setSearchOpen(true)}>
              <Search size={14} strokeWidth={1.8} />
              <span>Search the house</span>
              <kbd>⌘K</kbd>
            </button>
            {installPrompt ? (
              <button type="button" className="icon-button" onClick={install} aria-label="Install app" title="Install app">
                <Download size={15} />
              </button>
            ) : null}
            <div ref={menuRef} style={{ position: 'relative' }}>
              <button
                type="button"
                className="user-button"
                aria-expanded={userMenu}
                aria-haspopup="true"
                onClick={() => setUserMenu((open) => !open)}
              >
                <span className="avatar">{user?.initials || initials(user?.name || '')}</span>
                <span>{user?.name}</span>
                <ChevronDown size={13} style={{ opacity: 0.5 }} />
              </button>
              <AnimatePresence>
                {userMenu ? (
                  <motion.div
                    className="user-menu"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18 }}
                  >
                    <div className="user-menu__head">
                      <strong>{user?.name}</strong>
                      <span>{user?.roleName} · {user?.email}</span>
                    </div>
                    {user?.permissions?.includes('settings.manage') ? (
                      <button type="button" onClick={() => { setUserMenu(false); navigate('/settings'); }}>
                        <UserRound size={14} /> House profile
                      </button>
                    ) : null}
                    <button type="button" onClick={() => { setUserMenu(false); setPasswordOpen(true); }}>
                      <KeyRound size={14} /> Change password
                    </button>
                    <button type="button" onClick={() => { setUserMenu(false); navigate(homeFor(user?.permissions || [])); }}>
                      <Sparkles size={14} /> My workspace
                    </button>
                    <div className="divider" style={{ margin: '5px 0' }} />
                    <button type="button" onClick={handleSignOut}>
                      <LogOut size={14} /> Sign out
                    </button>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>
          </div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>

      <SearchOverlay open={searchOpen} onClose={closeSearch} />
      <ChangePasswordModal open={passwordOpen} onClose={() => setPasswordOpen(false)} onSaved={() => success('Password updated', 'Your other sessions have been signed out.')} onError={toastError} />
    </div>
  );
}

function visibleGroups(user) {
  const permissions = user?.permissions || [];
  const has = (permission) => permissions.includes(permission);
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      if (item.roles) return item.roles.includes(user?.role);
      return item.any ? item.any.some(has) : has(item.permission);
    }),
  })).filter((group) => group.items.length);
}

function ChangePasswordModal({ open, onClose, onSaved, onError }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!open) {
      setCurrentPassword('');
      setNewPassword('');
      setConfirm('');
      setFormError('');
    }
  }, [open]);

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    if (newPassword !== confirm) {
      setFormError('The new passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await patch('/auth/change-password', { currentPassword, newPassword });
      onSaved();
      onClose();
    } catch (error) {
      onError(error.message);
      setFormError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Change password"
      description="Use at least ten characters, with upper and lower case and a number."
      footer={
        <>
          <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="change-password-form" className="btn btn--primary" disabled={busy}>
            {busy ? <Spinner /> : null} Save password
          </button>
        </>
      }
    >
      <form id="change-password-form" className="stack" onSubmit={submit}>
        <Field label="Current password" required>
          <input className="input" type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" required />
        </Field>
        <Field label="New password" required hint="At least 10 characters, one uppercase, one lowercase and one number.">
          <input className="input" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" required />
        </Field>
        <Field label="Repeat new password" required error={formError}>
          <input className="input" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
        </Field>
      </form>
    </Modal>
  );
}
