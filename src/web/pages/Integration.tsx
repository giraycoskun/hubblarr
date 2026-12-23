import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, Pencil, RefreshCw } from 'lucide-react';
import type { IntegrationActionKind, IntegrationItem, IntegrationSection } from '../../shared/types';
import { api } from '../api';
import { useAuth } from '../hooks';
import { useToast } from '../components/Toast';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { errorText } from '../lib';
import {
  EmptyState,
  ErrorBanner,
  IconButton,
  PageHeader,
  ProgressBar,
  SectionHeader,
  ServiceIcon,
  Skeleton,
  StatusDot
} from '../components/ui';

type Tone = NonNullable<IntegrationItem['tone']>;

function friendlyFailure(message: string | undefined, name: string): string {
  const detail = (message ?? '').toLowerCase();
  if (
    /econnrefused|enotfound|etimedout|fetch failed|network|socket|connect|reach/.test(detail)
  ) {
    return `Can’t reach ${name} from the gateway. Check that it is running and that its server URL is reachable.`;
  }
  return message?.trim() || `Can’t load ${name} right now.`;
}

function StatusPill({ item }: { item: IntegrationItem }) {
  if (!item.status) return null;
  return (
    <span className={`integration-status integration-status-${item.tone ?? 'info'}`}>
      {item.status}
    </span>
  );
}

function TechnicalDetails({ message }: { message: string }) {
  return (
    <details className="error-details">
      <summary>Technical details</summary>
      <code>{message}</code>
    </details>
  );
}

