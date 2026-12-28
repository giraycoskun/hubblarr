import { useState, type FormEvent } from 'react';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronRight,
  Download,
  KeyRound,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Users
} from 'lucide-react';
import { api } from '../api';
import { SERVICE_META, type AuthStatus } from '../../shared/types';
import { APP_PRERELEASE, APP_VERSION } from '../../shared/version';
import { useAuth } from '../hooks';
import { errorText } from '../lib';
import { groupServices, ServiceGroupIcon } from '../serviceGroups';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Sheet } from '../components/Sheet';
import { useToast } from '../components/Toast';
import {
  Button,
  EmptyState,
  ErrorBanner,
  IconButton,
  PageHeader,
  SectionHeader,
  ServiceIcon,
  Skeleton,
  StatusDot
} from '../components/ui';

function ChangePasswordSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const mutation = useMutation({
    mutationFn: (body: { currentPassword: string; newPassword: string }) => api.changePassword(body),
    onSuccess: () => {
      toast.show('Password updated', 'success');
      setDone(true);
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['auth'] });
    },
    onError: (reason) => setError(errorText(reason))
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const newPassword = String(data.get('newPassword') ?? '');
    if (newPassword !== String(data.get('confirm') ?? '')) {
      setError('The new passwords do not match');
      return;
    }
    mutation.mutate({
      currentPassword: String(data.get('currentPassword') ?? ''),
      newPassword
    });
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Change password"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button variant="primary" type="submit" form="password-form" loading={mutation.isPending}>
            Save password
          </Button>
        </>
      }
    >
      <form id="password-form" className="form-stack" onSubmit={submit}>
        <label className="field">
          <span>Current password</span>
          <input name="currentPassword" type="password" required autoComplete="current-password" />
        </label>
        <label className="field">
          <span>New password</span>
          <input name="newPassword" type="password" required minLength={10} autoComplete="new-password" />
          <small>At least 10 characters.</small>
        </label>
        <label className="field">
          <span>Confirm new password</span>
          <input name="confirm" type="password" required minLength={10} autoComplete="new-password" />
        </label>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        {done ? <p className="form-hint">Password saved. Other devices stay signed in.</p> : null}
      </form>
    </Sheet>
  );
}

