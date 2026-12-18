import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Search, Sparkles } from 'lucide-react';
import type { AddOptions, LookupResult, ServiceSummary } from '../../shared/types';
import { SERIES_MONITOR_OPTIONS, type SeriesMonitor } from '../../shared/monitor';
import { formatBytes } from '../../shared/format';
import { api } from '../api';
import { useDebounced } from '../hooks';
import { errorText } from '../lib';
import { useToast } from './Toast';
import { Sheet } from './Sheet';
import { Button, ErrorBanner, Poster, Spinner } from './ui';

interface AddMediaSheetProps {
  open: boolean;
  onClose: () => void;
  services: ServiceSummary[];
  defaultServiceId?: string;
}

type Step = 'search' | 'configure';

export function AddMediaSheet({ open, onClose, services, defaultServiceId }: AddMediaSheetProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [step, setStep] = useState<Step>('search');
  const [serviceId, setServiceId] = useState(defaultServiceId ?? services[0]?.id ?? '');
  const [term, setTerm] = useState('');
  const [candidate, setCandidate] = useState<LookupResult | null>(null);
  const [qualityProfileId, setQualityProfileId] = useState<number | null>(null);
  const [rootFolderPath, setRootFolderPath] = useState('');
  const [monitored, setMonitored] = useState(true);
  const [monitor, setMonitor] = useState<SeriesMonitor>('all');
  const [searchOnAdd, setSearchOnAdd] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const debounced = useDebounced(term, 300);
  const selectedService = services.find((service) => service.id === serviceId);
  const isSonarr = selectedService?.type === 'sonarr';

  useEffect(() => {
    if (!open) return;
    setStep('search');
    setTerm('');
    setCandidate(null);
    setMonitor('all');
    setError(null);
    setServiceId(defaultServiceId ?? services[0]?.id ?? '');
  }, [open, defaultServiceId, services.length]);

  const lookup = useQuery({
    queryKey: ['lookup', serviceId, debounced],
    queryFn: () => api.lookup(serviceId, debounced.trim()),
    enabled: open && Boolean(serviceId) && debounced.trim().length >= 2,
    placeholderData: (previous) => previous
  });

  const options = useQuery({
    queryKey: ['add-options', serviceId],
    queryFn: () => api.addOptions(serviceId),
    enabled: open && step === 'configure' && Boolean(serviceId)
  });

  useEffect(() => {
    if (!options.data) return;
    if (qualityProfileId === null) setQualityProfileId(options.data.qualityProfiles[0]?.id ?? null);
    if (!rootFolderPath) setRootFolderPath(options.data.rootFolders[0]?.path ?? '');
  }, [options.data, qualityProfileId, rootFolderPath]);

  const add = useMutation({
    mutationFn: (input: { options: AddOptions }) =>
      api.addMedia(serviceId, {
        lookupId: candidate!.lookupId,
        qualityProfileId: qualityProfileId ?? input.options.qualityProfiles[0]!.id,
        rootFolderPath: rootFolderPath || input.options.rootFolders[0]!.path,
        monitored: isSonarr ? monitor !== 'none' : monitored,
        search: searchOnAdd,
        ...(isSonarr ? { monitor } : {})
      }),
    onSuccess: (outcome) => {
      toast.show(outcome.message, 'success');
      void queryClient.invalidateQueries({ queryKey: ['library'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      onClose();
    },
    onError: (reason) => setError(errorText(reason))
  });

  const canAdd = Boolean(candidate && !candidate.alreadyAdded && qualityProfileId && rootFolderPath);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={step === 'search' ? 'Add media' : candidate?.title ?? 'Add media'}
      footer={
        step === 'configure' ? (
          <>
            <Button variant="ghost" onClick={() => setStep('search')} disabled={add.isPending}>
              Back
            </Button>
            <Button
              variant="primary"
              loading={add.isPending}
              disabled={!canAdd || !options.data}
              onClick={() => options.data && add.mutate({ options: options.data })}
            >
              Add to library
            </Button>
          </>
        ) : undefined
      }
    >
      {services.length === 0 ? (
        <p className="muted-text">Connect a Sonarr or Radarr service first.</p>
      ) : step === 'search' ? (
        <div className="form-stack">
          <div className="chip-row" aria-label="Library service">
            {services.map((service) => (
              <button
                key={service.id}
                type="button"
                className={`chip ${service.id === serviceId ? 'chip-active' : ''}`}
                onClick={() => {
                  setServiceId(service.id);
                  setCandidate(null);
                }}
              >
                {service.name}
              </button>
            ))}
          </div>

          <label className="search-field">
            <Search size={18} aria-hidden="true" />
            <input
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              placeholder={`Search ${selectedService?.name ?? 'the library'}`}
              autoFocus
              autoCapitalize="none"
              spellCheck={false}
              aria-label="Search to add"
            />
          </label>

          {lookup.isFetching ? (
            <div className="center-pad">
              <Spinner />
            </div>
          ) : null}
          {lookup.isError ? <ErrorBanner message={errorText(lookup.error)} /> : null}
          {term.trim().length >= 2 && !lookup.isFetching && lookup.data?.length === 0 ? (
            <p className="muted-text">No matches. Try another title.</p>
          ) : null}

          <div className="lookup-list">
            {(lookup.data ?? []).map((result) => (
              <button
                key={result.lookupId}
                type="button"
                className="lookup-row"
                disabled={result.alreadyAdded}
                onClick={() => {
                  setCandidate(result);
                  setQualityProfileId(null);
                  setRootFolderPath('');
                  setMonitor('all');
                  setError(null);
                  setStep('configure');
                }}
              >
                <Poster src={result.poster} title={result.title} className="poster-thumb" />
                <span className="row-copy">
                  <span className="row-title">{result.title}</span>
                  <span className="row-sub">
                    {[result.year, result.network].filter(Boolean).join(' · ')}
                  </span>
                </span>
                {result.alreadyAdded ? (
                  <span className="badge badge-muted">
                    <Check size={13} /> Added
                  </span>
                ) : (
                  <span className="badge badge-accent">Add</span>
                )}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="form-stack">
          <div className="add-preview">
            <Poster src={candidate?.poster} title={candidate?.title ?? ''} className="poster-add" />
            <div>
              <h3>{candidate?.title}</h3>
              <p className="muted-text">
                {[candidate?.year, candidate?.kind === 'series' ? 'TV series' : 'Movie']
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <p className="lookup-overview">{candidate?.overview}</p>
            </div>
          </div>

          {options.isPending ? (
            <div className="center-pad">
              <Spinner />
            </div>
          ) : null}
          {options.isError ? <ErrorBanner message={errorText(options.error)} /> : null}

          {options.data ? (
            <>
              <label className="field">
                <span>Quality profile</span>
                <select
                  value={qualityProfileId ?? ''}
                  onChange={(event) => setQualityProfileId(Number(event.target.value))}
                >
                  {options.data.qualityProfiles.map((profile) => (
                    <option key={profile.id} value={profile.id}>
                      {profile.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Root folder</span>
                <select value={rootFolderPath} onChange={(event) => setRootFolderPath(event.target.value)}>
                  {options.data.rootFolders.map((folder) => (
                    <option key={folder.path} value={folder.path}>
                      {folder.path}
                      {folder.freeSpace !== undefined ? ` · ${formatBytes(folder.freeSpace)} free` : ''}
                    </option>
                  ))}
                </select>
              </label>

              {isSonarr ? (
                <label className="field">
                  <span>Monitor episodes</span>
                  <select
                    value={monitor}
                    onChange={(event) => setMonitor(event.target.value as SeriesMonitor)}
                  >
                    {SERIES_MONITOR_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <small>
                    {SERIES_MONITOR_OPTIONS.find((option) => option.value === monitor)?.description}
                  </small>
                </label>
              ) : (
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={monitored}
                    onChange={(event) => setMonitored(event.target.checked)}
                  />
                  <span>Monitor this title</span>
                </label>
              )}
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={searchOnAdd}
                  onChange={(event) => setSearchOnAdd(event.target.checked)}
                />
                <span>Start searching for releases now</span>
              </label>
            </>
          ) : null}

          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <p className="form-hint">
            <Sparkles size={14} aria-hidden="true" /> The server adds this directly to your library.
          </p>
        </div>
      )}
    </Sheet>
  );
}
