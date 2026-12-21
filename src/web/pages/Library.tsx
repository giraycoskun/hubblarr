import { useEffect, useMemo, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowUpDown, CheckCircle2, Eye, HardDrive, Plus, Search, X } from 'lucide-react';
import { LIBRARY_SORTS, type LibrarySort, type ServiceSummary } from '../../shared/types';
import { formatBytes } from '../../shared/format';
import { api } from '../api';
import { useDebounced } from '../hooks';
import { errorText } from '../lib';
import { AddMediaSheet } from '../components/AddMediaSheet';
import { MediaCard } from '../components/MediaCard';
import {
  Button,
  EmptyState,
  ErrorBanner,
  PageHeader,
  Segmented,
  Skeleton
} from '../components/ui';

type Filter = 'all' | 'series' | 'movie';
type StatusFilter = 'all' | 'missing' | 'onDisk' | 'watched';

const LIBRARY_SORT_LABELS: Record<LibrarySort, string> = {
  'title-asc': 'Name (A–Z)',
  'title-desc': 'Name (Z–A)',
  'release-desc': 'Release date (newest)',
  'release-asc': 'Release date (oldest)',
  'added-desc': 'Recently added',
  'added-asc': 'Oldest added',
  'runtime-desc': 'Longest runtime',
  'runtime-asc': 'Shortest runtime'
};

