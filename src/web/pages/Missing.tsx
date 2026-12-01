import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, SearchX } from 'lucide-react';
import { api } from '../api';
import { errorText } from '../lib';
import { MediaCard } from '../components/MediaCard';
import {
  Button,
  EmptyState,
  ErrorBanner,
  PageHeader,
  Skeleton
} from '../components/ui';

export function MissingPage() {
  const missing = useInfiniteQuery({
    queryKey: ['library', 'missing'],
    queryFn: ({ pageParam }) => api.library({ missing: true, page: pageParam, pageSize: 30 }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.pageSize < last.total ? last.page + 1 : undefined)
  });

  const items = missing.data?.pages.flatMap((page) => page.items) ?? [];
  const total = missing.data?.pages[0]?.total ?? 0;
  const errors = Array.from(
    new Map(
      (missing.data?.pages.flatMap((page) => page.errors) ?? []).map((error) => [error.serviceId, error])
    ).values()
  );
  const failed = missing.isError || errors.length > 0;

  return (
    <div className="page">
      <Link to="/library" className="back-link"><ArrowLeft size={17} /> Library</Link>
      <PageHeader
        eyebrow="Needs attention"
        title="Missing titles"
        subtitle={
          total > 0
            ? `${total.toLocaleString()} tracked title${total === 1 ? '' : 's'} waiting for media`
            : 'Nothing tracked is missing right now'
        }
      />

      {errors.map((error) => (
        <ErrorBanner key={error.serviceId} message={`${error.serviceName}: ${error.message}`} />
      ))}
      {missing.isError ? (
        <ErrorBanner message={errorText(missing.error)} onRetry={() => void missing.refetch()} />
      ) : null}

      {missing.isPending ? (
        <div className="media-grid">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="media-skeleton" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={failed ? <SearchX size={30} /> : <CheckCircle2 size={30} />}
          title={failed ? 'Missing titles unavailable' : 'Nothing missing'}
          message={
            failed
              ? 'Check the service errors above, then try again.'
              : 'Monitored, aired or released titles are all on disk. New missing media will appear here.'
          }
          action={
            failed ? (
              <Button variant="secondary" onClick={() => void missing.refetch()}>
                Try again
              </Button>
            ) : (
              <Link to="/library" className="btn btn-secondary btn-md">
                Browse library
              </Link>
            )
          }
        />
      ) : (
        <>
          <div className="media-grid">
            {items.map((item) => (
              <MediaCard
                key={item.key}
                item={item}
                missingCount={item.trackedStats?.missing ?? 0}
              />
            ))}
          </div>
          {missing.hasNextPage ? (
            <Button
              variant="secondary"
              className="load-more"
              loading={missing.isFetchingNextPage}
              onClick={() => void missing.fetchNextPage()}
            >
              Load more · {Math.max(0, total - items.length)} remaining
            </Button>
          ) : null}
        </>
      )}
    </div>
  );
}
