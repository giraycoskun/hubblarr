import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowDownToLine, ArrowRight, CalendarDays, Plus, RefreshCw, Server } from 'lucide-react';
import type { DashboardService } from '../../shared/types';
import { SERVICE_META } from '../../shared/types';
import { formatBps } from '../../shared/format';
import { api } from '../api';
import { useAuth } from '../hooks';
import { dayLabel, dayNumber, greeting, monthShort } from '../lib';
import {
  EmptyState,
  ErrorBanner,
  IconButton,
  PageHeader,
  Poster,
  ProgressBar,
  SectionHeader,
  ServiceIcon,
  Skeleton,
  StatusDot
} from '../components/ui';

function serviceLink(service: DashboardService['service']): string {
  if (service.type === 'sonarr' || service.type === 'radarr') return `/library?service=${service.id}`;
  if (service.type === 'qbittorrent' || service.type === 'sabnzbd') return '/downloads';
  return `/integration/${service.id}`;
}

export function Dashboard() {
  const user = useAuth();
  const dashboard = useQuery({
    queryKey: ['dashboard'],
    queryFn: api.dashboard,
    refetchInterval: 20_000
  });

  const today = new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric'
  }).format(new Date());

  if (dashboard.isPending) {
    return (
      <div className="page">
        <PageHeader eyebrow={greeting()} title="Your stack" subtitle={today} />
        <Skeleton className="hero-skeleton" />
        <div className="service-grid">
          <Skeleton className="card-skeleton" />
          <Skeleton className="card-skeleton" />
          <Skeleton className="card-skeleton" />
          <Skeleton className="card-skeleton" />
        </div>
      </div>
    );
  }

  if (dashboard.isError && !dashboard.data) {
    return (
      <div className="page">
        <PageHeader eyebrow={greeting()} title="Your stack" subtitle={today} />
        <ErrorBanner message="The dashboard could not load." onRetry={() => void dashboard.refetch()} />
      </div>
    );
  }

  const data = dashboard.data;
  if (!data) return null;
  const services = data.services;
  const totalDownloadBps = data.downloads.reduce((sum, client) => sum + client.downloadBps, 0);
  const haveRatio = data.library.total > 0 ? data.library.have / data.library.total : 0;
  const serviceGroups = [
    { key: 'library', title: 'Library', services: services.filter((entry) => SERVICE_META[entry.service.type].group === 'library') },
    { key: 'downloads', title: 'Downloads', services: services.filter((entry) => SERVICE_META[entry.service.type].group === 'downloads') },
    { key: 'integrations', title: 'Integrations', services: services.filter((entry) => SERVICE_META[entry.service.type].group === 'integrations') }
  ]
    .filter((group) => group.services.length > 0)
    .map((group) => ({
      ...group,
      services: group.services
        .slice()
        .sort(
          (a, b) =>
            Number(b.health.status !== 'ok') - Number(a.health.status !== 'ok') ||
            a.service.name.localeCompare(b.service.name)
        )
    }));

  if (services.length === 0) {
    return (
      <div className="page">
        <PageHeader eyebrow={greeting()} title="Your stack" subtitle={today} />
        <EmptyState
          icon={<Server size={30} />}
          title="Connect your first service"
          message="Add Sonarr, Radarr, qBittorrent or SABnzbd with the URL and credentials you already use."
          action={
            <Link to="/settings/services/new" className="btn btn-primary btn-md">
              <Plus size={18} />
              <span>Add a service</span>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow={`${greeting()}${user ? `, ${user.displayName.split(' ')[0]}` : ''}`}
        title="Your stack"
        subtitle={today}
        action={
          <IconButton label="Refresh dashboard" onClick={() => void dashboard.refetch()}>
            <RefreshCw size={18} className={dashboard.isFetching ? 'spin' : ''} />
          </IconButton>
        }
      />

      {dashboard.isError ? (
        <ErrorBanner message="Some data may be stale." onRetry={() => void dashboard.refetch()} />
      ) : null}

      <section className="hero-card" aria-label="Library and download overview">
        <div className="hero-glow" aria-hidden="true" />
        <div className="hero-top">
          <div>
            <p className="eyebrow">Library health</p>
            <p className="hero-number">
              {data.library.have.toLocaleString()}
              <span> / {data.library.total.toLocaleString()}</span>
            </p>
            <p className="hero-caption">
              {data.library.missing > 0 ? (
                <Link to="/missing" className="hero-caption-link">
                  {data.library.missing.toLocaleString()} still missing · View
                </Link>
              ) : (
                'Everything wanted is on disk'
              )}
            </p>
          </div>
          <div className="hero-ring" style={{ ['--ratio' as string]: `${Math.round(haveRatio * 360)}deg` }}>
            <span>{Math.round(haveRatio * 100)}%</span>
          </div>
        </div>
        <ProgressBar value={haveRatio} />
        <div className="hero-split">
          <div>
            <span>Movies</span>
            <strong>{data.library.movies.have.toLocaleString()} / {data.library.movies.total.toLocaleString()}</strong>
            <small>{data.library.movies.missing.toLocaleString()} missing movie{data.library.movies.missing === 1 ? '' : 's'}</small>
          </div>
          <div>
            <span>TV episodes</span>
            <strong>{data.library.episodes.have.toLocaleString()} / {data.library.episodes.total.toLocaleString()}</strong>
            <small>{data.library.episodes.missing.toLocaleString()} missing episode{data.library.episodes.missing === 1 ? '' : 's'}</small>
          </div>
        </div>
        <div className="hero-metrics">
          <div>
            <span>Download</span>
            <strong>{formatBps(totalDownloadBps)}</strong>
          </div>
          <div>
            <span>Services</span>
            <strong>{services.length}</strong>
          </div>
          <div>
            <span>Upcoming</span>
            <strong>{data.upcoming.length}</strong>
          </div>
        </div>
      </section>

      <SectionHeader
        title="Services"
        action={
          <Link to="/settings" className="text-link">
            Manage
          </Link>
        }
      />
      <div className="dashboard-service-groups">
        {serviceGroups.map((group) => (
          <section className="dashboard-service-group" key={group.key} aria-label={`${group.title} services`}>
            <h3>{group.title}</h3>
            <div className="service-grid">
              {group.services.map(({ service, health, stats, error }) => (
                <Link key={service.id} to={serviceLink(service)} className="service-card">
                  <div className="service-card-top">
                    <ServiceIcon type={service.type} />
                    <StatusDot status={health.status} label={health.status === 'ok' ? undefined : 'Error'} />
                  </div>
                  <div className="service-card-title">
                    <h3>{service.name}</h3>
                    <p>
                      {health.appName ?? service.type}
                      {health.version ? ` ${health.version}` : ''}
                    </p>
                  </div>
                  {error ? (
                    <p className="service-card-error">{error}</p>
                  ) : (
                    <dl className="stat-grid">
                      {stats.slice(0, 2).map((stat) => (
                        <div key={stat.label}>
                          <dt>{stat.label}</dt>
                          <dd>{stat.value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>

      <SectionHeader
        title="Coming up"
        action={
          <Link to="/calendar" className="text-link">
            Calendar
          </Link>
        }
      />
      {data.upcoming.length === 0 ? (
        <div className="quiet-card">
          <CalendarDays size={20} aria-hidden="true" />
          <p>Nothing scheduled in the next ten days.</p>
        </div>
      ) : (
        <div className="list-card">
          {data.upcoming.map((entry) => (
            <Link
              key={entry.key}
              to={`/library/${entry.serviceId}/${entry.upstreamId}`}
              className="upcoming-row"
            >
              <div className="date-chip">
                <span>{monthShort(entry.date)}</span>
                <strong>{dayNumber(entry.date)}</strong>
              </div>
              <Poster src={entry.poster} title={entry.title} className="poster-thumb" />
              <div className="row-copy">
                <p className="row-title">{entry.title}</p>
                <p className="row-sub">
                  {entry.subtitle ??
                    (entry.seasonNumber !== undefined
                      ? `Season ${entry.seasonNumber}`
                      : `Movie · ${entry.serviceName}`)}
                  {entry.hasFile ? ' · On disk' : ''}
                </p>
              </div>
              <span className="row-meta">{dayLabel(entry.date)}</span>
            </Link>
          ))}
        </div>
      )}

      <SectionHeader
        title="Downloads"
        action={
          <Link to="/downloads" className="text-link">
            Downloads
          </Link>
        }
      />
      {data.downloads.length === 0 ? (
        <div className="quiet-card">
          <ArrowDownToLine size={20} aria-hidden="true" />
          <p>No download clients connected yet.</p>
          <Link to="/settings/services/new" className="text-link">
            Add one
          </Link>
        </div>
      ) : (
        <div className="download-strip">
          {data.downloads.map((client) => (
            <Link to="/downloads" key={client.serviceId} className="download-mini">
              <div className="download-mini-top">
                <ServiceIcon type={client.serviceType} size={16} />
                <span>{client.serviceName}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </div>
              <strong>{formatBps(client.downloadBps)}</strong>
              <span>
                {client.active} active
                {client.paused ? ` · ${client.paused} paused` : ''}
              </span>
            </Link>
          ))}
        </div>
      )}

      <p className="generated-at">Updated {new Date(data.generatedAt).toLocaleTimeString()}</p>
    </div>
  );
}
