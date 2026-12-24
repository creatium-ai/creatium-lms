import type { AdminMenuEntry } from './menu';

const PLATFORM = 'platform.manage';

/** The tabs under Settings, in their order. The first one a person may open is where it starts. */
export const SETTINGS_ENTRIES: readonly AdminMenuEntry[] = [
  {
    key: 'account',
    label: 'Your account',
    path: '/admin/settings/account',
    icon: 'key',
    permission: null,
    section: 'settings',
    summary: 'How you sign in.',
  },
  {
    key: 'general',
    label: 'Company',
    path: '/admin/settings/general',
    icon: 'cog',
    permission: PLATFORM,
    section: 'settings',
    summary: 'What your company is called.',
  },
  {
    key: 'connectors',
    label: 'Connectors',
    path: '/admin/settings/connectors',
    icon: 'sliders',
    permission: 'context.manage',
    section: 'settings',
    summary: 'The tools this LMS reads from, and what it may share with them.',
  },
  {
    key: 'mcp',
    label: 'MCP',
    path: '/admin/settings/mcp',
    icon: 'sliders',
    permission: PLATFORM,
    section: 'settings',
    summary: 'Manage how learners connect external tools to their learning data.',
  },
  {
    key: 'outside-tools',
    label: 'Outside tools',
    path: '/admin/settings/outside-tools',
    icon: 'expand',
    permission: PLATFORM,
    section: 'settings',
    summary: 'Learning tools outside this LMS that a course can open, and what each may know.',
  },
  {
    key: 'sign-in',
    label: 'Sign-in',
    path: '/admin/settings/sign-in',
    icon: 'key',
    // The sync tokens on it still need `platform.manage` (settings/sign-in/_state/load.ts).
    permission: 'roles.manage',
    section: 'settings',
    summary: 'How people sign in: with your company account or a password.',
  },
  {
    key: 'ai',
    label: 'AI provider',
    path: '/admin/settings/ai',
    icon: 'chat',
    permission: PLATFORM,
    section: 'settings',
    summary: 'Whose AI your AI features use, and its key.',
  },
  {
    key: 'ai-coach',
    label: 'AI coach',
    path: '/admin/settings/ai-coach',
    icon: 'chat',
    permission: 'org.manage',
    section: 'settings',
    summary: 'The coach your people see on every learning page.',
  },
  {
    key: 'audit',
    label: 'Audit log',
    path: '/admin/settings/audit-log',
    icon: 'clock',
    permission: 'audit.read',
    section: 'settings',
    summary: 'A record of who changed what, and when.',
  },
];
