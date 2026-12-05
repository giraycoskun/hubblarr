import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Server,
  ShieldCheck,
  Smartphone,
  Users
} from 'lucide-react';
import { Logo } from '../components/Logo';
import { Button } from '../components/ui';
import { APP_PRERELEASE, APP_VERSION } from '../../shared/version';

export function LandingPage({
  onSignIn,
  onCreateAccount
}: {
  onSignIn: () => void;
  onCreateAccount: () => void;
}) {
  return (
    <div className="landing-shell">
      <div className="auth-orb auth-orb-one" aria-hidden="true" />
      <div className="auth-orb auth-orb-two" aria-hidden="true" />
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
          <p className="eyebrow">Self-hosted media, in focus</p>
          <h1>A clearer view of your media universe.</h1>
          <p className="landing-lede">
            Named after the Hubble telescope and the <em>*arr</em> apps it brings together,
            Hubblarr is one self-hosted gateway and installable web app for Sonarr, Radarr,
            qBittorrent, SABnzbd, Seerr and the rest of your stack.
          </p>

          <div className="landing-actions">
            <Button variant="primary" icon={<ArrowRight size={18} />} onClick={onCreateAccount}>
              Create account
            </Button>
            <Button variant="secondary" onClick={onSignIn}>
              Sign in
            </Button>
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

        <p className="auth-foot">
          <ShieldCheck size={15} aria-hidden="true" /> Runs on your server. Credentials stay in your stack.
        </p>
      </div>
    </div>
  );
}
