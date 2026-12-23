import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Pause, Play, RefreshCw, Trash2 } from 'lucide-react';
import { QUEUE_STATUSES, type DownloadSummary, type QueueItem, type QueueStatus } from '../../shared/types';
import { formatBps, formatBytes, formatEta } from '../../shared/format';
import { api } from '../api';
import { errorText } from '../lib';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../components/Toast';
import {
  Button,
  EmptyState,
  ErrorBanner,
  IconButton,
  PageHeader,
  ProgressBar,
  SectionHeader,
  ServiceIcon,
  Skeleton
} from '../components/ui';

const STATUS_LABEL: Record<QueueStatus, string> = {
  downloading: 'Downloading',
  paused: 'Paused',
  queued: 'Queued',
  checking: 'Checking',
  seeding: 'Seeding',
  completed: 'Completed',
  error: 'Error',
  unknown: 'Unknown'
};

function clientSummary(client: DownloadSummary): string {
  return [
    `${client.active} active`,
    client.queued > 0 ? `${client.queued} queued` : undefined,
    client.paused > 0 ? `${client.paused} paused` : undefined
  ]
    .filter((value): value is string => Boolean(value))
    .join(' · ');
}

function ClientCard({
  client,
  onPause,
  onResume,
  busy
}: {
  client: DownloadSummary;
  onPause: () => void;
  onResume: () => void;
  busy: boolean;
}) {
  return (
    <div className="client-card">
      <div className="client-card-head">
        <ServiceIcon type={client.serviceType} size={17} />
        <h3>{client.serviceName}</h3>
      </div>
      <div className="client-speeds">
        <div>
          <span>Down</span>
          <strong>{formatBps(client.downloadBps)}</strong>
        </div>
        <div>
          <span>Up</span>
          <strong>{formatBps(client.uploadBps)}</strong>
        </div>
      </div>
      <p className="client-counts" aria-label={`${client.serviceName} queue summary`}>
        {clientSummary(client)}
      </p>
      {client.freeBytes !== undefined ? (
        <p className="client-counts">{formatBytes(client.freeBytes)} free</p>
      ) : null}
      <div className="client-actions">
        <Button size="sm" variant="ghost" icon={<Pause size={15} />} loading={busy} onClick={onPause}>
          Pause
        </Button>
        <Button size="sm" variant="ghost" icon={<Play size={15} />} loading={busy} onClick={onResume}>
          Resume
        </Button>
      </div>
    </div>
  );
}

