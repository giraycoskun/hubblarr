import { useEffect, useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  Github,
  Linkedin,
  Mail,
  MessageSquarePlus,
  Pause,
  Play,
  Server,
  ShieldCheck,
  Smartphone,
  Users
} from 'lucide-react';
import { SERVICE_META, type ServiceType } from '../../shared/types';
import { APP_PRERELEASE, APP_VERSION } from '../../shared/version';
import { api } from '../api';
import { Logo } from '../components/Logo';
import { Sheet } from '../components/Sheet';
import { useToast } from '../components/Toast';
import { Button, ServiceIcon } from '../components/ui';
import { errorText } from '../lib';
import { groupServices, ServiceGroupIcon } from '../serviceGroups';

const LANDING_INTEGRATIONS: {
  type: ServiceType;
  description: string;
}[] = [
  { type: 'jellyfin', description: 'Media server health' },
  { type: 'audiobookshelf', description: 'Audiobook and podcast library' },
  { type: 'grimmory', description: 'Ebooks, comics and audiobooks' },
  { type: 'sonarr', description: 'TV libraries and automation' },
  { type: 'radarr', description: 'Movie libraries and automation' },
  { type: 'bazarr', description: 'Subtitle automation' },
  { type: 'prowlarr', description: 'Indexer management' },
  { type: 'qbittorrent', description: 'Torrent downloads' },
  { type: 'sabnzbd', description: 'Usenet downloads' },
  { type: 'seerr', description: 'Media requests and discovery' },
  { type: 'beszel', description: 'Server monitoring' },
  { type: 'uptime-kuma', description: 'Uptime monitoring' }
];

const LANDING_SERVICE_GROUPS = groupServices(LANDING_INTEGRATIONS, (entry) => entry.type);

const GITHUB_URL = 'https://github.com/giraycoskun/hubblarr';
const LINKEDIN_URL = 'https://www.linkedin.com/in/giraycoskun/';
const EMAIL_URL = 'mailto:giraycoskun.dev@gmail.com';
const DEMO_URL = 'https://hubblarr.vps.giraycoskun.dev';
const IOS_SOURCE_URL = 'https://raw.githubusercontent.com/giraycoskun/hubblarr/main/ios/altstore.json';
const RELEASES_URL = 'https://github.com/giraycoskun/hubblarr/releases';
const SIDESTORE_DOCS_URL = 'https://docs.sidestore.io/docs/installation/install';
const LIVECONTAINER_DOCS_URL = 'https://livecontainer.github.io/docs/installation';
const ALTSTORE_URL = 'https://altstore.io/';
const ILOADER_URL = 'https://iloader.app/';
const ILOADERX_URL = 'https://iamgasgass.github.io/iLoaderX/';
const PWA_DOCS_URL = '/docs/pwa/';
const IOS_DOCS_URL = '/docs/native-ios/';
const SELF_HOST_DOCS_URL = '/docs/self-hosting/';

const GALLERY_SHOTS = [
  {
    id: 'dashboard',
    kicker: 'Installable PWA',
    title: 'Your stack at a glance',
    description:
      'Library health, live download speed, service status and upcoming releases on one dashboard.',
    image: '/screenshots/pwa-dashboard.webp',
    alt: 'Hubblarr PWA dashboard showing library health, download speed and service overview'
  },
  {
    id: 'library',
    kicker: 'Native iOS',
    title: 'A library you can manage anywhere',
    description:
      'Search, filter and browse shows, movies, books and audiobooks from your connected services on the go.',
    image: '/screenshots/ios-library.webp',
    alt: 'Hubblarr iOS Library tab showing All, TV, Movies, Books and Audiobooks filters with book and TV cards'
  },
  {
    id: 'downloads',
    kicker: 'Native iOS',
    title: 'Live download queues',
    description:
      'qBittorrent and SABnzbd speeds, progress, pause/resume and cleanup controls in one place.',
    image: '/screenshots/ios-downloads.webp',
    alt: 'Hubblarr iOS Downloads tab showing qBittorrent and SABnzbd speeds and queue items'
  },
  {
    id: 'calendar',
    kicker: 'Native iOS',
    title: 'Never miss a release',
    description:
      'Recent and upcoming episodes and movie releases from your library services in one timeline.',
    image: '/screenshots/ios-calendar.webp',
    alt: 'Hubblarr iOS Calendar tab listing upcoming episodes and movie releases'
  },
  {
    id: 'native',
    kicker: 'SwiftUI · SideStore',
    title: 'The native iOS experience',
    description:
      'Face ID lock, Keychain session, offline reads and local alerts against the same private gateway.',
    image: '/screenshots/ios-dashboard.webp',
    alt: 'Hubblarr native iOS dashboard with library health, services and download clients'
  }
];