export function IntegrationPage() {
  const { id } = useParams();
  const user = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [pendingDecline, setPendingDecline] = useState<IntegrationItem | null>(null);
  const isOwner = user.role === 'owner';
  const integration = useQuery({
    queryKey: ['integration', id],
    queryFn: () => api.integration(id!),
    enabled: Boolean(id)
  });

  const requestAction = useMutation({
    mutationFn: ({ requestId, action }: { requestId: string; action: 'approve' | 'decline' }) =>
      api.integrationRequestAction(id!, requestId, action),
    onSuccess: (outcome) => {
      toast.show(outcome.message, 'success');
      setPendingDecline(null);
      void queryClient.invalidateQueries({ queryKey: ['integration', id] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (reason) => toast.show(errorText(reason), 'error')
  });

  if (integration.isPending) {
    return (
      <div className="page integration-page">
        <Skeleton className="line-skeleton" />
        <Skeleton className="card-skeleton" />
        <Skeleton className="card-skeleton" />
      </div>
    );
  }

  if (!integration.data) {
    const raw = errorText(integration.error);
    const name = 'this integration';
    return (
      <div className="page integration-page">
        <Link to="/" className="back-link"><ArrowLeft size={17} /> Dashboard</Link>
        <PageHeader eyebrow="Integration" title="Integration unavailable" />
        <div className="integration-outage">
          <ErrorBanner message={friendlyFailure(raw, name)} onRetry={() => void integration.refetch()} />
          {isOwner ? (
            <div className="integration-outage-actions">
              <Link to={`/settings/services/${id}`} className="btn btn-secondary btn-sm">
                <Pencil size={15} /> Edit connection
              </Link>
            </div>
          ) : null}
          {isOwner && raw ? <TechnicalDetails message={raw} /> : null}
        </div>
      </div>
    );
  }

  const data = integration.data;
  const canApprove = isOwner && data.service.type === 'seerr';
  const rawHealthError = data.health.message ?? 'The integration could not be reached.';
  const headerMeta = [
    data.health.appName
      ? `${data.health.appName}${data.health.version ? ` ${data.health.version}` : ''}`
      : undefined,
    ...(data.details ?? [])
  ]
    .filter((value): value is string => Boolean(value))
    .join(' · ');

  const handleAction = (item: IntegrationItem, action: IntegrationActionKind) => {
    if (!item.id) return;
    if (action === 'decline') {
      setPendingDecline(item);
      return;
    }
    requestAction.mutate({ requestId: item.id, action });
  };

  const renderActions = (item: IntegrationItem, extraClass = '') => {
    if (!isOwner || !item.actions?.length || !item.id) return null;
    const busy = requestAction.isPending && requestAction.variables?.requestId === item.id;
    return (
      <div className={`integration-actions ${extraClass}`}>
        {item.actions.map((action) => (
          <button
            key={action.action}
            type="button"
            className={`integration-action ${action.action === 'decline' ? 'integration-action-decline' : ''}`}
            disabled={requestAction.isPending}
            onClick={() => handleAction(item, action.action)}
          >
            {busy ? 'Working…' : action.label}
          </button>
        ))}
      </div>
    );
  };

  const renderRow = (item: IntegrationItem, variant: IntegrationSection['variant']) => {
    const tone: Tone = item.tone ?? 'info';
    if (variant === 'alerts') {
      return (
        <article key={item.id ?? item.title} className={`integration-alert integration-alert-${tone}`}>
          <div className="integration-alert-copy">
            <div className="integration-row-heading">
              <p className="row-title">{item.title}</p>
              <StatusPill item={item} />
            </div>
            {item.subtitle ? <p className="row-sub">{item.subtitle}</p> : null}
          </div>
          {item.meta ? <span className="integration-meta">{item.meta}</span> : null}
        </article>
      );
    }

    if (variant === 'requests') {
      return (
        <article key={item.id ?? item.title} className={`integration-request-card integration-tone-${tone}`}>
          <div className="integration-request-body">
            <div className="integration-row-copy">
              <div className="integration-row-heading">
                <p className="row-title">{item.title}</p>
                <StatusPill item={item} />
              </div>
              {item.subtitle ? <p className="row-sub">{item.subtitle}</p> : null}
            </div>
            {item.meta ? <span className="integration-meta">{item.meta}</span> : null}
          </div>
          {renderActions(item)}
        </article>
      );
    }

    if (variant === 'cards') {
      return (
        <article key={item.id ?? item.title} className="integration-info-card">
          <div className="integration-card-head">
            <div className="integration-row-copy">
              <p className="row-title">{item.title}</p>
              {item.subtitle ? <p className="row-sub">{item.subtitle}</p> : null}
            </div>
            <StatusPill item={item} />
          </div>
          {item.meta ? <p className="integration-card-meta">{item.meta}</p> : null}
          {typeof item.progress === 'number' ? (
            <ProgressBar value={Math.max(0, Math.min(1, item.progress))} />
          ) : null}
        </article>
      );
    }

    return (
      <div key={item.id ?? item.title} className={`integration-row ${variant === 'progress' ? 'integration-row-progress' : ''}`}>
        <div className="integration-row-copy">
          <div className="integration-row-heading">
            <p className="row-title">{item.title}</p>
            <StatusPill item={item} />
          </div>
          {item.subtitle ? <p className="row-sub">{item.subtitle}</p> : null}
          {typeof item.progress === 'number' ? (
            <div className="integration-progress">
              <ProgressBar value={Math.max(0, Math.min(1, item.progress))} />
            </div>
          ) : null}
        </div>
        {item.meta ? <span className="integration-meta">{item.meta}</span> : null}
      </div>
    );
  };

  const renderSection = (section: IntegrationSection): ReactNode => {
    const variant = section.variant ?? 'list';
    const total = section.total ?? section.items.length;
    const shown = section.items.length;
    const hasMore = total > shown;
    return (
      <section key={section.title} className={`integration-section integration-variant-${variant}`}>
        <SectionHeader
          title={section.title}
          action={hasMore ? <span className="section-count">Showing {shown} of {total}</span> : undefined}
        />
        {shown === 0 ? (
          <div className="quiet-card">
            <p>{section.empty ?? 'Nothing to show here.'}</p>
          </div>
        ) : variant === 'alerts' || variant === 'requests' ? (
          <div className={`integration-stack integration-stack-${variant}`}>
            {section.items.map((item) => renderRow(item, variant))}
          </div>
        ) : variant === 'cards' ? (
          <div className="integration-card-grid">
            {section.items.map((item) => renderRow(item, variant))}
          </div>
        ) : (
          <div className="list-card integration-list">
            {section.items.map((item) => renderRow(item, variant))}
          </div>
        )}
        {hasMore && isOwner && data.service.baseUrl ? (
          <div className="integration-section-foot">
            <a className="text-link" href={data.service.baseUrl} target="_blank" rel="noreferrer">
              Open {data.service.name} for all <ExternalLink size={14} aria-hidden="true" />
            </a>
          </div>
        ) : null}
      </section>
    );
  };

  return (
    <div className="page integration-page">
      <Link to="/" className="back-link"><ArrowLeft size={17} /> Dashboard</Link>
      <PageHeader
        eyebrow="Integration"
        title={data.service.name}
        icon={<ServiceIcon type={data.service.type} size={22} />}
        subtitle={headerMeta || undefined}
        action={
          <div className="integration-head-actions">
            {data.service.baseUrl ? (
              <a className="text-link" href={data.service.baseUrl} target="_blank" rel="noreferrer">
                <ExternalLink size={15} aria-hidden="true" />
                Open {data.service.name}
              </a>
            ) : null}
            {isOwner ? (
              <Link to={`/settings/services/${data.service.id}`} className="text-link">
                <Pencil size={15} aria-hidden="true" />
                Edit connection
              </Link>
            ) : null}
            <IconButton label="Refresh integration" onClick={() => void integration.refetch()}>
              <RefreshCw size={18} className={integration.isFetching ? 'spin' : ''} />
            </IconButton>
          </div>
        }
      />

      <div className={`integration-health ${data.stale ? 'integration-health-stale' : ''}`}>
        <StatusDot status={data.health.status} label={data.health.status === 'ok' ? 'Online' : 'Needs attention'} />
        <span className={`integration-scope ${canApprove ? 'integration-scope-actionable' : ''}`}>
          {canApprove ? 'Owner approvals' : 'Read-only'}
        </span>
        <span>{data.health.latencyMs !== undefined ? `${data.health.latencyMs} ms` : 'No response time'}</span>
        <span>
          {data.stale ? 'Last successful snapshot ' : 'Updated '}
          {new Date(data.generatedAt).toLocaleTimeString()}
        </span>
      </div>

      {data.health.status !== 'ok' ? (
        <div className="integration-outage">
          <ErrorBanner
            message={friendlyFailure(rawHealthError, data.service.name)}
            onRetry={() => void integration.refetch()}
          />
          <div className="integration-outage-actions">
            {isOwner ? (
              <Link to={`/settings/services/${data.service.id}`} className="btn btn-secondary btn-sm">
                <Pencil size={15} /> Edit connection
              </Link>
            ) : null}
            {data.stale ? (
              <span className="integration-stale-note">
                Showing the last successful snapshot from {new Date(data.generatedAt).toLocaleTimeString()}.
              </span>
            ) : null}
          </div>
          {isOwner ? <TechnicalDetails message={rawHealthError} /> : null}
        </div>
      ) : null}

      {integration.isError ? (
        <ErrorBanner
          message="The latest refresh failed. Showing the data loaded most recently."
          onRetry={() => void integration.refetch()}
        />
      ) : null}

      {data.metrics.length > 0 ? (
        <div className="integration-metrics">
          {data.metrics.map((metric) => (
            <div key={metric.label} className="integration-metric">
              <span>{metric.label}</span>
              <strong>{metric.value}</strong>
            </div>
          ))}
        </div>
      ) : null}

      {data.sections.map((section) => renderSection(section))}

      {data.health.status === 'ok' && data.sections.length === 0 ? (
        <EmptyState
          icon={<RefreshCw size={30} />}
          title="No integration data"
          message="The service responded, but did not return any showcase data."
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(pendingDecline)}
        onClose={() => setPendingDecline(null)}
        title={`Decline ${pendingDecline?.title ?? 'request'}?`}
        message="Seerr will mark this request as declined. The requester is not automatically notified from this screen."
        confirmLabel="Decline request"
        busy={requestAction.isPending}
        onConfirm={() => {
          if (!pendingDecline?.id) return;
          requestAction.mutate({ requestId: pendingDecline.id, action: 'decline' });
        }}
      />
    </div>
  );
}
