import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  BellRing,
  CheckCheck,
  CheckCircle2,
  FlaskConical,
  HeartPulse,
  LibraryBig,
  PackageMinus,
  PackagePlus,
  RefreshCw,
  Settings
} from 'lucide-react';
import type { NotificationCategory, NotificationItem } from '../../shared/types';
import { formatDate } from '../../shared/format';
import { api } from '../api';
import { errorText } from '../lib';
import { useToast } from '../components/Toast';
import {
  Button,
  EmptyState,
  ErrorBanner,
  PageHeader,
  Segmented,
  Skeleton
} from '../components/ui';

const CATEGORY_LABEL: Record<NotificationCategory, string> = {
  library: 'Library',
  health: 'Health',
  test: 'Test'
};

function notificationIcon(
  item: NotificationItem
): { Icon: typeof Bell; tone: NotificationCategory | 'library-removed' | 'health-ok' } {
  const text = `${item.eventType} ${item.title}`.toLowerCase();
  if (item.category === 'library') {
    if (text.includes('upgrad')) {
      return { Icon: RefreshCw, tone: 'library' };
    }
    if (text.includes('delete') || text.includes('remove')) {
      return { Icon: PackageMinus, tone: 'library-removed' };
    }
    if (text.includes('add') || text.includes('download') || text.includes('import')) {
      return { Icon: PackagePlus, tone: 'library' };
    }
    return { Icon: LibraryBig, tone: 'library' };
  }
  if (item.category === 'health') {
    if (text.includes('restor') || text.includes('recover')) {
      return { Icon: CheckCircle2, tone: 'health-ok' };
    }
    return { Icon: HeartPulse, tone: 'health' };
  }
  return { Icon: FlaskConical, tone: 'test' };
}

function NotificationRow({
  item,
  onOpen
}: {
  item: NotificationItem;
  onOpen: (item: NotificationItem) => void;
}) {
  const { Icon, tone } = notificationIcon(item);
  return (
    <button type="button" className={`notification-row ${item.readAt ? '' : 'unread'}`} onClick={() => onOpen(item)}>
      <span className={`notification-icon notification-icon-${tone}`} aria-hidden="true">
        <Icon size={17} />
      </span>
      <span className="notification-copy">
        <span className="notification-title">
          {item.title}
          {!item.readAt ? <span className="unread-dot" aria-label="Unread" /> : null}
        </span>
        <span className="notification-body">{item.body}</span>
        <span className="notification-meta">
          {CATEGORY_LABEL[item.category]}
          {item.serviceName ? ` · ${item.serviceName}` : ''} ·{' '}
          {formatDate(item.createdAt, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
        </span>
      </span>
    </button>
  );
}

export function InboxPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const notifications = useQuery({ queryKey: ['notifications', 'inbox'], queryFn: () => api.notifications(100) });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  const markRead = useMutation({
    mutationFn: (id: string) => api.markNotificationRead(id),
    onSuccess: invalidate,
    onError: (reason) => toast.show(errorText(reason), 'error')
  });

  const markAll = useMutation({
    mutationFn: api.markAllNotificationsRead,
    onSuccess: (result) => {
      toast.show(`Marked ${result.updated} notification${result.updated === 1 ? '' : 's'} as read`, 'success');
      invalidate();
    },
    onError: (reason) => toast.show(errorText(reason), 'error')
  });

  const open = (item: NotificationItem) => {
    if (!item.readAt) markRead.mutate(item.id);
    if (item.url.startsWith('/')) navigate(item.url);
  };

  const items = (notifications.data?.items ?? []).filter((item) => filter === 'all' || !item.readAt);
  const unread = notifications.data?.unread ?? 0;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Inbox"
        title="Notifications"
        subtitle={unread > 0 ? `${unread} unread alert${unread === 1 ? '' : 's'} from your stack` : 'You are all caught up'}
        action={
          <Button
            variant="ghost"
            size="sm"
            icon={<CheckCheck size={16} />}
            disabled={unread === 0}
            loading={markAll.isPending}
            onClick={() => markAll.mutate()}
          >
            Mark all read
          </Button>
        }
      />

      <div className="inbox-toolbar">
        <Segmented
          label="Notification filter"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'unread', label: `Unread${unread ? ` (${unread})` : ''}` }
          ]}
        />
        <Link to="/settings/notifications" className="text-link inbox-settings-link">
          <Settings size={14} /> Settings
        </Link>
      </div>

      {notifications.isPending ? (
        <div className="stack">
          <Skeleton className="card-skeleton" />
          <Skeleton className="card-skeleton" />
        </div>
      ) : notifications.isError ? (
        <ErrorBanner message={errorText(notifications.error)} onRetry={() => void notifications.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={filter === 'unread' ? <Bell size={30} /> : <BellRing size={30} />}
          title={filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
          message={
            filter === 'unread'
              ? 'Everything is read. Library changes from Sonarr and Radarr, service health problems and test events will appear here.'
              : 'The gateway checks every enabled service for access or health problems and watches Sonarr and Radarr libraries for additions, deletions and upgrades. Those events land here and on your registered devices.'
          }
        />
      ) : (
        <div className="notification-list">
          {items.map((item) => (
            <NotificationRow key={item.id} item={item} onOpen={open} />
          ))}
        </div>
      )}
    </div>
  );
}
