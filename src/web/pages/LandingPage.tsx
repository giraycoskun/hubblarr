import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Download,
  Github,
  Linkedin,
  Mail,
  MessageSquarePlus,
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

const LANDING_INTEGRATIONS: { type: ServiceType; description: string }[] = [
  { type: 'sonarr', description: 'TV libraries and automation' },
  { type: 'radarr', description: 'Movie libraries and automation' },
  { type: 'qbittorrent', description: 'Torrent downloads' },
  { type: 'sabnzbd', description: 'Usenet downloads' },
  { type: 'seerr', description: 'Media requests and discovery' },
  { type: 'bazarr', description: 'Subtitle automation' },
  { type: 'prowlarr', description: 'Indexer management' },
  { type: 'jellyfin', description: 'Media server health' },
  { type: 'beszel', description: 'Server monitoring' }
];

const GITHUB_URL = 'https://github.com/giraycoskun/hubblarr';
const LINKEDIN_URL = 'https://www.linkedin.com/in/giraycoskun/';
const EMAIL_URL = 'mailto:giraycoskun.dev@gmail.com';
const DEMO_URL = 'https://hubblarr.vps.giraycoskun.dev';
const ALTSTORE_SOURCE_URL = 'https://raw.githubusercontent.com/giraycoskun/hubblarr/main/ios/altstore.json';
const RELEASES_URL = 'https://github.com/giraycoskun/hubblarr/releases';
const PWA_DOCS_URL = '/docs/pwa/';
const IOS_DOCS_URL = '/docs/native-ios/';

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
          <h1>A clear view of your media universe.</h1>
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
            <a className="btn btn-secondary btn-md" href={DEMO_URL} target="_blank" rel="noreferrer">
              <ArrowUpRight size={18} aria-hidden="true" />
              <span>Try demo</span>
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
              <Server size={18} aria-hidden="true" />
              <strong>One private gateway</strong>
              <span>Your upstream credentials stay on your server.</span>
            </div>
            <div>
              <Users size={18} aria-hidden="true" />
              <strong>Made for the household</strong>
              <span>Members get their own login and service access.</span>
            </div>
            <div>
              <Smartphone size={18} aria-hidden="true" />
              <strong>Installable PWA</strong>
              <span>Add it to your phone’s Home Screen and get push alerts.</span>
            </div>
            <div>
              <Activity size={18} aria-hidden="true" />
              <strong>Operator console</strong>
              <span>Usage analytics and account administration at /admin.</span>
            </div>
          </div>
        </main>

        <section className="landing-clients" aria-labelledby="install-options">
          <div className="landing-section-head">
            <div>
              <p className="eyebrow">Two clients, one gateway</p>
              <h2 id="install-options">Install the PWA or go native with AltStore.</h2>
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
                  <span className="landing-client-kicker">Native SwiftUI · self-signed alternative</span>
                  <h3>iOS via AltStore</h3>
                </div>
              </div>
              <p>
                Prefer a native app? Add the Hubblarr source to AltStore or SideStore, then install
                the unsigned IPA signed with your own Apple ID. No paid Apple Developer account is
                required. Includes Face ID lock, Keychain session, offline reads and local alerts.
              </p>
              <div className="landing-source-block">
                <span>AltStore / SideStore source URL</span>
                <code>{ALTSTORE_SOURCE_URL}</code>
              </div>
              <div className="landing-client-links">
                <a href={ALTSTORE_SOURCE_URL} target="_blank" rel="noreferrer">
                  Open source JSON
                  <ArrowUpRight size={13} aria-hidden="true" />
                </a>
                <a href={RELEASES_URL} target="_blank" rel="noreferrer">
                  Download Hubblarr.ipa
                  <ArrowUpRight size={13} aria-hidden="true" />
                </a>
                <a href={IOS_DOCS_URL} target="_blank" rel="noreferrer">
                  AltStore and self-signing guide
                  <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              </div>
            </article>
          </div>

          <div className="landing-flow" aria-label="PWA and AltStore installation alternatives">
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
                <span className="landing-flow-tag landing-flow-tag-ios">iOS alternative</span>
                <strong>AltStore self-signing</strong>
              </div>
              <div className="landing-flow-track">
                <span className="landing-flow-node">AltStore source</span>
                <span className="landing-flow-arrow" aria-hidden="true">→</span>
                <span className="landing-flow-node">Unsigned IPA</span>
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
              <p className="eyebrow">Available integrations</p>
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

          <div className="landing-integration-grid">
            {LANDING_INTEGRATIONS.map(({ type, description }) => (
              <div className="landing-integration" key={type}>
                <ServiceIcon type={type} size={19} />
                <div>
                  <strong>{SERVICE_META[type].label}</strong>
                  <span>{description}</span>
                </div>
              </div>
            ))}
          </div>

          <p className="landing-integration-note">
            Not seeing something you use? Send a request to the operator and it will land on the
            admin board.
          </p>
        </section>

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
