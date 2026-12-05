import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Activity, Bell, CalendarDays, Download, House, LibraryBig, Settings, Sparkles } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { api } from '../api';
import type { DeploymentEnvironment } from '../../shared/types';
import { APP_PRERELEASE, APP_VERSION } from '../../shared/version';
import { Logo } from './Logo';
import { Button, DevelopmentFlag } from './ui';

const TABS = [
  { to: '/', label: 'Home', icon: House },
  { to: '/library', label: 'Library', icon: LibraryBig },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/downloads', label: 'Downloads', icon: Activity },
  { to: '/settings', label: 'Settings', icon: Settings }
];

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);
  return online;
}

function NotificationsBell() {
  const notifications = useQuery({
    queryKey: ['notifications', 'summary'],
    queryFn: () => api.notifications(1),
    staleTime: 15_000,
    refetchInterval: 30_000
  });
  const unread = notifications.data?.unread ?? 0;

  useEffect(() => {
    const navigatorWithBadge = navigator as Navigator & {
      setAppBadge?: (count?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    if (unread > 0) void navigatorWithBadge.setAppBadge?.(unread).catch(() => undefined);
    else void navigatorWithBadge.clearAppBadge?.().catch(() => undefined);
  }, [unread]);

  return (
    <Link to="/notifications" className="app-bell" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
      <Bell size={19} />
      {unread > 0 ? <span className="app-bell-badge">{unread > 99 ? '99+' : unread}</span> : null}
    </Link>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function UpdateBanner({ online }: { online: boolean }) {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker
  } = useRegisterSW();
  if (!needRefresh || !online) return null;
  return (
    <div className="update-banner" role="status">
      <Sparkles size={17} aria-hidden="true" />
      <span>A new Hubblarr version is ready.</span>
      <Button size="sm" variant="primary" onClick={() => void updateServiceWorker(true)}>
        Update
      </Button>
    </div>
  );
}

export function Layout({ deployment }: { deployment: DeploymentEnvironment }) {
  const online = useOnline();
  const development = deployment === 'development';
  return (
    <div className="shell">
      <ScrollToTop />
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <aside className="side-nav" aria-label="Desktop navigation">
        <NavLink to="/" className="side-brand" aria-label="Hubblarr home">
          <Logo size={34} />
          <span>Hubblarr</span>
        </NavLink>
        <nav className="side-nav-links" aria-label="Primary">
          {TABS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) => `side-link ${isActive ? 'side-link-active' : ''}`}
            >
              <Icon size={20} strokeWidth={2} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <p className="side-version">
          v{APP_VERSION}
          {APP_PRERELEASE ? ' · pre-release' : ''}
        </p>
      </aside>

      <div className="app-frame">
        <header className={`app-bar ${development ? 'app-bar-dev' : ''}`}>
          <NavLink to="/" className="brand" aria-label="Hubblarr home">
            <Logo size={30} />
            <span>Hubblarr</span>
          </NavLink>
          <div className="app-bar-actions">
            {development ? <DevelopmentFlag /> : null}
            <NotificationsBell />
            <span className={`connection-pill ${online ? 'online' : 'offline'}`}>
              <span className="connection-dot" aria-hidden="true" />
              {online ? 'Self-hosted' : 'Offline'}
            </span>
          </div>
        </header>

        {!online ? (
          <div className="offline-banner" role="status">
            You are offline. Showing cached data; changes may fail until you reconnect.
          </div>
        ) : null}

        <main className="app-main" id="main">
          <Outlet />
        </main>
      </div>

      <nav className="tab-bar" aria-label="Primary">
        {TABS.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `tab ${isActive ? 'tab-active' : ''}`}>
            <Icon size={21} strokeWidth={2} aria-hidden="true" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <UpdateBanner online={online} />
    </div>
  );
}

export function OfflineActionNote() {
  return (
    <p className="offline-note">
      <Download size={15} aria-hidden="true" /> Actions are unavailable while offline.
    </p>
  );
}