function ScreenshotGallery() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (reducedMotion || paused || hovered || focused) return;
    const timer = window.setTimeout(() => {
      setIndex((current) => (current + 1) % GALLERY_SHOTS.length);
    }, 5200);
    return () => window.clearTimeout(timer);
  }, [focused, hovered, index, paused, reducedMotion]);

  const select = (next: number) => setIndex((next + GALLERY_SHOTS.length) % GALLERY_SHOTS.length);
  const current = GALLERY_SHOTS[index]!;

  return (
    <section className="landing-gallery" aria-labelledby="screenshots-heading">
      <div className="landing-section-head">
        <div>
          <p className="eyebrow">Screenshots</p>
          <h2 id="screenshots-heading">A closer look at Hubblarr.</h2>
        </div>
        <p className="landing-gallery-intro">
          One private gateway, two clients. Browse the PWA dashboard and the native iOS app as they
          rotate.
        </p>
      </div>

      <div
        className="landing-gallery-layout"
        role="region"
        aria-roledescription="carousel"
        aria-label="Hubblarr screenshots"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocusCapture={() => setFocused(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
        }}
      >
        <div className="landing-gallery-stage">
          <div className="landing-gallery-frame">
            <div className="landing-gallery-viewport">
              {GALLERY_SHOTS.map((shot, shotIndex) => (
                <div
                  key={shot.id}
                  className={`landing-gallery-slide ${shotIndex === index ? 'is-active' : ''}`}
                  role="group"
                  aria-roledescription="slide"
                  aria-label={`${shotIndex + 1} of ${GALLERY_SHOTS.length}: ${shot.title}`}
                  aria-hidden={shotIndex !== index}
                >
                  <img src={shot.image} alt={shot.alt} loading="lazy" decoding="async" />
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="landing-gallery-copy">
          <div className="landing-gallery-topline">
            <span className="landing-gallery-counter">
              {String(index + 1).padStart(2, '0')}
              <em>/ {String(GALLERY_SHOTS.length).padStart(2, '0')}</em>
            </span>
            <div className="landing-gallery-controls">
              <button
                type="button"
                className="landing-gallery-control"
                onClick={() => select(index - 1)}
                aria-label="Previous screenshot"
              >
                <ChevronLeft size={19} aria-hidden="true" />
              </button>
              {!reducedMotion ? (
                <button
                  type="button"
                  className="landing-gallery-control"
                  onClick={() => setPaused((value) => !value)}
                  aria-label={paused ? 'Resume automatic gallery' : 'Pause automatic gallery'}
                  aria-pressed={paused}
                >
                  {paused ? <Play size={17} aria-hidden="true" /> : <Pause size={17} aria-hidden="true" />}
                </button>
              ) : null}
              <button
                type="button"
                className="landing-gallery-control"
                onClick={() => select(index + 1)}
                aria-label="Next screenshot"
              >
                <ChevronRight size={19} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div
            className="landing-gallery-text"
            aria-live={paused || reducedMotion ? 'polite' : 'off'}
            aria-atomic="true"
          >
            <span className="landing-gallery-kicker">{current.kicker}</span>
            <h3>{current.title}</h3>
            <p>{current.description}</p>
          </div>

          <div className="landing-gallery-thumbs" role="group" aria-label="Choose a screenshot">
            {GALLERY_SHOTS.map((shot, shotIndex) => (
              <button
                key={shot.id}
                type="button"
                className={`landing-gallery-thumb ${shotIndex === index ? 'is-active' : ''}`}
                onClick={() => select(shotIndex)}
                aria-label={`Show ${shot.title}`}
                aria-pressed={shotIndex === index}
              >
                <img src={shot.image} alt="" loading="lazy" decoding="async" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function LandingPage({
  onSignIn,
  onCreateAccount
}: {
  onSignIn: () => void;
  onCreateAccount: () => void;
}) {
  const toast = useToast();
  const [requestOpen, setRequestOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [requestError, setRequestError] = useState<string | null>(null);
  const request = useMutation({
    mutationFn: (body: { message: string; contact?: string }) => api.requestIntegration(body),
    onSuccess: () => {
      toast.show('Thanks — your request is on the admin board.', 'success');
      setMessage('');
      setContact('');
      setRequestError(null);
      setRequestOpen(false);
    },
    onError: (reason) => setRequestError(errorText(reason))
  });

  const openRequest = () => {
    setRequestError(null);
    setRequestOpen(true);
  };

  const closeRequest = () => {
    setRequestOpen(false);
    setRequestError(null);
  };

  const submitRequest = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = message.trim();
    if (trimmed.length < 3) {
      setRequestError('Tell us a little more about the integration.');
      return;
    }
    setRequestError(null);
    request.mutate({ message: trimmed, ...(contact.trim() ? { contact: contact.trim() } : {}) });
  };

  return (
    <div className="landing-shell">
      <div className="landing-inner">
        <header className="landing-top">
          <div className="auth-brand">
            <Logo size={46} />
            <span>Hubblarr</span>
          </div>
          <div className="landing-top-meta">
            <span className="landing-version">
              v{APP_VERSION}
              {APP_PRERELEASE ? <em>pre-release</em> : null}
            </span>
            <a className="landing-docs-link" href="/docs/" target="_blank" rel="noreferrer">
              <BookOpen size={16} aria-hidden="true" />
              <span>Go to Technical Docs</span>
              <ArrowUpRight size={13} aria-hidden="true" />
            </a>
          </div>
        </header>

        <main className="landing-hero">
          <div className="landing-eyebrow-row">
            <p className="eyebrow">Watch over your media stack</p>
            <a
              className="landing-demo-tag"
              href={DEMO_URL}
              target="_blank"
              rel="noreferrer"
              title="Open the hosted Hubblarr demo"
            >
              Demo
            </a>
          </div>
          <h1>A clear view of your media universe. And more...</h1>
          <p className="landing-lede">
            Named after the Hubble telescope and the <em>*arr</em> apps it brings together,
            Hubblarr is one self-hosted gateway and installable web app (PWA) for Sonarr, Radarr,
            qBittorrent, SABnzbd, Seerr and the rest of your stack.
          </p>

          <div className="landing-actions">
            <Button variant="primary" icon={<ArrowRight size={18} />} onClick={onCreateAccount}>
              Create account
            </Button>
            <Button variant="secondary" onClick={onSignIn}>
              Sign in
            </Button>
            <a className="btn btn-secondary btn-md" href={SELF_HOST_DOCS_URL} target="_blank" rel="noreferrer">
              <Server size={18} aria-hidden="true" />
              <span>Self host</span>
            </a>
          </div>

          {APP_PRERELEASE ? (
            <div className="notice-card notice-warn landing-warning">
              <ShieldCheck size={20} aria-hidden="true" />
              <div>
                <h3>Pre-release software</h3>
                <p>
                  Hubblarr {APP_VERSION} is an early build. Expect breaking changes and incomplete
                  flows. Keep backups and do not expose it publicly until you are comfortable with
                  the risk.
                </p>
              </div>
            </div>
          ) : null}

          <div className="landing-features">
            <div>
              <Server size={20} aria-hidden="true" />
              <strong>One private gateway</strong>
              <span>Your upstream credentials stay on your server.</span>
            </div>
            <div>
              <Users size={20} aria-hidden="true" />
              <strong>Made for the household</strong>
              <span>Members get their own login and service access.</span>
            </div>
            <div>
              <Smartphone size={20} aria-hidden="true" />
              <strong>Installable PWA</strong>
              <span>Add it to your phone’s Home Screen and get push alerts.</span>
            </div>
            <div>
              <Activity size={20} aria-hidden="true" />
              <strong>Operator console</strong>
              <span>Usage analytics and account administration at /admin.</span>
            </div>
          </div>
        </main>

        <section className="landing-clients" aria-labelledby="install-options">
          <div className="landing-section-head">
            <div>
              <p className="eyebrow">Two clients, one gateway</p>
              <h2 id="install-options">Install the PWA or go native with SideStore.</h2>
            </div>
            <a className="landing-docs-link" href={IOS_DOCS_URL} target="_blank" rel="noreferrer">
              <BookOpen size={16} aria-hidden="true" />
              <span>iOS setup guide</span>
              <ArrowUpRight size={13} aria-hidden="true" />
            </a>
          </div>

          <div className="landing-client-grid">
            <article className="landing-client-card">
              <div className="landing-client-head">
                <span className="landing-client-icon">
                  <Smartphone size={20} aria-hidden="true" />
                </span>
                <div>
                  <span className="landing-client-kicker">Web app · fastest setup</span>
                  <h3>Installable PWA</h3>
                </div>
              </div>
              <p>
                Open this HTTPS gateway in Safari or Chrome, sign in, and add Hubblarr to your Home
                Screen. It stays current through the service worker and supports Web Push alerts on
                supported platforms.
              </p>
              <ol className="landing-client-steps">
                <li>Open your Hubblarr gateway URL.</li>
                <li>Choose Add to Home Screen or Install app.</li>
                <li>Launch from the Home Screen and enable notifications.</li>
              </ol>
              <div className="landing-client-links">
                <a href={PWA_DOCS_URL} target="_blank" rel="noreferrer">
                  PWA setup guide
                  <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              </div>
            </article>

            <article className="landing-client-card landing-client-card-ios">
              <div className="landing-client-head">
                <span className="landing-client-icon landing-client-icon-ios">
                  <Download size={20} aria-hidden="true" />
                </span>
                <div>
                  <span className="landing-client-kicker">Native SwiftUI · self-signed via SideStore</span>
                  <h3>iOS via SideStore</h3>
                </div>
              </div>
              <p>
                Prefer a native app? Set up SideStore with iloader and LocalDevVPN (no AltServer),
                add the source below or import the unsigned IPA, and sign it with your own Apple ID
                (no paid Apple Developer account required). The direct install adds Face ID lock,
                Keychain session, offline reads and local alerts. LiveContainer is an optional path
                for the 3-app free-account limit; Hubblarr inside it is untested on a physical
                device.
              </p>
              <div className="landing-source-block">
                <span>SideStore / LiveContainer source URL (AltStore-format)</span>
                <code>{IOS_SOURCE_URL}</code>
              </div>
              <p className="landing-alternatives">
                <strong>Alternatives:</strong>{' '}
                <a href={ALTSTORE_URL} target="_blank" rel="noreferrer">
                  AltStore
                </a>{' '}
                with AltServer,{' '}
                <a href={ILOADER_URL} target="_blank" rel="noreferrer">
                  iloader
                </a>{' '}
                desktop setup, or{' '}
                <a href={ILOADERX_URL} target="_blank" rel="noreferrer">
                  iLoader X
                </a>{' '}
                on-device bootstrapper (iOS 17.4+).
              </p>
              <div className="landing-client-links">
                <a href={IOS_SOURCE_URL} target="_blank" rel="noreferrer">
                  Open source JSON
                  <ArrowUpRight size={13} aria-hidden="true" />
                </a>
                <a href={RELEASES_URL} target="_blank" rel="noreferrer">
                  Download Hubblarr.ipa
                  <ArrowUpRight size={13} aria-hidden="true" />
                </a>
                <a href={IOS_DOCS_URL} target="_blank" rel="noreferrer">
                  iOS setup guide
                  <ArrowUpRight size={13} aria-hidden="true" />
                </a>
                <a href={SIDESTORE_DOCS_URL} target="_blank" rel="noreferrer">
                  SideStore install guide
                  <ArrowUpRight size={13} aria-hidden="true" />
                </a>
                <a href={LIVECONTAINER_DOCS_URL} target="_blank" rel="noreferrer">
                  LiveContainer docs
                  <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              </div>
            </article>
          </div>

          <div className="landing-flow" aria-label="PWA and SideStore installation alternatives">
            <div className="landing-flow-lane">
              <div className="landing-flow-lane-head">
                <span className="landing-flow-tag">PWA</span>
                <strong>Browser install</strong>
              </div>
              <div className="landing-flow-track">
                <span className="landing-flow-node">Gateway HTTPS URL</span>
                <span className="landing-flow-arrow" aria-hidden="true">→</span>
                <span className="landing-flow-node">Add to Home Screen</span>
                <span className="landing-flow-arrow" aria-hidden="true">→</span>
                <span className="landing-flow-node landing-flow-node-accent">Installed PWA</span>
              </div>
            </div>
            <div className="landing-flow-lane">
              <div className="landing-flow-lane-head">
                <span className="landing-flow-tag landing-flow-tag-ios">iOS · SideStore</span>
                <strong>Self-signing, with optional LiveContainer</strong>
              </div>
              <div className="landing-flow-track">
                <span className="landing-flow-node">AltStore-format source or IPA</span>
                <span className="landing-flow-arrow" aria-hidden="true">→</span>
                <span className="landing-flow-node">SideStore or LiveContainer</span>
                <span className="landing-flow-arrow" aria-hidden="true">→</span>
                <span className="landing-flow-node">Own Apple ID</span>
                <span className="landing-flow-arrow" aria-hidden="true">→</span>
                <span className="landing-flow-node landing-flow-node-accent">Native iOS app</span>
              </div>
            </div>
            <div className="landing-flow-merge">
              <span aria-hidden="true">↓</span>
              <span>Both clients use one private gateway over HTTPS</span>
            </div>
            <div className="landing-flow-gateway">
              <Server size={18} aria-hidden="true" />
              <div>
                <strong>Hubblarr gateway</strong>
                <span>Encrypted credentials · webhooks · Web Push · /api/*</span>
              </div>
              <span className="landing-flow-arrow" aria-hidden="true">→</span>
              <span className="landing-flow-services">
                Sonarr · Radarr · qBittorrent · SABnzbd · Seerr · ...
              </span>
            </div>
          </div>
        </section>

        <section className="landing-integrations" aria-labelledby="available-integrations">
          <div className="landing-section-head">
            <div>
              <p className="eyebrow">Integrated services</p>
              <h2 id="available-integrations">Your stack, all in one view.</h2>
            </div>
            <Button
              size="sm"
              variant="secondary"
              icon={<MessageSquarePlus size={16} />}
              onClick={openRequest}
            >
              Request an integration
            </Button>
          </div>

          <div className="landing-integration-groups">
            {LANDING_SERVICE_GROUPS.map(({ group, title, description, services }) => {
              const headingId = `landing-service-group-${group}`;
              return (
                <section
                  className="landing-integration-group"
                  key={group}
                  aria-labelledby={headingId}
                >
                  <div className="landing-integration-group-head">
                    <ServiceGroupIcon group={group} large />
                    <div>
                      <h3 id={headingId}>{title}</h3>
                      <p>{description}</p>
                    </div>
                    <span className="service-group-count" aria-hidden="true">
                      {services.length}
                    </span>
                  </div>
                  <div className="landing-integration-grid">
                    {services.map(({ type, description: serviceDescription }) => (
                      <div className="landing-integration" key={type}>
                        <ServiceIcon type={type} size={24} />
                        <div>
                          <strong>{SERVICE_META[type].label}</strong>
                          <span>{serviceDescription}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>

          <p className="landing-integration-note">
            Not seeing something you use? Send a request to the operator and it will land on the
            admin board.
          </p>
        </section>

        <ScreenshotGallery />

        <footer className="landing-footer">
          <div className="landing-footer-top">
            <p>© {new Date().getFullYear()} Giray Coşkun</p>
            <nav className="landing-footer-links" aria-label="Giray Coşkun links">
              <a href={GITHUB_URL} target="_blank" rel="noreferrer">
                <Github size={14} aria-hidden="true" />
                GitHub
              </a>
              <a href={LINKEDIN_URL} target="_blank" rel="noreferrer">
                <Linkedin size={14} aria-hidden="true" />
                LinkedIn
              </a>
              <a href={EMAIL_URL}>
                <Mail size={14} aria-hidden="true" />
                Email
              </a>
              <a href={DEMO_URL} target="_blank" rel="noreferrer">
                <Server size={14} aria-hidden="true" />
                hubblarr.vps.giraycoskun.dev
              </a>
            </nav>
          </div>
          <p className="landing-footer-legal">
            Hubblarr is provided as-is, without warranty or liability. Use it at your own risk.
          </p>
        </footer>
      </div>

      <Sheet
        open={requestOpen}
        onClose={closeRequest}
        title="Request an integration"
        footer={
          <>
            <Button variant="ghost" onClick={closeRequest}>
              Cancel
            </Button>
            <Button
              variant="primary"
              type="submit"
              form="integration-request-form"
              loading={request.isPending}
              disabled={message.trim().length < 3}
            >
              Send request
            </Button>
          </>
        }
      >
        <form id="integration-request-form" className="form-stack" onSubmit={submitRequest}>
          <label className="field">
            <span>What should Hubblarr support next?</span>
            <textarea
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              rows={5}
              minLength={3}
              maxLength={1000}
              required
              placeholder="For example: Lidarr for music libraries, or a different download client…"
            />
            <small>
              {message.length}/1000 · No account needed. Your message appears on the operator
              console.
            </small>
          </label>
          <label className="field">
            <span>Email (optional)</span>
            <input
              type="email"
              value={contact}
              onChange={(event) => setContact(event.target.value)}
              maxLength={200}
              autoComplete="email"
              placeholder="you@example.com"
            />
            <small>Only shared with the operator so they can follow up.</small>
          </label>
          {requestError ? (
            <p className="form-error" role="alert">
              {requestError}
            </p>
          ) : null}
        </form>
      </Sheet>
    </div>
  );
}
