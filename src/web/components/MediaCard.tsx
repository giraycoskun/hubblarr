import { Link } from 'react-router-dom';
import type { LibraryItem } from '../../shared/types';
import { isUnreleased } from '../../shared/format';
import { Poster, ServiceIcon } from './ui';

export function MediaCard({ item, missingCount }: { item: LibraryItem; missingCount?: number }) {
  const missing = missingCount ?? item.stats.missing ?? 0;
  const unreleased = item.releaseDate
    ? isUnreleased(item.releaseDate, Boolean(item.hasFile))
    : false;
  const meta = metaFor(item);
  return (
    <Link to={`/library/${item.serviceId}/${item.upstreamId}`} className="media-card">
      <div className="media-poster-wrap">
        <Poster src={item.poster} title={item.title} />
        <span className="media-service" title={item.serviceName}>
          <ServiceIcon type={item.serviceType} size={18} />
          <span className="sr-only">{item.serviceName}</span>
        </span>
        {unreleased ? (
          <span className="media-badge badge badge-muted">Unreleased</span>
        ) : missing > 0 ? (
          <span className="media-badge badge badge-warn">
            {item.kind === 'movie' ? 'Missing' : `${missing} missing`}
          </span>
        ) : null}
      </div>
      <h3>{item.title}</h3>
      <p className="media-meta">{meta}</p>
    </Link>
  );
}

function metaFor(item: LibraryItem): string {
  if (item.kind === 'series') {
    return [item.year, `${item.stats.have ?? 0}/${item.stats.total ?? 0} eps`]
      .filter((value) => value !== undefined)
      .join(' · ');
  }
  if (item.kind === 'movie') {
    return [item.year, item.quality].filter(Boolean).join(' · ') || '—';
  }
  return [item.author, item.year, item.quality].filter(Boolean).join(' · ') || '—';
}
