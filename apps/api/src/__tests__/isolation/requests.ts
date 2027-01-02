import { ENTRY_FIELDS, RIGHT_OPTION } from '@open-lms/db/testing';
import { seenKey as assignKey } from '../../assign-file/assignments.js';
import { type Judged } from '../../assign-file/judge.js';
import { createHash } from 'node:crypto';
import { readCalendarFile } from '../../calendar/import/read-file.js';
import { listKey } from '../../enrolment-list/changes.js';
import { type Weighed } from '../../enrolment-list/weigh.js';
import { seenKey } from '../../course-spreadsheet/checked.js';
import { seenKey as giveKey } from '../../give-courses/weigh.js';
import { type Ask } from './two-organisations.js';
import { anAddonFile } from '../addon-file.js';
import { DELETION, ENTRY_SEEN, JOIN_CODE, REMOVAL, type Things } from './things.js';

type With = Ask['with'];

const at =
  (path: (ids: Things) => string, body?: (ids: Things) => object | string, type?: string): With =>
  (ids) => ({ path: path(ids), ...(body && { body: body(ids) }), type });

const LINK = { kind: 'link', url: 'https://learn.example.test/a' };
/** Parts of another course for the course with modules. */
const PARTS = { fromRevision: 0, revision: 0, wasPublished: true };
const partsPath = (a: Things) => `/courses/${a.dividedCourse}/modules/${a.module}/parts`;
// A course without modules has no place for a part, and says so once the part was found.
const NO_MODULE = crypto.randomUUID();
const noPlacePath = (a: Things) => `/courses/${a.course}/modules/${NO_MODULE}/parts`;
const NEW_ITEM = { title: 'New', content: { ...LINK } };
const NEW_QUESTION = { kind: 'text', text: 'New', accepted: ['Yes'] };
const iconPath = ({ iconVersion }: Things) => '/admin/brand/icon?version=' + iconVersion;
const versionedIconPath = ({ iconVersion }: Things) =>
  '/admin/brand/v2/icon?version=' + iconVersion;
const ICON = {
  contentType: 'image/png',
  data: 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAO0lEQVRIiWMQCIyiKWIYtSBwNIiiRlORwGhGixotKgRGS9PA0QpHYLTKDBxtVUSNNrwCR5uOUYO6dQ0ArcrsHzo3N5EAAAAASUVORK5CYII=',
};
const PICTURE = { contentType: 'image/png', data: 'iVBORw0KGgo=' };
const pageWith = (pictureId: string) => ({
  type: 'doc',
  content: [{ type: 'image', attrs: { pictureId, alt: '' } }],
});
const DUE = { kind: 'none' };
/** A name that can never exist, so nothing is asked of anybody. */
const NO_WEBSITE = () => ({ address: 'website.invalid' });
const CSV = Buffer.from('email,name\nnew@example.test,New\n');
const COURSES = Buffer.from('course,lesson,address\nNew,One,https://learn.example.test/a\n');
/** A course that the admin does not have yet. */
const ASSIGNED = (a: Things) => Buffer.from(`email,course\n${a.leadEmail},${a.videoCourse}\n`);
const GRADES = (a: Things) =>
  Buffer.from(`email,lesson,score,reason\n${a.leadEmail},No such lesson,80,Marked again\n`);
const CHOICE = (a: Things) => ({ userIds: [a.lead], courseIds: [a.askedCourse] });
/** What the check says of that choice: all of it is new, nothing is left out, and emails go out. */
const CHOICE_KEY = (a: Things) => {
  const pair = { userId: a.lead, courseId: a.askedCourse, dueAt: null };
  return giveKey([{ ...pair, endsAt: null, endIsNew: false }], new Map(), [[], [], true]);
};
const NO_LINE = [{ outcome: 'refused', line: { line: 2 } }] as Judged[];
const LISTED = (a: Things) =>
  Buffer.from(`email,course,change\n${a.leadEmail},${a.videoCourse},add\n`);
const NO_LISTED = [{ outcome: 'refused', line: { line: 2 } }] as Weighed[];
const FILE = Buffer.from('not a zip');
const CAPTIONS = Buffer.from('WEBVTT\n\n00:00.000 --> 00:01.000\nHello\n');
const TOOL = {
  name: 'Tool',
  loginUrl: 'https://tool.example.test/login',
  redirectUris: ['https://tool.example.test/launch'],
  targetLinkUri: 'https://tool.example.test/launch',
  key: { kind: 'jwks_url', url: 'https://tool.example.test/jwks' },
};
const SESSION_DATE = {
  startsAt: '2090-05-04T08:00:00Z',
  endsAt: '2090-05-04T10:00:00Z',
  timeZone: 'Europe/Berlin',
  place: 'Room 5',
  link: null,
  places: 8,
  leader: null,
};
// Only ever compared with the one on the attempt.
const LAUNCH = '7d6f5c1e-3f0a-4c8e-9a51-0c2b4e8f1a90';
const NEW_NOTE = { id: '5b0e6a52-1d3c-4f7e-8a90-6c1d2e3f4a5b', text: 'New', atSeconds: 12 };
const PROVIDER = '/admin/ai-provider/openai';
const devices = '/me/devices';
const phone = { token: 'test-phone' };
const CREATIUM = '/admin/creatium';
const MEETINGS = '/admin/meeting-server';
const notifications = '/admin/notifications';
const noticeGroups = notifications + '/groups';
const savedNotice = (a: Things) => noticeGroups + '/' + a.noticeGroup;
const notice = { title: 'Notice', message: 'Hello' };
const registration = '/company-registration';
const savedReports = '/saved-reports';
const REPORT = {
  name: 'Overdue',
  status: 'late',
  unitId: null,
  groupId: null,
  courseId: null,
  fields: ['name', 'course'],
  shared: false,
};
const badges = '/badges';
const BADGE = { name: 'First aid', about: 'Did it.', shape: 'round', goal: { kind: 'hand' } };
const policies = '/company-policies';
const priorLearning = '/me/prior-learning';
const POLICY = {
  title: 'Travel',
  content: { kind: 'text', text: 'Take the train.' },
  mustAccept: true,
  publish: true,
};
const events = '/calendar-events';
const ICS = [
  ...['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:town-hall', 'SUMMARY:Town hall'],
  ...['DTSTART;VALUE=DATE:20350107', 'END:VEVENT', 'END:VCALENDAR'],
].join('\r\n');
const read = await readCalendarFile(ICS, { ownZone: 'UTC', now: new Date() });
/** What the check of that file answers as its key: one new event, and nothing else. */
const SEEN = createHash('sha256')
  .update(
    JSON.stringify([
      read.events.map(({ uid, part, hash }) => [`${uid} ${part}`, hash, 'new']),
      [],
      [],
    ]),
  )
  .digest('hex');
const EVENT = {
  title: 'Town hall',
  allDay: true,
  startsAt: '2030-01-07T00:00:00Z',
  endsAt: '2030-01-08T00:00:00Z',
  timeZone: 'UTC',
  place: null,
  link: null,
  note: null,
};
const inbox = '/me/notifications';
const MESSAGES = '/me/messages';
const conversation = (a: Things) => `${MESSAGES}/${a.conversation}`;
const oneMessage = (a: Things, id: string) => `${conversation(a)}/messages/${id}`;
const NEW_MESSAGE = '00000000-0000-4000-8000-00000000a11e';
const COMMUNITY = '/me/community';
const ownPost = (a: Things) => `${COMMUNITY}/${a.ownCommunityPost}`;
const onePost = (a: Things) => `${COMMUNITY}/${a.communityPost}`;
const runPost = (a: Things) => `/community/posts/${a.communityPost}`;
const NEW_POST = crypto.randomUUID();
const NEW_REPLY = crypto.randomUUID();
const announcements = (course: string) => `/courses/${course}/announcements`;
const glossary = (course: string) => `/courses/${course}/glossary`;
const TERM = { term: 'Escrow', meaning: 'Money a third party holds.' };
const APP = '/admin/connector-apps/google_drive';

/**
 * Every route of the API with a session. A new route fails the test until it is here, with each
 * id it takes: in the path, the query or the body.
 */
