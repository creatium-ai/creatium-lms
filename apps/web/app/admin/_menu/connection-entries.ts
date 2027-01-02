import type { AdminMenuEntry } from './menu';

const PLATFORM = 'platform.manage';

/** The pages of the tab Connections, in its order. */
export const CONNECTION_ENTRIES: readonly AdminMenuEntry[] = [
  {
    key: 'connectors',
    label: 'Connectors',
    path: '/admin/settings/connectors',
    icon: 'plug',
    permission: 'context.manage',
    section: 'settings',
    tab: 'connections',
    summary: 'The tools this LMS reads from, and what it may share with them.',
  },
  {
    key: 'mcp',
    label: 'Claude and ChatGPT',
    path: '/admin/settings/mcp',
    icon: 'chip',
    permission: PLATFORM,
    section: 'settings',
    tab: 'connections',
    summary: 'Choose which of them people may connect to this LMS.',
  },
  {
    key: 'meetings',
    label: 'Online meetings',
    path: '/admin/settings/meetings',
    icon: 'talk',
    permission: PLATFORM,
    section: 'settings',
    tab: 'connections',
    summary: 'Your own BigBlueButton server, for classroom sessions online.',
  },
  {
    key: 'outside-tools',
    label: 'Outside tools',
    path: '/admin/settings/outside-tools',
    icon: 'openOut',
    permission: PLATFORM,
    section: 'settings',
    tab: 'connections',
    summary: 'Learning tools outside this LMS that a course can open, and what each may know.',
  },
  {
    key: 'webhooks',
    label: 'Webhooks',
    path: '/admin/settings/webhooks',
    icon: 'send',
    permission: PLATFORM,
    section: 'settings',
    tab: 'connections',
    summary: 'Tell another system when a course is given or finished.',
  },
];
