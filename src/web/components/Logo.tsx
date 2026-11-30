import { useId } from 'react';

export function Logo({ size = 32 }: { size?: number }) {
  const rawId = useId().replace(/[^a-zA-Z0-9]/g, '');
  const gradient = `logo-gradient-${rawId}`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="logo">
      <defs>
        <linearGradient id={gradient} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop stopColor="#7ef2d4" />
          <stop offset="0.55" stopColor="#3dd6c0" />
          <stop offset="1" stopColor="#7c8cf8" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="17" fill={`url(#${gradient})`} />
      <rect x="14" y="17" width="36" height="7.5" rx="3.75" fill="#071311" opacity="0.92" />
      <rect x="14" y="29.5" width="26" height="7.5" rx="3.75" fill="#071311" opacity="0.8" />
      <rect x="14" y="42" width="16" height="7.5" rx="3.75" fill="#071311" opacity="0.68" />
      <circle cx="49" cy="46" r="4" fill="#071311" opacity="0.9" />
    </svg>
  );
}
