import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2, UserRound, Users } from 'lucide-react';
import type { ServiceSummary, UserWithGrants } from '../../shared/types';
import { api } from '../api';
import { errorText } from '../lib';
import { groupServices, ServiceGroupIcon } from '../serviceGroups';
import { useAuth } from '../hooks';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Sheet } from '../components/Sheet';
import { useToast } from '../components/Toast';
import {
  Button,
  EmptyState,
  ErrorBanner,
  IconButton,
  PageHeader,
  ServiceIcon,
  Skeleton
} from '../components/ui';

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

function MemberCard({
  member,
  services,
  onDelete
}: {
  member: UserWithGrants;
  services: ServiceSummary[];
  onDelete: () => void;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [selected, setSelected] = useState<string[]>(member.serviceIds);
  const initial = member.serviceIds.slice().sort().join(',');

  useEffect(() => {
    setSelected(member.serviceIds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  const save = useMutation({
    mutationFn: () => api.setGrants(member.user.id, selected),
    onSuccess: () => {
      toast.show(`Access updated for ${member.user.displayName}`, 'success');
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (reason) => toast.show(errorText(reason), 'error')
  });

  const changed = selected.slice().sort().join(',') !== initial;
  const serviceGroups = groupServices(services, (service) => service.type);

  return (
    <div className="member-card">
      <div className="member-head">
        <span className="avatar" aria-hidden="true">{initials(member.user.displayName)}</span>
        <div className="member-copy">
          <h3>{member.user.displayName}</h3>
          <p>@{member.user.username} · {member.user.role}</p>
        </div>
        {member.user.role === 'owner' ? (
          <span className="badge badge-accent">Full access</span>
        ) : (
          <IconButton label={`Remove ${member.user.displayName}`} onClick={onDelete}>
            <Trash2 size={17} />
          </IconButton>
        )}
      </div>

      {member.user.role === 'owner' ? (
        <p className="muted-text">The owner can manage every service and setting.</p>
      ) : services.length === 0 ? (
        <p className="muted-text">Add a service before granting access.</p>
      ) : (
        <>
          <p className="member-label">Service access</p>
          <div className="grant-list">
            {serviceGroups.map(({ group, title, services: groupedServices }) => (
              <div key={group} className="grant-group">
                <div className="grant-group-head">
                  <ServiceGroupIcon group={group} />
                  <span>{title}</span>
                </div>
                {groupedServices.map((service) => {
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
            ))}
          </div>
          <Button
            size="sm"
            variant={changed ? 'primary' : 'secondary'}
            disabled={!changed}
            loading={save.isPending}
            onClick={() => save.mutate()}
          >
            {changed ? 'Save access' : 'Saved'}
          </Button>
        </>
      )}
    </div>
  );
}

export function MembersPage() {
  const user = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<UserWithGrants | null>(null);
  const [error, setError] = useState<string | null>(null);

  const users = useQuery({ queryKey: ['users'], queryFn: api.users, enabled: user.role === 'owner' });
  const services = useQuery({ queryKey: ['services'], queryFn: api.services, enabled: user.role === 'owner' });

  const create = useMutation({
    mutationFn: api.createUser,
    onSuccess: (created) => {
      toast.show(`${created.user.displayName} can now sign in`, 'success');
      setAddOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (reason) => setError(errorText(reason))
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteUser(id),
    onSuccess: () => {
      toast.show('Member removed', 'success');
      setPendingDelete(null);
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (reason) => toast.show(errorText(reason), 'error')
  });

  if (user.role !== 'owner') {
    return (
      <div className="page">
        <Link to="/settings" className="back-link"><ArrowLeft size={17} /> Settings</Link>
        <EmptyState icon={<Users size={30} />} title="Owner only" message="Only the owner can manage household access." />
      </div>
    );
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const data = new FormData(event.currentTarget);
    create.mutate({
      displayName: String(data.get('displayName') ?? '').trim(),
      username: String(data.get('username') ?? '').trim(),
      password: String(data.get('password') ?? '')
    });
  };

  return (
    <div className="page">
      <Link to="/settings" className="back-link"><ArrowLeft size={17} /> Settings</Link>
      <PageHeader
        eyebrow="Household"
        title="Members"
        subtitle="Give people their own login and only the services they need."
        action={
          <Button variant="primary" size="sm" icon={<Plus size={17} />} onClick={() => setAddOpen(true)}>
            Invite
          </Button>
        }
      />

      {users.isPending ? (
        <>
          <Skeleton className="card-skeleton" />
          <Skeleton className="card-skeleton" />
        </>
      ) : users.isError ? (
        <ErrorBanner message={errorText(users.error)} onRetry={() => void users.refetch()} />
      ) : (
        <div className="member-list">
          {users.data.map((member) => (
            <MemberCard
              key={member.user.id}
              member={member}
              services={services.data ?? []}
              onDelete={() => setPendingDelete(member)}
            />
          ))}
        </div>
      )}

      <Sheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add a member"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button variant="primary" type="submit" form="member-form" loading={create.isPending}>
              Create member
            </Button>
          </>
        }
      >
        <form id="member-form" className="form-stack" onSubmit={submit}>
          <label className="field">
            <span>Name</span>
            <input name="displayName" required autoComplete="name" placeholder="Alex" />
          </label>
          <label className="field">
            <span>Username</span>
            <input
              name="username"
              required
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="alex"
            />
          </label>
          <label className="field">
            <span>Temporary password</span>
            <input name="password" type="password" required minLength={10} autoComplete="new-password" />
            <small>At least 10 characters. Share it securely, then ask them to change it.</small>
          </label>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <p className="form-hint">
            <UserRound size={14} /> Members start with no service access. Grant access on their card.
          </p>
        </form>
      </Sheet>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        title={`Remove ${pendingDelete?.user.displayName ?? 'member'}?`}
        message="Their sessions are ended and their service grants are deleted. The upstream services are not changed."
        confirmLabel="Remove member"
        busy={remove.isPending}
        onConfirm={() => pendingDelete && remove.mutate(pendingDelete.user.id)}
      />
    </div>
  );
}
