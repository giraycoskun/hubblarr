import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowDownRight,
  BarChart3,
  CheckCircle2,
  KeyRound,
  LogOut,
  Mail,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  UserCog,
  Users,
  Wrench
} from 'lucide-react';
import type {
  AdminOverview,
  AdminSeriesPoint,
  AdminUserRow,
  Role
} from '../../shared/types';
import { api } from '../api';
import { Logo } from '../components/Logo';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Sheet } from '../components/Sheet';
import { useToast } from '../components/Toast';
import {
  Button,
  EmptyState,
  ErrorBanner,
  PageHeader,
  ServiceIcon,
  Skeleton
} from '../components/ui';
import { errorText } from '../lib';

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function formatDate(value: string | undefined): string {
  if (!value) return 'Never';
  return new Date(value).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatDay(value: string): string {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function actionLabel(action: string): string {
  const labels: Record<string, string> = {
    'admin.login': 'operator sign-in',
    'admin.user.create': 'user created',
    'admin.user.role': 'role changed',
    'admin.user.grants': 'access changed',
    'admin.user.password': 'password reset',
    'admin.user.sessions': 'sessions revoked',
    'admin.user.delete': 'user deleted',
    'admin.integration_request.status': 'request status changed',
    'auth.login': 'sign in',
    'auth.register': 'account created',
    'auth.password_change': 'password changed',
    'integration.request': 'integration requested',
    'integration.request.approve': 'request approved',
    'integration.request.decline': 'request declined',
    'library.add': 'added to library',
    'library.search': 'library search',
    'notification.ingest': 'notification delivered',
    'release.grab': 'release grabbed',
    'service.create': 'service added',
    'service.update': 'service updated',
    'service.delete': 'service removed',
    'user.create': 'member created',
    'user.grants': 'member access changed',
    'user.password_reset': 'member password reset',
    'user.delete': 'member removed'
  };
  return labels[action] ?? action.replace(/\./g, ' ');
}

function SeriesBars({ points, label }: { points: AdminSeriesPoint[]; label: string }) {
  const max = Math.max(1, ...points.map((point) => point.count));
  return (
    <div className="admin-chart" role="img" aria-label={label}>
      {points.map((point) => (
        <div className="admin-bar-column" key={point.date} title={`${formatDay(point.date)}: ${point.count}`}>
          <span className="admin-bar-value">{point.count}</span>
          <div className="admin-bar-track">
            <span
              className="admin-bar-fill"
              style={{ height: `${Math.max(4, (point.count / max) * 100)}%` }}
            />
          </div>
          <span className="admin-bar-label">{formatDay(point.date)}</span>
        </div>
      ))}
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  hint
}: {
  icon: ReactNode;
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <div className="admin-stat">
      <span className="admin-stat-icon" aria-hidden="true">{icon}</span>
      <span className="admin-stat-label">{label}</span>
      <strong>{value}</strong>
      {hint ? <small>{hint}</small> : null}
    </div>
  );
}

function AdminLogin({ configured }: { configured: boolean }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const login = useMutation({
    mutationFn: api.adminLogin,
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (reason) => setError(errorText(reason))
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const data = new FormData(event.currentTarget);
    login.mutate(String(data.get('token') ?? '').trim());
  };

  return (
    <div className="admin-login-shell">
      <div className="admin-login-card">
        <div className="auth-brand">
          <Logo size={52} />
          <span>Hubblarr admin</span>
        </div>
        <PageHeader
          eyebrow="Operator access"
          title="Admin console"
          subtitle="Use the operator token to view analytics and manage accounts."
        />
        {!configured ? (
          <div className="notice-card notice-warn">
            <ShieldCheck size={20} aria-hidden="true" />
            <div>
              <h3>Admin access is not configured</h3>
              <p>Set HUBBLARR_ADMIN_TOKEN in the stack environment, then restart the gateway.</p>
            </div>
          </div>
        ) : (
          <form className="form-stack" onSubmit={submit}>
            <label className="field">
              <span>Admin token</span>
              <input
                name="token"
                type="password"
                required
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="Operator token"
              />
            </label>
            {error ? <p className="form-error" role="alert">{error}</p> : null}
            <Button type="submit" variant="primary" loading={login.isPending} icon={<KeyRound size={18} />}>
              Open admin console
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}

function UserCard({
  member,
  services,
  owners,
  onChanged
}: {
  member: AdminUserRow;
  services: AdminOverview['services'];
  owners: number;
  onChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [grantsOpen, setGrantsOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>(member.serviceIds);
  const [password, setPassword] = useState('');
  const isOwner = member.user.role === 'owner';
  const lastOwner = isOwner && owners <= 1;

  const refresh = () => {
    onChanged();
    void queryClient.invalidateQueries({ queryKey: ['admin'] });
  };

  const role = useMutation({
    mutationFn: (next: Role) => api.adminSetRole(member.user.id, next),
    onSuccess: () => {
      toast.show(`${member.user.displayName} is now ${isOwner ? 'a member' : 'an owner'}`, 'success');
      setGrantsOpen(false);
      refresh();
    },
    onError: (reason) => toast.show(errorText(reason), 'error')
  });

  const grants = useMutation({
    mutationFn: () => api.adminSetGrants(member.user.id, selected),
    onSuccess: () => {
      toast.show(`Access updated for ${member.user.displayName}`, 'success');
      setGrantsOpen(false);
      refresh();
    },
    onError: (reason) => toast.show(errorText(reason), 'error')
  });

  const reset = useMutation({
    mutationFn: () => api.adminResetPassword(member.user.id, password),
    onSuccess: () => {
      toast.show(`Password reset for ${member.user.displayName}`, 'success');
      setPassword('');
      setPasswordOpen(false);
      refresh();
    },
    onError: (reason) => toast.show(errorText(reason), 'error')
  });

  const revoke = useMutation({
    mutationFn: () => api.adminRevokeSessions(member.user.id),
    onSuccess: () => {
      toast.show(`Sessions revoked for ${member.user.displayName}`, 'success');
      refresh();
    },
    onError: (reason) => toast.show(errorText(reason), 'error')
  });

  const remove = useMutation({
    mutationFn: () => api.adminDeleteUser(member.user.id),
    onSuccess: () => {
      toast.show(`${member.user.displayName} deleted`, 'success');
      setDeleteOpen(false);
      refresh();
    },
    onError: (reason) => toast.show(errorText(reason), 'error')
  });

  return (
    <div className="admin-user">
      <div className="admin-user-head">
        <span className="avatar" aria-hidden="true">{initials(member.user.displayName)}</span>
        <div className="admin-user-copy">
          <h3>{member.user.displayName}</h3>
          <p>@{member.user.username}</p>
        </div>
        <span className={`admin-role admin-role-${member.user.role}`}>{member.user.role}</span>
      </div>
      <div className="admin-user-meta">
        <span>Joined {formatDate(member.createdAt)}</span>
        <span>Last active {formatDate(member.lastSeenAt)}</span>
        <span>{member.activeSessions} active session{member.activeSessions === 1 ? '' : 's'}</span>
        <span>{isOwner ? 'All services' : `${member.serviceIds.length} service${member.serviceIds.length === 1 ? '' : 's'}`}</span>
      </div>
      <div className="admin-user-actions">
        <Button
          size="sm"
          variant="secondary"
          disabled={lastOwner}
          loading={role.isPending}
          onClick={() => role.mutate(isOwner ? 'member' : 'owner')}
        >
          {isOwner ? 'Make member' : 'Make owner'}
        </Button>
        {!isOwner ? (
          <Button size="sm" variant="secondary" onClick={() => setGrantsOpen(true)}>
            Access
          </Button>
        ) : null}
        <Button size="sm" variant="secondary" onClick={() => setPasswordOpen(true)}>
          Password
        </Button>
        <Button size="sm" variant="secondary" loading={revoke.isPending} onClick={() => revoke.mutate()}>
          Revoke sessions
        </Button>
        <Button size="sm" variant="danger" disabled={lastOwner} onClick={() => setDeleteOpen(true)}>
          Delete
        </Button>
      </div>

      <Sheet
        open={grantsOpen}
        onClose={() => setGrantsOpen(false)}
        title={`Access for ${member.user.displayName}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setGrantsOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={grants.isPending} onClick={() => grants.mutate()}>
              Save access
            </Button>
          </>
        }
      >
        {services.length === 0 ? (
          <p className="muted-text">Add a service before granting access.</p>
        ) : (
          <div className="grant-list">
            {services.map((service) => {
              const checked = selected.includes(service.id);
              return (
                <label key={service.id} className="grant-row">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(event) =>
                      setSelected((current) =>
                        event.target.checked
                          ? [...current, service.id]
                          : current.filter((id) => id !== service.id)
                      )
                    }
                  />
                  <ServiceIcon type={service.type} size={15} />
                  <span>{service.name}</span>
                </label>
              );
            })}
          </div>
        )}
      </Sheet>

      <Sheet
        open={passwordOpen}
        onClose={() => setPasswordOpen(false)}
        title={`Reset password for ${member.user.displayName}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPasswordOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={reset.isPending}
              disabled={password.length < 10}
              onClick={() => reset.mutate()}
            >
              Reset password
            </Button>
          </>
        }
      >
        <label className="field">
          <span>New temporary password</span>
          <input
            type="password"
            minLength={10}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 10 characters"
            autoComplete="new-password"
          />
          <small>This ends all of the member&apos;s current sessions.</small>
        </label>
      </Sheet>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={`Delete ${member.user.displayName}?`}
        message="Their sessions and service grants are deleted. The upstream services are not changed."
        confirmLabel="Delete member"
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </div>
  );
}

export function AdminPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const status = useQuery({ queryKey: ['admin', 'status'], queryFn: api.adminStatus, retry: false });
  const authenticated = status.data?.authenticated === true;
  const overview = useQuery({
    queryKey: ['admin', 'overview'],
    queryFn: api.adminOverview,
    enabled: authenticated,
    retry: false
  });
  const users = useQuery({
    queryKey: ['admin', 'users'],
    queryFn: api.adminUsers,
    enabled: authenticated,
    retry: false
  });
  const integrationRequests = useQuery({
    queryKey: ['admin', 'integration-requests'],
    queryFn: api.adminIntegrationRequests,
    enabled: authenticated,
    retry: false
  });

  const updateRequest = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'new' | 'handled' }) =>
      api.adminSetIntegrationRequestStatus(id, status),
    onSuccess: (updated) => {
      toast.show(updated.status === 'handled' ? 'Request marked handled' : 'Request reopened', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (reason) => toast.show(errorText(reason), 'error')
  });

  const create = useMutation({
    mutationFn: api.adminCreateUser,
    onSuccess: (created) => {
      toast.show(`${created.user.displayName} created`, 'success');
      setCreateOpen(false);
      setCreateError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (reason) => setCreateError(errorText(reason))
  });

  const logout = useMutation({
    mutationFn: api.adminLogout,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
    }
  });

  if (status.isPending) {
    return <div className="admin-loading"><Skeleton className="card-skeleton" /></div>;
  }
  if (status.isError) {
    return (
      <div className="admin-login-shell">
        <ErrorBanner message={errorText(status.error)} onRetry={() => void status.refetch()} />
      </div>
    );
  }
  if (!authenticated) {
    return <AdminLogin configured={status.data?.configured === true} />;
  }

  const submitCreate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreateError(null);
    const data = new FormData(event.currentTarget);
    create.mutate({
      displayName: String(data.get('displayName') ?? '').trim(),
      username: String(data.get('username') ?? '').trim(),
      password: String(data.get('password') ?? ''),
      role: (String(data.get('role') ?? 'member') as Role) || 'member'
    });
  };

  return (
    <div className="admin-shell">
      <header className="admin-bar">
        <div className="auth-brand">
          <Logo size={36} />
          <span>Hubblarr admin</span>
        </div>
        <div className="admin-bar-actions">
          <Link to="/" className="text-link admin-back-link">
            Back to app
          </Link>
          <span className="admin-pill"><ShieldCheck size={14} /> Operator</span>
          <Button size="sm" variant="ghost" loading={logout.isPending} icon={<LogOut size={16} />} onClick={() => logout.mutate()}>
            Sign out
          </Button>
        </div>
      </header>

      <main className="admin-main">
        <PageHeader
          eyebrow="Operator console"
          title="Admin"
          subtitle="Usage, growth, services, requests and household accounts."
          action={
            <Button
              size="sm"
              variant="secondary"
              icon={<RefreshCw size={16} />}
              onClick={() => {
                void overview.refetch();
                void users.refetch();
                void integrationRequests.refetch();
              }}
            >
              Refresh
            </Button>
          }
        />

        {overview.isError ? (
          <ErrorBanner message={errorText(overview.error)} onRetry={() => void overview.refetch()} />
        ) : null}
        {overview.isPending ? (
          <Skeleton className="admin-overview-skeleton" />
        ) : overview.data ? (
          <>
            <section className="admin-stats" aria-label="Overview statistics">
              <StatCard icon={<Users size={18} />} label="Users" value={overview.data.totals.users} hint={`${overview.data.totals.owners} owner${overview.data.totals.owners === 1 ? '' : 's'} / ${overview.data.totals.members} member${overview.data.totals.members === 1 ? '' : 's'}`} />
              <StatCard icon={<Activity size={18} />} label="Active sessions" value={overview.data.totals.activeSessions} />
              <StatCard icon={<Wrench size={18} />} label="Services" value={overview.data.totals.services} hint={`${overview.data.totals.enabledServices} enabled`} />
              <StatCard icon={<UserCog size={18} />} label="Service grants" value={overview.data.totals.grants} />
              <StatCard icon={<BarChart3 size={18} />} label="New users / 7d" value={overview.data.totals.newUsers7d} />
              <StatCard icon={<ShieldCheck size={18} />} label="Failed logins / 24h" value={overview.data.totals.failedLogins24h} />
              <StatCard icon={<Activity size={18} />} label="Notifications" value={overview.data.totals.notifications} hint={`${overview.data.totals.unreadNotifications} unread`} />
              <StatCard icon={<Users size={18} />} label="Push devices" value={overview.data.totals.pushDevices} />
            </section>

            {overview.data.totals.pendingIntegrationRequests > 0 ? (
              <a className="admin-attention" href="#integration-requests">
                <MessageSquarePlus size={18} aria-hidden="true" />
                <span>
                  <strong>
                    {overview.data.totals.pendingIntegrationRequests} integration request
                    {overview.data.totals.pendingIntegrationRequests === 1 ? '' : 's'}{' '}
                    {overview.data.totals.pendingIntegrationRequests === 1 ? 'needs' : 'need'} review
                  </strong>
                  <small>Open the feedback queue</small>
                </span>
                <ArrowDownRight size={17} aria-hidden="true" />
              </a>
            ) : null}

            <section className="admin-panel admin-requests-panel" id="integration-requests">
              <div className="admin-panel-head">
                <div>
                  <p className="eyebrow">Feedback</p>
                  <h2>Integration requests</h2>
                </div>
                <span className="admin-panel-total">
                  {overview.data.totals.pendingIntegrationRequests} new · {overview.data.totals.integrationRequests} total
                </span>
              </div>
              {integrationRequests.isPending ? (
                <Skeleton className="admin-requests-skeleton" />
              ) : integrationRequests.isError ? (
                <ErrorBanner
                  message={errorText(integrationRequests.error)}
                  onRetry={() => void integrationRequests.refetch()}
                />
              ) : integrationRequests.data.length === 0 ? (
                <p className="muted-text">
                  No integration requests yet. Requests submitted from the landing page appear here.
                </p>
              ) : (
                <div className="admin-request-list">
                  {integrationRequests.data.map((item) => (
                    <article
                      className={`admin-request ${item.status === 'new' ? 'admin-request-new' : ''}`}
                      key={item.id}
                    >
                      <div className="admin-request-top">
                        <span className={`admin-request-state admin-request-state-${item.status}`}>
                          {item.status === 'new' ? 'New' : 'Handled'}
                        </span>
                        <small>{formatDate(item.createdAt)}</small>
                      </div>
                      <p>{item.message}</p>
                      {item.contact ? (
                        <a className="admin-request-contact" href={`mailto:${item.contact}`}>
                          <Mail size={14} aria-hidden="true" />
                          {item.contact}
                        </a>
                      ) : null}
                      <div className="admin-request-actions">
                        <Button
                          size="sm"
                          variant={item.status === 'new' ? 'secondary' : 'ghost'}
                          icon={item.status === 'new' ? <CheckCircle2 size={15} /> : <RotateCcw size={14} />}
                          loading={updateRequest.isPending && updateRequest.variables?.id === item.id}
                          onClick={() =>
                            updateRequest.mutate({
                              id: item.id,
                              status: item.status === 'new' ? 'handled' : 'new'
                            })
                          }
                        >
                          {item.status === 'new' ? 'Mark handled' : 'Reopen'}
                        </Button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <div className="admin-charts">
              <section className="admin-panel">
                <div className="admin-panel-head">
                  <div>
                    <p className="eyebrow">Growth</p>
                    <h2>New accounts</h2>
                  </div>
                  <span className="admin-panel-total">{overview.data.totals.users} total</span>
                </div>
                <SeriesBars points={overview.data.signups} label="New accounts per day" />
              </section>
              <section className="admin-panel">
                <div className="admin-panel-head">
                  <div>
                    <p className="eyebrow">Activity</p>
                    <h2>Audit events</h2>
                  </div>
                  <span className="admin-panel-total">{overview.data.totals.auditEvents} total</span>
                </div>
                <SeriesBars points={overview.data.activity} label="Audit events per day" />
              </section>
            </div>

            <section className="admin-panel admin-app-info">
              <div><span>App version</span><strong>{overview.data.app.version}</strong></div>
              <div><span>Uptime</span><strong>{formatUptime(overview.data.app.uptimeSeconds)}</strong></div>
              <div><span>Database</span><strong>{formatBytes(overview.data.app.databaseBytes)}</strong></div>
              <div><span>Memory RSS</span><strong>{formatBytes(overview.data.app.memoryRssBytes)}</strong></div>
              <div><span>Node</span><strong>{overview.data.app.nodeVersion}</strong></div>
            </section>

            <section className="admin-panel">
              <div className="admin-panel-head">
                <div>
                  <p className="eyebrow">Configuration</p>
                  <h2>Services</h2>
                </div>
                <span className="admin-panel-total">{overview.data.services.length} connected</span>
              </div>
              {overview.data.services.length === 0 ? (
                <p className="muted-text">No services configured yet.</p>
              ) : (
                <div className="admin-service-list">
                  {overview.data.services.map((service) => (
                    <div className="admin-service" key={service.id}>
                      <ServiceIcon type={service.type} size={18} />
                      <div>
                        <strong>{service.name}</strong>
                        <small>{service.type} · {service.grants} grant{service.grants === 1 ? '' : 's'}</small>
                      </div>
                      <span className={`admin-state ${service.enabled ? 'admin-state-on' : 'admin-state-off'}`}>
                        {service.enabled ? 'Enabled' : 'Disabled'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="admin-panel">
              <div className="admin-panel-head">
                <div>
                  <p className="eyebrow">Household</p>
                  <h2>Users</h2>
                </div>
                <Button size="sm" variant="primary" icon={<Plus size={16} />} onClick={() => setCreateOpen(true)}>
                  Create user
                </Button>
              </div>
              {users.isPending ? (
                <Skeleton className="admin-users-skeleton" />
              ) : users.isError ? (
                <ErrorBanner message={errorText(users.error)} onRetry={() => void users.refetch()} />
              ) : users.data.length === 0 ? (
                <EmptyState icon={<Users size={28} />} title="No accounts yet" message="Open signup is enabled. Create the first account here, or share the sign-up link." />
              ) : (
                <div className="admin-users">
                  {users.data.map((member) => (
                    <UserCard
                      key={member.user.id}
                      member={member}
                      services={overview.data.services}
                      owners={overview.data.totals.owners}
                      onChanged={() => {
                        void overview.refetch();
                        void users.refetch();
                      }}
                    />
                  ))}
                </div>
              )}
            </section>

            <section className="admin-panel">
              <div className="admin-panel-head">
                <div>
                  <p className="eyebrow">Audit</p>
                  <h2>Recent activity</h2>
                </div>
                <span className="admin-panel-total">{overview.data.totals.auditEvents} events</span>
              </div>
              {overview.data.recentActivity.length === 0 ? (
                <p className="muted-text">No audit events yet.</p>
              ) : (
                <div className="admin-audit">
                  {overview.data.recentActivity.map((event) => (
                    <div className="admin-audit-row" key={event.id}>
                      <span className={`admin-audit-dot ${event.result === 'success' ? 'ok' : 'error'}`} aria-hidden="true" />
                      <div>
                        <strong>{actionLabel(event.action)}</strong>
                        <small>
                          {event.user ? `${event.user} · ` : ''}
                          {event.targetLabel ?? event.target ?? '—'} · {formatDate(event.createdAt)}
                        </small>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : null}
      </main>

      <Sheet
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setCreateError(null);
        }}
        title="Create user"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button variant="primary" type="submit" form="admin-create-form" loading={create.isPending}>
              Create account
            </Button>
          </>
        }
      >
        <form id="admin-create-form" className="form-stack" onSubmit={submitCreate}>
          <label className="field">
            <span>Name</span>
            <input name="displayName" required autoComplete="name" placeholder="Alex" />
          </label>
          <label className="field">
            <span>Username</span>
            <input name="username" required autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="alex" />
          </label>
          <label className="field">
            <span>Temporary password</span>
            <input name="password" type="password" required minLength={10} autoComplete="new-password" placeholder="At least 10 characters" />
          </label>
          <label className="field">
            <span>Role</span>
            <select name="role" defaultValue="member">
              <option value="member">Member</option>
              <option value="owner">Owner</option>
            </select>
          </label>
          {createError ? <p className="form-error" role="alert">{createError}</p> : null}
        </form>
      </Sheet>
    </div>
  );
}
