import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useState } from 'react';
import { AlertTriangle, Activity, Captions, Clapperboard, Download, HeartPulse, Inbox, MessagesSquare, MonitorPlay, RefreshCw, Search, Tv } from 'lucide-react';
import type { ServiceStatus, ServiceType } from '../../shared/types';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  icon,
  children,
  className = '',
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      className={`btn btn-${variant} btn-${size} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Spinner /> : icon}
      {children ? <span>{children}</span> : null}
    </button>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  children: ReactNode;
}

export function IconButton({ label, children, className = '', ...props }: IconButtonProps) {
  return (
    <button type="button" className={`icon-btn ${className}`} aria-label={label} title={label} {...props}>
      {children}
    </button>
  );
}

export function DevelopmentFlag() {
  return (
    <span className="deployment-flag" title="Development deployment">
      DEV
    </span>
  );
}

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  icon,
  action
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div className="page-head-copy">
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <div className="page-head-title-row">
          {icon ? <span className="page-head-icon">{icon}</span> : null}
          <h1>{title}</h1>
        </div>
        {subtitle ? <p className="page-subtitle">{subtitle}</p> : null}
      </div>
      {action ? <div className="page-head-action">{action}</div> : null}
    </header>
  );
}

export function SectionHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="section-head">
      <h2>{title}</h2>
      {action}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  message,
  action
}: {
  icon: ReactNode;
  title: string;
  message: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon" aria-hidden="true">
        {icon}
      </div>
      <h2>{title}</h2>
      <p>{message}</p>
      {action ? <div className="empty-action">{action}</div> : null}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="error-banner" role="alert">
      <AlertTriangle size={18} aria-hidden="true" />
      <p>{message}</p>
      {onRetry ? (
        <IconButton label="Retry" onClick={onRetry}>
          <RefreshCw size={17} />
        </IconButton>
      ) : null}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />;
}

export function ProgressBar({ value, tone = 'accent' }: { value: number; tone?: 'accent' | 'warn' | 'danger' }) {
  const percent = Math.max(0, Math.min(100, value * 100));
  return (
    <div
      className={`progress-track progress-${tone}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
    >
      <span style={{ width: `${percent}%` }} />
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`switch ${checked ? 'switch-on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={option.value === value ? 'selected' : ''}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

const SERVICE_ICONS: Record<ServiceType, typeof Tv> = {
  sonarr: Tv,
  radarr: Clapperboard,
  qbittorrent: Download,
  sabnzbd: Inbox,
  seerr: MessagesSquare,
  bazarr: Captions,
  prowlarr: Search,
  jellyfin: MonitorPlay,
  beszel: Activity,
  'uptime-kuma': HeartPulse
};

export function ServiceIcon({ type, size = 18 }: { type: ServiceType; size?: number }) {
  const Icon = SERVICE_ICONS[type];
  return (
    <span className={`service-icon service-icon-${type}`} aria-hidden="true">
      <Icon size={size} />
    </span>
  );
}

export function StatusDot({ status, label }: { status: ServiceStatus; label?: string }) {
  return (
    <span className={`status status-${status}`} title={label}>
      <span className="status-dot" aria-hidden="true" />
      <span>{label ?? (status === 'ok' ? 'Online' : status === 'error' ? 'Offline' : 'Unknown')}</span>
    </span>
  );
}

export function Poster({
  src,
  title,
  className = ''
}: {
  src?: string;
  title: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const initials = title
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
  return (
    <div className={`poster ${className}`}>
      {src && !failed ? (
        <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
      ) : (
        <div className="poster-fallback" aria-hidden="true">
          <span>{initials || '?'}</span>
        </div>
      )}
    </div>
  );
}

export function KeyValue({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="kv">
      <span className="kv-label">{label}</span>
      <span className="kv-value">{value}</span>
    </div>
  );
}

export function LoadingScreen({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="loading-screen">
      <Spinner />
      <p>{label}</p>
    </div>
  );
}
