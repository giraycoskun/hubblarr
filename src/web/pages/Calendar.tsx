import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CalendarDays, RefreshCw } from 'lucide-react';
import type { CalendarEntry } from '../../shared/types';
import { dayKey, formatDate, isUnreleased } from '../../shared/format';
import { api } from '../api';
import { dayLabel, calendarDateLabel, errorText, seasonEpisode } from '../lib';
import {
  EmptyState,
  ErrorBanner,
  IconButton,
  PageHeader,
  Poster,
  Segmented,
  Skeleton
} from '../components/ui';

type Filter = 'all' | 'series' | 'movie';

export function CalendarPage() {
  const [filter, setFilter] = useState<Filter>('all');
  const calendar = useQuery({ queryKey: ['calendar'], queryFn: () => api.calendar() });

  const groups = useMemo(() => {
    const entries = (calendar.data?.entries ?? []).filter(
      (entry) => filter === 'all' || entry.kind === filter
    );
    const map = new Map<string, CalendarEntry[]>();
    for (const entry of entries) {
      const key = dayKey(entry.date);
      const list = map.get(key) ?? [];
      list.push(entry);
      map.set(key, list);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [calendar.data, filter]);

  return (
    <div className="page">
      <PageHeader
        eyebrow="Recent & upcoming"
        title="Calendar"
        subtitle="Recent and upcoming air dates and releases"
        action={
          <IconButton label="Refresh calendar" onClick={() => void calendar.refetch()}>
            <RefreshCw size={18} className={calendar.isFetching ? 'spin' : ''} />
          </IconButton>
        }
      />

      <Segmented
        label="Media type"
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: 'All' },
          { value: 'series', label: 'TV' },
          { value: 'movie', label: 'Movies' }
        ]}
      />

      {calendar.isError ? (
        <ErrorBanner message={errorText(calendar.error)} onRetry={() => void calendar.refetch()} />
      ) : null}
      {(calendar.data?.errors ?? []).map((error) => (
        <ErrorBanner key={error.serviceId} message={`${error.serviceName}: ${error.message}`} />
      ))}

      {calendar.isPending ? (
        <div className="stack">
          <Skeleton className="line-skeleton" />
          <Skeleton className="card-skeleton" />
          <Skeleton className="card-skeleton" />
        </div>
      ) : groups.length === 0 ? (
        <EmptyState
          icon={<CalendarDays size={30} />}
          title="Nothing scheduled"
          message="Once Sonarr or Radarr has monitored releases, upcoming titles appear here."
        />
      ) : (
        <div className="calendar-groups">
          {groups.map(([key, entries]) => (
            <section key={key} className="calendar-group" aria-label={dayLabel(key)}>
              <header className="calendar-group-head">
                <div>
                  <h2>{dayLabel(key)}</h2>
                  <p>{formatDate(key, { month: 'long', day: 'numeric' })}</p>
                </div>
                <span className="count-pill">{entries.length}</span>
              </header>
              <div className="list-card">
                {entries.map((entry) => {
                  const subtitle = seasonEpisode(entry.seasonNumber, entry.episodeNumber) ?? entry.subtitle;
                  const unreleased = isUnreleased(entry.releaseDate ?? entry.date, entry.hasFile);
                  return (
                    <Link
                      key={entry.key}
                      to={`/library/${entry.serviceId}/${entry.upstreamId}`}
                      className="calendar-row"
                    >
                      <Poster src={entry.poster} title={entry.title} className="poster-thumb" />
                      <div className="row-copy">
                        <p className="row-title">{entry.title}</p>
                        <p className="row-sub">
                          {subtitle ? `${subtitle} · ` : ''}
                          {entry.serviceName}
                        </p>
                      </div>
                      <span
                        className={`badge ${
                          entry.hasFile ? 'badge-muted' : unreleased ? 'badge-accent' : 'badge-warn'
                        }`}
                      >
                        {entry.hasFile ? 'On disk' : unreleased ? 'Unreleased' : 'Missing'}
                      </span>
                      <span className="calendar-date">{calendarDateLabel(entry.date, entry.dateKind)}</span>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