export function DownloadsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [pendingDelete, setPendingDelete] = useState<QueueItem | null>(null);
  const [deleteFiles, setDeleteFiles] = useState(false);
  const [actingOn, setActingOn] = useState<string | null>(null);
  const [queueFilter, setQueueFilter] = useState<'all' | QueueStatus>('all');

  const downloads = useQuery({
    queryKey: ['downloads'],
    queryFn: api.downloads,
    refetchInterval: 4_000
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['downloads'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const action = useMutation({
    mutationFn: (input: {
      serviceId: string;
      action: 'pause' | 'resume' | 'delete';
      hashes?: string[];
      all?: boolean;
      deleteFiles?: boolean;
    }) => api.downloadAction(input.serviceId, input),
    onSuccess: (outcome) => {
      toast.show(outcome.message, 'success');
      invalidate();
    },
    onError: (reason) => toast.show(errorText(reason), 'error'),
    onSettled: () => setActingOn(null)
  });

  const clientAction = (client: DownloadSummary, verb: 'pause' | 'resume') => {
    setActingOn(client.serviceId);
    action.mutate({ serviceId: client.serviceId, action: verb, all: true });
  };

  const itemAction = (item: QueueItem, verb: 'pause' | 'resume') => {
    setActingOn(item.key);
    action.mutate({ serviceId: item.serviceId, action: verb, hashes: [item.upstreamId] });
  };

  const confirmDelete = () => {
    if (!pendingDelete) return;
    setActingOn(pendingDelete.key);
    action.mutate(
      {
        serviceId: pendingDelete.serviceId,
        action: 'delete',
        hashes: [pendingDelete.upstreamId],
        deleteFiles
      },
      { onSuccess: () => setPendingDelete(null) }
    );
  };

  if (downloads.isPending) {
    return (
      <div className="page">
        <PageHeader eyebrow="Live" title="Downloads" />
        <div className="client-grid">
          <Skeleton className="card-skeleton" />
          <Skeleton className="card-skeleton" />
        </div>
        <Skeleton className="line-skeleton" />
        <Skeleton className="card-skeleton" />
      </div>
    );
  }

  if (downloads.isError && !downloads.data) {
    return (
      <div className="page">
        <PageHeader eyebrow="Live" title="Downloads" />
        <ErrorBanner message={errorText(downloads.error)} onRetry={() => void downloads.refetch()} />
      </div>
    );
  }

  const data = downloads.data;
  if (!data) return null;
  const activeTotal = data.clients.reduce((sum, client) => sum + client.active, 0);
  const queueCount = (status: QueueStatus) =>
    data.items.filter((item) => item.status === status).length;
  const filteredQueue =
    queueFilter === 'all'
      ? data.items
      : data.items.filter((item) => item.status === queueFilter);

  return (
    <div className="page">
      <PageHeader
        eyebrow="Live"
        title="Downloads"
        subtitle={`${data.items.length} items · ${activeTotal} active · refreshed ${new Date(data.generatedAt).toLocaleTimeString()}`}
        action={
          <IconButton label="Refresh downloads" onClick={() => void downloads.refetch()}>
            <RefreshCw size={18} className={downloads.isFetching ? 'spin' : ''} />
          </IconButton>
        }
      />

      {(data.errors.length > 0 || downloads.isError) && (
        <div className="stack">
          {downloads.isError ? <ErrorBanner message="Some download data may be stale." /> : null}
          {data.errors.map((error) => (
            <ErrorBanner key={error.serviceId} message={`${error.serviceName}: ${error.message}`} />
          ))}
        </div>
      )}

      {data.clients.length === 0 ? (
        <EmptyState
          icon={<Activity size={30} />}
          title="No download clients"
          message="Connect qBittorrent or SABnzbd to see speeds, queues and controls here."
        />
      ) : (
        <>
          <div className="client-grid">
            {data.clients.map((client) => (
              <ClientCard
                key={client.serviceId}
                client={client}
                busy={actingOn === client.serviceId}
                onPause={() => clientAction(client, 'pause')}
                onResume={() => clientAction(client, 'resume')}
              />
            ))}
          </div>

          <SectionHeader
            title="Queue"
            action={
              data.items.length > 0 ? (
                <label className="queue-filter-field">
                  <span className="sr-only">Filter queue by status</span>
                  <select
                    value={queueFilter}
                    onChange={(event) => setQueueFilter(event.target.value as 'all' | QueueStatus)}
                    aria-label="Filter queue by status"
                  >
                    <option value="all">All {data.items.length}</option>
                    {QUEUE_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {STATUS_LABEL[status]} {queueCount(status)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : undefined
            }
          />
          {data.items.length === 0 ? (
            <div className="quiet-card">
              <Activity size={20} aria-hidden="true" />
              <p>Queues are empty. Everything is caught up.</p>
            </div>
          ) : filteredQueue.length === 0 ? (
            <div className="quiet-card">
              <Activity size={20} aria-hidden="true" />
              <p>Nothing in {STATUS_LABEL[queueFilter as QueueStatus].toLowerCase()}.</p>
            </div>
          ) : (
            <div className="queue-list list-card">
              {filteredQueue.map((item) => {
                const isQbit = item.serviceType === 'qbittorrent';
                return (
                  <div key={item.key} className="queue-row">
                    <div className="queue-head">
                      <div className="queue-copy">
                        <p className="row-title">{item.name}</p>
                        <p className="row-sub">
                          {item.serviceName}
                          {item.category ? ` · ${item.category}` : ''}
                          {item.detail && item.detail.toLowerCase() !== STATUS_LABEL[item.status].toLowerCase()
                            ? ` · ${item.detail}`
                            : ''}
                        </p>
                      </div>
                      <span className={`badge queue-${item.status}`}>{STATUS_LABEL[item.status]}</span>
                    </div>
                    <ProgressBar
                      value={item.progress}
                      tone={item.status === 'error' ? 'danger' : item.status === 'paused' ? 'warn' : 'accent'}
                    />
                    <div className="queue-foot">
                      <span>
                        {formatBytes(item.sizeBytes)} · {(item.progress * 100).toFixed(0)}%
                      </span>
                      <span>
                        {item.speedBps ? formatBps(item.speedBps) : '—'} · ETA {formatEta(item.etaSeconds)}
                      </span>
                      <div className="queue-actions">
                        {isQbit ? (
                          <IconButton
                            label={item.status === 'paused' ? `Resume ${item.name}` : `Pause ${item.name}`}
                            disabled={actingOn === item.key}
                            onClick={() =>
                              itemAction(item, item.status === 'paused' ? 'resume' : 'pause')
                            }
                          >
                            {item.status === 'paused' ? <Play size={17} /> : <Pause size={17} />}
                          </IconButton>
                        ) : null}
                        <IconButton
                          label={`Remove ${item.name}`}
                          disabled={actingOn === item.key}
                          onClick={() => {
                            setDeleteFiles(false);
                            setPendingDelete(item);
                          }}
                        >
                          <Trash2 size={17} />
                        </IconButton>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        title="Remove download?"
        message={
          pendingDelete
            ? `“${pendingDelete.name}” will be removed from ${pendingDelete.serviceName}.`
            : ''
        }
        confirmLabel="Remove"
        busy={action.isPending}
        fileOption={{
          label: 'Also delete downloaded files',
          checked: deleteFiles,
          onChange: setDeleteFiles
        }}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
