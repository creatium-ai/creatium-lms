import type { AdminMenuEntry } from './menu';

const PLATFORM = 'platform.manage';

/** The person's own page. It opens from their picture and is not one of the Settings pages. */
export const ACCOUNT_PATH = '/admin/settings/account';
/** Questions to whoever runs the LMS. It opens from the picture too, where there is a help address. */
export const HELP_PATH = '/admin/help';

/**
 * The pages behind the person's picture, then the Settings pages in the order of the tabs that list them. A new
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
    key: 'help',
    label: 'Get help',
    path: HELP_PATH,
    icon: 'help',
    permission: PLATFORM,
    fromPicture: true,
    summary: 'Ask the people who run this LMS.',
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
    key: 'email',
    label: 'Email',
    path: '/admin/settings/email',
    icon: 'inbox',
    permission: PLATFORM,
    section: 'settings',
    tab: 'company',
    summary: 'The account that sends invites and other email.',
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
    label: 'MCP',
    path: '/admin/settings/mcp',
    icon: 'chip',
    permission: PLATFORM,
    section: 'settings',
    tab: 'connections',
    summary: 'Manage how learners connect external tools to their learning data.',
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
