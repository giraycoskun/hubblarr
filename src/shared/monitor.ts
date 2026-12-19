export const SERIES_MONITORS = [
  'all',
  'future',
  'missing',
  'existing',
  'recent',
  'pilot',
  'firstSeason',
  'lastSeason',
  'monitorSpecials',
  'unmonitorSpecials',
  'none'
] as const;

export type SeriesMonitor = (typeof SERIES_MONITORS)[number];

export const SERIES_MONITOR_OPTIONS: {
  value: SeriesMonitor;
  label: string;
  description: string;
}[] = [
  {
    value: 'all',
    label: 'All Episodes',
    description: 'Monitor every available episode and all future episodes.'
  },
  {
    value: 'future',
    label: 'Future Episodes',
    description: 'Monitor episodes that have not aired yet across all seasons.'
  },
  {
    value: 'missing',
    label: 'Missing Episodes',
    description: 'Monitor episodes without files or that have not aired yet.'
  },
  {
    value: 'existing',
    label: 'Existing Episodes',
    description: 'Monitor episodes that already have files.'
  },
  {
    value: 'recent',
    label: 'Recent Episodes',
    description: 'Monitor episodes aired in the last 90 days and future episodes.'
  },
  {
    value: 'pilot',
    label: 'Pilot Episode',
    description: 'Only monitor the first episode of the first season.'
  },
  {
    value: 'firstSeason',
    label: 'First Season Only',
    description: 'Monitor all episodes of the first season only.'
  },
  {
    value: 'lastSeason',
    label: 'Last Season Only',
    description: 'Monitor all episodes of the latest season.'
  },
  {
    value: 'monitorSpecials',
    label: 'Monitor Specials',
    description: 'Monitor special episodes without changing other episodes.'
  },
  {
    value: 'unmonitorSpecials',
    label: 'Unmonitor Specials',
    description: 'Unmonitor special episodes without changing other episodes.'
  },
  {
    value: 'none',
    label: 'None',
    description: 'Do not monitor any episodes.'
  }
];
