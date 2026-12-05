import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Route, Routes, useLocation } from 'react-router-dom';
import { api, ApiError } from './api';
import { Layout } from './components/Layout';
import { Logo } from './components/Logo';
import { Button, EmptyState } from './components/ui';
import { AuthUnavailable, LoginScreen, RegisterScreen } from './pages/AuthScreens';
import { AdminPage } from './pages/Admin';
import { LandingPage } from './pages/LandingPage';
import { AuthProvider } from './hooks';
import { Dashboard } from './pages/Dashboard';
import { LibraryPage } from './pages/Library';
import { MediaDetail } from './pages/MediaDetail';
import { CalendarPage } from './pages/Calendar';
import { DownloadsPage } from './pages/Downloads';
import { SettingsPage } from './pages/Settings';
import { ServiceForm } from './pages/ServiceForm';
import { MembersPage } from './pages/Members';
import { NotificationsPage } from './pages/Notifications';
import { MissingPage } from './pages/Missing';
import { IntegrationPage } from './pages/Integration';
import { InboxPage } from './pages/Inbox';
import { Compass } from 'lucide-react';

function Splash() {
  return (
    <div className="splash">
      <Logo size={66} />
      <div className="splash-dots" aria-label="Loading Hubblarr">
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}

function NotFoundPage() {
  return (
    <EmptyState
      icon={<Compass size={30} />}
      title="Page not found"
      message="That screen does not exist. Head back to your dashboard."
      action={
        <Button variant="primary" onClick={() => (window.location.href = '/')}>
          Go home
        </Button>
      }
    />
  );
}

export default function App() {
  const queryClient = useQueryClient();
  const location = useLocation();
  const [authView, setAuthView] = useState<'landing' | 'login' | 'register'>('landing');
  const wasAuthenticated = useRef(false);
  const auth = useQuery({
    queryKey: ['auth'],
    queryFn: api.authStatus,
    staleTime: 30_000,
    retry: false
  });

  useEffect(() => {
    const onUnauthorized = () => {
      queryClient.setQueryData(['auth'], (current: typeof auth.data) =>
        current ? { ...current, user: null } : { user: null, pushEnabled: true, deployment: 'production' }
      );
    };
    window.addEventListener('hubblarr:unauthorized', onUnauthorized);
    return () => window.removeEventListener('hubblarr:unauthorized', onUnauthorized);
  }, [queryClient, auth.data]);

  useEffect(() => {
    if (auth.data?.user) {
      wasAuthenticated.current = true;
      return;
    }
    if (wasAuthenticated.current) {
      wasAuthenticated.current = false;
      setAuthView('landing');
    }
  }, [auth.data?.user]);

  if (location.pathname === '/admin' || location.pathname.startsWith('/admin/')) {
    return <AdminPage />;
  }

  if (auth.isPending) return <Splash />;
  if (auth.isError) {
    return <AuthUnavailable onRetry={() => void auth.refetch()} />;
  }
  if (!auth.data.user) {
    if (authView === 'login') {
      return (
        <LoginScreen
          onComplete={() => void queryClient.invalidateQueries({ queryKey: ['auth'] })}
          onCreateAccount={() => setAuthView('register')}
          onBack={() => setAuthView('landing')}
        />
      );
    }
    if (authView === 'register') {
      return (
        <RegisterScreen
          onComplete={() => void queryClient.invalidateQueries({ queryKey: ['auth'] })}
          onSignIn={() => setAuthView('login')}
          onBack={() => setAuthView('landing')}
        />
      );
    }
    return (
      <LandingPage
        onSignIn={() => setAuthView('login')}
        onCreateAccount={() => setAuthView('register')}
      />
    );
  }

  return (
    <AuthProvider user={auth.data.user}>
      <Routes>
      <Route element={<Layout deployment={auth.data.deployment} />}>
        <Route index element={<Dashboard />} />
        <Route path="library" element={<LibraryPage />} />
        <Route path="library/:serviceId/:itemId" element={<MediaDetail />} />
        <Route path="missing" element={<MissingPage />} />
        <Route path="integration/:id" element={<IntegrationPage />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="downloads" element={<DownloadsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="settings/services/new" element={<ServiceForm />} />
        <Route path="settings/services/:id" element={<ServiceForm />} />
        <Route path="settings/members" element={<MembersPage />} />
        <Route path="settings/notifications" element={<NotificationsPage />} />
        <Route path="notifications" element={<InboxPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
      </Routes>
    </AuthProvider>
  );
}

export { ApiError };