const requests: Record<string, With | With[]> = {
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
  'GET /me/language': at(() => '/me/language'),
  'PUT /me/language': at(
    () => '/me/language',
    () => ({ language: 'es' }),
  ),
  'PUT /admin/language': at(
    () => '/admin/language',
    () => ({ language: 'es' }),
  ),
  'GET /me/calendar-link': at(() => '/me/calendar-link'),
  'GET /me/notice-choices': at(() => '/me/notice-choices'),
  'PUT /me/notice-choices': at(
    () => '/me/notice-choices',
    () => ({ notice: 'course_due', channel: 'email', on: false }),
  ),
  'GET /me/devices': at(() => devices),
  'PUT /me/devices': at(
    () => devices,
    () => ({ ...phone, key: 'A'.repeat(43), platform: 'android', timeZone: 'Europe/Berlin' }),
  ),
  'DELETE /me/devices': at(
    () => devices,
    () => phone,
  ),
  'GET /me/desktop-link': at(() => '/me/desktop-link'),
  'POST /me/desktop-link': at(
    () => '/me/desktop-link',
    () => ({ admin: false }),
  ),
  'POST /me/calendar-link': at(() => '/me/calendar-link'),
  'DELETE /me/calendar-link': at(() => '/me/calendar-link'),
  'GET /me/prior-learning': at(() => priorLearning),
  'POST /me/prior-learning': at(
    () => priorLearning,
    () => ({ title: 'First aid', issuer: 'Northwind Training', issuedOn: '2026-03-01' }),
  ),
  'DELETE /me/prior-learning/:priorLearningId': at((a) => `${priorLearning}/${a.priorLearning}`),
  'GET /me/prior-learning/:priorLearningId/file': at(
    (a) => `${priorLearning}/${a.priorLearning}/file`,
  ),
  'PUT /me/prior-learning/:priorLearningId/file': at(
    (a) => `${priorLearning}/${a.priorLearning}/file`,
    () => Buffer.from('%PDF-1.7 %%EOF'),
    'application/octet-stream',
  ),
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
  'PATCH /people/:id': [
    at(
      (a) => `/people/${a.person}`,
      () => ({ displayName: 'New' }),
    ),
    at(
      (a) => `/people/${a.person}`,
      (a) => ({ ownFields: [{ id: a.ownField, value: a.ownOption }] }),
    ),
    at(
      (a) => `/people/${a.person}`,
      (a) => ({ directManagerId: a.person }),
    ),
  ],
  'POST /people/:id/deactivate': at((a) => `/people/${a.person}/deactivate`),
  'POST /people/:id/reactivate': at((a) => `/people/${a.person}/reactivate`),
  'POST /people/:id/roles/remove-admin': at(
    (a) => `/people/${a.person}/roles/remove-admin`,
    () => ({ adminGrantReview: { admin: null, itAdmin: null } }),
  ),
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

  'GET /groups': at(() => '/groups'),
  'GET /groups/:id': at((a) => `/groups/${a.group}`),
  'POST /groups': at(
    () => '/groups',
    () => ({ name: 'New' }),
  ),
  'PATCH /groups/:id': at(
    (a) => `/groups/${a.group}`,
    () => ({ name: 'New' }),
  ),
  'DELETE /groups/:id': at((a) => `/groups/${a.group}`),
  'GET /groups/:id/members': at((a) => `/groups/${a.group}/members`),
  'GET /people/:id/groups': at((a) => `/people/${a.person}/groups`),
  'POST /groups/:id/members/add': at(
    (a) => `/groups/${a.group}/members/add`,
    (a) => ({ personIds: [a.person] }),
  ),
  'POST /groups/:id/members/remove': at(
    (a) => `/groups/${a.group}/members/remove`,
    (a) => ({ personIds: [a.person] }),
  ),
  'GET /admin/group-role-mappings': at(() => '/admin/group-role-mappings'),
  'POST /admin/group-role-mappings': at(
    () => '/admin/group-role-mappings',
    (a) => ({ groupPath: '/New', role: 'manager', orgUnitId: a.unit }),
  ),
  'GET /admin/group-role-mappings/:id': at((a) => `/admin/group-role-mappings/${a.mapping}`),
  'PATCH /admin/group-role-mappings/:id': at(
    (a) => `/admin/group-role-mappings/${a.mapping}`,
    (a) => ({ role: 'manager', orgUnitId: a.unit }),
  ),
  'DELETE /admin/group-role-mappings/:id': at((a) => `/admin/group-role-mappings/${a.mapping}`),
  'GET /assessment-skills': at(() => '/assessment-skills'),
  'GET /skills': at(() => '/skills'),
  'POST /skills': at(
    () => '/skills',
    () => ({ name: 'Facilitation' }),
  ),
  'PATCH /skills/:id': at(
    (a) => `/skills/${a.skill}`,
    () => ({ name: 'Presentation skills' }),
  ),
  'GET /job-roles/:id': at((a) => '/job-roles/' + a.jobRole),
  'PUT /job-roles/:id/targets': at(
    (a) => '/job-roles/' + a.jobRole + '/targets',
    (a) => ({
      expected: [{ skillId: a.skill, targetLevel: 3 }],
      targets: [{ skillId: a.skill, targetLevel: 4 }],
    }),
  ),
  'GET /people/:id/job-title': at((a) => '/people/' + a.person + '/job-title'),
  'PUT /people/:id/job-title': at(
    (a) => '/people/' + a.person + '/job-title',
    (a) => ({ jobRoleId: a.jobRole, expectedJobRoleId: null }),
  ),
  'GET /job-roles': at(() => '/job-roles'),
  'POST /job-roles': at(
    () => '/job-roles',
    () => ({ name: 'New title' }),
  ),
  'PATCH /job-roles/:id': at(
    (a) => `/job-roles/${a.jobRole}`,
    () => ({ name: 'Updated title', expectedName: 'Real job' }),
  ),
  'DELETE /job-roles/:id': at((a) => `/job-roles/${a.jobRole}`),
  'GET /company-registration': at(() => registration),
  'PUT /company-registration': at(
    () => registration,
    () => ({ enabled: false, needsApproval: false, domains: ['other.test'], revision: 0 }),
  ),
  'GET /company-registration/requests': at(() => `${registration}/requests`),
  'POST /company-registration/requests/:id/approve': at(
    (a) => `${registration}/requests/${a.joinRequest}/approve`,
  ),
  'DELETE /company-registration/requests/:id': at(
    (a) => `${registration}/requests/${a.joinRequest}`,
  ),
  'GET /saved-reports': at(() => savedReports),
  'POST /me/saved-reports': at(
    () => `/me${savedReports}`,
    () => ({ ...REPORT, key: LAUNCH }),
  ),
  'GET /saved-reports/:id': at((a) => `${savedReports}/${a.savedReport}`),
  'PUT /me/saved-reports/:id': at(
    (a) => `/me${savedReports}/${a.savedReport}`,
    () => ({ ...REPORT, revision: 0 }),
  ),
  'DELETE /me/saved-reports/:id': at((a) => `/me${savedReports}/${a.savedReport}?revision=0`),
  'PUT /me/saved-reports/:id/email': at(
    (a) => `/me${savedReports}/${a.savedReport}/email`,
    () => ({ every: 'month' }),
  ),
  'GET /saved-reports/:id/rows': at((a) => `${savedReports}/${a.savedReport}/rows`),
  'GET /saved-reports/:id/export': at((a) => `${savedReports}/${a.savedReport}/export`),
  'GET /calendar-events': at(() => events),
  'POST /calendar-events': at(
    () => events,
    (a) => ({
      ...EVENT,
      id: LAUNCH,
      audience: { kind: 'chosen', groupIds: [a.group], unitIds: [a.unit] },
    }),
  ),
  'PUT /calendar-events/:id': at(
    (a) => `${events}/${a.calendarEvent}`,
    (a) => ({ ...EVENT, revision: 0, audience: { kind: 'course', courseId: a.course } }),
  ),
  'DELETE /calendar-events/:id': at((a) => `${events}/${a.calendarEvent}?revision=0`),
  'POST /calendar-events/import/check': at(
    () => `${events}/import/check?timeZone=UTC`,
    () => ICS,
    'text/calendar',
  ),
  'POST /calendar-events/import': at(
    (a) => {
      const audience = JSON.stringify({ kind: 'course', courseId: a.course });
      return `${events}/import?timeZone=UTC&seen=${SEEN}&audience=${encodeURIComponent(audience)}`;
    },
    () => ICS,
    'text/calendar',
  ),
  'GET /me/calendar': at(() => '/me/calendar'),
  'GET /badges': at(() => badges),
  'POST /badges': at(
    () => badges,
    () => ({ ...BADGE, key: LAUNCH }),
  ),
  'GET /badges/:id': at((a) => `${badges}/${a.badge}`),
  'PUT /badges/:id': at(
    (a) => `${badges}/${a.badge}`,
    () => ({ ...BADGE, active: true, revision: 0 }),
  ),
  'DELETE /badges/:id': at((a) => `${badges}/${a.badge}?revision=0`),
  'GET /badges/:id/people': at((a) => `${badges}/${a.badge}/people`),
  'PUT /badges/:id/people/:userId': at((a) => `${badges}/${a.badge}/people/${a.person}`),
  'DELETE /badges/:id/people/:userId': at((a) => `${badges}/${a.badge}/people/${a.person}`),
  'GET /me/badges': at(() => '/me/badges'),
  'POST /me/badges/:id/page': at((a) => `/me/badges/${a.badgeAward}/page`),
  'DELETE /me/badges/:id/page': at((a) => `/me/badges/${a.badgeAward}/page`),
  'GET /company-policies': at(() => policies),
  'POST /company-policies': at(
    () => policies,
    () => ({ ...POLICY, key: LAUNCH }),
  ),
  'GET /company-policies/:id': at((a) => `${policies}/${a.companyPolicy}`),
  'PUT /company-policies/:id': at(
    (a) => `${policies}/${a.companyPolicy}`,
    () => ({ ...POLICY, revision: 0, acceptAgain: true }),
  ),
  'DELETE /company-policies/:id': at((a) => `${policies}/${a.companyPolicy}?revision=0`),
  'POST /company-policies/:id/stop': at(
    (a) => `${policies}/${a.companyPolicy}/stop`,
    () => ({ revision: 0 }),
  ),
  'GET /company-policies/:id/people': at((a) => `${policies}/${a.companyPolicy}/people`),
  'GET /company-policies/:id/people/export': at(
    (a) => `${policies}/${a.companyPolicy}/people/export`,
  ),
  'GET /me/messages': at(() => MESSAGES),
  'PUT /me/messages/mine': at(
    () => `${MESSAGES}/mine`,
    () => ({ on: false }),
  ),
  'GET /me/messages/places': at(() => `${MESSAGES}/places`),
  'GET /me/messages/people': [
    at(() => `${MESSAGES}/people`),
    at((a) => `${MESSAGES}/people?courseId=${a.course}`),
  ],
  'GET /me/messages/people/:id': at((a) => `${MESSAGES}/people/${a.person}`),
  'POST /me/messages': at(
    () => MESSAGES,
    (a) => ({ id: NEW_MESSAGE, personId: a.person, text: 'Hello' }),
  ),
  'GET /me/messages/:id': at(conversation),
  'PUT /me/messages/:id/read': at(
    (a) => `${conversation(a)}/read`,
    (a) => ({ messageId: a.message }),
  ),
  'PUT /me/messages/:id/blocked': at(
    (a) => `${conversation(a)}/blocked`,
    () => ({ blocked: true }),
  ),
  'DELETE /me/messages/:id/messages/:messageId': at((a) => oneMessage(a, a.ownMessage)),
  'POST /me/messages/:id/messages/:messageId/report': at(
    (a) => `${oneMessage(a, a.message)}/report`,
  ),
  'GET /admin/messages': at(() => '/admin/messages'),
  'PUT /admin/messages': at(
    () => '/admin/messages',
    () => ({ enabled: false, version: 1 }),
  ),
  'GET /admin/messages/reports': at(() => '/admin/messages/reports'),
  'DELETE /admin/messages/reports/:id': at((a) => `/admin/messages/reports/${a.messageReport}`),
  'GET /me/company-policies': at(() => '/me/company-policies'),
  'GET /me/company-policies/open': at(() => '/me/company-policies/open'),
  'GET /me/company-policies/:id': at((a) => `/me/company-policies/${a.companyPolicy}`),
  'POST /me/company-policies/:id/accept': at(
    (a) => `/me/company-policies/${a.companyPolicy}/accept`,
    () => ({ version: 1 }),
  ),
  'GET /own-fields': at(() => '/own-fields'),
  'POST /own-fields': at(
    () => '/own-fields',
    () => ({ name: 'New field', kind: 'text' }),
  ),
  'PUT /own-fields/order': at(
    () => '/own-fields/order',
    (a) => ({ seenOrder: '0'.repeat(16), ids: [a.ownField] }),
  ),
  'PATCH /own-fields/:id': at(
    (a) => `/own-fields/${a.ownField}`,
    () => ({ revision: 0, name: 'Updated field' }),
  ),
  'DELETE /own-fields/:id': at((a) => `/own-fields/${a.ownField}?revision=0`),
  'GET /own-fields/:id/use': at((a) => `/own-fields/${a.ownField}/use`),
  'GET /org-units': [at(() => '/org-units'), at((a) => `/org-units?parentId=${a.unit}`)],
  'GET /org-units/:id': at((a) => `/org-units/${a.unit}`),
  'POST /org-units': at(
    () => '/org-units',
    (a) => ({ name: 'New', kind: 'team', parentId: a.unit }),
  ),
  'PATCH /org-units/:id': at(
    (a) => `/org-units/${a.unit}`,
    () => ({ name: 'New' }),
  ),
  'DELETE /org-units/:id': at((a) => `/org-units/${a.unit}`),
  'GET /org-units/:id/members': at((a) => `/org-units/${a.unit}/members`),
  'PUT /org-units/:id/members/:userId': at((a) => `/org-units/${a.unit}/members/${a.person}`),
  'DELETE /org-units/:id/members/:userId': at((a) => `/org-units/${a.unit}/members/${a.person}`),
  'GET /org-units/:id/roles': at((a) => `/org-units/${a.unit}/roles`),
  'PUT /org-units/:id/roles/:role/people/:userId': at(
    (a) => `/org-units/${a.unit}/roles/manager/people/${a.person}`,
  ),
  'DELETE /org-units/:id/roles/:role/people/:userId': at(
    (a) => `/org-units/${a.unit}/roles/manager/people/${a.person}`,
  ),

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
  'PUT /admin/desktop-app': at(
    () => '/admin/desktop-app',
    () => ({ visible: true }),
  ),
  'PUT /admin/brand/theme': at(
    () => '/admin/brand/theme',
    () => ({ theme: 'paper' }),
  ),
  'PUT /admin/brand/layout': at(
    () => '/admin/brand/layout',
    () => ({ text: 'large' }),
  ),
  'POST /admin/brand/website': at(() => '/admin/brand/website', NO_WEBSITE),
  'POST /admin/brand/website/pictures': at(() => '/admin/brand/website/pictures', NO_WEBSITE),
  'GET /me/ai-coach': at(() => '/me/ai-coach'),
  'GET /me/ai-coach/picture': at(() => '/me/ai-coach/picture'),
  'PUT /admin/ai-coach': at(
    () => '/admin/ai-coach',
    () => ({ isOn: false, remembers: false, name: 'New', url: null }),
  ),
  'PUT /admin/ai-coach/picture': at(
    () => '/admin/ai-coach/picture',
    () => PICTURE,
  ),
  'DELETE /admin/ai-coach/picture': at(() => '/admin/ai-coach/picture'),

  'POST /courses/sample': at(() => '/courses/sample'),
  'POST /courses/spreadsheet/check': at(
    () => '/courses/spreadsheet/check',
    () => COURSES,
    'text/csv',
  ),
  'POST /courses/spreadsheet': at(
    () => `/courses/spreadsheet?send=${crypto.randomUUID()}&seen=${seenKey(COURSES, [])}`,
    () => COURSES,
    'text/csv',
  ),
  'POST /courses/drafts': at(
    () => '/courses/drafts',
    () => ({ title: 'New' }),
  ),
  'POST /courses': [
    at(
      () => '/courses',
      () => ({ title: 'New', content: LINK }),
    ),
    at(
      () => '/courses',
      (a) => ({ title: 'New', content: { kind: 'lti', toolId: a.ltiTool } }),
    ),
  ],
  'GET /courses': at(() => '/courses'),
  'GET /course-categories': at(() => '/course-categories'),
  'PATCH /course-categories': at(
    () => '/course-categories',
    () => ({ from: 'Theirs', to: 'New' }),
  ),
  'GET /courses/:courseId': at((a) => `/courses/${a.course}`),
  'PATCH /courses/:courseId': [
    at(
      (a) => `/courses/${a.course}`,
      () => ({ title: 'New' }),
    ),
    at(
      (a) => `/courses/${a.ltiCourse}`,
      (a) => ({ content: { kind: 'lti', toolId: a.ltiTool } }),
    ),
  ],
  'GET /courses/:courseId/export': at((a) => `/courses/${a.course}/export`),
  'POST /courses/import/check': at(
    () => '/courses/import/check',
    () => FILE,
    'application/zip',
  ),
  'POST /courses/import': at(
    () => '/courses/import',
    () => FILE,
    'application/zip',
  ),
  'POST /courses/import/moodle': at(
    () => '/courses/import/moodle',
    () => FILE,
    'application/vnd.moodle.backup',
  ),
  'GET /course-backups/settings': at(() => '/course-backups/settings'),
  'PUT /course-backups/settings': at(
    () => '/course-backups/settings',
    () => ({ every: 'monthly', keep: 2 }),
  ),
  'GET /course-backups': [at(() => '/course-backups'), at(() => '/course-backups?search=fire')],
  'GET /course-backups/:id/file': at((a) => `/course-backups/${a.backup}/file`),
  'DELETE /course-backups/:id': at((a) => `/course-backups/${a.backup}`),
  'POST /course-backups/:id/restore': at((a) => `/course-backups/${a.backup}/restore`),
  'POST /courses/:courseId/copy': at((a) => `/courses/${a.course}/copy`),
  'POST /courses/:courseId/publish': at((a) => `/courses/${a.course}/publish`),
  'POST /courses/:courseId/unpublish': at((a) => `/courses/${a.course}/unpublish`),
  'DELETE /courses/:courseId': at((a) => `/courses/${a.course}`),
  'GET /courses/:courseId/removed-items': at((a) => `/courses/${a.dividedCourse}/removed-items`),
  'POST /courses/:courseId/removed-items/:itemId/restore': at(
    (a) => `/courses/${a.dividedCourse}/removed-items/${a.removedItem}/restore?removal=${REMOVAL}`,
  ),
  'GET /courses/:courseId/entries': [
    at((a) => `/courses/${a.dividedCourse}/entries`),
    at((a) => `/courses/${a.dividedCourse}/entries?show=waiting`),
  ],
  'POST /courses/:courseId/entries/:entryId/approve': at(
    (a) => `/courses/${a.dividedCourse}/entries/${a.waitingEntry}/approve`,
    () => ({ was: ENTRY_SEEN }),
  ),
  'DELETE /courses/:courseId/entries/:entryId': at(
    (a) => `/courses/${a.dividedCourse}/entries/${a.spareEntry}`,
  ),
  'GET /deleted-courses': [
    at(() => '/deleted-courses'),
    at(() => '/deleted-courses?search=course'),
  ],
  'POST /deleted-courses/:courseId/restore': at(
    (a) => `/deleted-courses/${a.deletedCourse}/restore`,
  ),
  'DELETE /deleted-courses/:courseId': at(
    (a) => `/deleted-courses/${a.deletedCourse}?deletion=${DELETION}`,
  ),
  'GET /courses/:courseId/picture': at((a) => `/courses/${a.course}/picture`),
  'PUT /courses/:courseId/picture': at(
    (a) => `/courses/${a.course}/picture`,
    () => PICTURE,
  ),
  'DELETE /courses/:courseId/picture': at((a) => `/courses/${a.course}/picture`),
  'GET /courses/:courseId/picture/make': at((a) => `/courses/${a.course}/picture/make`),
  // Its own company has a key that does not open here, so nothing is asked of a provider.
  'POST /courses/:courseId/picture/make': at((a) => `/courses/${a.course}/picture/make`),
  'GET /admin/lesson-explanations': at(() => '/admin/lesson-explanations'),
  'PUT /admin/lesson-explanations': at(
    () => '/admin/lesson-explanations',
    () => ({ forLearners: true }),
  ),
  'GET /admin/course-picture-settings': at(() => '/admin/course-picture-settings'),
  'PUT /admin/course-picture-settings': at(
    () => '/admin/course-picture-settings',
    () => ({ forNewCourses: true }),
  ),
  'GET /courses/:courseId/modules': at((a) => `/courses/${a.dividedCourse}/modules`),
  'GET /courses/:courseId/content': at((a) => `/courses/${a.dividedCourse}/content`),
  'GET /courses/:courseId/preview/outline': at(
    (a) => `/courses/${a.dividedCourse}/preview/outline`,
  ),
  'POST /courses/:courseId/preview/items/:itemId/open': at(
    (a) => `/courses/${a.dividedCourse}/preview/items/${a.item}/open`,
  ),
  'GET /courses/:courseId/preview/items/:itemId/page': at(
    (a) => `/courses/${a.dividedCourse}/preview/items/${a.pageItem}/page`,
  ),
  'GET /courses/:courseId/preview/items/:itemId/video': at(
    (a) => `/courses/${a.playedCourse}/preview/items/${a.playedCourse}/video`,
  ),
  'GET /courses/:courseId/preview/items/:itemId/captions/:language': at(
    (a) => `/courses/${a.playedCourse}/preview/items/${a.playedCourse}/captions/en`,
  ),
  'PUT /courses/:courseId/modules': [
    at(
      (a) => `/courses/${a.dividedCourse}/modules`,
      (a) => ({
        revision: 0,
        modules: [{ id: a.module, title: 'New', items: [{ id: a.item, ...NEW_ITEM }] }],
      }),
    ),
    at(
      (a) => `/courses/${a.dividedCourse}/modules`,
      (a) => ({
        revision: 0,
        modules: [{ title: 'New', items: [{ libraryItemId: a.libraryItem }] }],
      }),
    ),
    at(
      (a) => `/courses/${a.dividedCourse}/modules`,
      (a) => ({
        revision: 0,
        modules: [
          { title: 'New', items: [{ title: 'New', content: { kind: 'file', fileId: a.file } }] },
        ],
      }),
    ),
    at(
      (a) => `/courses/${a.dividedCourse}/modules`,
      (a) => ({
        revision: 0,
        modules: [
          { title: 'New', items: [{ title: 'New', content: { kind: 'page', pageId: a.page } }] },
        ],
      }),
    ),
  ],
  'POST /courses/:courseId/modules/:moduleId/parts': [
    at(partsPath, (a) => ({ ...PARTS, fromCourseId: a.course, itemIds: [a.course] })),
    at(noPlacePath, (a) => ({
      ...PARTS,
      fromCourseId: a.dividedCourse,
      moduleIds: [a.module],
    })),
  ],
  'GET /courses/:courseId/catalog': at((a) => `/courses/${a.course}/catalog`),
  'PUT /courses/:courseId/catalog': at(
    (a) => `/courses/${a.course}/catalog`,
    () => ({ enabled: false, was: true }),
  ),
  'POST /courses/:courseId/catalog/code': at(
    (a) => `/courses/${a.dividedCourse}/catalog/code`,
    () => ({ was: JOIN_CODE }),
  ),
  'POST /me/catalog/code': at(
    () => '/me/catalog/code',
    () => ({ code: JOIN_CODE }),
  ),
  'GET /courses/:courseId/skills': at((a) => `/courses/${a.course}/skills`),
  'PUT /courses/:courseId/skills': at(
    (a) => `/courses/${a.course}/skills`,
    (a) => ({ skillIds: [], was: [a.skill] }),
  ),
  'GET /me/skills/:skillId/courses': at((a) => `/me/skills/${a.skill}/courses`),
  'GET /me/skills/:skillId/plan': at((a) => `/me/skills/${a.skill}/plan`),
  'POST /me/skills/:skillId/plan': at(
    (a) => `/me/skills/${a.skill}/plan`,
    () => ({ step: 'note', revision: 1, note: 'Led a price talk' }),
  ),
  'GET /me/catalog': at(() => '/me/catalog'),
  'PUT /me/catalog/:courseId': at((a) => `/me/catalog/${a.course}`),
  'DELETE /me/catalog/:courseId': at((a) => `/me/catalog/${a.course}`),
  'GET /courses/:courseId/join-rules': at((a) => `/courses/${a.course}/join-rules`),
  'PUT /courses/:courseId/join-rules': at(
    (a) => `/courses/${a.course}/join-rules`,
    () => ({ askFirst: true, places: 20, was: { askFirst: false, places: null } }),
  ),
  'GET /courses/:courseId/join-requests': at((a) => `/courses/${a.askedCourse}/join-requests`),
  'POST /courses/:courseId/join-requests/answer': at(
    (a) => `/courses/${a.askedCourse}/join-requests/answer`,
    (a) => ({ ids: [a.courseRequest], from: 'requests', approve: true }),
  ),
  'GET /admin/course-requests': at(() => '/admin/course-requests'),
  'PUT /admin/course-requests': at(
    () => '/admin/course-requests',
    () => ({ managersAnswer: false }),
  ),
  'GET /me/team-requests': at(() => '/me/team-requests'),
  'POST /me/team-requests/:requestId/answer': at(
    (a) => `/me/team-requests/${a.teamRequest}/answer`,
    () => ({ approve: true }),
  ),
  'GET /courses/:courseId/certificate-settings': at(
    (a) => `/courses/${a.course}/certificate-settings`,
  ),
  'PUT /courses/:courseId/certificate-settings': at(
    (a) => `/courses/${a.course}/certificate-settings`,
    () => ({ was: { enabled: false }, settings: { enabled: true, validForMonths: 12 } }),
  ),
  'GET /courses/:courseId/grade-settings': at((a) => `/courses/${a.course}/grade-settings`),
  'PUT /courses/:courseId/grade-settings': at(
    (a) => `/courses/${a.course}/grade-settings`,
    () => ({ was: { enabled: false }, settings: { enabled: false } }),
  ),
  'GET /courses/:courseId/announcements': at((a) => announcements(a.course)),
  'POST /courses/:courseId/announcements': at(
    (a) => announcements(a.course),
    () => ({ id: LAUNCH, title: 'New', text: 'New', notify: true }),
  ),
  'PUT /courses/:courseId/announcements/:announcementId': at(
    (a) => `${announcements(a.course)}/${a.announcement}`,
    () => ({
      title: 'New',
      text: 'New',
      was: { title: 'Real news', text: 'The second lesson has a new video.' },
    }),
  ),
  'DELETE /courses/:courseId/announcements/:announcementId': at(
    (a) => `${announcements(a.course)}/${a.announcement}`,
  ),
  'GET /me/courses/:courseId/announcements': at((a) => `/me${announcements(a.course)}`),
  'GET /courses/:courseId/wiki': at((a) => `/courses/${a.course}/wiki`),
  'POST /courses/:courseId/wiki': at((a) => `/courses/${a.course}/wiki`),
  'GET /me/courses/:courseId/wiki': at((a) => `/me/courses/${a.course}/wiki`),
  'GET /me/courses/:courseId/wiki/pictures/:pictureId': at(
    (a) => `/me/courses/${a.course}/wiki/pictures/${a.wikiPicture}`,
  ),
  'GET /courses/:courseId/groups': at((a) => `/courses/${a.course}/groups`),
  'POST /courses/:courseId/groups': at(
    (a) => `/courses/${a.course}/groups`,
    (a) => ({ name: 'Morning class', personIds: [a.lead] }),
  ),
  'PATCH /courses/:courseId/groups/:groupId': at(
    (a) => `/courses/${a.course}/groups/${a.courseGroup}`,
    (a) => ({ name: 'Evening class', add: [a.lead] }),
  ),
  'DELETE /courses/:courseId/groups/:groupId': at(
    (a) => `/courses/${a.course}/groups/${a.courseGroup}`,
  ),
  'GET /courses/:courseId/group-people': at(
    (a) => `/courses/${a.course}/group-people?groupId=${a.courseGroup}`,
  ),
  // One person cannot be split, so a company's own course answers that.
  'GET /courses/:courseId/group-split': at((a) => `/courses/${a.course}/group-split?into=2`),
  'POST /courses/:courseId/group-split': at(
    (a) => `/courses/${a.course}/group-split`,
    (a) => ({
      groups: [
        { name: 'Group 1', personIds: [a.lead] },
        { name: 'Group 2', personIds: [] },
      ],
    }),
  ),
  'GET /courses/:courseId/group-sets': at((a) => `/courses/${a.course}/group-sets`),
  'POST /courses/:courseId/group-sets': at(
    (a) => `/courses/${a.course}/group-sets`,
    (a) => ({ name: 'Classes', groupIds: [a.courseGroup, a.otherCourseGroup] }),
  ),
  'PATCH /courses/:courseId/group-sets/:setId': at(
    (a) => `/courses/${a.course}/group-sets/${a.courseGroupSet}`,
    () => ({ name: 'Classes' }),
  ),
  'DELETE /courses/:courseId/group-sets/:setId': at(
    (a) => `/courses/${a.course}/group-sets/${a.courseGroupSet}`,
  ),
  'GET /courses/:courseId/glossary': at((a) => glossary(a.course)),
  'PUT /courses/:courseId/glossary': at(
    (a) => glossary(a.course),
    () => ({ suggestions: false }),
  ),
  'POST /courses/:courseId/glossary/terms': at(
    (a) => `${glossary(a.course)}/terms`,
    () => ({ id: LAUNCH, ...TERM }),
  ),
  'PUT /courses/:courseId/glossary/terms/:termId': at(
    (a) => `${glossary(a.course)}/terms/${a.term}`,
    () => ({ ...TERM, was: { term: 'Margin', meaning: 'What is left.', waiting: true } }),
  ),
  'DELETE /courses/:courseId/glossary/terms/:termId': at(
    (a) => `${glossary(a.course)}/terms/${a.acceptedTerm}`,
  ),
  'POST /courses/:courseId/glossary/terms/:termId/decline': at(
    (a) => `${glossary(a.course)}/terms/${a.term}/decline`,
  ),
  'GET /me/courses/:courseId/glossary': at((a) => `/me${glossary(a.course)}`),
  'POST /me/courses/:courseId/glossary': at(
    (a) => `/me${glossary(a.course)}`,
    () => ({ id: LAUNCH, ...TERM }),
  ),
  'GET /courses/:courseId/survey': at((a) => `/courses/${a.course}/survey`),
  'PUT /courses/:courseId/survey': at(
    (a) => `/courses/${a.course}/survey`,
    () => ({ enabled: false, withNames: false, questions: [] }),
  ),
  // A question is only looked for in the survey of the course.
  'GET /courses/:courseId/survey/questions/:questionId/texts': at(
    (a) => `/courses/${a.course}/survey/questions/${LAUNCH}/texts`,
  ),
  'PUT /courses/:courseId/scorm-package': at(
    (a) => `/courses/${a.course}/scorm-package`,
    () => FILE,
    'application/zip',
  ),
  'POST /courses/:courseId/modules/:moduleId/scorm-package': at(
    (a) => `/courses/${a.dividedCourse}/modules/${a.module}/scorm-package`,
    () => FILE,
    'application/zip',
  ),
  'PUT /courses/:courseId/items/:itemId/scorm-package': at(
    (a) => `/courses/${a.dividedCourse}/items/${a.item}/scorm-package`,
    () => FILE,
    'application/zip',
  ),
  'PUT /courses/:courseId/cmi5-package': at(
    (a) => `/courses/${a.course}/cmi5-package`,
    () => FILE,
    'application/zip',
  ),
  'POST /courses/:courseId/modules/:moduleId/cmi5-package': at(
    (a) => `/courses/${a.dividedCourse}/modules/${a.module}/cmi5-package`,
    () => FILE,
    'application/zip',
  ),
  'PUT /courses/:courseId/items/:itemId/cmi5-package': at(
    (a) => `/courses/${a.dividedCourse}/items/${a.item}/cmi5-package`,
    () => FILE,
    'application/zip',
  ),
  'POST /lesson-files': at(
    () => '/lesson-files?fileName=New.pdf',
    () => Buffer.from('%PDF-1.7 %%EOF'),
    'application/octet-stream',
  ),
  'GET /lesson-files/:fileId/file': at((a) => `/lesson-files/${a.file}/file`),
  'GET /page-draft': at(() => '/page-draft'),
  'POST /page-draft': at(
    () => '/page-draft',
    () => ({ topic: 'Clouds' }),
  ),
  'POST /lesson-pages': [
    at(
      () => '/lesson-pages',
      () => ({ doc: { type: 'doc', content: [] } }),
    ),
    at(
      () => '/lesson-pages',
      (a) => ({ doc: pageWith(a.pagePicture) }),
    ),
  ],
  'GET /lesson-pages/:pageId': at((a) => `/lesson-pages/${a.page}`),
  'GET /lesson-pages/:pageId/markdown': at((a) => `/lesson-pages/${a.page}/markdown`),
  'GET /lesson-pages/:pageId/versions': at((a) => `/lesson-pages/${a.page}/versions`),
  'GET /lesson-pages/:pageId/versions/:versionId': at(
    (a) => `/lesson-pages/${a.page}/versions/${a.pageVersion}`,
  ),
  'POST /lesson-pages/:pageId/versions/:versionId/restore': at(
    (a) => `/lesson-pages/${a.page}/versions/${a.pageVersion}/restore`,
    () => ({ revision: 1 }),
  ),
  'PUT /lesson-pages/:pageId': [
    at(
      (a) => `/lesson-pages/${a.page}`,
      () => ({ revision: 1, doc: { type: 'doc', content: [] } }),
    ),
    at(
      (a) => `/lesson-pages/${a.page}`,
      (a) => ({ revision: 1, doc: pageWith(a.pagePicture) }),
    ),
  ],
  'POST /lesson-pictures': at(
    () => '/lesson-pictures',
    () => PICTURE,
  ),
  'GET /lesson-pictures/:pictureId': at((a) => `/lesson-pictures/${a.pagePicture}`),

  'GET /library-items': [at(() => '/library-items'), at(() => '/library-items?forCourse=true')],
  'POST /library-items': [
    at(
      () => '/library-items',
      () => NEW_ITEM,
    ),
    at(
      () => '/library-items',
      (a) => ({ title: 'New', content: { kind: 'file', fileId: a.file } }),
    ),
  ],
  'GET /library-items/:libraryItemId': at((a) => `/library-items/${a.libraryItem}`),
  'PATCH /library-items/:libraryItemId': [
    at(
      (a) => `/library-items/${a.libraryItem}`,
      () => ({ title: 'New' }),
    ),
    at(
      (a) => `/library-items/${a.libraryItem}`,
      (a) => ({ content: { kind: 'page', pageId: a.page } }),
    ),
    at(
      (a) => `/library-items/${a.libraryItem}`,
      (a) => ({ content: { kind: 'file', fileId: a.file } }),
    ),
  ],
  'POST /library-items/packages/:kind': at(
    () => `/library-items/packages/scorm?key=${LAUNCH}`,
    () => FILE,
    'application/zip',
  ),
  'POST /courses/:courseId/modules/:moduleId/library-package': at(
    (a) => `/courses/${a.dividedCourse}/modules/${a.module}/library-package`,
    (a) => ({ libraryItemId: a.libraryPackage, revision: 0, wasPublished: true }),
  ),
  'POST /library-items/:libraryItemId/archive': at(
    (a) => `/library-items/${a.libraryItem}/archive`,
  ),
  'POST /library-items/:libraryItemId/restore': at(
    (a) => `/library-items/${a.libraryItem}/restore`,
  ),
  'GET /questions': at(() => '/questions'),
  'POST /questions': at(
    () => '/questions',
    () => NEW_QUESTION,
  ),
  'GET /questions/:questionId': at((a) => `/questions/${a.question}`),
  'PUT /questions/:questionId': at(
    (a) => `/questions/${a.question}`,
    () => ({ ...NEW_QUESTION, seenUpdatedAt: new Date(0).toISOString() }),
  ),
  'POST /questions/:questionId/archive': at((a) => `/questions/${a.question}/archive`),
  'POST /questions/:questionId/restore': at((a) => `/questions/${a.question}/restore`),

  'POST /enrolments/spreadsheet/check': at(
    () => '/enrolments/spreadsheet/check',
    ASSIGNED,
    'text/csv',
  ),
  // The key of a check that could use no line: right for a course or a person nobody knows, and
  // refused for one's own.
  'POST /enrolments/spreadsheet': at(
    (a) => `/enrolments/spreadsheet?seen=${assignKey(ASSIGNED(a), NO_LINE, false)}`,
    ASSIGNED,
    'text/csv',
  ),
  'POST /enrolments/several/check': at(() => '/enrolments/several/check', CHOICE),
  'POST /enrolments/several': at(
    () => '/enrolments/several',
    (a) => ({ ...CHOICE(a), seen: CHOICE_KEY(a) }),
  ),
  'POST /enrolments/list/check': at(
    () => '/enrolments/list/check',
    LISTED,
    'application/octet-stream',
  ),
  'POST /enrolments/list': at(
    (a) => `/enrolments/list?seen=${listKey(LISTED(a), NO_LISTED, false)}`,
    LISTED,
    'application/octet-stream',
  ),
  'PUT /courses/:courseId/enrolments/:userId': at(
    (a) => `/courses/${a.course}/enrolments/${a.person}`,
  ),
  'PATCH /courses/:courseId/enrolments/:userId': at(
    (a) => `/courses/${a.course}/enrolments/${a.person}`,
    () => ({ due: { kind: 'none' } }),
  ),
  'DELETE /courses/:courseId/enrolments/:userId': at(
    (a) => `/courses/${a.course}/enrolments/${a.person}`,
  ),
  'PUT /courses/:courseId/enrolments/:userId/lessons/:itemId/completion': at(
    (a) => `/courses/${a.dividedCourse}/enrolments/${a.lead}/lessons/${a.item}/completion`,
    () => ({ reason: 'Attended the class' }),
  ),
  'DELETE /courses/:courseId/enrolments/:userId/lessons/:itemId/completion': at(
    (a) => `/courses/${a.dividedCourse}/enrolments/${a.lead}/lessons/${a.item}/completion`,
    () => ({ markId: crypto.randomUUID() }),
  ),
  'POST /courses/:courseId/due-dates/check': at(
    (a) => `/courses/${a.course}/due-dates/check`,
    (a) => ({ due: DUE, who: { people: [a.person] } }),
  ),
  'POST /courses/:courseId/due-dates': at(
    (a) => `/courses/${a.course}/due-dates`,
    () => ({ due: DUE, who: { status: 'all' }, seen: 'a key of a check' }),
  ),
  'PUT /courses/:courseId/enrolments/:userId/completion': at(
    (a) => `/courses/${a.course}/enrolments/${a.person}/completion`,
    () => ({ day: '2026-01-05', reason: 'Attended the class' }),
  ),
  'DELETE /courses/:courseId/enrolments/:userId/completion': at(
    (a) => `/courses/${a.course}/enrolments/${a.person}/completion`,
  ),
  'GET /category-rules': at(() => '/category-rules'),
  'POST /category-rules/dry-run': at(
    () => '/category-rules/dry-run',
    (a) => ({ category: 'Real category', target: { kind: 'group', groupId: a.group } }),
  ),
  'POST /category-rules': [
    at(
      () => '/category-rules',
      (a) => ({ category: 'Real category', target: { kind: 'group', groupId: a.group } }),
    ),
    at(
      () => '/category-rules',
      (a) => ({
        category: 'Real category',
        target: { kind: 'unit', orgUnitId: a.unit, includeDescendants: true },
      }),
    ),
  ],
  'DELETE /category-rules/:ruleId': at((a) => `/category-rules/${a.categoryRule}`),
  'GET /courses/:courseId/enrolment-rules': at((a) => `/courses/${a.course}/enrolment-rules`),
  'POST /courses/:courseId/enrolment-rules/dry-run': [
    at(
      (a) => `/courses/${a.course}/enrolment-rules/dry-run`,
      (a) => ({ target: { kind: 'group', groupId: a.group } }),
    ),
    at(
      (a) => `/courses/${a.course}/enrolment-rules/dry-run`,
      (a) => ({ target: { kind: 'unit', orgUnitId: a.unit, includeDescendants: true } }),
    ),
    at(
      (a) => `/courses/${a.course}/enrolment-rules/dry-run`,
      () => ({ target: { kind: 'organisation' } }),
    ),
    at(
      (a) => `/courses/${a.course}/enrolment-rules/dry-run`,
      (a) => ({ target: { kind: 'course', afterCourseId: a.dividedCourse } }),
    ),
  ],
  'POST /courses/:courseId/enrolment-rules': [
    at(
      (a) => `/courses/${a.course}/enrolment-rules`,
      (a) => ({ target: { kind: 'group', groupId: a.group } }),
    ),
    at(
      (a) => `/courses/${a.course}/enrolment-rules`,
      (a) => ({ target: { kind: 'unit', orgUnitId: a.unit, includeDescendants: true } }),
    ),
    at(
      (a) => `/courses/${a.dividedCourse}/enrolment-rules`,
      () => ({ target: { kind: 'organisation' } }),
    ),
    at(
      (a) => `/courses/${a.course}/enrolment-rules`,
      (a) => ({ target: { kind: 'course', afterCourseId: a.dividedCourse } }),
    ),
    at(
      (a) => `/courses/${a.course}/enrolment-rules`,
      (a) => ({ target: { kind: 'course', afterCourseId: a.dividedCourse, enrolled: true } }),
    ),
  ],
  'PATCH /courses/:courseId/enrolment-rules/:ruleId': at(
    (a) => `/courses/${a.course}/enrolment-rules/${a.rule}`,
    () => ({ due: { kind: 'none' } }),
  ),
  'DELETE /courses/:courseId/enrolment-rules/:ruleId': at(
    (a) => `/courses/${a.course}/enrolment-rules/${a.rule}`,
  ),
  'POST /learning-paths': at(
    () => '/learning-paths',
    () => ({ title: 'New' }),
  ),
  'GET /learning-paths': at(() => '/learning-paths'),
  'GET /learning-paths/:pathId': at((a) => `/learning-paths/${a.path}`),
  'PATCH /learning-paths/:pathId': at(
    (a) => `/learning-paths/${a.path}`,
    () => ({ title: 'New' }),
  ),
  'DELETE /learning-paths/:pathId': at((a) => `/learning-paths/${a.path}`),
  'PUT /learning-paths/:pathId/courses': at(
    (a) => `/learning-paths/${a.path}/courses`,
    (a) => ({ courseIds: [a.course, a.dividedCourse] }),
  ),
  'GET /learning-paths/:pathId/assignments': at((a) => `/learning-paths/${a.path}/assignments`),
  'POST /learning-paths/:pathId/assignments': [
    at(
      (a) => `/learning-paths/${a.path}/assignments`,
      (a) => ({ target: { kind: 'person', userId: a.person }, due: DUE }),
    ),
    at(
      (a) => `/learning-paths/${a.path}/assignments`,
      (a) => ({ target: { kind: 'group', groupId: a.group }, due: DUE }),
    ),
    at(
      (a) => `/learning-paths/${a.path}/assignments`,
      (a) => ({ target: { kind: 'unit', orgUnitId: a.unit, includeDescendants: true }, due: DUE }),
    ),
  ],
  'PATCH /learning-paths/:pathId/assignments/:assignmentId': at(
    (a) => `/learning-paths/${a.path}/assignments/${a.assignment}`,
    () => ({ due: { kind: 'relative', days: 9 } }),
  ),
  'DELETE /learning-paths/:pathId/assignments/:assignmentId': at(
    (a) => `/learning-paths/${a.path}/assignments/${a.assignment}`,
  ),

  'GET /me/courses': at(() => '/me/courses'),
  'PUT /me/active-course': at(
    () => '/me/active-course',
    (a) => ({ courseId: a.course }),
  ),
  'GET /me/courses/:courseId': at((a) => `/me/courses/${a.course}`),
  'GET /me/courses/:courseId/video-preview': at(
    (a) => `/me/courses/${a.playedCourse}/video-preview`,
  ),
  'GET /me/courses/:courseId/items/:itemId/video-preview': at(
    (a) => `/me/courses/${a.dividedCourse}/items/${a.videoItem}/video-preview`,
  ),
  'GET /me/courses/:courseId/picture': at((a) => `/me/courses/${a.course}/picture`),
  'GET /me/courses/:courseId/outline': at((a) => `/me/courses/${a.course}/outline`),
  'GET /me/courses/:courseId/grades': at((a) => `/me/courses/${a.course}/grades`),
  'GET /me/courses/:courseId/certificate': at((a) => `/me/courses/${a.course}/certificate`),
  'POST /me/courses/:courseId/certificate/renewal': at(
    (a) => `/me/courses/${a.course}/certificate/renewal`,
  ),
  'GET /me/certificates/:certificateId': at((a) => `/me/certificates/${a.certificate}`),
  'GET /me/certificates/:certificateId/download': at(
    (a) => `/me/certificates/${a.certificate}/download`,
  ),
  'GET /me/courses/:courseId/survey': at((a) => `/me/courses/${a.course}/survey`),
  'POST /me/courses/:courseId/survey': at(
    (a) => `/me/courses/${a.course}/survey`,
    () => ({ withNames: true, answers: [{ questionId: LAUNCH, stars: 5 }] }),
  ),
  'POST /me/courses/:courseId/survey/skip': at((a) => `/me/courses/${a.course}/survey/skip`),
  'GET /me/notes': [
    at(() => '/me/notes'),
    at((a) => `/me/notes?courseId=${a.course}`),
    at((a) => `/me/notes?courseId=${a.dividedCourse}&itemId=${a.item}`),
  ],
  'GET /me/notes/:noteId': at((a) => `/me/notes/${a.note}`),
  // Its own id is the sender's to pick, so it names nothing.
  'POST /me/notes': [
    at(
      () => '/me/notes',
      (a) => ({ ...NEW_NOTE, courseId: a.course }),
    ),
    at(
      () => '/me/notes',
      (a) => ({ ...NEW_NOTE, courseId: a.dividedCourse, itemId: a.item }),
    ),
  ],
  'PUT /me/notes/:noteId': at(
    (a) => `/me/notes/${a.note}`,
    () => ({ text: 'Changed', atSeconds: null, version: 1 }),
  ),
  'DELETE /me/notes/:noteId': at((a) => `/me/notes/${a.note}?version=1`),
  'GET /me/lesson-search': at(() => '/me/lesson-search?q=real'),
  'POST /me/courses/:courseId/launch': at((a) => `/me/courses/${a.course}/launch`),
  'GET /me/courses/:courseId/items/:itemId/file': at(
    (a) => `/me/courses/${a.dividedCourse}/items/${a.fileItem}/file`,
  ),
  'GET /me/courses/:courseId/items/:itemId/page': at(
    (a) => `/me/courses/${a.dividedCourse}/items/${a.pageItem}/page`,
  ),
  'POST /me/courses/:courseId/items/:itemId/explanation': at(
    (a) => `/me/courses/${a.dividedCourse}/items/${a.pageItem}/explanation`,
  ),
  'GET /me/courses/:courseId/items/:itemId/pictures/:pictureId': at(
    (a) => `/me/courses/${a.dividedCourse}/items/${a.pageItem}/pictures/${a.itemPicture}`,
  ),
  'POST /me/courses/:courseId/items/:itemId/launch': at(
    (a) => `/me/courses/${a.dividedCourse}/items/${a.item}/launch`,
  ),
  'POST /me/courses/:courseId/context-launch': at((a) => `/me/courses/${a.course}/context-launch`),
  'POST /me/launches/:launchId/result': at(
    (a) => `/me/launches/${a.launch}/result`,
    () => ({ score: 0.5, skills: [{ name: 'New', score: 0.5 }] }),
  ),
  'GET /me/coach-memory': at(() => '/me/coach-memory'),
  'PUT /me/coach-memory': at(
    () => '/me/coach-memory',
    () => ({ isOn: false }),
  ),
  'DELETE /me/coach-memory': at(() => '/me/coach-memory'),
  'GET /me/learning-paths': at(() => '/me/learning-paths'),
  'GET /me/learning-paths/:pathId': at((a) => `/me/learning-paths/${a.path}`),
  'GET /me/progress': [at(() => '/me/progress'), at((a) => `/me/progress?courseId=${a.course}`)],
  'GET /me/progress/summary': at(() => '/me/progress/summary'),
  'POST /me/attempts/:attemptId/progress': at(
    (a) => `/me/attempts/${a.attempt}/progress`,
    () => ({ launchId: LAUNCH, positionSeconds: 1, watchedSeconds: 1 }),
  ),
  'POST /me/attempts/:attemptId/complete': at((a) => `/me/attempts/${a.attempt}/complete`),
  'POST /me/attempts/:attemptId/poll': at(
    (a) => `/me/attempts/${a.attempt}/poll`,
    () => ({ optionIds: [LAUNCH], withNames: false }),
  ),
  'POST /me/attempts/:attemptId/playback': at(
    (a) => `/me/attempts/${a.attempt}/playback`,
    () => ({ launchId: LAUNCH }),
  ),
  'GET /me/attempts/:attemptId/sessions': at((a) => `/me/attempts/${a.sessionAttempt}/sessions`),
  'GET /me/attempts/:attemptId/sessions/:dateId/calendar': at(
    (a) => `/me/attempts/${a.sessionAttempt}/sessions/${a.sessionDate}/calendar`,
  ),
  'PUT /me/attempts/:attemptId/sessions': [
    at(
      (a) => `/me/attempts/${a.sessionAttempt}/sessions`,
      (a) => ({ dateId: a.sessionDate }),
    ),
    at(
      (a) => `/me/attempts/${a.sessionAttempt}/sessions`,
      () => ({ dateId: null }),
    ),
  ],
  'GET /courses/:courseId/sessions': at((a) => `/courses/${a.dividedCourse}/sessions`),
  'POST /courses/:courseId/sessions/:itemId/dates': at(
    (a) => `/courses/${a.dividedCourse}/sessions/${a.sessionItem}/dates`,
    () => ({ id: LAUNCH, ...SESSION_DATE }),
  ),
  'PUT /courses/:courseId/session-dates/:dateId': at(
    (a) => `/courses/${a.dividedCourse}/session-dates/${a.sessionDate}`,
    () => ({ revision: 0, ...SESSION_DATE }),
  ),
  'POST /courses/:courseId/session-dates/:dateId/cancel': at(
    (a) => `/courses/${a.dividedCourse}/session-dates/${a.sessionDate}/cancel`,
  ),
  'GET /courses/:courseId/session-dates/:dateId/people': at(
    (a) => `/courses/${a.dividedCourse}/session-dates/${a.sessionDate}/people`,
  ),
  'POST /courses/:courseId/session-dates/:dateId/attendance': [
    at(
      (a) => `/courses/${a.dividedCourse}/session-dates/${a.sessionDate}/attendance`,
      () => ({ mark: 'present' }),
    ),
    at(
      (a) => `/courses/${a.dividedCourse}/session-dates/${a.sessionDate}/attendance`,
      (a) => ({ signUpId: a.signUp, mark: 'absent' }),
    ),
  ],
  'GET /me/attempts/:attemptId/question-tries': at(
    (a) => `/me/attempts/${a.questionAttempt}/question-tries`,
  ),
  'POST /me/attempts/:attemptId/question-tries': at(
    (a) => `/me/attempts/${a.questionAttempt}/question-tries`,
  ),
  'POST /me/attempts/:attemptId/question-tries/:tryId/answers': at(
    (a) => `/me/attempts/${a.questionAttempt}/question-tries/${a.questionTry}/answers`,
    () => ({ place: 1, answer: { optionIds: [RIGHT_OPTION] } }),
  ),
  'GET /me/attempts/:attemptId/entries': at((a) => `/me/attempts/${a.entryAttempt}/entries`),
  'POST /me/attempts/:attemptId/entries': at(
    (a) => `/me/attempts/${a.entryAttempt}/entries`,
    () => ({ id: LAUNCH, answers: { [ENTRY_FIELDS.name]: 'Added' } }),
  ),
  'PUT /me/attempts/:attemptId/entries/:entryId': at(
    (a) => `/me/attempts/${a.entryAttempt}/entries/${a.entry}`,
    () => ({ was: ENTRY_SEEN, answers: { [ENTRY_FIELDS.name]: 'Changed' } }),
  ),
  'DELETE /me/attempts/:attemptId/entries/:entryId': at(
    (a) => `/me/attempts/${a.entryAttempt}/entries/${a.oldEntry}`,
  ),
  'GET /me/attempts/:attemptId/hand-ins': at((a) => `/me/attempts/${a.handInAttempt}/hand-ins`),
  'POST /me/attempts/:attemptId/hand-ins': at(
    (a) => `/me/attempts/${a.openAttempt}/hand-ins`,
    () => ({ id: LAUNCH, work: { format: 'text', text: 'My plan' } }),
  ),
  'GET /me/attempts/:attemptId/hand-in-files/:fileId': at(
    (a) => `/me/attempts/${a.handInAttempt}/hand-in-files/${a.handInFile}`,
  ),
  'PUT /me/attempts/:attemptId/hand-in-files/:fileId': at(
    (a) => `/me/attempts/${a.openAttempt}/hand-in-files/${LAUNCH}?fileName=Plan.pdf`,
    () => Buffer.from('%PDF-1.7 %%EOF'),
    'application/octet-stream',
  ),
  'DELETE /me/attempts/:attemptId/hand-in-files/:fileId': at(
    (a) => `/me/attempts/${a.handInAttempt}/hand-in-files/${a.handInFile}`,
  ),
  'POST /me/attempts/:attemptId/peer-reviews': at(
    (a) => `/me/attempts/${a.handInAttempt}/peer-reviews`,
  ),
  'POST /me/attempts/:attemptId/peer-reviews/:reviewId': at(
    (a) => `/me/attempts/${a.handInAttempt}/peer-reviews/${a.peerReview}`,
    () => ({ answers: [{ words: 'Clear.' }, { points: 1 }] }),
  ),
  'POST /courses/:courseId/video-uploads': at(
    (a) => `/courses/${a.videoCourse}/video-uploads`,
    () => ({ fileName: 'a.mp4', byteSize: 100 }),
  ),
  'POST /courses/:courseId/modules/:moduleId/video-uploads': at(
    (a) => `/courses/${a.dividedCourse}/modules/${a.module}/video-uploads`,
    () => ({ fileName: 'a.mp4', byteSize: 100 }),
  ),
  'POST /courses/:courseId/items/:itemId/video-uploads': at(
    (a) => `/courses/${a.dividedCourse}/items/${a.videoItem}/video-uploads`,
    () => ({ fileName: 'a.mp4', byteSize: 100 }),
  ),
  'GET /courses/:courseId/video-uploads': at((a) => `/courses/${a.videoCourse}/video-uploads`),
  'GET /video-uploads/:uploadId': at((a) => `/video-uploads/${a.video}`),
  'PUT /video-uploads/:uploadId/parts/:partNumber': at(
    (a) => `/video-uploads/${a.video}/parts/1`,
    () => FILE,
    'application/octet-stream',
  ),
  'POST /video-uploads/:uploadId/complete': at((a) => `/video-uploads/${a.video}/complete`),
  'DELETE /video-uploads/:uploadId': at((a) => `/video-uploads/${a.video}`),
  'GET /videos/:videoId/captions': at((a) => `/videos/${a.playedVideo}/captions`),
  'PUT /videos/:videoId/captions/:language': at(
    (a) => `/videos/${a.playedVideo}/captions/de`,
    () => CAPTIONS,
    'application/octet-stream',
  ),
  'DELETE /videos/:videoId/captions/:language': at((a) => `/videos/${a.playedVideo}/captions/en`),
  'GET /me/videos/:videoId/captions/:language': at(
    (a) => `/me/videos/${a.playedVideo}/captions/en`,
  ),

  'GET /admin/overview': at(() => '/admin/overview'),
  'GET /audit-events': [
    at(() => '/audit-events'),
    at((a) => `/audit-events?subjectType=person&subjectId=${a.lead}`),
    at((a) => `/audit-events?actorType=person&actorId=${a.lead}`),
  ],
  'GET /audit-events/export': [
    at(() => '/audit-events/export'),
    at((a) => `/audit-events/export?subjectType=person&subjectId=${a.lead}`),
  ],
  'GET /learning-events': [
    at(() => '/learning-events'),
    at((a) => `/learning-events?personId=${a.lead}`),
    at((a) => `/learning-events?courseId=${a.course}`),
  ],
  'GET /progress/courses': [
    at(() => '/progress/courses'),
    at((a) => `/progress/courses?unit=${a.unit}`),
  ],
  'GET /progress/courses/:courseId/lessons': [
    at((a) => `/progress/courses/${a.course}/lessons`),
    at((a) => `/progress/courses/${a.course}/lessons?unitId=${a.unit}`),
    at((a) => `/progress/courses/${a.course}/lessons?groupId=${a.group}`),
    at((a) => `/progress/courses/${a.course}/lessons?courseGroupId=${a.courseGroup}`),
  ],
  'GET /progress/courses/:courseId/polls/:itemId': at(
    (a) => `/progress/courses/${a.pollCourse}/polls/${a.pollItem}`,
  ),
  'GET /progress/courses/:courseId/polls/:itemId/export': at(
    (a) => `/progress/courses/${a.pollCourse}/polls/${a.pollItem}/export`,
  ),
  'GET /progress/courses/:courseId/gradebook': [
    at((a) => `/progress/courses/${a.dividedCourse}/gradebook`),
    at((a) => `/progress/courses/${a.course}/gradebook?search=a`),
  ],
  'GET /progress/courses/:courseId/gradebook/export': at(
    (a) => `/progress/courses/${a.dividedCourse}/gradebook/export`,
  ),
  'POST /progress/courses/:courseId/gradebook/spreadsheet/check': at(
    (a) => `/progress/courses/${a.dividedCourse}/gradebook/spreadsheet/check`,
    GRADES,
    'text/csv',
  ),
  // The key of no check: refused once the course is found, whoever is named. The check asks for
  // somebody of another organisation.
  'POST /progress/courses/:courseId/gradebook/spreadsheet': at(
    (a) => `/progress/courses/${a.dividedCourse}/gradebook/spreadsheet?seen=${'0'.repeat(128)}`,
    () => Buffer.from('email,lesson,score,reason\nnobody@example.test,Any,80,Marked again\n'),
    'text/csv',
  ),
  'GET /progress/courses/:courseId/gradebook/:userId/lessons/:lessonId': at(
    (a) => `/progress/courses/${a.dividedCourse}/gradebook/${a.lead}/lessons/${a.handInLesson}`,
  ),
  'POST /progress/courses/:courseId/gradebook/:userId/lessons/:lessonId/corrections': at(
    (a) =>
      `/progress/courses/${a.dividedCourse}/gradebook/${a.lead}/lessons/${a.handInLesson}/corrections`,
    () => ({ score: 90, reason: 'Said aloud', seen: 1 }),
  ),
  'GET /progress/courses/:courseId/hand-ins': [
    at((a) => `/progress/courses/${a.dividedCourse}/hand-ins`),
    at((a) => `/progress/courses/${a.dividedCourse}/hand-ins?show=reviewed`),
  ],
  'GET /progress/courses/:courseId/hand-ins/:handInId': at(
    (a) => `/progress/courses/${a.dividedCourse}/hand-ins/${a.handIn}`,
  ),
  'GET /progress/courses/:courseId/hand-ins/:handInId/files/:fileId': at(
    (a) => `/progress/courses/${a.dividedCourse}/hand-ins/${a.handIn}/files/${a.handInFile}`,
  ),
  'POST /progress/courses/:courseId/hand-ins/:handInId/review': at(
    (a) => `/progress/courses/${a.dividedCourse}/hand-ins/${a.handIn}/review`,
    () => ({ decision: 'accept' }),
  ),
  'POST /progress/courses/:courseId/hand-ins/:handInId/peer-reviews': at(
    (a) => `/progress/courses/${a.dividedCourse}/hand-ins/${a.reviewedWork}/peer-reviews`,
  ),
  'POST /progress/courses/:courseId/hand-ins/:handInId/peer-reviews/:reviewId/take-away': at(
    (a) =>
      `/progress/courses/${a.dividedCourse}/hand-ins/${a.reviewedWork}/peer-reviews/${a.peerReview}/take-away`,
  ),
  'GET /progress/courses/:courseId/learners': [
    at((a) => `/progress/courses/${a.course}/learners`),
    at((a) => `/progress/courses/${a.course}/learners?status=not_finished`),
    at((a) => `/progress/courses/${a.course}/learners?unitId=${a.unit}`),
    at((a) => `/progress/courses/${a.course}/learners?groupId=${a.group}`),
    at((a) => `/progress/courses/${a.course}/learners?courseGroupId=${a.courseGroup}`),
    at((a) => `/progress/courses/${a.course}/learners?courseGroupSetId=${a.courseGroupSet}`),
  ],
  'GET /progress/courses/:courseId/learners/:userId/lessons': at(
    (a) => `/progress/courses/${a.dividedCourse}/learners/${a.lead}/lessons`,
  ),
  'GET /progress/courses/:courseId/learners/export': [
    at((a) => `/progress/courses/${a.course}/learners/export`),
    at((a) => `/progress/courses/${a.course}/learners/export?unitId=${a.unit}`),
    at((a) => `/progress/courses/${a.course}/learners/export?groupId=${a.group}`),
    at((a) => `/progress/courses/${a.course}/learners/export?courseGroupId=${a.courseGroup}`),
  ],
  'GET /progress/learners/export': [
    at(() => '/progress/learners/export'),
    at((a) => `/progress/learners/export?unit=${a.unit}`),
  ],
  'GET /progress/people/:id/courses': at((a) => `/progress/people/${a.person}/courses`),
  'GET /progress/at-risk': [
    at(() => '/progress/at-risk'),
    at((a) => `/progress/at-risk?unit=${a.unit}`),
  ],
  'GET /progress/people/:id/prior-learning': at(
    (a) => `/progress/people/${a.person}/prior-learning`,
  ),
  'GET /progress/people/:id/prior-learning/:priorLearningId/file': at(
    (a) => `/progress/people/${a.person}/prior-learning/${a.theirPriorLearning}/file`,
  ),
  'POST /progress/people/:id/prior-learning/:priorLearningId/review': at(
    (a) => `/progress/people/${a.person}/prior-learning/${a.theirPriorLearning}/review`,
    () => ({ revision: 1, decision: 'accept' }),
  ),
  'GET /progress/people/:id/skill-evidence': at(
    (a) => `/progress/people/${a.person}/skill-evidence`,
  ),
  'GET /progress/people/:id/skill-plans': at((a) => `/progress/people/${a.person}/skill-plans`),
  'GET /progress/people/:id/skill-plans/:skillId': at(
    (a) => `/progress/people/${a.person}/skill-plans/${a.skill}`,
  ),
  'POST /progress/people/:id/skill-plans/:skillId': at(
    (a) => `/progress/people/${a.person}/skill-plans/${a.skill}`,
    () => ({ step: 'note', revision: 1, note: 'Well done' }),
  ),
  'GET /progress/summary': [
    at(() => '/progress/summary'),
    at((a) => `/progress/summary?unit=${a.unit}`),
  ],
  'GET /progress/units': [
    at(() => '/progress/units'),
    at((a) => `/progress/units?parentId=${a.unit}`),
  ],
  'GET /progress/learning-paths': at(() => '/progress/learning-paths'),
  'GET /progress/learning-paths/:pathId': at((a) => `/progress/learning-paths/${a.path}`),
  'GET /progress/learning-paths/:pathId/learners': at(
    (a) => `/progress/learning-paths/${a.path}/learners`,
  ),

  'GET /me/mcp-connection': at(() => '/me/mcp-connection'),
  'GET /admin/mcp': at(() => '/admin/mcp'),
  'PATCH /admin/mcp': at(
    () => '/admin/mcp',
    () => ({ enabled: false, chatgpt: false, claude: false, write: false, version: 1 }),
  ),
  'GET /admin/course-emails': at(() => '/admin/course-emails'),
  'PUT /admin/course-emails': at(
    () => '/admin/course-emails',
    () => ({ enabled: false }),
  ),
  'GET /admin/community': at(() => '/admin/community'),
  'PUT /admin/community': at(
    () => '/admin/community',
    () => ({ enabled: false, version: 1 }),
  ),
  'GET /courses/:courseId/discussion': at((a) => `/courses/${a.course}/discussion`),
  'PUT /courses/:courseId/discussion': at(
    (a) => `/courses/${a.course}/discussion`,
    () => ({ enabled: false, version: 0 }),
  ),
  'GET /community/reports': [
    at(() => '/community/reports'),
    at((a) => `/community/reports?courseId=${a.course}`),
  ],
  'DELETE /community/reports/:id': at((a) => `/community/reports/${a.communityPost}`),
  'DELETE /community/posts/:id': at(runPost),
  'PUT /community/posts/:id/closed': at(
    (a) => `${runPost(a)}/closed`,
    () => ({ closed: true }),
  ),
  'PUT /community/posts/:id/pinned': at(
    (a) => `${runPost(a)}/pinned`,
    () => ({ pinned: true }),
  ),
  'GET /me/community': [
    at(() => COMMUNITY),
    at(() => `${COMMUNITY}?search=flour`),
    at((a) => `${COMMUNITY}?courseId=${a.course}`),
  ],
  'POST /me/community': at(
    () => COMMUNITY,
    () => ({ id: NEW_POST, title: 'Hello', text: 'Hello' }),
  ),
  'GET /me/community/:id': at(onePost),
  'PUT /me/community/:id': at(ownPost, () => ({ text: 'Hello again', version: 1 })),
  'DELETE /me/community/:id': at(ownPost),
  'POST /me/community/:id/replies': at(
    (a) => `${onePost(a)}/replies`,
    () => ({ id: NEW_REPLY, text: 'Hello' }),
  ),
  'POST /me/community/:id/report': at((a) => `${onePost(a)}/report`),
  'GET /admin/notifications': at(() => notifications),
  'GET /admin/notifications/people': [
    at((a) => notifications + '/people?courseId=' + a.course),
    at((a) => notifications + '/people?teamId=' + a.unit),
  ],
  'GET /admin/notifications/groups': at(() => noticeGroups),
  'POST /admin/notifications/groups': at(
    () => noticeGroups,
    (a) => ({ name: 'South', ids: [a.lead] }),
  ),
  'PUT /admin/notifications/groups/:id': at(savedNotice, () => ({ name: 'East' })),
  'DELETE /admin/notifications/groups/:id': at(savedNotice),
  'POST /admin/notifications/reach': [
    at(
      () => notifications + '/reach',
      (a) => ({ audience: { kind: 'everyone' }, courseId: a.course }),
    ),
    at(
      () => notifications + '/reach',
      (a) => ({ audience: { kind: 'team', id: a.unit }, courseId: a.course }),
    ),
    at(
      () => notifications + '/reach',
      (a) => ({ audience: { kind: 'course', id: a.course }, courseId: a.course }),
    ),
    at(
      () => notifications + '/reach',
      (a) => ({ audience: { kind: 'group', id: a.noticeGroup }, courseId: a.course }),
    ),
    at(
      () => notifications + '/reach',
      (a) => ({ audience: { kind: 'people', ids: [a.lead] }, courseId: a.course }),
    ),
  ],
  'GET /admin/notifications/:id/result': at(
    (a) => notifications + '/' + a.notification + '/result',
  ),
  'POST /admin/notifications/:id/remind': at(
    (a) => notifications + '/' + a.notification + '/remind',
  ),
  'POST /admin/notifications': [
    at(
      () => notifications,
      (a) => ({ ...notice, audience: { kind: 'people', ids: [a.lead] } }),
    ),
    at(
      () => notifications,
      (a) => ({ ...notice, audience: { kind: 'group', id: a.noticeGroup } }),
    ),
    at(
      () => notifications,
      (a) => ({ ...notice, audience: { kind: 'team', id: a.unit } }),
    ),
    at(
      () => notifications,
      (a) => ({ ...notice, audience: { kind: 'course', id: a.course } }),
    ),
    at(
      () => notifications,
      (a) => ({ ...notice, audience: { kind: 'everyone' }, courseId: a.course }),
    ),
  ],
  'DELETE /admin/notifications/:id': at((a) => notifications + '/' + a.scheduled),
  'GET /me/notifications': at(() => inbox),
  'GET /me/notifications/unopened': at(() => inbox + '/unopened'),
  'PUT /me/notifications/:id/opened': at((a) => inbox + '/' + a.notification + '/opened'),
  'PUT /me/notifications/opened': at(() => inbox + '/opened'),
  'GET /admin/reminders': at(() => '/admin/reminders'),
  'PUT /admin/reminders': at(
    () => '/admin/reminders',
    () => ({
      ...{ enabled: false, managers: false, completions: false },
      ...{ daysBefore: [7], daysAfter: [] },
    }),
  ),
  'POST /admin/scim/tokens': at(
    () => '/admin/scim/tokens',
    () => ({ label: 'New' }),
  ),
  'GET /admin/scim/tokens': at(() => '/admin/scim/tokens'),
  'DELETE /admin/scim/tokens/:id': at((a) => `/admin/scim/tokens/${a.scimToken}`),
  'GET /admin/webhooks': at(() => '/admin/webhooks'),
  'POST /admin/webhooks': at(
    () => '/admin/webhooks',
    () => ({ url: 'https://hooks.example.test/new', events: ['course.completed'] }),
  ),
  'PUT /admin/webhooks/:id': at(
    (a) => `/admin/webhooks/${a.webhook}`,
    () => ({ events: ['person.enrolled'], revision: 0 }),
  ),
  'DELETE /admin/webhooks/:id': at((a) => `/admin/webhooks/${a.webhook}`),
  'GET /admin/webhooks/:id/deliveries': at((a) => `/admin/webhooks/${a.webhook}/deliveries`),
  'POST /admin/webhooks/:id/secret': at(
    (a) => `/admin/webhooks/${a.webhook}/secret`,
    () => ({ revision: 0 }),
  ),
  'POST /admin/webhooks/:id/test': at((a) => `/admin/webhooks/${a.webhook}/test`),
  'POST /admin/lti/addons/read': at(
    () => '/admin/lti/addons/read',
    () => ({ file: anAddonFile() }),
  ),
  'POST /admin/lti/addons': at(
    () => '/admin/lti/addons',
    () => ({ file: anAddonFile(), allow: { fields: [], roster: 'off', events: [] } }),
  ),
  'PUT /admin/lti/addons': at(
    () => '/admin/lti/addons',
    () => ({
      file: anAddonFile(),
      allow: { fields: [], roster: 'off', events: [] },
      seen: 'as it was',
    }),
  ),
  'PUT /admin/lti/addons/:toolId/paused': at(
    (a) => `/admin/lti/addons/${a.ltiTool}/paused`,
    () => ({ paused: true }),
  ),
  'POST /admin/lti/tools': at(
    () => '/admin/lti/tools',
    () => TOOL,
  ),
  'GET /admin/lti/tools': at(() => '/admin/lti/tools'),
  'GET /lti-tools': at(() => '/lti-tools'),
  'GET /lesson-addons': at(() => '/lesson-addons'),
  'POST /lti-tools/:toolId/choices': at((a) => `/lti-tools/${a.ltiTool}/choices`),
  'GET /lti-choices/:choiceId': at((a) => `/lti-choices/${a.ltiChoice}`),
  'GET /admin/lti/tools/:toolId': at((a) => `/admin/lti/tools/${a.ltiTool}`),
  'PATCH /admin/lti/tools/:toolId': at(
    (a) => `/admin/lti/tools/${a.ltiTool}`,
    () => ({ name: 'New' }),
  ),
  'DELETE /admin/lti/tools/:toolId': at((a) => `/admin/lti/tools/${a.ltiTool}`),
  'POST /admin/lti/tools/:toolId/test': at((a) => `/admin/lti/tools/${a.ltiTool}/test`),
  'GET /admin/lti/shared-courses': at(() => '/admin/lti/shared-courses'),
  'POST /admin/lti/shared-courses': at(
    () => '/admin/lti/shared-courses',
    (a) => ({ name: 'New', courseId: a.course }),
  ),
  'PATCH /admin/lti/shared-courses/:sharedId': at(
    (a) => `/admin/lti/shared-courses/${a.sharedCourse}`,
    () => ({ name: 'New' }),
  ),
  'DELETE /admin/lti/shared-courses/:sharedId': at(
    (a) => `/admin/lti/shared-courses/${a.sharedCourse}`,
  ),
  'GET /admin/items/:itemId/context-policy': at((a) => `/admin/items/${a.course}/context-policy`),
  'PUT /admin/items/:itemId/context-policy': at(
    (a) => `/admin/items/${a.course}/context-policy`,
    () => ({ allowedFields: ['role'] }),
  ),
  'GET /admin/ai-provider': at(() => '/admin/ai-provider'),
  'PUT /admin/ai-provider/:provider': at(
    () => PROVIDER,
    () => ({ model: 'm2', key: 'a-made-up-key-0002' }),
  ),
  'DELETE /admin/ai-provider/:provider': at(() => PROVIDER),
  'POST /admin/ai-provider/:provider/use': at(() => PROVIDER + '/use'),
  'GET /admin/creatium': at(() => CREATIUM),
  'PUT /admin/creatium': at(
    () => CREATIUM,
    () => ({ key: 'sk_live_made-up-0002' }),
  ),
  'DELETE /admin/creatium': at(() => CREATIUM),
  'GET /admin/meeting-server': at(() => MEETINGS),
  'PUT /admin/meeting-server': at(
    () => MEETINGS,
    () => ({ address: 'https://rooms.example.test', secret: 'made-up-secret' }),
  ),
  'DELETE /admin/meeting-server': at(() => MEETINGS),
  'GET /creatium/courses': at(() => '/creatium/courses'),
  'POST /creatium/courses': at(
    () => '/creatium/courses',
    () => ({ title: 'New', topic: 'Ladders', themeId: 't1' }),
  ),
  'POST /creatium/courses/remix': at(
    () => '/creatium/courses/remix',
    (a) => ({ courseId: a.course, title: 'New', changes: 'Shorter' }),
  ),
  'GET /admin/connector-apps': at(() => '/admin/connector-apps'),
  'PUT /admin/connector-apps/:provider': at(
    () => APP,
    () => ({ clientId: 'new', clientSecret: 'made-up' }),
  ),
  'PUT /admin/connector-apps/:provider/ready-made': at(() => `${APP}/ready-made`),
  'DELETE /admin/connector-apps/:provider': at(() => APP),
  'GET /me/connectors': at(() => '/me/connectors'),
  'GET /cloud-files': at(() => '/cloud-files'),
  'GET /me/cloud-files': at(() => '/me/cloud-files'),
  'DELETE /me/connectors/:provider': at(() => '/me/connectors/google_drive'),
  'PUT /me/connectors/:provider/coaches': at(
    () => '/me/connectors/google_drive/coaches',
    () => ({ allowed: true }),
  ),
};

