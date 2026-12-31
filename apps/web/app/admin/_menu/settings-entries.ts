import type { AdminMenuEntry } from './menu';

const PLATFORM = 'platform.manage';

/** The person's own page. It opens from their picture and is not one of the Settings pages. */
export const ACCOUNT_PATH = '/admin/settings/account';
/** Where a person connects an assistant. It opens from their picture too. */
export const CONNECT_PATH = '/admin/connect';

/**
 * The person's own pages, then the Settings pages in the order of the tabs that list them. A new
 * page needs an entry here, its `tab`, and, when it has a value to show, a line in
 * `(shell)/settings/_rows/states.ts`.
 */
export const SETTINGS_ENTRIES: readonly AdminMenuEntry[] = [
  {
    key: 'account',
    label: 'Your account',
    path: ACCOUNT_PATH,
    icon: 'lock',
    permission: null,
    fromPicture: true,
    summary: 'How you sign in.',
  },
  {
    key: 'connect',
    label: 'Claude and ChatGPT',
    path: CONNECT_PATH,
    icon: 'sparkle',
    permission: null,
    fromPicture: true,
    summary: 'Connect an assistant of your own.',
  },
  {
    key: 'general',
    label: 'Company name',
    rowLabel: 'Name',
    path: '/admin/settings/general',
    icon: 'building',
    permission: PLATFORM,
    section: 'settings',
    tab: 'company',
    summary: 'What your company is called.',
  },
  {
    key: 'people-fields',
    label: 'Fields for people',
    path: '/admin/settings/people-fields',
    icon: 'users',
    permission: 'org.manage',
    section: 'settings',
    tab: 'company',
    summary: 'What your company keeps about people besides their name, email, team and role.',
  },
  {
    key: 'email',
    label: 'Email',
    path: '/admin/settings/email',
    icon: 'inbox',
    permission: PLATFORM,
    section: 'settings',
    tab: 'company',
    summary: 'How email is sent, and emails about courses.',
  },
  {
    key: 'notifications',
    label: 'Notifications',
    path: '/admin/settings/notifications',
    icon: 'bell',
    permission: PLATFORM,
    section: 'settings',
    tab: 'company',
    summary: 'Send a message to learners now or later.',
  },
  {
    key: 'audit',
    label: 'Audit log',
    path: '/admin/settings/audit-log',
    icon: 'clock',
    permission: 'audit.read',
    section: 'settings',
    tab: 'company',
    summary: 'A record of who changed what, and when.',
  },
  {
    key: 'sign-in',
    label: 'Sign-in',
    path: '/admin/settings/sign-in',
    icon: 'key',
    // The sync tokens on it still need `platform.manage` (settings/sign-in/_state/load.ts).
    permission: 'roles.manage',
    section: 'settings',
    tab: 'sign-in',
    summary: 'How people sign in: with your company account or a password.',
  },
  {
    key: 'ai',
    label: 'AI provider',
    path: '/admin/settings/ai',
    icon: 'sparkle',
    permission: PLATFORM,
    section: 'settings',
    tab: 'ai',
    summary: 'Whose AI your AI features use, and its key.',
  },
  {
    key: 'ai-coach',
    label: 'AI coach',
    path: '/admin/settings/ai-coach',
    icon: 'talk',
    permission: 'org.manage',
    section: 'settings',
    tab: 'ai',
    summary: 'The coach your people see on every learning page.',
  },
  {
    key: 'creatium',
    label: 'Creatium',
    path: '/admin/settings/creatium',
    icon: 'bookOpen',
    permission: PLATFORM,
    section: 'settings',
    tab: 'ai',
    summary: 'Your company’s Creatium account, which makes courses with AI.',
  },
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
    key: 'outside-tools',
    label: 'Outside tools',
    path: '/admin/settings/outside-tools',
    icon: 'openOut',
    permission: PLATFORM,
    section: 'settings',
    tab: 'connections',
    summary: 'Learning tools outside this LMS that a course can open, and what each may know.',
  },
];