export function LibraryPage() {
  const [params] = useSearchParams();
  const serviceParam = params.get('service') ?? undefined;
  const [serviceId, setServiceId] = useState<string | undefined>(serviceParam);
  const [type, setType] = useState<Filter>('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [sort, setSort] = useState<LibrarySort>('title-asc');
  const [q, setQ] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const debounced = useDebounced(q, 300);

  useEffect(() => {
    setServiceId(serviceParam);
  }, [serviceParam]);

  const services = useQuery({ queryKey: ['services'], queryFn: api.services });
  const arrServices = useMemo(
    () =>
      (services.data ?? []).filter(
        (service): service is ServiceSummary & { type: 'sonarr' | 'radarr' } =>
          service.type === 'sonarr' || service.type === 'radarr'
      ),
    [services.data]
  );
  const hasJellyfin = (services.data ?? []).some((service) => service.type === 'jellyfin');

  const library = useInfiniteQuery({
    queryKey: ['library', debounced, type, status, serviceId, sort],
    queryFn: ({ pageParam }) =>
      api.library({
        q: debounced.trim() || undefined,
        type,
        sort,
        serviceId,
        missing: status === 'missing',
        onDisk: status === 'onDisk',
        watched: status === 'watched',
        page: pageParam,
        pageSize: 30
      }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.pageSize < last.total ? last.page + 1 : undefined)
  });

  const items = library.data?.pages.flatMap((page) => page.items) ?? [];
  const total = library.data?.pages[0]?.total ?? 0;
  const errors = Array.from(
    new Map(
      (library.data?.pages.flatMap((page) => page.errors) ?? []).map((error) => [error.serviceId, error])
    ).values()
  );
  const subtitle =
    total > 0 && status === 'missing'
      ? `${total.toLocaleString()} missing title${total === 1 ? '' : 's'} across your services`
      : total > 0 && status === 'onDisk'
        ? `${total.toLocaleString()} title${total === 1 ? '' : 's'} on disk across your services`
        : total > 0 && status === 'watched'
          ? `${total.toLocaleString()} watched title${total === 1 ? '' : 's'} across your services`
          : total > 0
            ? `${total.toLocaleString()} titles across your services`
            : 'Browse everything you manage';

  return (
    <div className="page">
      <PageHeader
        eyebrow="Your collection"
        title="Library"
        subtitle={subtitle}
        action={
          arrServices.length > 0 ? (
            <Button variant="primary" size="sm" icon={<Plus size={17} />} onClick={() => setAddOpen(true)}>
              Add
            </Button>
          ) : undefined
        }
      />

      <div className="library-controls">
        <label className="search-field">
          <Search size={18} aria-hidden="true" />
          <input
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Search titles"
            autoCapitalize="none"
            spellCheck={false}
            aria-label="Search library"
          />
          {q ? (
            <button type="button" className="clear-search" onClick={() => setQ('')} aria-label="Clear search">
              <X size={16} />
            </button>
          ) : null}
        </label>

        <div className="library-toolbar">
          <Segmented
            label="Media type"
            value={type}
            onChange={setType}
            options={[
              { value: 'all', label: 'All' },
              { value: 'series', label: 'TV' },
              { value: 'movie', label: 'Movies' }
            ]}
          />

          <label className="library-sort-field">
            <ArrowUpDown size={16} aria-hidden="true" />
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as LibrarySort)}
              aria-label="Sort library"
            >
              {LIBRARY_SORTS.map((value) => (
                <option key={value} value={value}>
                  {LIBRARY_SORT_LABELS[value]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="chip-row" role="group" aria-label="Filter by status">
          <button
            type="button"
            className={`chip ${status === 'missing' ? 'chip-active' : ''}`}
            aria-pressed={status === 'missing'}
            onClick={() => setStatus(status === 'missing' ? 'all' : 'missing')}
          >
            Missing
          </button>
          <button
            type="button"
            className={`chip ${status === 'onDisk' ? 'chip-active' : ''}`}
            aria-pressed={status === 'onDisk'}
            onClick={() => setStatus(status === 'onDisk' ? 'all' : 'onDisk')}
          >
            On disk
          </button>
          <button
            type="button"
            className={`chip ${status === 'watched' ? 'chip-active' : ''}`}
            aria-pressed={status === 'watched'}
            onClick={() => setStatus(status === 'watched' ? 'all' : 'watched')}
          >
            Watched
          </button>
        </div>

        {arrServices.length > 1 ? (
          <div className="chip-row" aria-label="Filter by service">
            <button
              type="button"
              className={`chip ${!serviceId ? 'chip-active' : ''}`}
              onClick={() => setServiceId(undefined)}
            >
              All services
            </button>
            {arrServices.map((service) => (
              <button
                key={service.id}
                type="button"
                className={`chip ${serviceId === service.id ? 'chip-active' : ''}`}
                onClick={() => setServiceId(service.id)}
              >
                {service.name}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {errors.map((error) => (
        <ErrorBanner key={error.serviceId} message={`${error.serviceName}: ${error.message}`} />
      ))}
      {library.isError ? (
        <ErrorBanner message={errorText(library.error)} onRetry={() => void library.refetch()} />
      ) : null}

      {library.isPending ? (
        <div className="media-grid">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="media-skeleton" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={
            status === 'missing' ? (
              <CheckCircle2 size={30} />
            ) : status === 'onDisk' ? (
              <HardDrive size={30} />
            ) : status === 'watched' ? (
              <Eye size={30} />
            ) : (
              <Search size={30} />
            )
          }
          title={
            q
              ? 'No matches'
              : status === 'missing'
                ? 'Nothing missing'
                : status === 'onDisk'
                  ? 'Nothing on disk'
                  : status === 'watched'
                    ? 'No watched titles'
                    : 'Your library is empty'
          }
          message={
            q
              ? 'Try a different title or clear the filters.'
              : status === 'missing'
                ? 'Titles Sonarr or Radarr tracks all have files on disk.'
                : status === 'onDisk'
                  ? 'Titles with files on disk will appear here.'
                  : status === 'watched'
                    ? hasJellyfin
                      ? 'Titles marked played in Jellyfin will appear here.'
                      : 'Connect Jellyfin under Settings → Services to filter by watched titles.'
                    : 'Add a Sonarr or Radarr service, then add media from here.'
          }
          action={
            arrServices.length > 0 ? (
              <Button variant="primary" icon={<Plus size={17} />} onClick={() => setAddOpen(true)}>
                Add media
              </Button>
            ) : (
              <Link to="/settings/services/new" className="btn btn-primary btn-md">
                <Plus size={18} />
                <span>Connect a service</span>
              </Link>
            )
          }
        />
      ) : (
        <>
          <div className="media-grid">
            {items.map((item) => (
              <MediaCard key={item.key} item={item} />
            ))}
          </div>
          {library.hasNextPage ? (
            <Button
              variant="secondary"
              className="load-more"
              loading={library.isFetchingNextPage}
              onClick={() => void library.fetchNextPage()}
            >
              Load more · {Math.max(0, total - items.length)} remaining
            </Button>
          ) : (
            <p className="load-end">
              {total.toLocaleString()} titles · {formatBytes(items.reduce((sum, item) => sum + (item.stats.sizeBytes ?? 0), 0))} on disk
            </p>
          )}
        </>
      )}

      <AddMediaSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        services={arrServices}
        defaultServiceId={serviceId}
      />
    </div>
  );
}