/** One entry for each request, some routes having several. */
export const asks = Object.entries(requests).flatMap(([route, given]) =>
  [given].flat().map((one, i): Ask & { label: string } => ({
    route,
    with: one,
    label: i === 0 ? route : `${route} (${i + 1})`,
  })),
);

// Server settings and jobs are off limits as soon as there is a second organization.
const mail = '/admin/mail';
const settings = () => ({
  host: 'smtp.example.test',
  port: 587,
  secure: false,
  username: '',
  fromName: '',
  fromAddress: 'courses@example.test',
});
export const mailRequests: Ask[] = [
  { route: 'GET /admin/jobs', with: at(() => '/admin/jobs') },
  {
    route: 'POST /admin/jobs/:job/retry',
    with: at(
      () => '/admin/jobs/mail/retry',
      () => ({ runId: LAUNCH }),
    ),
  },
  { route: 'GET /admin/mail', with: at(() => mail) },
  { route: 'PUT /admin/mail', with: at(() => mail, settings) },
  { route: 'DELETE /admin/mail', with: at(() => mail) },
  { route: 'POST /admin/mail/test', with: at(() => mail + '/test', settings) },
];

/** Routes with nothing here to swap, each with the reason. */
export const leftOut: Record<string, string> = {
  'GET /health': 'whether the process is up',
  'GET /ready': 'whether the install is ready',
  'GET /.well-known/jwks.json': 'public keys of the install',
  'GET /openapi.json': 'the API document',
  'GET /mail/status': 'whether the install can send mail',
  'GET /packages/status': 'whether the install takes packages',
  'GET /invites/open/:token': 'the secret link is the credential',
  'POST /invites/open/:token/password': 'the secret link is the credential',
  'GET /media/videos/:token': 'the secret link is the credential',
  'GET /calendar/:key': 'the secret link is the credential',
  'GET /public/badges/:key': 'the secret link is the credential',
  'GET /public/badges/:key/logo': 'the secret link is the credential',
  'POST /from-other-lms/:sharedId/start': 'whoever comes from another LMS has no organization yet',
  'POST /from-other-lms/:sharedId/finish': 'what the other LMS signed is the credential',
  'GET /admin/lti/keys': 'the public keys of the install',
  'POST /admin/lti/keys/rotate': 'the keys of the install',
  'POST /admin/ai-provider/:provider/check': 'calls the provider with the key it is given',
  'POST /admin/creatium/check': 'calls Creatium with the key it is given',
  'POST /admin/meeting-server/check': 'calls the meeting server it is given',
  'POST /courses/:courseId/session-dates/:dateId/join':
    'calls the meeting server of the organization; session-room.integration.test.ts asks it',
  'POST /me/attempts/:attemptId/sessions/:dateId/join':
    'calls the meeting server of the organization; session-room.integration.test.ts asks it',
  'GET /creatium/cost': 'asks Creatium with the key of the caller’s organization',
  'GET /creatium/options': 'asks Creatium with the key of the caller’s organization',
  'POST /me/connectors/:provider/sign-in': 'sends the caller to the provider',
  'POST /me/connectors/finish': 'the secret state is the credential, and it is one person’s',
  'POST /me/connectors/:provider/sync': 'calls the provider for the caller',
  'POST /cloud-files/:provider/sign-in': 'sends the caller to the provider',
  'POST /cloud-files/open': 'the secret state is the credential, and it is one person’s',
  'POST /cloud-files/list': 'the secret ticket is the credential, and it is one person’s',
  'POST /cloud-files/copy': 'the secret ticket is the credential, and it is one person’s',
  'POST /cloud-files/close': 'the secret ticket is the credential, and it is one person’s',
  'POST /me/cloud-files/close': 'the secret ticket is the credential, and it is one person’s',
  'POST /me/cloud-files/:provider/sign-in': 'sends the caller to the provider',
  'POST /me/cloud-files/open': 'the secret state is the credential, and it is one person’s',
  'POST /me/cloud-files/list': 'the secret ticket is the credential, and it is one person’s',
  'POST /me/attempts/:attemptId/hand-in-files/:fileId/copy':
    'the secret ticket is the credential, and it is one person’s',
};
