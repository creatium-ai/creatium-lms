import { type Ask } from './two-organisations.js';
import { at } from './request-fixtures.js';
import { accountRequests, setupRequests } from './account-requests.js';
import { courseRequests } from './course-requests.js';
import { learningRequests } from './learning-requests.js';
import { activityRequests } from './activity-requests.js';

/**
 * Every route of the API with a session. A new route fails the test until it is here, with each
 * id it takes: in the path, the query or the body.
 */
const requests: Record<string, Ask['with'] | Ask['with'][]> = {
  ...accountRequests,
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
  ...setupRequests,
  ...courseRequests,
  ...learningRequests,
  ...activityRequests,
};

/** One entry for each request, some routes having several. */
export const asks = Object.entries(requests).flatMap(([route, given]) =>
  [given].flat().map((one, i): Ask & { label: string } => ({
    route,
    with: one,
    label: i === 0 ? route : `${route} (${i + 1})`,
  })),
);

// The install's mail server is off limits as soon as there is a second organisation.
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
  'GET /admin/lti/keys': 'the public keys of the install',
  'POST /admin/lti/keys/rotate': 'the keys of the install',
  'POST /admin/ai-provider/:provider/check': 'calls the provider with the key it is given',
  'POST /me/connectors/:provider/sign-in': 'sends the caller to the provider',
  'POST /me/connectors/finish': 'the secret state is the credential, and it is one person’s',
  'POST /me/connectors/:provider/sync': 'calls the provider for the caller',
};
