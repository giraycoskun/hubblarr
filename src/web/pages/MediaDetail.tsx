import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, Eye, EyeOff, ListVideo, Loader2, Search, Trash2 } from 'lucide-react';
import type { Release } from '../../shared/types';
import { formatBytes, formatDate, isUnreleased } from '../../shared/format';
import { letterboxdUrl } from '../../shared/letterboxd';
import { api } from '../api';
import { errorText } from '../lib';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Sheet } from '../components/Sheet';
import { useToast } from '../components/Toast';
import {
  Button,
  ErrorBanner,
  KeyValue,
  Poster,
  Skeleton,
  Switch
} from '../components/ui';

function ReleaseRow({
  release,
  onGrab,
  busy
}: {
  release: Release;
  onGrab: () => void;
  busy: boolean;
}) {
  return (
    <div className={`release-row ${release.rejected ? 'release-rejected' : ''}`}>
      <div className="release-main">
        <p className="release-title">{release.title}</p>
        <p className="release-sub">
          {[release.quality, release.indexer, release.size !== undefined ? formatBytes(release.size) : undefined]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <div className="release-meta">
          {release.seeders !== undefined ? <span>{release.seeders} seeders</span> : null}
          {release.age !== undefined ? <span>{release.age}d old</span> : null}
          {release.rejected ? <span className="badge badge-warn">Rejected</span> : null}
        </div>
        {release.rejections.length > 0 ? (
          <p className="release-rejections">{release.rejections.slice(0, 3).join(' · ')}</p>
        ) : null}
      </div>
      <Button size="sm" variant={release.rejected ? 'secondary' : 'primary'} loading={busy} onClick={onGrab}>
        Grab
      </Button>
    </div>
  );
}

export function MediaDetail() {
  const { serviceId = '', itemId = '' } = useParams();
  const numericId = Number(itemId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteFiles, setDeleteFiles] = useState(false);
  const [seasonBusy, setSeasonBusy] = useState<number | null>(null);

  const item = useQuery({
    queryKey: ['item', serviceId, numericId],
    queryFn: () => api.item(serviceId, numericId),
    enabled: Boolean(serviceId) && Number.isInteger(numericId) && numericId > 0
  });

  const releases = useQuery({
    queryKey: ['releases', serviceId, numericId],
    queryFn: () =>
      api.releases(serviceId, item.data?.kind === 'series' ? { seriesId: numericId } : { movieId: numericId }),
    enabled:
      releaseOpen &&
      Boolean(item.data) &&
      (item.data?.kind === 'series' || item.data?.kind === 'movie')
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['item', serviceId, numericId] });
    void queryClient.invalidateQueries({ queryKey: ['library'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const monitor = useMutation({
    mutationFn: (monitored: boolean) => api.monitor(serviceId, numericId, monitored),
    onSuccess: (outcome) => {
      toast.show(outcome.message, 'success');
      invalidate();
    },
    onError: (reason) => toast.show(errorText(reason), 'error')
  });

  const seasonMonitor = useMutation({
    mutationFn: (input: { seasonNumber: number; monitored: boolean }) =>
      api.monitor(serviceId, numericId, input.monitored, input.seasonNumber),
    onSuccess: (outcome) => {
      toast.show(outcome.message, 'success');
      invalidate();
    },
    onError: (reason) => toast.show(errorText(reason), 'error'),
    onSettled: () => setSeasonBusy(null)
  });

  const search = useMutation({
    mutationFn: () => api.searchItem(serviceId, numericId),
    onSuccess: (outcome) => toast.show(outcome.message, 'success'),
    onError: (reason) => toast.show(errorText(reason), 'error')
  });

  const grab = useMutation({
    mutationFn: (release: Release) => api.grab(serviceId, { guid: release.guid, indexerId: release.indexerId }),
    onSuccess: (outcome) => {
      toast.show(outcome.message, 'success');
      setReleaseOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['downloads'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (reason) => toast.show(errorText(reason), 'error')
  });

  const remove = useMutation({
    mutationFn: () => api.removeItem(serviceId, numericId, deleteFiles),
    onSuccess: () => {
      toast.show('Removed from the library', 'success');
      void queryClient.invalidateQueries({ queryKey: ['library'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      navigate('/library');
    },
    onError: (reason) => toast.show(errorText(reason), 'error')
  });

  if (item.isPending) {
    return (
      <div className="page">
        <Skeleton className="detail-skeleton" />
        <Skeleton className="line-skeleton" />
        <Skeleton className="line-skeleton short" />
      </div>
    );
  }

  if (item.isError || !item.data) {
    return (
      <div className="page">
        <Link to="/library" className="back-link">
          <ArrowLeft size={17} /> Library
        </Link>
        <ErrorBanner
          message={item.error ? errorText(item.error) : 'This title could not be loaded.'}
          onRetry={() => void item.refetch()}
        />
      </div>
    );
  }

  const data = item.data;
  const isSeries = data.kind === 'series';
  const isArr = isSeries || data.kind === 'movie';
  const kindLabel = data.kind === 'audiobook' ? 'Audiobook' : 'Book';
  const unreleased =
    isArr && data.releaseDate ? isUnreleased(data.releaseDate, Boolean(data.hasFile)) : false;
  const metadata = [
    data.author,
    data.year,
    data.network ?? data.studio,
    data.runtime ? `${data.runtime} min` : undefined,
    data.quality
  ]
    .filter(Boolean)
    .join(' · ');
  const letterboxd = letterboxdUrl(data);

  return (
    <div className="detail-page">
      <div
        className="detail-backdrop"
        style={data.poster ? { backgroundImage: `url(${data.poster})` } : undefined}
        aria-hidden="true"
      />
      <div className="detail-scrim" aria-hidden="true" />
      <div className="detail-content">
        <Link to="/library" className="back-link">
          <ArrowLeft size={17} /> Library
        </Link>

        <div className="detail-hero">
          <Poster src={data.poster} title={data.title} className="poster-detail" />
          <div className="detail-heading">
            <div className="badge-row">
              <span className="badge badge-service">{data.serviceName}</span>
              {isArr ? (
                <span className={`badge ${data.monitored ? 'badge-accent' : 'badge-muted'}`}>
                  {data.monitored ? 'Monitored' : 'Unmonitored'}
                </span>
              ) : (
                <span className="badge badge-accent">{kindLabel}</span>
              )}
              {unreleased ? (
                <span className="badge badge-muted">Unreleased</span>
              ) : data.stats.missing ? (
                <span className="badge badge-warn">{data.stats.missing} missing</span>
              ) : null}
            </div>
            <h1>{data.title}</h1>
            <p className="detail-meta">{metadata || 'No metadata'}</p>
            {data.genres?.length ? <p className="detail-genres">{data.genres.slice(0, 4).join(' · ')}</p> : null}
          </div>
        </div>

        {isArr ? (
          <div className="detail-actions">
            <Button
              variant={data.monitored ? 'secondary' : 'primary'}
              icon={data.monitored ? <EyeOff size={17} /> : <Eye size={17} />}
              loading={monitor.isPending}
              onClick={() => monitor.mutate(!data.monitored)}
            >
              {data.monitored ? 'Unmonitor' : 'Monitor'}
            </Button>
            <Button
              variant="secondary"
              icon={<Search size={17} />}
              loading={search.isPending}
              onClick={() => search.mutate()}
            >
              Search
            </Button>
            <Button variant="secondary" icon={<ListVideo size={17} />} onClick={() => setReleaseOpen(true)}>
              Releases
            </Button>
            <Button
              variant="ghost"
              className="danger-text"
              icon={<Trash2 size={17} />}
              onClick={() => setDeleteOpen(true)}
            >
              Remove
            </Button>
            {letterboxd ? (
              <a
                className="btn btn-secondary btn-md"
                href={letterboxd}
                target="_blank"
                rel="noreferrer"
                aria-label={`View ${data.title} on Letterboxd`}
              >
                <ExternalLink size={17} aria-hidden="true" />
                <span>View on Letterboxd</span>
              </a>
            ) : null}
          </div>
        ) : null}

        <div className={`detail-stats ${data.kind === 'book' ? 'detail-stats-three' : ''}`}>
          {isSeries ? (
            <KeyValue label="Episodes" value={`${data.stats.have ?? 0} / ${data.stats.total ?? 0}`} />
          ) : isArr ? (
            <KeyValue
              label="File"
              value={data.hasFile ? data.quality ?? 'On disk' : unreleased ? 'Unreleased' : 'Missing'}
            />
          ) : (
            <KeyValue label="Format" value={data.quality ?? kindLabel} />
          )}
          {isArr ? (
            <KeyValue label="Missing" value={unreleased ? 0 : data.stats.missing ?? 0} />
          ) : data.kind === 'audiobook' ? (
            <KeyValue label="Duration" value={data.runtime ? `${data.runtime} min` : '—'} />
          ) : null}
          <KeyValue
            label={isArr ? 'On disk' : 'File size'}
            value={formatBytes(data.stats.sizeBytes)}
          />
          <KeyValue label="Added" value={formatDate(data.addedAt)} />
        </div>

        {data.overview ? (
          <section className="detail-section">
            <h2>Overview</h2>
            <p>{data.overview}</p>
          </section>
        ) : null}

        {isSeries && data.seasons?.length ? (
          <section className="detail-section">
            <h2>Seasons</h2>
            <div className="season-list">
              {data.seasons.map((season) => (
                <div key={season.seasonNumber} className="season-row">
                  <div>
                    <p className="season-title">
                      {season.seasonNumber === 0 ? 'Specials' : `Season ${season.seasonNumber}`}
                    </p>
                    <p className="season-sub">
                      {season.episodeFileCount} / {season.episodeCount} episodes
                    </p>
                  </div>
                  {seasonBusy === season.seasonNumber ? (
                    <Loader2 size={20} className="spin" aria-label="Saving" />
                  ) : (
                    <Switch
                      checked={season.monitored}
                      label={`Monitor season ${season.seasonNumber}`}
                      onChange={(checked) => {
                        setSeasonBusy(season.seasonNumber);
                        seasonMonitor.mutate({ seasonNumber: season.seasonNumber, monitored: checked });
                      }}
                    />
                  )}
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <p className="detail-footnote">
          {isArr
            ? `Changes apply directly to ${data.serviceName}. Search commands run in the background.`
            : `This library is read-only in Hubblarr and synced from ${data.serviceName}.`}
        </p>
      </div>

      <Sheet
        open={releaseOpen}
        onClose={() => setReleaseOpen(false)}
        title="Releases"
        footer={
          <Button variant="ghost" onClick={() => void releases.refetch()} loading={releases.isFetching}>
            Refresh
          </Button>
        }
      >
        {releases.isPending ? (
          <div className="center-pad">
            <Loader2 className="spin" aria-label="Loading releases" />
          </div>
        ) : releases.isError ? (
          <ErrorBanner message={errorText(releases.error)} onRetry={() => void releases.refetch()} />
        ) : releases.data?.length === 0 ? (
          <p className="muted-text">No releases were returned. Check the indexers in {data.serviceName}.</p>
        ) : (
          <div className="release-list">
            {(releases.data ?? [])
              .slice()
              .sort(
                (a, b) =>
                  Number(a.rejected) - Number(b.rejected) || (b.seeders ?? 0) - (a.seeders ?? 0)
              )
              .map((release) => (
                <ReleaseRow
                  key={`${release.indexerId}:${release.guid}`}
                  release={release}
                  busy={grab.isPending && grab.variables?.guid === release.guid}
                  onGrab={() => grab.mutate(release)}
                />
              ))}
          </div>
        )}
      </Sheet>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={`Remove ${data.title}?`}
        message="This removes the title from your library. You can also delete its downloaded files."
        confirmLabel="Remove"
        busy={remove.isPending}
        fileOption={{
          label: 'Also delete files from disk',
          checked: deleteFiles,
          onChange: setDeleteFiles
        }}
        onConfirm={() => remove.mutate()}
      />
    </div>
  );
}
