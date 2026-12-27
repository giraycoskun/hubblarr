import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Copy, FlaskConical, Save, ShieldCheck, Trash2, Webhook } from 'lucide-react';
import type {
  ServiceInput,
  ServiceMfaChallenge,
  ServiceTestResult,
  ServiceType
} from '../../shared/types';
import { SERVICE_META } from '../../shared/types';
import { api } from '../api';
import { errorText } from '../lib';
import { groupServices, ServiceGroupIcon } from '../serviceGroups';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../components/Toast';
import {
  Button,
  ErrorBanner,
  PageHeader,
  ServiceIcon,
  Skeleton,
  Switch
} from '../components/ui';

const TYPES: ServiceType[] = ['sonarr', 'radarr', 'qbittorrent', 'sabnzbd', 'seerr', 'bazarr', 'prowlarr', 'jellyfin', 'audiobookshelf', 'grimmory', 'beszel', 'uptime-kuma'];

export function ServiceForm() {
  const { id } = useParams();
  const editing = Boolean(id);
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const passedTestResult =
    (location.state as { testResult?: ServiceTestResult } | null)?.testResult ?? null;

  const service = useQuery({
    queryKey: ['service', id],
    queryFn: () => api.service(id!),
    enabled: editing
  });

  const [type, setType] = useState<ServiceType>('sonarr');
  const [name, setName] = useState(SERVICE_META.sonarr.label);
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaChallenge, setMfaChallenge] = useState<ServiceMfaChallenge | null>(
    passedTestResult?.mfaChallenge ?? null
  );
  const [enabled, setEnabled] = useState(true);
  const [headersText, setHeadersText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<ServiceTestResult | null>(passedTestResult);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [choosingType, setChoosingType] = useState(!editing);

  useEffect(() => {
    setTestResult(passedTestResult);
    setMfaChallenge(passedTestResult?.mfaChallenge ?? null);
    setMfaCode('');
  }, [location.key]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [choosingType]);

  useEffect(() => {
    if (!service.data) return;
    setType(service.data.type);
    setName(service.data.name);
    setBaseUrl(service.data.baseUrl);
    setUsername(service.data.username ?? '');
    setEnabled(service.data.enabled);
  }, [service.data]);

  const parseHeaders = (): Record<string, string> | undefined => {
    const trimmed = headersText.trim();
    if (!trimmed) return undefined;
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error('Custom headers must be valid JSON');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Custom headers must be a JSON object');
    }
    const entries = Object.entries(parsed as Record<string, unknown>);
    if (entries.some(([, value]) => typeof value !== 'string')) {
      throw new Error('Every custom header value must be a string');
    }
    return Object.fromEntries(entries) as Record<string, string>;
  };

  const formInput = (): ServiceInput => {
    const headers = parseHeaders();
    return {
      name: name.trim(),
      type,
      baseUrl: baseUrl.trim(),
      enabled,
      ...(username.trim() ? { username: username.trim() } : {}),
      ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
      ...(password ? { password } : {}),
      ...(headers ? { headers } : {})
    };
  };

  const mfaDraft = (): Partial<ServiceInput> => {
    if (type !== 'beszel') return {};
    const code = mfaCode.trim();
    if (!code) return {};
    return { mfaCode: code, ...(mfaChallenge ? { otpId: mfaChallenge.otpId } : {}) };
  };

  const save = useMutation({
    mutationFn: async () => {
      const input = formInput();
      const saved = editing ? await api.updateService(id!, input) : await api.createService(input);
      if (input.enabled === false) return { saved, tested: false, result: null };
      let result: ServiceTestResult;
      try {
        result = await api.testService(saved.id, { ...input, ...mfaDraft() });
      } catch (reason) {
        result = { ok: false, latencyMs: 0, message: errorText(reason) };
      }
      return { saved, tested: true, result };
    },
    onSuccess: ({ saved, tested, result }) => {
      void queryClient.invalidateQueries({ queryKey: ['services'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['service', saved.id] });
      void queryClient.invalidateQueries({ queryKey: ['service-test', saved.id] });
      if (result) {
        setTestResult(result);
        if (result.mfaRequired && result.mfaChallenge) {
          setMfaChallenge(result.mfaChallenge);
          setMfaCode('');
        } else if (result.ok) {
          setMfaChallenge(null);
          setMfaCode('');
        }
      }

      if (!tested) {
        toast.show(editing ? 'Service updated' : `${saved.name} added`, 'success');
        navigate(
          editing ? '/settings' : `/settings/services/${saved.id}`,
          editing ? undefined : { replace: true }
        );
        return;
      }
      if (result?.ok) {
        toast.show(
          `Connected to ${result.appName ?? saved.name}${result.version ? ` ${result.version}` : ''}`,
          'success'
        );
        navigate(
          editing ? '/settings' : `/settings/services/${saved.id}`,
          editing ? undefined : { replace: true, state: { testResult: result } }
        );
      } else {
        toast.show(result?.message ?? 'Connection failed', result?.mfaRequired ? 'default' : 'error');
        if (!editing) {
          navigate(`/settings/services/${saved.id}`, { replace: true, state: { testResult: result } });
        }
      }
    },
    onError: (reason) => setError(errorText(reason))
  });

  const testHook = useMutation({
    mutationFn: () => api.testWebhook(id!),
    onSuccess: (result) => {
      toast.show(
        result.created > 0
          ? `Test event created ${result.created} notification${result.created === 1 ? '' : 's'}`
          : 'Test event sent, but this category is turned off in notification preferences',
        result.created > 0 ? 'success' : 'default'
      );
      if (result.created > 0) void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (reason) => toast.show(errorText(reason), 'error')
  });

  const test = useMutation({
    mutationFn: () => api.testService(id!, { ...formInput(), ...mfaDraft() }),
    onSuccess: (result) => {
      setTestResult(result);
      if (result.mfaRequired && result.mfaChallenge) {
        setMfaChallenge(result.mfaChallenge);
        setMfaCode('');
      } else if (result.ok) {
        setMfaChallenge(null);
        setMfaCode('');
      }
      toast.show(
        result.ok ? `Connected to ${result.appName ?? 'service'}` : result.message ?? 'Connection failed',
        result.ok ? 'success' : result.mfaRequired ? 'default' : 'error'
      );
    },
    onError: (reason) => setError(errorText(reason))
  });

  const remove = useMutation({
    mutationFn: () => api.deleteService(id!),
    onSuccess: () => {
      toast.show('Service removed', 'success');
      void queryClient.invalidateQueries({ queryKey: ['services'] });
      navigate('/settings');
    },
    onError: (reason) => toast.show(errorText(reason), 'error')
  });

  const copyWebhook = async () => {
    const url = service.data?.webhookUrl;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.show('Webhook URL copied', 'success');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.show('Copy failed. Select the URL and copy it manually.', 'error');
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const meta = SERVICE_META[type];
    const hasSavedLogin = editing && Boolean(service.data?.username?.trim());
    if (meta.credential === 'apiKey' && !editing && !apiKey.trim()) {
      setError('An API key is required');
      return;
    }
    if (meta.credential === 'login' && !username.trim()) {
      setError(meta.loginLabel === 'Email' ? 'An email is required' : 'A username is required');
      return;
    }
    if (meta.credential === 'login' && !password && !hasSavedLogin) {
      setError('A password is required');
      return;
    }
    save.mutate();
  };

  if (editing && service.isPending) {
    return (
      <div className="page">
        <Skeleton className="line-skeleton" />
        <Skeleton className="card-skeleton" />
      </div>
    );
  }

  if (editing && (service.isError || !service.data)) {
    return (
      <div className="page">
        <Link to="/settings" className="back-link"><ArrowLeft size={17} /> Settings</Link>
        <ErrorBanner message="That service could not be loaded." onRetry={() => void service.refetch()} />
      </div>
    );
  }

  const meta = SERVICE_META[type];
  const loginLabel = meta.loginLabel ?? 'Username';
  const loginPlaceholder = meta.loginPlaceholder ?? 'admin';
  const hasSavedLogin = editing && Boolean(service.data?.username?.trim());
  const legacyBeszel = editing && type === 'beszel' && !hasSavedLogin;
  const typeGroups = groupServices(TYPES, (option) => option);

  return (
    <div className="page">
      <Link to="/settings" className="back-link"><ArrowLeft size={17} /> Settings</Link>
      <PageHeader
        eyebrow={editing ? 'Connection' : 'New connection'}
        title={editing ? 'Edit service' : 'Add a service'}
        subtitle="Hubblarr talks to your service from this gateway. Credentials are encrypted at rest."
      />

      <form className="form-stack" onSubmit={submit}>
        {!editing && choosingType ? (
          <div className="type-groups">
            <p className="form-hint">Choose the service you want Hubblarr to connect to.</p>
            {typeGroups.map(({ group, title, services }) => (
              <section key={group} className="type-group">
                <div className="service-group-head type-group-head">
                  <ServiceGroupIcon group={group} />
                  <h3>{title}</h3>
                </div>
                <div className="type-grid" role="radiogroup" aria-label={`${title} service type`}>
                  {services.map((option) => (
                    <button
                      key={option}
                      type="button"
                      role="radio"
                      aria-checked={type === option}
                      className={`type-card ${type === option ? 'type-card-active' : ''}`}
                      onClick={() => {
                        if (!name.trim() || name === SERVICE_META[type].label) setName(SERVICE_META[option].label);
                        setType(option);
                        setApiKey('');
                        setUsername('');
                        setPassword('');
                        setMfaCode('');
                        setMfaChallenge(null);
                        setTestResult(null);
                        setChoosingType(false);
                      }}
                    >
                      <ServiceIcon type={option} size={20} />
                      <strong>{SERVICE_META[option].label}</strong>
                      <small>{SERVICE_META[option].hint}</small>
                      {type === option ? <Check size={15} className="type-check" /> : null}
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <>
            <div className="type-static type-static-selected">
              <ServiceIcon type={type} size={19} />
              <span className="type-static-copy">
                <strong>{meta.label}</strong>
                <small>{meta.hint}</small>
              </span>
              {!editing ? (
                <button type="button" className="type-change" onClick={() => setChoosingType(true)}>
                  Change
                </button>
              ) : null}
            </div>

            <label className="field">
              <span>Display name</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                maxLength={60}
                placeholder={`Living room ${meta.label}`}
              />
            </label>

            <label className="field">
              <span>Server URL</span>
              <input
                value={baseUrl}
                onChange={(event) => setBaseUrl(event.target.value)}
                required
                inputMode="url"
                autoCapitalize="none"
                spellCheck={false}
                placeholder={meta.urlPlaceholder ?? 'http://192.168.1.10:8989'}
              />
              <small>
                {meta.credential === 'none'
                  ? 'Use the published status page URL, or the hub root URL for the default status page.'
                  : 'Include the base path if your reverse proxy uses one.'}
              </small>
            </label>

            {meta.credential === 'apiKey' ? (
              <label className="field">
                <span>API key</span>
                <input
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  type="password"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder={editing ? 'Leave blank to keep the current key' : 'Paste the API key'}
                />
                <small>Where to find it: {meta.apiKeyPlaceholder ?? 'Settings → General → API key'}</small>
              </label>
            ) : meta.credential === 'login' ? (
              <>
                <div className="field-row">
                  <label className="field">
                    <span>{loginLabel}</span>
                    <input
                      value={username}
                      onChange={(event) => setUsername(event.target.value)}
                      autoComplete={type === 'beszel' ? 'email' : 'username'}
                      inputMode={type === 'beszel' ? 'email' : undefined}
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder={loginPlaceholder}
                    />
                  </label>
                  <label className="field">
                    <span>Password</span>
                    <input
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      type="password"
                      autoComplete="current-password"
                      placeholder={hasSavedLogin ? 'Leave blank to keep' : 'Your password'}
                    />
                  </label>
                </div>
                {meta.loginHint ? <p className="form-hint">{meta.loginHint}</p> : null}
                {legacyBeszel ? (
                  <p className="form-hint">
                    This connection was saved with an API key. Enter your Beszel email and password to
                    switch to password sign-in; the old key is removed when you save.
                  </p>
                ) : editing ? (
                  <p className="form-hint">Leave the password blank to keep the current one.</p>
                ) : null}
                {type === 'beszel' ? (
                  <label className="field">
                    <span>MFA code (optional)</span>
                    <input
                      value={mfaCode}
                      onChange={(event) =>
                        setMfaCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      autoCapitalize="none"
                      spellCheck={false}
                      maxLength={6}
                      placeholder="6-digit code from email"
                    />
                    <small>
                      {mfaChallenge
                        ? 'Code sent to your Beszel email. Enter the latest 6-digit code before it expires.'
                        : 'If MFA is enabled, leave this blank and test or save to send a code to your Beszel email, then enter the 6-digit code here.'}
                    </small>
                  </label>
                ) : null}
              </>
            ) : (
              <div className="credential-note">
                <ShieldCheck size={17} aria-hidden="true" />
                <span>
                  No credentials required. Hubblarr reads the public status page; append{' '}
                  <code>/status/&lt;slug&gt;</code> when the status page is not the default one.
                </span>
              </div>
            )}

            <div className="check-row">
              <Switch checked={enabled} onChange={setEnabled} label="Enable this service" />
              <span>Enabled</span>
            </div>
            <p className="form-hint">Saving an enabled service tests its connection automatically.</p>

            <details className="advanced">
              <summary>Custom headers (optional)</summary>
              <p className="form-hint">
                JSON object for proxy authentication such as Cloudflare Access or Pangolin. Stored encrypted.
              </p>
              <textarea
                value={headersText}
                onChange={(event) => setHeadersText(event.target.value)}
                rows={4}
                spellCheck={false}
                placeholder={'{"CF-Access-Client-Id": "…", "CF-Access-Client-Secret": "…"}'}
              />
            </details>

            {error ? <p className="form-error" role="alert">{error}</p> : null}
            {testResult ? (
              <div className={`test-result ${testResult.ok ? 'test-ok' : 'test-fail'}`}>
                <strong>
                  {testResult.ok
                    ? 'Connection works'
                    : testResult.mfaRequired
                      ? 'MFA code required'
                      : 'Connection failed'}
                </strong>
                <span>
                  {testResult.ok
                    ? `${testResult.appName ?? meta.label}${testResult.version ? ` ${testResult.version}` : ''} · ${testResult.latencyMs} ms`
                    : testResult.message}
                </span>
              </div>
            ) : null}

            <Button type="submit" variant="primary" loading={save.isPending} icon={<Save size={18} />}>
              {editing ? 'Save changes' : 'Add service'}
            </Button>
          </>
        )}
      </form>

      {editing && service.data?.webhookUrl && (type === 'sonarr' || type === 'radarr') ? (
        <section className="webhook-card">
          <div className="webhook-title">
            <Webhook size={19} aria-hidden="true" />
            <h2>Service webhook</h2>
          </div>
          <p>
            Hubblarr checks this server and its library in the background for access problems, additions,
            deletions and upgrades. To also receive grabs, imports, renames and health events, open {SERVICE_META[type].label} →
            Settings → Connect → Add → Webhook, paste this URL and enable grabs, imports, health issues and test.
          </p>
          <div className="copy-row">
            <textarea
              readOnly
              rows={2}
              value={service.data.webhookUrl}
              aria-label="Service webhook URL"
              onFocus={(event) => event.currentTarget.select()}
              className="webhook-url"
            />
            <Button size="sm" variant="secondary" icon={copied ? <Check size={16} /> : <Copy size={16} />} onClick={copyWebhook}>
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <small>Treat this URL as a secret. Rotate it by deleting and re-adding the service if it leaks.</small>
          <Button
            size="sm"
            variant="ghost"
            icon={<FlaskConical size={16} />}
            loading={testHook.isPending}
            onClick={() => testHook.mutate()}
          >
            Send test event
          </Button>
        </section>
      ) : null}

      {editing ? (
        <div className="danger-zone">
          <Button
            variant="ghost"
            icon={<FlaskConical size={17} />}
            loading={test.isPending}
            onClick={() => test.mutate()}
          >
            Test connection
          </Button>
          <Button variant="ghost" className="danger-text" icon={<Trash2 size={17} />} onClick={() => setDeleteOpen(true)}>
            Delete service
          </Button>
        </div>
      ) : null}

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={`Remove ${service.data?.name ?? 'service'}?`}
        message="The saved URL and encrypted credentials will be deleted. Your upstream service is not changed."
        confirmLabel="Remove service"
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </div>
  );
}
