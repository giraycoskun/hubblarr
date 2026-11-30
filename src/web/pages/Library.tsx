import { useEffect, useMemo, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Search, X } from 'lucide-react';
import type { LibraryItem, ServiceSummary } from '../../shared/types';
import { formatBytes } from '../../shared/format';
import { api } from '../api';
import { useDebounced } from '../hooks';
import { errorText } from '../lib';
import { AddMediaSheet } from '../components/AddMediaSheet';
import {
  Button,
  EmptyState,
  ErrorBanner,
  PageHeader,
  Poster,
  Segmented,
  Skeleton
} from '../components/ui';

type Filter = 'all' | 'series' | 'movie';

function MediaCard({ item }: { item: LibraryItem }) {
  const missing = item.stats.missing ?? 0;
  return (
    <Link to={`/library/${item.serviceId}/${item.upstreamId}`} className="media-card">
      <div className="media-poster-wrap">
        <Poster src={item.poster} title={item.title} />
        <span className="media-service">{item.serviceName}</span>
        {missing > 0 ? (
          <span className="media-badge badge badge-warn">{missing} missing</span>
        ) : item.hasFile ? (
          <span className="media-badge badge badge-ok">On disk</span>
        ) : null}
      </div>
      <h3>{item.title}</h3>
      <p className="media-meta">
        {item.year ?? '—'}
        {item.kind === 'series'
          ? ` · ${item.stats.have ?? 0}/${item.stats.total ?? 0} eps`
          : item.quality
            ? ` · ${item.quality}`
            : ''}
      </p>
    </Link>
  );
}

export function LibraryPage() {
  const [params] = useSearchParams();
  const serviceParam = params.get('service') ?? undefined;
  const [serviceId, setServiceId] = useState<string | undefined>(serviceParam);
  const [type, setType] = useState<Filter>('all');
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

  const library = useInfiniteQuery({
    queryKey: ['library', debounced, type, serviceId],
    queryFn: ({ pageParam }) =>
      api.library({
        q: debounced.trim() || undefined,
        type,
        serviceId,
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

  return (
    <div className="page">
      <PageHeader
        eyebrow="Your collection"
        title="Library"
        subtitle={total > 0 ? `${total.toLocaleString()} titles across your services` : 'Browse everything you manage'}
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
          icon={<Search size={30} />}
          title={q ? 'No matches' : 'Your library is empty'}
          message={
            q
              ? 'Try a different title or clear the filters.'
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
