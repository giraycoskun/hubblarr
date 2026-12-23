import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowLeft, Bell, BellOff, CheckCircle2, Send, Smartphone, TriangleAlert } from 'lucide-react';
import type { NotificationCategory, NotificationPreference } from '../../shared/types';
import { api } from '../api';
import { errorText } from '../lib';
import { useToast } from '../components/Toast';
import { Button, ErrorBanner, PageHeader, SectionHeader, Skeleton, Switch } from '../components/ui';

function urlBase64ToUint8Array(value: string): Uint8Array {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index++) output[index] = raw.charCodeAt(index);
  return output;
}

async function serviceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<ServiceWorkerRegistration>((_, reject) =>
      window.setTimeout(() => reject(new Error('The app worker is not ready yet. Reload the installed app and try again.')), 8_000)
    )
  ]);
}

export function NotificationsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
  );
  const [subscribed, setSubscribed] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPreference[]>([]);

  const supported =
    'serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined';
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const permissionHelp = isIos
    ? 'iPhone Settings → Notifications → Hubblarr'
    : "your browser's site settings";

  const config = useQuery({ queryKey: ['push'], queryFn: api.pushConfig });
  const inbox = useQuery({ queryKey: ['notifications', 'summary'], queryFn: () => api.notifications(1) });

  useEffect(() => {
    if (inbox.data) setPrefs(inbox.data.preferences);
  }, [inbox.data]);

  const savePreferences = useMutation({
    mutationFn: api.updateNotificationPreferences,
    onSuccess: (updated) => {
      setPrefs(updated);
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (reason) => setError(errorText(reason))
  });

  const togglePreference = (category: NotificationCategory, field: 'inApp' | 'push') => {
    const next = prefs.map((preference) =>
      preference.category === category ? { ...preference, [field]: !preference[field] } : preference
    );
    setPrefs(next);
    savePreferences.mutate(next);
  };

  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (!cancelled) setSubscribed(false);
    }, 3_000);
    navigator.serviceWorker.ready
      .then((registration) => registration.pushManager.getSubscription())
      .then((subscription) => {
        if (!cancelled) setSubscribed(Boolean(subscription));
      })
      .catch(() => undefined)
      .finally(() => window.clearTimeout(timer));
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [supported]);

  const enable = useMutation({
    mutationFn: async () => {
      if (!supported) throw new Error('This browser does not support Web Push.');
      if (!config.data?.publicKey) throw new Error('Push is not configured on the gateway.');
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== 'granted') {
        throw new Error(`Notification permission was not granted. You can change it in ${permissionHelp}.`);
      }
      const registration = await serviceWorkerRegistration();
      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(config.data.publicKey) as unknown as BufferSource
        }));
      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) {
        throw new Error('The browser returned an incomplete push subscription.');
      }
      await api.subscribePush({
        endpoint: json.endpoint,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth }
      });
    },
    onSuccess: () => {
      setSubscribed(true);
      setError(null);
      toast.show('Notifications enabled on this device', 'success');
      void queryClient.invalidateQueries({ queryKey: ['push'] });
    },
    onError: (reason) => setError(errorText(reason))
  });

  const disable = useMutation({
    mutationFn: async () => {
      const registration = await serviceWorkerRegistration().catch(() => null);
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await api.unsubscribePush(subscription.endpoint);
        await subscription.unsubscribe();
      }
    },
    onSuccess: () => {
      setSubscribed(false);
      toast.show('Notifications disabled on this device', 'success');
      void queryClient.invalidateQueries({ queryKey: ['push'] });
    },
    onError: (reason) => setError(errorText(reason))
  });

  const test = useMutation({
    mutationFn: api.testPush,
    onSuccess: (result) => toast.show(`Test sent to ${result.sent} device${result.sent === 1 ? '' : 's'}`, 'success'),
    onError: (reason) => setError(errorText(reason))
  });

  return (
    <div className="page">
      <Link to="/settings" className="back-link"><ArrowLeft size={17} /> Settings</Link>
      <PageHeader
        eyebrow="Alerts"
        title="Notifications"
        subtitle="Push alerts sent by your gateway, even when the app is closed."
      />

      {config.isPending ? <Skeleton className="card-skeleton" /> : null}
      {config.isError ? <ErrorBanner message={errorText(config.error)} onRetry={() => void config.refetch()} /> : null}

      {!standalone && isIos ? (
        <div className="notice-card">
          <Smartphone size={20} aria-hidden="true" />
          <div>
            <h3>Add Hubblarr to your Home Screen first</h3>
            <p>On iPhone, web push works only for installed Home Screen apps. Tap Share in Safari, then “Add to Home Screen”.</p>
          </div>
        </div>
      ) : null}

      {permission === 'denied' ? (
        <div className="notice-card notice-warn">
          <TriangleAlert size={20} aria-hidden="true" />
          <div>
            <h3>Notifications are blocked</h3>
            <p>Open {permissionHelp}, then try again.</p>
          </div>
        </div>
      ) : null}

      <div className="push-card">
        <div className={`push-orb ${subscribed ? 'push-orb-on' : ''}`} aria-hidden="true">
          {subscribed ? <Bell size={26} /> : <BellOff size={26} />}
        </div>
        <div className="push-copy">
          <h2>{subscribed ? 'Notifications are on' : 'Notifications are off'}</h2>
          <p>
            {subscribed
              ? 'This device is registered. Send a test to verify delivery.'
              : 'Enable this device to verify push delivery. Library changes and server access problems use the same channel.'}
          </p>
          {config.data ? (
            <p className="muted-text">
              {config.data.subscriptions} device{config.data.subscriptions === 1 ? '' : 's'} registered
            </p>
          ) : null}
        </div>
        <div className="push-actions">
          {subscribed ? (
            <>
              <Button
                variant="primary"
                icon={<Send size={17} />}
                loading={test.isPending}
                onClick={() => test.mutate()}
              >
                Send test
              </Button>
              <Button variant="ghost" loading={disable.isPending} onClick={() => disable.mutate()}>
                Disable on this device
              </Button>
            </>
          ) : (
            <Button
              variant="primary"
              icon={<Bell size={17} />}
              loading={enable.isPending}
              disabled={!supported || config.isError}
              onClick={() => enable.mutate()}
            >
              Enable notifications
            </Button>
          )}
        </div>
      </div>

      {error ? <p className="form-error" role="alert">{error}</p> : null}

      <SectionHeader
        title="What you receive"
        action={<Link to="/notifications" className="text-link">Open inbox</Link>}
      />
      <p className="muted-text">Choose which events create an in-app notification and which also ring your registered devices.</p>
      <div className="preference-list">
        {prefs.map((preference) => {
          const copy =
            preference.category === 'library'
              ? { title: 'Library additions & deletions', detail: 'Media added, removed or upgraded, new files and other Sonarr/Radarr events.' }
              : preference.category === 'health'
                ? { title: 'Server access & health', detail: 'Unreachable servers, authentication failures, recoveries and health warnings.' }
                : { title: 'Test events', detail: 'Webhook tests from service settings.' };
          return (
            <div className="preference-row" key={preference.category}>
              <div className="preference-copy">
                <strong>{copy.title}</strong>
                <small>{copy.detail}</small>
              </div>
              <div className="preference-controls">
                <span className="preference-control">
                  <small>In app</small>
                  <Switch
                    checked={preference.inApp}
                    label={`${copy.title} in app`}
                    onChange={() => togglePreference(preference.category, 'inApp')}
                  />
                </span>
                <span className="preference-control">
                  <small>Push</small>
                  <Switch
                    checked={preference.push}
                    label={`${copy.title} push`}
                    onChange={() => togglePreference(preference.category, 'push')}
                  />
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="privacy-card">
        <CheckCircle2 size={18} aria-hidden="true" />
        <p>
          The gateway checks every enabled service for access or health problems and watches Sonarr and
          Radarr libraries for additions, deletions and upgrades. Sonarr and Radarr webhooks add grabs,
          imports and other events, and alerts reach this device through your browser’s push service
          (APNs on iOS, FCM on Android and Chrome). Credentials stay in your stack.
        </p>
      </div>
    </div>
  );
}
