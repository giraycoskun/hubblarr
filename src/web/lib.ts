import { ApiError } from './api';
import type { CalendarEntry } from '../shared/types';

export function errorText(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong';
}

export function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return 'Late night';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function dayLabel(value: string): string {
  const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  if (Number.isNaN(date.getTime())) return value;
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const targetKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  if (targetKey === todayKey) return 'Today';
  const tomorrow = new Date(today.getTime() + 86_400_000);
  const tomorrowKey = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
  if (targetKey === tomorrowKey) return 'Tomorrow';
  return new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(date);
}

export function monthShort(value: string): string {
  const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, { month: 'short' }).format(date);
}

export function dayNumber(value: string): string {
  const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, { day: 'numeric' }).format(date);
}

export function shortDate(value: string): string {
  const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date);
}

const releaseKindLabels: Record<NonNullable<CalendarEntry['dateKind']>, string> = {
  digital: 'Digital',
  physical: 'Physical',
  cinemas: 'Cinemas'
};

export function calendarDateLabel(date: string, kind?: CalendarEntry['dateKind']): string {
  const label = kind ? releaseKindLabels[kind] : undefined;
  return label ? `${label} · ${shortDate(date)}` : shortDate(date);
}

export function seasonEpisode(season?: number, episode?: number): string | undefined {
  if (season === undefined) return undefined;
  if (episode === undefined) return `Season ${season}`;
  return `S${season} · E${episode}`;
}

