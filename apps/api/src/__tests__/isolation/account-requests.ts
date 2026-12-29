import { at, PICTURE } from './request-fixtures.js';
import type { Things } from './things.js';
const iconPath = ({ iconVersion }: Things) => '/admin/brand/icon?version=' + iconVersion;
const versionedIconPath = ({ iconVersion }: Things) =>
  '/admin/brand/v2/icon?version=' + iconVersion;
const ICON = {
  contentType: 'image/png',
  data: 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAO0lEQVRIiWMQCIyiKWIYtSBwNIiiRlORwGhGixotKgRGS9PA0QpHYLTKDBxtVUSNNrwCR5uOUYO6dQ0ArcrsHzo3N5EAAAAASUVORK5CYII=',
};
/** A name that can never exist, so nothing is asked of anybody. */
const NO_WEBSITE = () => ({ address: 'website.invalid' });
const CSV = Buffer.from('email,name\nnew@example.test,New\n');
export const accountRequests = {
  'GET /me': at(() => '/me'),
  'GET /me/lms': at(() => '/me/lms'),
  'POST /me/lms': at(
    () => '/me/lms',
    () => ({ name: 'New LMS', slug: 'new-lms' }),
  ),
  'GET /me/profile': at(() => '/me/profile'),
  'GET /me/name': at(() => '/me/name'),
  'PUT /me/name': at(
    () => '/me/name',
    () => ({ displayName: 'New name' }),
  ),
  'GET /me/calendar-link': at(() => '/me/calendar-link'),
  'POST /me/calendar-link': at(() => '/me/calendar-link'),
  'DELETE /me/calendar-link': at(() => '/me/calendar-link'),
  'GET /me/sign-in': at(() => '/me/sign-in'),
  'PUT /me/password': at(
    () => '/me/password',
    () => ({ password: 'a made-up password' }),
  ),
  'PUT /me/two-step': at(() => '/me/two-step'),
  'DELETE /me/two-step': at(() => '/me/two-step'),
  'DELETE /me/google': at(() => '/me/google'),
  'GET /me/consents': at(() => '/me/consents'),
  'PUT /me/consents/:source': at(
    () => '/me/consents/crm',
    () => ({ granted: false, noticeVersion: 'v2' }),
  ),
  'GET /admin/learners/:userId/profile': at((a) => `/admin/learners/${a.person}/profile`),
  'GET /people': [at(() => '/people'), at(() => '/people?q=example')],
  'GET /roles/export': at(() => '/roles/export'),
  'GET /people/:id': at((a) => `/people/${a.person}`),
  'GET /people/:id/data-export': at((a) => `/people/${a.person}/data-export`),
  'GET /me/data-export': at(() => '/me/data-export'),
  'POST /people': at(
    () => '/people',
    () => ({ email: 'new@example.test', displayName: 'New' }),
  ),
  'PATCH /people/:id': at(
    (a) => `/people/${a.person}`,
    () => ({ displayName: 'New' }),
  ),
  'POST /people/:id/deactivate': at((a) => `/people/${a.person}/deactivate`),
  'POST /people/:id/reactivate': at((a) => `/people/${a.person}/reactivate`),
  'PUT /people/:id/roles/:role': at((a) => `/people/${a.person}/roles/author`),
  'DELETE /people/:id/roles/:role': at((a) => `/people/${a.person}/roles/author`),
  'GET /people/:id/unit-roles': at((a) => `/people/${a.person}/unit-roles`),
  'POST /people/import/check': at(
    () => '/people/import/check',
    () => CSV,
    'text/csv',
  ),
  'POST /people/import': at(
    () => '/people/import',
    () => CSV,
    'text/csv',
  ),
  'POST /invites': at(
    () => '/invites',
    (a) => ({ emails: ['new@example.test'], role: 'manager', unitId: a.unit }),
  ),
  'POST /people/:id/invite/resend': at((a) => `/people/${a.person}/invite/resend`),
  'POST /people/:id/invite/cancel': at((a) => `/people/${a.person}/invite/cancel`),
};

export const setupRequests = {
  'GET /admin/setup': at(() => '/admin/setup'),
  'PUT /admin/setup': at(
    () => '/admin/setup',
    () => ({
      name: 'New name',
      choices: { signIn: 'password', people: 'csv', content: 'empty' },
      version: 0,
    }),
  ),
  'GET /me/brand': at(() => '/me/brand'),
  'GET /me/brand/logo': at(() => '/me/brand/logo'),
  'GET /me/brand/background': at(() => '/me/brand/background'),
  'PUT /admin/brand/logo': at(
    () => '/admin/brand/logo',
    () => PICTURE,
  ),
  'DELETE /admin/brand/logo': at(() => '/admin/brand/logo'),
  'PUT /admin/brand/background': at(
    () => '/admin/brand/background',
    () => PICTURE,
  ),
  'DELETE /admin/brand/background': at(() => '/admin/brand/background'),
  'GET /me/brand/sign-in': at(() => '/me/brand/sign-in'),
  'PUT /admin/brand/sign-in': at(
    () => '/admin/brand/sign-in',
    () => PICTURE,
  ),
  'DELETE /admin/brand/sign-in': at(() => '/admin/brand/sign-in'),
  'GET /me/brand/icon': at(() => '/me/brand/icon'),
  'PUT /admin/brand/icon': at(iconPath, () => ICON),
  'DELETE /admin/brand/icon': at(iconPath),
  'PUT /admin/brand/v2/icon': at(versionedIconPath, () => ICON),
  'DELETE /admin/brand/v2/icon': at(versionedIconPath),
  'GET /me/brand/admin-home': at(() => '/me/brand/admin-home'),
  'PUT /admin/brand/admin-home': at(
    () => '/admin/brand/admin-home',
    () => PICTURE,
  ),
  'DELETE /admin/brand/admin-home': at(() => '/admin/brand/admin-home'),
  'PUT /admin/brand/look': at(
    () => '/admin/brand/look',
    () => ({ mainColor: '#123456', accentColor: '#654321' }),
  ),
  'PUT /admin/brand/theme': at(
    () => '/admin/brand/theme',
    () => ({ theme: 'paper' }),
  ),
  'POST /admin/brand/website': at(() => '/admin/brand/website', NO_WEBSITE),
  'POST /admin/brand/website/pictures': at(() => '/admin/brand/website/pictures', NO_WEBSITE),
  'GET /me/ai-coach': at(() => '/me/ai-coach'),
  'GET /me/ai-coach/picture': at(() => '/me/ai-coach/picture'),
  'PUT /admin/ai-coach': at(
    () => '/admin/ai-coach',
    () => ({ isOn: false, name: 'New', url: null }),
  ),
  'PUT /admin/ai-coach/picture': at(
    () => '/admin/ai-coach/picture',
    () => PICTURE,
  ),
  'DELETE /admin/ai-coach/picture': at(() => '/admin/ai-coach/picture'),
};
