import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Scissors,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { get } from '../lib/api';
import { date, initials } from '../lib/format';
import BrandLogo from './BrandLogo';

const TITLES = [
  ['/portal/orders', 'My orders'],
  ['/portal/messages', 'Messages'],
  ['/portal', 'Overview'],
];

function portalTitle(pathname) {
  const match = TITLES.find(([path]) => pathname === path || (path !== '/portal' && pathname.startsWith(path)));
  return match ? match[1] : 'Overview';
}

export default function PortalShell() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const { data: messageData } = useQuery({
    queryKey: ['portal', 'messages'],
    queryFn: async () => (await get('/portal/messages')).data,
    staleTime: 10_000,
  });
  const unread = messageData?.unread || 0;

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="shell portal-shell">
      <aside className={`sidebar ${mobileOpen ? 'is-open' : ''}`} aria-label="Client portal navigation">
        <div className="sidebar__brand">
          <BrandLogo />
        </div>
        <div className="portal-shell__tag">
          <span>Client Atelier</span>
          <strong>Private order book</strong>
        </div>
        <nav className="nav">
          <div className="nav__group">
            <div className="nav__label">Your house</div>
            <NavLink to="/portal" end className={({ isActive }) => `nav__link ${isActive ? 'is-active' : ''}`}>
              <LayoutDashboard size={16} strokeWidth={1.55} />
              Overview
            </NavLink>
            <NavLink to="/portal/orders" className={({ isActive }) => `nav__link ${isActive ? 'is-active' : ''}`}>
              <Scissors size={16} strokeWidth={1.55} />
              My orders
            </NavLink>
            <NavLink to="/portal/messages" className={({ isActive }) => `nav__link ${isActive ? 'is-active' : ''}`}>
              <MessageSquareText size={16} strokeWidth={1.55} />
              Messages
              {unread > 0 ? <span className="nav__badge" aria-label={`${unread} unread`}>{unread}</span> : null}
            </NavLink>
          </div>
        </nav>
        <div className="sidebar__footer">
          <strong>{user?.name}</strong>
          <span>{user?.customerCode} · {user?.email}</span>
        </div>
      </aside>

      {mobileOpen ? (
        <button
          type="button"
          className="mobile-scrim"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}

      <div className="shell__main">
        <header className="topbar">
          <div className="topbar__left">
            <button
              type="button"
              className="icon-button menu-toggle"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={17} />
            </button>
            <div className="topbar__context">
              <span>Client Atelier</span>
              <strong>{portalTitle(location.pathname)}</strong>
            </div>
          </div>
          <div className="topbar__right">
            <span className="topbar__date">{date(new Date(), 'EEEE · dd MMMM')}</span>
            <div className="user-button" title={user?.name}>
              <span className="avatar">{user?.initials || initials(user?.name || '')}</span>
              <span>{user?.name}</span>
            </div>
            <button
              type="button"
              className="icon-button"
              onClick={handleSignOut}
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut size={15} />
            </button>
          </div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