export function SettingsPage() {
  const user = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);

  const services = useQuery({ queryKey: ['services'], queryFn: api.services });
  const checks = useQueries({
    queries: (services.data ?? []).map((service) => ({
      queryKey: ['service-test', service.id],
      queryFn: () => api.testService(service.id),
      staleTime: 60_000,
      retry: false
    }))
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteService(id),
    onSuccess: () => {
      toast.show('Service removed', 'success');
      setPendingDelete(null);
      void queryClient.invalidateQueries({ queryKey: ['services'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['library'] });
      void queryClient.invalidateQueries({ queryKey: ['downloads'] });
    },
    onError: (reason) => toast.show(errorText(reason), 'error')
  });

  const logout = useMutation({
    mutationFn: api.logout,
    onSuccess: () => {
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'auth' });
      queryClient.getMutationCache().clear();
      queryClient.setQueryData<AuthStatus>(['auth'], (current) => ({
        user: null,
        pushEnabled: current?.pushEnabled ?? true,
        deployment: current?.deployment ?? 'production'
      }));
      navigate('/', { replace: true });
    }
  });

  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;

  const serviceList = services.data ?? [];
  const checksById = new Map(serviceList.map((service, index) => [service.id, checks[index]]));
  const serviceGroups = groupServices(serviceList, (service) => service.type);

  if (services.isPending) {
    return (
      <div className="page">
        <PageHeader eyebrow="Configure" title="Settings" />
        <Skeleton className="card-skeleton" />
        <Skeleton className="card-skeleton" />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader eyebrow="Configure" title="Settings" subtitle={`Signed in as ${user.displayName}`} />

      {services.isError ? (
        <ErrorBanner message={errorText(services.error)} onRetry={() => void services.refetch()} />
      ) : null}

      {user.role === 'owner' ? (
        <>
          <SectionHeader
            title="Server connections"
            action={
              <Link to="/settings/services/new" className="text-link">
                <Plus size={15} /> Add
              </Link>
            }
          />

          {serviceList.length === 0 ? (
            <EmptyState
              icon={<Download size={28} />}
              title="No services yet"
              message="Connect the services you already run. Hubblarr talks to them directly from this gateway."
              action={
                <Link to="/settings/services/new" className="btn btn-primary btn-md">
                  <Plus size={18} />
                  <span>Add a service</span>
                </Link>
              }
            />
          ) : (
            <div className="settings-service-groups">
              {serviceGroups.map(({ group, title, services: groupedServices }) => (
                <section
                  key={group}
                  className="settings-service-group"
                  aria-label={`${title} services`}
                >
                  <div className="service-group-head settings-service-group-head">
                    <ServiceGroupIcon group={group} />
                    <h3>{title}</h3>
                    <span className="service-group-count" aria-hidden="true">
                      {groupedServices.length}
                    </span>
                  </div>
                  <div className="settings-list">
                    {groupedServices.map((service) => {
                      const check = checksById.get(service.id);
                      const online = check?.data?.ok === true;
                      const destination =
                        service.type === 'qbittorrent' || service.type === 'sabnzbd'
                          ? '/downloads'
                          : `/integration/${service.id}`;
                      return (
                        <div key={service.id} className="settings-service">
                          <Link
                            to={destination}
                            className="settings-service-main"
                            aria-label={`Open ${service.name}`}
                          >
                            <ServiceIcon type={service.type} size={20} />
                            <div className="settings-service-copy">
                              <h3>{service.name}</h3>
                              <p>{SERVICE_META[service.type].hint}</p>
                              <div className="settings-service-status">
                                {check?.isPending ? (
                                  <span className="muted-text">Checking…</span>
                                ) : online ? (
                                  <StatusDot
                                    status="ok"
                                    label={check?.data?.version ? `Online · ${check.data.version}` : 'Online'}
                                  />
                                ) : (
                                  <StatusDot status="error" label={check?.data?.message ?? 'Offline'} />
                                )}
                              </div>
                            </div>
                            <ChevronRight size={17} className="settings-service-chevron" aria-hidden="true" />
                          </Link>
                          <div className="settings-service-actions">
                            <IconButton
                              label={`Test ${service.name}`}
                              onClick={() => {
                                void check?.refetch();
                              }}
                            >
                              <RefreshCw size={16} className={check?.isFetching ? 'spin' : ''} />
                            </IconButton>
                            <Link to={`/settings/services/${service.id}`} className="icon-btn" aria-label={`Edit ${service.name}`}>
                              <Pencil size={17} />
                            </Link>
                            <IconButton
                              label={`Delete ${service.name}`}
                              onClick={() => setPendingDelete({ id: service.id, name: service.name })}
                            >
                              <Trash2 size={16} />
                            </IconButton>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}

          <SectionHeader title="Household" />
          <div className="settings-links">
            <Link to="/settings/members" className="settings-link">
              <span className="settings-link-icon"><Users size={18} /></span>
              <span className="settings-link-copy">
                <strong>Members & access</strong>
                <small>Invite people and choose which services they can use</small>
              </span>
              <ChevronRight size={18} />
            </Link>
            <Link to="/settings/notifications" className="settings-link">
              <span className="settings-link-icon"><Bell size={18} /></span>
              <span className="settings-link-copy">
                <strong>Notifications</strong>
                <small>Push alerts on this device</small>
              </span>
              <ChevronRight size={18} />
            </Link>
            <Link to="/admin" className="settings-link">
              <span className="settings-link-icon"><ShieldCheck size={18} /></span>
              <span className="settings-link-copy">
                <strong>Operator console</strong>
                <small>Analytics, integration requests and account administration</small>
              </span>
              <ChevronRight size={18} />
            </Link>
          </div>
        </>
      ) : (
        <div className="settings-links">
          <Link to="/settings/notifications" className="settings-link">
            <span className="settings-link-icon"><Bell size={18} /></span>
            <span className="settings-link-copy">
              <strong>Notifications</strong>
              <small>Push alerts on this device</small>
            </span>
            <ChevronRight size={18} />
          </Link>
        </div>
      )}

      <SectionHeader title="Account" />
      <div className="settings-list">
        <button type="button" className="settings-link" onClick={() => setPasswordOpen(true)}>
          <span className="settings-link-icon"><KeyRound size={18} /></span>
          <span className="settings-link-copy">
            <strong>Change password</strong>
            <small>{user.username} · {user.role}</small>
          </span>
          <ChevronRight size={18} />
        </button>
        <button type="button" className="settings-link" onClick={() => logout.mutate()}>
          <span className="settings-link-icon"><LogOut size={18} /></span>
          <span className="settings-link-copy">
            <strong>Sign out</strong>
            <small>End this device's session</small>
          </span>
          <ChevronRight size={18} />
        </button>
      </div>

      {!standalone ? (
        <div className="install-card">
          <Smartphone size={22} aria-hidden="true" />
          <div>
            <h3>Install on your phone</h3>
            <p>On iPhone or iPad, open Hubblarr in Safari, tap Share, then “Add to Home Screen”.</p>
            <p>On Android, open Hubblarr in Chrome, tap the menu, then “Install app” (or “Add to Home screen”).</p>
            <p>Notifications and standalone mode need the installed app.</p>
          </div>
        </div>
      ) : null}

      <p className="generated-at">Hubblarr {APP_VERSION}{APP_PRERELEASE ? ' · pre-release' : ''} · self-hosted gateway</p>

      <ChangePasswordSheet open={passwordOpen} onClose={() => setPasswordOpen(false)} />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        title={`Remove ${pendingDelete?.name ?? 'service'}?`}
        message="This deletes the saved connection and its encrypted credentials. Your upstream service is not changed."
        confirmLabel="Remove service"
        busy={remove.isPending}
        onConfirm={() => pendingDelete && remove.mutate(pendingDelete.id)}
      />
    </div>
  );
}
