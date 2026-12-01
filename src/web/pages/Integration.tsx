import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../hooks';
import { useToast } from '../components/Toast';
import { errorText } from '../lib';
import {
  EmptyState,
  ErrorBanner,
  IconButton,
  PageHeader,
  SectionHeader,
  Skeleton,
  StatusDot
} from '../components/ui';

export function IntegrationPage() {
  const { id } = useParams();
  const user = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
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
      void queryClient.invalidateQueries({ queryKey: ['integration', id] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (reason) => toast.show(errorText(reason), 'error')
  });

  if (integration.isPending) {
    return (
      <div className="page">
        <Skeleton className="line-skeleton" />
        <Skeleton className="card-skeleton" />
        <Skeleton className="card-skeleton" />
      </div>
    );
  }

  if (integration.isError || !integration.data) {
    return (
      <div className="page">
        <Link to="/" className="back-link"><ArrowLeft size={17} /> Dashboard</Link>
        <PageHeader eyebrow="Integration" title="Integration unavailable" />
        <ErrorBanner message={errorText(integration.error)} onRetry={() => void integration.refetch()} />
      </div>
    );
  }

  const data = integration.data;
  return (
    <div className="page">
      <Link to="/" className="back-link"><ArrowLeft size={17} /> Dashboard</Link>
      <PageHeader
        eyebrow="Integration"
        title={data.service.name}
        subtitle={data.health.appName ? `${data.health.appName}${data.health.version ? ` ${data.health.version}` : ''}` : undefined}
        action={
          <IconButton label="Refresh integration" onClick={() => void integration.refetch()}>
            <RefreshCw size={18} className={integration.isFetching ? 'spin' : ''} />
          </IconButton>
        }
      />

      <div className="integration-health">
        <StatusDot status={data.health.status} label={data.health.status === 'ok' ? 'Online' : 'Needs attention'} />
        <span>{data.health.latencyMs !== undefined ? `${data.health.latencyMs} ms` : 'No response time'}</span>
        <span>Updated {new Date(data.generatedAt).toLocaleTimeString()}</span>
      </div>

      {data.health.status !== 'ok' ? (
        <ErrorBanner message={data.health.message ?? 'The integration could not be reached.'} onRetry={() => void integration.refetch()} />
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

      {data.sections.map((section) => (
        <section key={section.title} className="integration-section">
          <SectionHeader title={section.title} />
          {section.items.length === 0 ? (
            <div className="quiet-card">
              <p>{section.empty ?? 'Nothing to show here.'}</p>
            </div>
          ) : (
            <div className="list-card integration-list">
              {section.items.map((item, index) => (
                <div key={`${section.title}-${item.title}-${index}`} className="integration-row">
                  <span className={`integration-dot integration-dot-${item.tone ?? 'info'}`} aria-hidden="true" />
                  <div className="integration-row-copy">
                    <p className="row-title">{item.title}</p>
                    {item.subtitle ? <p className="row-sub">{item.subtitle}</p> : null}
                  </div>
                  {item.meta ? <span className="integration-meta">{item.meta}</span> : null}
                  {item.actions && item.id && user.role === 'owner' ? (
                    <div className="integration-actions">
                      {item.actions.map((action) => (
                        <button
                          key={action.action}
                          type="button"
                          className={`integration-action ${action.action === 'decline' ? 'integration-action-decline' : ''}`}
                          disabled={requestAction.isPending}
                          onClick={() => requestAction.mutate({ requestId: item.id!, action: action.action })}
                        >
                          {action.label}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>
      ))}

      {data.health.status === 'ok' && data.sections.length === 0 ? (
        <EmptyState
          icon={<RefreshCw size={30} />}
          title="No integration data"
          message="The service responded, but did not return any showcase data."
        />
      ) : null}
    </div>
  );
}
