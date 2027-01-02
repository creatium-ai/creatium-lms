import type { AdminMenuEntry } from './menu';

/** The person's own page. It opens from their picture and is not one of the Settings pages. */
export const ACCOUNT_PATH = '/admin/settings/account';
/** Where a person connects an assistant. It opens from their picture too. */
export const CONNECT_PATH = '/admin/connect';

/** The person's own pages. */
export const OWN_ENTRIES: readonly AdminMenuEntry[] = [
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
];
