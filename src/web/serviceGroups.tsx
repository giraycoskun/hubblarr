import { Activity, Clapperboard, Download, MonitorPlay, Plug, type LucideIcon } from 'lucide-react';
import {
  SERVICE_GROUPS,
  SERVICE_GROUP_META,
  SERVICE_META,
  type ServiceGroup,
  type ServiceType
} from '../shared/types';

const SERVICE_GROUP_ICONS: Record<ServiceGroup, LucideIcon> = {
  media: MonitorPlay,
  arr: Clapperboard,
  downloads: Download,
  integrations: Plug,
  monitoring: Activity
};

export interface ServiceGroupSection<T> {
  group: ServiceGroup;
  title: string;
  description: string;
  services: T[];
}

export function groupServices<T>(
  items: T[],
  typeOf: (item: T) => ServiceType
): ServiceGroupSection<T>[] {
  return SERVICE_GROUPS.map((group) => ({
    group,
    ...SERVICE_GROUP_META[group],
    services: items.filter((item) => SERVICE_META[typeOf(item)].group === group)
  })).filter((section) => section.services.length > 0);
}

export function ServiceGroupIcon({
  group,
  large = false
}: {
  group: ServiceGroup;
  large?: boolean;
}) {
  const Icon = SERVICE_GROUP_ICONS[group];
  return (
    <span
      className={`service-group-icon service-group-icon-${group}${large ? ' service-group-icon-large' : ''}`}
      aria-hidden="true"
    >
      <Icon size={large ? 17 : 14} />
    </span>
  );
}
