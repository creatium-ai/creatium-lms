import { createLogger } from '@open-lms/logger';
import { captureLogs } from '@open-lms/logger/testing';
import { type Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ErrorBody, MeResponse, PERMISSIONS } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import {
  AUDIENCE,
  ISSUER,
  startIdentityProvider,
  type FakeIdentityProvider,
} from './identity-provider.js';
import { testLaunchKey } from './launch-key.js';
import { PERSON } from './test-app.js';
import { createApp, type AppOptions } from '../app.js';
import { createAuthenticate } from '../auth/authenticate.js';
import { loadPrincipal } from '../auth/principal.js';
import { createTokenVerifier } from '../auth/token.js';
import { ensureFirstAdmin } from '../first-admin.js';
import { testAccess } from '../mcp/__tests__/access-fixture.js';
import { overUnits, type RouteInfo } from '../http/route.js';

const up = () => Promise.resolve(true);
const down = () => Promise.resolve(false);
const broken = () => Promise.reject(new Error('connection refused'));
const quiet = () => undefined;
const app = (readiness?: AppOptions['readiness']) => createApp({ readiness });

describe('GET /health', () => {
  it('answers ok', async () => {
    const res = await request(app()).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });
});

describe('GET /ready', () => {
  it('is 200 when the database and storage answer', async () => {
    const res = await request(app({ database: up, storage: up })).get('/ready');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ready: true, checks: { database: true, storage: true } });
  });

  it('is 503 and names the failing check when storage is down', async () => {
    const res = await request(app({ database: up, storage: down })).get('/ready');
    expect(res.status).toBe(503);
    expect(res.body.checks).toEqual({ database: true, storage: false });
  });

  it('treats a throwing check as not ready', async () => {
    const res = await request(app({ database: broken, storage: up })).get('/ready');
    expect(res.status).toBe(503);
    expect(res.body.checks.database).toBe(false);
  });

  it('shows launch signing as off when its key is set but bad, and stays ready', async () => {
    const broken = createApp({
      readiness: { database: up, storage: up },
      launchSigningBroken: true,
    });

    const res = await request(broken).get('/ready');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      ready: true,
      checks: { database: true, storage: true, launchSigning: false },
    });
  });

  it('still names a failing check beside a bad launch key', async () => {
    const broken = createApp({
      readiness: { database: up, storage: down },
      launchSigningBroken: true,
    });

    const res = await request(broken).get('/ready');

    expect(res.status).toBe(503);
    expect(res.body.checks).toEqual({ database: true, storage: false, launchSigning: false });
  });

  it('shows MCP as off when it is switched on but its settings are bad, and stays ready', async () => {
    const broken = createApp({ readiness: { database: up, storage: up }, mcpBroken: true });

    const res = await request(broken).get('/ready');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      ready: true,
      checks: { database: true, storage: true, mcp: false },
    });
    expect((await request(broken).post('/mcp')).status).toBe(404);
  });

  it('is 503 when no checks are wired', async () => {
    const res = await request(app()).get('/ready');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ ready: false, checks: {} });
  });
});

interface Layer {
  name: string;
  route?: { path: string; methods: Record<string, boolean> };
}

const layersOf = (server: Express): Layer[] =>
  (server.router as unknown as { stack: Layer[] }).stack;

function expressRoutes(server: Express): string[] {
  return layersOf(server).flatMap((layer) =>
    layer.route ? Object.keys(layer.route.methods).map((m) => `${m} ${layer.route?.path}`) : [],
  );
}

describe('the routes', () => {
  const server = createApp({ pushEnabled: true });
  const declared = server.locals.routes as RouteInfo[];

  it('are all declared through the route helper, so each one states who may call it', () => {
    expect(expressRoutes(server)).toEqual(declared.map((r) => `${r.method} ${r.path}`));
    expect(declared.length).toBeGreaterThan(0);
  });

  // A router or static folder mounted with `app.use` would serve paths with no access rule.
  it('are the only thing mounted besides the known middleware', () => {
    const logging = createApp({
      pushEnabled: true,
      logger: createLogger({ service: 'api', level: 'silent' }),
    });
    const others = layersOf(logging).filter((layer) => !layer.route);
    expect(others.map((layer) => layer.name)).toEqual([
      'assignRequestId',
      'writeRequestLine',
      'helmetMiddleware',
      'router', // SCIM has its own bearer check and protocol error shape.
      'router', // LTI has its own messages, tokens and media types; see lti/endpoint.ts.
      'notFound',
      'answerError',
    ]);
    expect(expressRoutes(logging)).toEqual(expressRoutes(server));
  });

  // Adding a route nobody has to sign in for means adding it here on purpose.
  // An invite link is opened by someone who cannot sign in yet: the token in it is the proof,
  // for the page behind it and for the first password of the account the invite made. A video
  // address carries its own proof too, and so do that of a person's calendar and of a badge that its
  // owner made public. Somebody from another LMS proves who they are with what that LMS signed.
  it('are public only for the status checks, links with a proof and the way in from another LMS', () => {
    const open = declared.filter((r) => r.access === 'public').map((r) => r.path);
    expect(open).toEqual([
      '/health',
      '/ready',
      '/invites/open/:token',
      '/invites/open/:token/password',
      '/calendar/:key',
      '/from-other-lms/:sharedId/start',
      '/from-other-lms/:sharedId/finish',
      '/public/badges/:key',
      '/public/badges/:key/logo',
      '/media/videos/:token',
    ]);
  });

  // Coaches and roleplays outside the LMS fetch the launch key set without a token.
  it('add only the public launch key set when a launch key is set', async () => {
    const withKey = createApp({ launchKey: (await testLaunchKey()).key });
    const routes = withKey.locals.routes as RouteInfo[];
    const open = routes.filter((r) => r.access === 'public').map((r) => r.path);
    expect(open).toEqual([
      '/health',
      '/ready',
      '/.well-known/jwks.json',
      '/invites/open/:token',
      '/invites/open/:token/password',
      '/calendar/:key',
      '/from-other-lms/:sharedId/start',
      '/from-other-lms/:sharedId/finish',
      '/public/badges/:key',
      '/public/badges/:key/logo',
      '/media/videos/:token',
    ]);
    expect(expressRoutes(withKey)).toEqual(routes.map((r) => `${r.method} ${r.path}`));
  });

  // Adding a tool lets an AI assistant call the route for the signed-in person, so it is on purpose.
  it('offer only these tools through MCP', () => {
    const tools = declared.flatMap((r) =>
      [r.mcp ?? []].flat().map((tool) => `${tool.name} ${r.method} ${r.path}`),
    );
    expect(tools).toEqual([
      'get_current_user get /me',
      'find_people get /people',
      'get_person get /people/:id',
      'get_my_learning_profile get /me/profile',
      'list_groups get /groups',
      'list_group_members get /groups/:id/members',
      'list_teams get /org-units',
      'list_team_members get /org-units/:id/members',
      'list_courses_i_manage get /courses',
      'create_draft_course post /courses/drafts',
      'get_course_content get /courses/:courseId/content',
      'get_lesson_page get /lesson-pages/:pageId/markdown',
      'list_my_courses get /me/courses',
      'get_course get /me/courses/:courseId',
      'get_my_progress get /me/progress',
      'list_course_progress get /progress/courses',
      'list_course_learners get /progress/courses/:courseId/learners',
      'get_person_progress get /progress/people/:id/courses',
      'get_progress_summary get /progress/summary',
      'list_team_progress get /progress/units',
      'get_creatium_options get /creatium/options',
      'list_creatium_courses get /creatium/courses',
      'estimate_creatium_course get /creatium/cost',
      'create_creatium_course post /creatium/courses',
      'remix_creatium_course post /creatium/courses/remix',
    ]);
  });

  // /mcp speaks a protocol, so it is mounted beside the routes, not through the helper. It signs
  // in like a route and runs each tool's own route steps, so nothing behind it is public.
  it('advertise public metadata and require sign-in on all MCP methods when enabled', async () => {
    const noToken = createAuthenticate(
      () => Promise.reject(new Error('no token is sent')),
      () => Promise.reject(new Error('no token is sent')),
    );
    const withMcp = createApp({ authenticate: noToken, mcp: testAccess(noToken) });
    const added = expressRoutes(withMcp).filter((r) => !expressRoutes(server).includes(r));
    expect(added).toEqual([
      'get /.well-known/oauth-protected-resource/mcp',
      'post /mcp',
      'get /mcp',
      'delete /mcp',
    ]);
    const middleware = (app: Express) =>
      layersOf(app).flatMap((layer) => (layer.route ? [] : [layer.name]));
    expect(middleware(withMcp)).toEqual(middleware(server));
    for (const method of ['post', 'get', 'delete'] as const) {
      const res = await request(withMcp)[method]('/mcp');
      expect(res.status).toBe(401);
      expect(res.headers['www-authenticate']).toContain('resource_metadata=');
    }
  });

  // Changing who may call a route means changing it here on purpose.
  it('each state the permission they need', () => {
    const access = Object.fromEntries(declared.map((r) => [`${r.method} ${r.path}`, r.access]));
    expect(access).toEqual({
      'get /health': 'public',
      'get /ready': 'public',
      'get /me': 'signed-in',
      'get /me/profile': 'signed-in',
      'get /me/name': 'signed-in',
      'put /me/name': 'signed-in',
      'get /me/language': 'signed-in',
      'put /me/language': 'signed-in',
      'put /admin/language': 'platform.manage',
      'get /me/sign-in': 'signed-in',
      'put /me/password': 'signed-in',
      'put /me/two-step': 'signed-in',
      'delete /me/two-step': 'signed-in',
      'delete /me/google': 'signed-in',
      'get /me/mcp-connection': 'signed-in',
      'get /me/lms': 'signed-in',
      'post /me/lms': 'signed-in',
      'get /openapi.json': 'signed-in',
      'get /admin/learners/:userId/profile': 'progress.read',
      'get /admin/items/:itemId/context-policy': 'context.manage',
      'put /admin/items/:itemId/context-policy': 'context.manage',
      'get /me/ai-coach': 'signed-in',
      'get /me/ai-coach/picture': 'signed-in',
      'put /admin/ai-coach': 'org.manage',
      'put /admin/ai-coach/picture': 'org.manage',
      'delete /admin/ai-coach/picture': 'org.manage',
      'get /me/brand': 'signed-in',
      'get /me/brand/background': 'signed-in',
      'get /me/brand/logo': 'signed-in',
      'get /me/brand/icon': 'signed-in',
      'get /me/brand/sign-in': 'signed-in',
      'get /me/brand/admin-home': 'signed-in',
      'put /admin/brand/look': 'org.manage',
      'put /admin/desktop-app': 'platform.manage',
      'put /admin/brand/theme': 'org.manage',
      'put /admin/brand/layout': 'org.manage',
      'post /admin/brand/website': 'org.manage',
      'post /admin/brand/website/pictures': 'org.manage',
      'put /admin/brand/logo': 'org.manage',
      'put /admin/brand/icon': 'org.manage',
      'delete /admin/brand/logo': 'org.manage',
      'delete /admin/brand/icon': 'org.manage',
      'put /admin/brand/v2/icon': 'org.manage',
      'delete /admin/brand/v2/icon': 'org.manage',
      'put /admin/brand/background': 'org.manage',
      'delete /admin/brand/background': 'org.manage',
      'put /admin/brand/sign-in': 'org.manage',
      'delete /admin/brand/sign-in': 'org.manage',
      'put /admin/brand/admin-home': 'org.manage',
      'delete /admin/brand/admin-home': 'org.manage',
      'get /me/consents': 'signed-in',
      'put /me/consents/:source': 'signed-in',
      'get /admin/overview': {
        anyOf: [
          { permission: 'people.read', over: 'unit' },
          { permission: 'progress.read', over: 'unit' },
          'courses.manage',
        ],
      },
      'get /audit-events': 'audit.read',
      'get /audit-events/export': 'audit.read',
      'get /people': { permission: 'people.read', over: 'unit' },
      'get /roles/export': 'roles.manage',
      'get /people/:id': { permission: 'people.read', over: 'unit' },
      'get /people/:id/data-export': 'people.manage',
      'get /me/data-export': 'signed-in',
      'post /people': 'people.manage',
      'post /people/import': 'people.manage',
      'post /people/import/check': 'people.manage',
      'patch /people/:id': 'people.manage',
      'post /people/:id/deactivate': 'people.manage',
      'post /people/:id/reactivate': 'people.manage',
      'put /people/:id/roles/:role': 'roles.manage',
      'delete /people/:id/roles/:role': 'roles.manage',
      'post /people/:id/roles/remove-admin': 'roles.manage',
      'post /invites': 'people.manage',
      'post /people/:id/invite/resend': 'people.manage',
      'post /people/:id/invite/cancel': 'people.manage',
      'get /invites/open/:token': 'public',
      'post /invites/open/:token/password': 'public',
      'get /mail/status': 'people.manage',
      'get /people/:id/unit-roles': 'roles.manage',
      'get /groups': 'people.read',
      'get /groups/:id': 'people.read',
      'post /groups': 'people.manage',
      'patch /groups/:id': 'people.manage',
      'delete /groups/:id': 'people.manage',
      'get /groups/:id/members': 'people.read',
      'post /groups/:id/members/add': 'people.manage',
      'post /groups/:id/members/remove': 'people.manage',
      'get /people/:id/groups': 'people.read',
      'get /admin/setup': 'platform.manage',
      'put /admin/setup': 'platform.manage',
      'get /admin/mcp': 'platform.manage',
      'get /admin/course-requests': 'platform.manage',
      'put /admin/course-requests': 'platform.manage',
      'get /me/team-requests': 'signed-in',
      'post /me/team-requests/:requestId/answer': 'signed-in',
      'get /admin/course-emails': 'platform.manage',
      'put /admin/course-emails': 'platform.manage',
      'get /admin/messages': 'platform.manage',
      'put /admin/messages': 'platform.manage',
      'get /admin/messages/reports': 'platform.manage',
      'delete /admin/messages/reports/:id': 'platform.manage',
      'get /admin/community': 'platform.manage',
      'put /admin/community': 'platform.manage',
      'get /community/reports': 'courses.manage',
      'delete /community/reports/:id': 'courses.manage',
      'delete /community/posts/:id': 'courses.manage',
      'put /community/posts/:id/closed': 'courses.manage',
      'put /community/posts/:id/pinned': 'courses.manage',
      'get /me/community': 'signed-in',
      'post /me/community': 'signed-in',
      'get /me/community/:id': 'signed-in',
      'put /me/community/:id': 'signed-in',
      'delete /me/community/:id': 'signed-in',
      'post /me/community/:id/replies': 'signed-in',
      'post /me/community/:id/report': 'signed-in',
      'get /admin/notifications/people': 'platform.manage',
      'get /admin/notifications/groups': 'platform.manage',
      'post /admin/notifications/groups': 'platform.manage',
      'put /admin/notifications/groups/:id': 'platform.manage',
      'delete /admin/notifications/groups/:id': 'platform.manage',
      'post /admin/notifications/reach': 'platform.manage',
      'get /admin/notifications/:id/result': 'platform.manage',
      'post /admin/notifications/:id/remind': 'platform.manage',
      'get /admin/notifications': 'platform.manage',
      'post /admin/notifications': 'platform.manage',
      'delete /admin/notifications/:id': 'platform.manage',
      'get /me/notice-choices': 'signed-in',
      'put /me/notice-choices': 'signed-in',
      'get /me/devices': 'signed-in',
      'put /me/devices': 'signed-in',
      'delete /me/devices': 'signed-in',
      'get /me/notifications': 'signed-in',
      'get /company-registration': 'platform.manage',
      'put /company-registration': 'platform.manage',
      'get /company-registration/requests': 'people.manage',
      'post /company-registration/requests/:id/approve': 'people.manage',
      'delete /company-registration/requests/:id': 'people.manage',
      'get /saved-reports': overUnits('progress.read'),
      'get /saved-reports/:id': overUnits('progress.read'),
      'get /saved-reports/:id/rows': overUnits('progress.read'),
      'get /saved-reports/:id/export': overUnits('progress.read'),
      'get /calendar-events': 'courses.manage',
      'post /calendar-events': 'courses.manage',
      'put /calendar-events/:id': 'courses.manage',
      'post /calendar-events/import': 'platform.manage',
      'post /calendar-events/import/check': 'platform.manage',
      'delete /calendar-events/:id': 'courses.manage',
      'get /me/calendar': 'signed-in',
      'get /badges': 'platform.manage',
      'post /badges': 'platform.manage',
      'get /badges/:id': 'platform.manage',
      'put /badges/:id': 'platform.manage',
      'delete /badges/:id': 'platform.manage',
      'get /badges/:id/people': 'platform.manage',
      'put /badges/:id/people/:userId': 'platform.manage',
      'delete /badges/:id/people/:userId': 'platform.manage',
      'get /me/badges': 'signed-in',
      'post /me/badges/:id/page': 'signed-in',
      'delete /me/badges/:id/page': 'signed-in',
      'get /public/badges/:key': 'public',
      'get /public/badges/:key/logo': 'public',
      'get /company-policies': 'platform.manage',
      'post /company-policies': 'platform.manage',
      'get /company-policies/:id': 'platform.manage',
      'put /company-policies/:id': 'platform.manage',
      'delete /company-policies/:id': 'platform.manage',
      'post /company-policies/:id/stop': 'platform.manage',
      'get /company-policies/:id/people': 'platform.manage',
      'get /company-policies/:id/people/export': 'platform.manage',
      'post /me/saved-reports': 'signed-in',
      'put /me/saved-reports/:id': 'signed-in',
      'delete /me/saved-reports/:id': 'signed-in',
      'put /me/saved-reports/:id/email': 'signed-in',
      'get /me/company-policies': 'signed-in',
      'get /me/company-policies/open': 'signed-in',
      'get /me/company-policies/:id': 'signed-in',
      'post /me/company-policies/:id/accept': 'signed-in',
      'get /me/messages': 'signed-in',
      'put /me/messages/mine': 'signed-in',
      'get /me/messages/places': 'signed-in',
      'get /me/messages/people': 'signed-in',
      'get /me/messages/people/:id': 'signed-in',
      'post /me/messages': 'signed-in',
      'get /me/messages/:id': 'signed-in',
      'put /me/messages/:id/read': 'signed-in',
      'put /me/messages/:id/blocked': 'signed-in',
      'delete /me/messages/:id/messages/:messageId': 'signed-in',
      'post /me/messages/:id/messages/:messageId/report': 'signed-in',
      'get /me/notifications/unopened': 'signed-in',
      'put /me/notifications/:id/opened': 'signed-in',
      'put /me/notifications/opened': 'signed-in',
      'get /admin/reminders': 'platform.manage',
      'put /admin/reminders': 'platform.manage',
      'get /admin/jobs': 'platform.manage',
      'post /admin/jobs/:job/retry': 'platform.manage',
      'get /admin/mail': 'platform.manage',
      'put /admin/mail': 'platform.manage',
      'delete /admin/mail': 'platform.manage',
      'post /admin/mail/test': 'platform.manage',
      'get /admin/course-picture-settings': 'platform.manage',
      'put /admin/course-picture-settings': 'platform.manage',
      'get /admin/lesson-explanations': 'platform.manage',
      'put /admin/lesson-explanations': 'platform.manage',
      'get /admin/ai-provider': 'platform.manage',
      'put /admin/ai-provider/:provider': 'platform.manage',
      'delete /admin/ai-provider/:provider': 'platform.manage',
      'post /admin/ai-provider/:provider/use': 'platform.manage',
      'post /admin/ai-provider/:provider/check': 'platform.manage',
      'get /admin/creatium': 'platform.manage',
      'put /admin/creatium': 'platform.manage',
      'delete /admin/creatium': 'platform.manage',
      'post /admin/creatium/check': 'platform.manage',
      'get /admin/meeting-server': 'platform.manage',
      'put /admin/meeting-server': 'platform.manage',
      'delete /admin/meeting-server': 'platform.manage',
      'post /admin/meeting-server/check': 'platform.manage',
      'get /creatium/options': 'courses.manage',
      'get /creatium/courses': 'courses.manage',
      'get /creatium/cost': 'courses.manage',
      'post /creatium/courses': 'courses.manage',
      'post /creatium/courses/remix': 'courses.manage',
      'patch /admin/mcp': 'platform.manage',
      'get /admin/scim/tokens': 'platform.manage',
      'post /admin/scim/tokens': 'platform.manage',
      'delete /admin/scim/tokens/:id': 'platform.manage',
      'get /admin/webhooks': 'platform.manage',
      'post /admin/webhooks': 'platform.manage',
      'put /admin/webhooks/:id': 'platform.manage',
      'delete /admin/webhooks/:id': 'platform.manage',
      'get /admin/webhooks/:id/deliveries': 'platform.manage',
      'post /admin/webhooks/:id/secret': 'platform.manage',
      'post /admin/webhooks/:id/test': 'platform.manage',
      'get /admin/group-role-mappings': 'roles.manage',
      'post /admin/group-role-mappings': 'roles.manage',
      'get /admin/group-role-mappings/:id': 'roles.manage',
      'patch /admin/group-role-mappings/:id': 'roles.manage',
      'delete /admin/group-role-mappings/:id': 'roles.manage',
      'get /org-units': { permission: 'people.read', over: 'unit' },
      'get /org-units/:id': { permission: 'people.read', over: 'unit' },
      'get /assessment-skills': 'courses.manage',
      'get /skills': 'org.manage',
      'post /skills': 'org.manage',
      'patch /skills/:id': 'org.manage',
      'post /org-units': 'org.manage',
      'get /job-roles': 'org.manage',
      'get /job-roles/:id': 'org.manage',
      'put /job-roles/:id/targets': 'org.manage',
      'get /people/:id/job-title': { anyOf: ['org.manage', 'progress.read'] },
      'put /people/:id/job-title': 'org.manage',
      'post /job-roles': 'org.manage',
      'patch /job-roles/:id': 'org.manage',
      'delete /job-roles/:id': 'org.manage',
      'get /own-fields': {
        anyOf: ['org.manage', 'people.manage', { permission: 'people.read', over: 'unit' }],
      },
      'get /own-fields/:id/use': 'org.manage',
      'post /own-fields': 'org.manage',
      'put /own-fields/order': 'org.manage',
      'patch /own-fields/:id': 'org.manage',
      'delete /own-fields/:id': 'org.manage',
      'patch /org-units/:id': 'org.manage',
      'delete /org-units/:id': 'org.manage',
      'get /org-units/:id/members': { permission: 'people.read', over: 'unit' },
      'put /org-units/:id/members/:userId': 'people.manage',
      'delete /org-units/:id/members/:userId': 'people.manage',
      'get /org-units/:id/roles': 'roles.manage',
      'put /org-units/:id/roles/:role/people/:userId': 'roles.manage',
      'delete /org-units/:id/roles/:role/people/:userId': 'roles.manage',
      'post /courses': 'courses.manage',
      'post /courses/spreadsheet/check': 'courses.manage',
      'post /courses/spreadsheet': 'courses.manage',
      'post /courses/drafts': 'courses.manage',
      'get /courses': 'courses.manage',
      'get /course-categories': 'courses.manage',
      'patch /course-categories': 'courses.manage',
      'get /packages/status': 'courses.manage',
      'get /courses/:courseId': 'courses.manage',
      'patch /courses/:courseId': 'courses.manage',
      'get /courses/:courseId/export': 'courses.manage',
      'post /courses/import/check': 'courses.manage',
      'post /courses/import': 'courses.manage',
      'post /courses/import/moodle': 'courses.manage',
      'get /course-backups/settings': 'platform.manage',
      'put /course-backups/settings': 'platform.manage',
      'get /course-backups': 'platform.manage',
      'delete /course-backups/:id': 'platform.manage',
      'get /course-backups/:id/file': 'courses.manage',
      'post /course-backups/:id/restore': 'courses.manage',
      'post /courses/:courseId/copy': 'courses.manage',
      'post /courses/:courseId/publish': 'courses.manage',
      'post /courses/:courseId/unpublish': 'courses.manage',
      'delete /courses/:courseId': 'courses.manage',
      'post /courses/:courseId/modules/:moduleId/parts': 'courses.manage',
      'get /courses/:courseId/removed-items': 'courses.manage',
      'post /courses/:courseId/removed-items/:itemId/restore': 'courses.manage',
      'get /courses/:courseId/entries': 'courses.manage',
      'post /courses/:courseId/entries/:entryId/approve': 'courses.manage',
      'delete /courses/:courseId/entries/:entryId': 'courses.manage',
      'get /deleted-courses': 'courses.manage',
      'post /deleted-courses/:courseId/restore': 'courses.manage',
      'delete /deleted-courses/:courseId': 'courses.manage',
      'get /courses/:courseId/picture/make': 'courses.manage',
      'post /courses/:courseId/picture/make': 'courses.manage',
      'get /courses/:courseId/picture': {
        anyOf: ['courses.manage', { permission: 'progress.read', over: 'unit' }],
      },
      'get /me/courses/:courseId/picture': 'signed-in',
      'put /courses/:courseId/picture': 'courses.manage',
      'delete /courses/:courseId/picture': 'courses.manage',
      'post /courses/:courseId/video-uploads': 'courses.manage',
      'post /courses/:courseId/modules/:moduleId/video-uploads': 'courses.manage',
      'post /courses/:courseId/items/:itemId/video-uploads': 'courses.manage',
      'post /courses/sample': 'courses.manage',
      'get /courses/:courseId/video-uploads': 'courses.manage',
      'get /video-uploads/:uploadId': 'courses.manage',
      'put /video-uploads/:uploadId/parts/:partNumber': 'courses.manage',
      'post /video-uploads/:uploadId/complete': 'courses.manage',
      'delete /video-uploads/:uploadId': 'courses.manage',
      'post /lesson-files': 'courses.manage',
      'get /lesson-files/:fileId/file': 'courses.manage',
      'get /me/courses/:courseId/items/:itemId/file': 'signed-in',
      'get /courses/:courseId/modules': 'courses.manage',
      'get /courses/:courseId/preview/outline': 'courses.manage',
      'post /courses/:courseId/preview/items/:itemId/open': 'courses.manage',
      'get /courses/:courseId/preview/items/:itemId/page': 'courses.manage',
      'get /courses/:courseId/preview/items/:itemId/video': 'courses.manage',
      'get /courses/:courseId/preview/items/:itemId/captions/:language': 'courses.manage',
      'get /courses/:courseId/content': 'courses.manage',
      'put /courses/:courseId/modules': 'courses.manage',
      'get /courses/:courseId/catalog': 'enrolments.manage',
      'put /courses/:courseId/catalog': 'enrolments.manage',
      'post /courses/:courseId/catalog/code': 'enrolments.manage',
      'post /me/catalog/code': 'signed-in',
      'get /courses/:courseId/skills': 'courses.manage',
      'put /courses/:courseId/skills': 'courses.manage',
      'get /me/skills/:skillId/courses': 'signed-in',
      'get /me/skills/:skillId/plan': 'signed-in',
      'post /me/skills/:skillId/plan': 'signed-in',
      'get /me/catalog': 'signed-in',
      'put /me/catalog/:courseId': 'signed-in',
      'delete /me/catalog/:courseId': 'signed-in',
      'get /courses/:courseId/join-rules': 'enrolments.manage',
      'put /courses/:courseId/join-rules': 'enrolments.manage',
      'get /courses/:courseId/join-requests': 'enrolments.manage',
      'post /courses/:courseId/join-requests/answer': 'enrolments.manage',
      'get /courses/:courseId/certificate-settings': 'courses.manage',
      'put /courses/:courseId/certificate-settings': 'courses.manage',
      'get /me/courses/:courseId/certificate': 'signed-in',
      'post /me/courses/:courseId/certificate/renewal': 'signed-in',
      'get /me/certificates/:certificateId': 'signed-in',
      'get /me/certificates/:certificateId/download': 'signed-in',
      'get /courses/:courseId/discussion': 'courses.manage',
      'put /courses/:courseId/discussion': 'courses.manage',
      'get /courses/:courseId/announcements': 'courses.manage',
      'post /courses/:courseId/announcements': 'courses.manage',
      'put /courses/:courseId/announcements/:announcementId': 'courses.manage',
      'delete /courses/:courseId/announcements/:announcementId': 'courses.manage',
      'get /me/courses/:courseId/announcements': 'signed-in',
      'get /courses/:courseId/wiki': 'courses.manage',
      'post /courses/:courseId/wiki': 'courses.manage',
      'get /me/courses/:courseId/wiki': 'signed-in',
      'get /me/courses/:courseId/wiki/pictures/:pictureId': 'signed-in',
      'get /courses/:courseId/groups': { permission: 'progress.read', over: 'unit' },
      'post /courses/:courseId/groups': 'enrolments.manage',
      'patch /courses/:courseId/groups/:groupId': 'enrolments.manage',
      'delete /courses/:courseId/groups/:groupId': 'enrolments.manage',
      'get /courses/:courseId/group-people': 'enrolments.manage',
      'get /courses/:courseId/group-split': 'enrolments.manage',
      'post /courses/:courseId/group-split': 'enrolments.manage',
      'get /courses/:courseId/group-sets': 'courses.manage',
      'post /courses/:courseId/group-sets': 'enrolments.manage',
      'patch /courses/:courseId/group-sets/:setId': 'enrolments.manage',
      'delete /courses/:courseId/group-sets/:setId': 'enrolments.manage',
      'get /courses/:courseId/glossary': 'courses.manage',
      'put /courses/:courseId/glossary': 'courses.manage',
      'post /courses/:courseId/glossary/terms': 'courses.manage',
      'put /courses/:courseId/glossary/terms/:termId': 'courses.manage',
      'delete /courses/:courseId/glossary/terms/:termId': 'courses.manage',
      'post /courses/:courseId/glossary/terms/:termId/decline': 'courses.manage',
      'get /me/courses/:courseId/glossary': 'signed-in',
      'post /me/courses/:courseId/glossary': 'signed-in',
      'get /courses/:courseId/survey': 'courses.manage',
      'put /courses/:courseId/survey': 'courses.manage',
      'get /courses/:courseId/survey/questions/:questionId/texts': 'courses.manage',
      'get /me/courses/:courseId/survey': 'signed-in',
      'post /me/courses/:courseId/survey': 'signed-in',
      'post /me/courses/:courseId/survey/skip': 'signed-in',
      'put /courses/:courseId/scorm-package': 'courses.manage',
      'put /courses/:courseId/cmi5-package': 'courses.manage',
      'post /courses/:courseId/modules/:moduleId/scorm-package': 'courses.manage',
      'put /courses/:courseId/items/:itemId/scorm-package': 'courses.manage',
      'post /courses/:courseId/modules/:moduleId/cmi5-package': 'courses.manage',
      'put /courses/:courseId/items/:itemId/cmi5-package': 'courses.manage',
      'post /enrolments/spreadsheet/check': 'enrolments.manage',
      'post /enrolments/spreadsheet': 'enrolments.manage',
      'post /enrolments/several/check': 'enrolments.manage',
      'post /enrolments/several': 'enrolments.manage',
      'post /enrolments/list/check': 'enrolments.manage',
      'post /enrolments/list': 'enrolments.manage',
      'put /courses/:courseId/enrolments/:userId': 'enrolments.manage',
      'patch /courses/:courseId/enrolments/:userId': 'enrolments.manage',
      'delete /courses/:courseId/enrolments/:userId': 'enrolments.manage',
      'post /courses/:courseId/due-dates/check': 'enrolments.manage',
      'post /courses/:courseId/due-dates': 'enrolments.manage',
      'put /courses/:courseId/enrolments/:userId/completion': 'enrolments.manage',
      'delete /courses/:courseId/enrolments/:userId/completion': 'enrolments.manage',
      'put /courses/:courseId/enrolments/:userId/lessons/:itemId/completion': 'enrolments.manage',
      'delete /courses/:courseId/enrolments/:userId/lessons/:itemId/completion':
        'enrolments.manage',
      'get /me/courses': 'signed-in',
      'put /me/active-course': 'signed-in',
      'get /me/progress': 'signed-in',
      'get /me/progress/summary': 'signed-in',
      'get /me/courses/:courseId': 'signed-in',
      'get /me/courses/:courseId/outline': 'signed-in',
      'get /me/lesson-search': 'signed-in',
      'get /me/notes': 'signed-in',
      'get /me/notes/:noteId': 'signed-in',
      'post /me/notes': 'signed-in',
      'put /me/notes/:noteId': 'signed-in',
      'delete /me/notes/:noteId': 'signed-in',
      'post /me/courses/:courseId/launch': 'signed-in',
      'post /me/courses/:courseId/items/:itemId/launch': 'signed-in',
      'post /me/attempts/:attemptId/progress': 'signed-in',
      'post /me/attempts/:attemptId/complete': 'signed-in',
      'post /me/attempts/:attemptId/poll': 'signed-in',
      'post /me/attempts/:attemptId/playback': 'signed-in',
      'get /me/attempts/:attemptId/sessions': 'signed-in',
      'put /me/attempts/:attemptId/sessions': 'signed-in',
      'get /me/attempts/:attemptId/sessions/:dateId/calendar': 'signed-in',
      'get /me/attempts/:attemptId/question-tries': 'signed-in',
      'post /me/attempts/:attemptId/question-tries': 'signed-in',
      'post /me/attempts/:attemptId/question-tries/:tryId/answers': 'signed-in',
      'get /me/attempts/:attemptId/entries': 'signed-in',
      'post /me/attempts/:attemptId/entries': 'signed-in',
      'put /me/attempts/:attemptId/entries/:entryId': 'signed-in',
      'delete /me/attempts/:attemptId/entries/:entryId': 'signed-in',
      'get /me/attempts/:attemptId/hand-ins': 'signed-in',
      'post /me/attempts/:attemptId/hand-ins': 'signed-in',
      'get /me/attempts/:attemptId/hand-in-files/:fileId': 'signed-in',
      'put /me/attempts/:attemptId/hand-in-files/:fileId': 'signed-in',
      'delete /me/attempts/:attemptId/hand-in-files/:fileId': 'signed-in',
      'post /me/attempts/:attemptId/peer-reviews': 'signed-in',
      'post /me/attempts/:attemptId/peer-reviews/:reviewId': 'signed-in',
      'get /me/courses/:courseId/video-preview': 'signed-in',
      'get /me/courses/:courseId/items/:itemId/video-preview': 'signed-in',
      'get /me/videos/:videoId/captions/:language': 'signed-in',
      'get /videos/:videoId/captions': 'courses.manage',
      'put /videos/:videoId/captions/:language': 'courses.manage',
      'delete /videos/:videoId/captions/:language': 'courses.manage',
      'get /media/videos/:token': 'public',
      'get /calendar/:key': 'public',
      'get /me/calendar-link': 'signed-in',
      'get /me/desktop-link': 'signed-in',
      'post /me/desktop-link': 'signed-in',
      'post /me/calendar-link': 'signed-in',
      'delete /me/calendar-link': 'signed-in',
      'get /courses/:courseId/sessions': {
        anyOf: ['courses.manage', { permission: 'progress.read', over: 'unit' }],
      },
      'post /courses/:courseId/sessions/:itemId/dates': 'courses.manage',
      'put /courses/:courseId/session-dates/:dateId': 'courses.manage',
      'post /courses/:courseId/session-dates/:dateId/cancel': 'courses.manage',
      'post /courses/:courseId/session-dates/:dateId/join': {
        permission: 'progress.read',
        over: 'unit',
        changes: true,
      },
      'post /me/attempts/:attemptId/sessions/:dateId/join': 'signed-in',
      'get /courses/:courseId/session-dates/:dateId/people': {
        permission: 'progress.read',
        over: 'unit',
      },
      'post /courses/:courseId/session-dates/:dateId/attendance': {
        permission: 'progress.read',
        over: 'unit',
        changes: true,
      },
      'get /learning-events': { permission: 'progress.read', over: 'unit' },
      'get /me/prior-learning': 'signed-in',
      'post /me/prior-learning': 'signed-in',
      'delete /me/prior-learning/:priorLearningId': 'signed-in',
      'get /me/prior-learning/:priorLearningId/file': 'signed-in',
      'put /me/prior-learning/:priorLearningId/file': 'signed-in',
      'get /progress/courses': { permission: 'progress.read', over: 'unit' },
      'get /progress/courses/:courseId/lessons': { permission: 'progress.read', over: 'unit' },
      'get /progress/courses/:courseId/polls/:itemId': {
        permission: 'progress.read',
        over: 'unit',
      },
      'get /progress/courses/:courseId/polls/:itemId/export': {
        permission: 'progress.read',
        over: 'unit',
      },
      'get /progress/courses/:courseId/hand-ins': { permission: 'progress.read', over: 'unit' },
      'get /progress/courses/:courseId/hand-ins/:handInId': {
        permission: 'progress.read',
        over: 'unit',
      },
      'get /progress/courses/:courseId/hand-ins/:handInId/files/:fileId': {
        permission: 'progress.read',
        over: 'unit',
      },
      'post /progress/courses/:courseId/hand-ins/:handInId/review': {
        permission: 'progress.read',
        over: 'unit',
        changes: true,
      },
      'post /progress/courses/:courseId/hand-ins/:handInId/peer-reviews': {
        permission: 'progress.read',
        over: 'unit',
        changes: true,
      },
      'post /progress/courses/:courseId/hand-ins/:handInId/peer-reviews/:reviewId/take-away': {
        permission: 'progress.read',
        over: 'unit',
        changes: true,
      },
      'get /progress/courses/:courseId/learners': { permission: 'progress.read', over: 'unit' },
      'get /progress/courses/:courseId/learners/:userId/lessons': {
        permission: 'progress.read',
        over: 'unit',
      },
      'get /progress/courses/:courseId/learners/export': {
        permission: 'progress.read',
        over: 'unit',
      },
      'get /progress/courses/:courseId/gradebook': { permission: 'progress.read', over: 'unit' },
      'get /progress/courses/:courseId/gradebook/:userId/lessons/:lessonId': {
        permission: 'progress.read',
        over: 'unit',
      },
      'post /progress/courses/:courseId/gradebook/:userId/lessons/:lessonId/corrections': {
        permission: 'progress.read',
        over: 'unit',
        changes: true,
      },
      'post /progress/courses/:courseId/gradebook/spreadsheet/check': {
        permission: 'progress.read',
        over: 'unit',
        changes: true,
      },
      'post /progress/courses/:courseId/gradebook/spreadsheet': {
        permission: 'progress.read',
        over: 'unit',
        changes: true,
      },
      'get /progress/courses/:courseId/gradebook/export': {
        permission: 'progress.read',
        over: 'unit',
      },
      'get /courses/:courseId/grade-settings': 'courses.manage',
      'put /courses/:courseId/grade-settings': 'courses.manage',
      'get /me/courses/:courseId/grades': 'signed-in',
      'get /progress/learners/export': { permission: 'progress.read', over: 'unit' },
      'get /progress/people/:id/courses': { permission: 'progress.read', over: 'unit' },
      'get /progress/at-risk': { permission: 'progress.read', over: 'unit' },
      'get /progress/people/:id/prior-learning': { permission: 'progress.read', over: 'unit' },
      'get /progress/people/:id/prior-learning/:priorLearningId/file': {
        permission: 'progress.read',
        over: 'unit',
      },
      'post /progress/people/:id/prior-learning/:priorLearningId/review': {
        permission: 'progress.read',
        over: 'unit',
        changes: true,
      },
      'get /progress/people/:id/skill-evidence': { permission: 'progress.read', over: 'unit' },
      'get /progress/people/:id/skill-plans': { permission: 'progress.read', over: 'unit' },
      'get /progress/people/:id/skill-plans/:skillId': {
        permission: 'progress.read',
        over: 'unit',
      },
      'post /progress/people/:id/skill-plans/:skillId': {
        permission: 'progress.read',
        over: 'unit',
        changes: true,
      },
      'get /progress/summary': { permission: 'progress.read', over: 'unit' },
      'get /progress/units': { permission: 'progress.read', over: 'unit' },
      'post /admin/lti/addons/read': 'platform.manage',
      'post /admin/lti/addons': 'platform.manage',
      'put /admin/lti/addons': 'platform.manage',
      'put /admin/lti/addons/:toolId/paused': 'platform.manage',
      'post /admin/lti/tools': 'platform.manage',
      'get /admin/lti/tools': 'platform.manage',
      'get /lti-tools': 'courses.manage',
      'get /lesson-addons': 'courses.manage',
      'post /lti-tools/:toolId/choices': 'courses.manage',
      'get /lti-choices/:choiceId': 'courses.manage',
      'get /admin/lti/tools/:toolId': 'platform.manage',
      'patch /admin/lti/tools/:toolId': 'platform.manage',
      'delete /admin/lti/tools/:toolId': 'platform.manage',
      'post /admin/lti/tools/:toolId/test': 'platform.manage',
      'get /admin/lti/shared-courses': 'platform.manage',
      'post /admin/lti/shared-courses': 'platform.manage',
      'patch /admin/lti/shared-courses/:sharedId': 'platform.manage',
      'delete /admin/lti/shared-courses/:sharedId': 'platform.manage',
      'post /from-other-lms/:sharedId/start': 'public',
      'post /from-other-lms/:sharedId/finish': 'public',
      'get /admin/lti/keys': 'platform.manage',
      'post /admin/lti/keys/rotate': 'platform.manage',
      'get /category-rules': 'enrolments.manage',
      'post /category-rules': 'enrolments.manage',
      'post /category-rules/dry-run': 'enrolments.manage',
      'delete /category-rules/:ruleId': 'enrolments.manage',
      'get /courses/:courseId/enrolment-rules': 'enrolments.manage',
      'post /courses/:courseId/enrolment-rules/dry-run': 'enrolments.manage',
      'post /courses/:courseId/enrolment-rules': 'enrolments.manage',
      'patch /courses/:courseId/enrolment-rules/:ruleId': 'enrolments.manage',
      'delete /courses/:courseId/enrolment-rules/:ruleId': 'enrolments.manage',
      'post /learning-paths': 'courses.manage',
      'get /learning-paths': 'courses.manage',
      'get /learning-paths/:pathId': 'courses.manage',
      'patch /learning-paths/:pathId': 'courses.manage',
      'delete /learning-paths/:pathId': 'courses.manage',
      'put /learning-paths/:pathId/courses': 'courses.manage',
      'get /learning-paths/:pathId/assignments': 'enrolments.manage',
      'post /learning-paths/:pathId/assignments': 'enrolments.manage',
      'patch /learning-paths/:pathId/assignments/:assignmentId': 'enrolments.manage',
      'delete /learning-paths/:pathId/assignments/:assignmentId': 'enrolments.manage',
      'get /me/learning-paths': 'signed-in',
      'get /me/learning-paths/:pathId': 'signed-in',
      'get /progress/learning-paths': { permission: 'progress.read', over: 'unit' },
      'get /progress/learning-paths/:pathId': { permission: 'progress.read', over: 'unit' },
      'get /progress/learning-paths/:pathId/learners': {
        permission: 'progress.read',
        over: 'unit',
      },
      'get /library-items': 'courses.manage',
      'get /library-items/:libraryItemId': 'courses.manage',
      'post /library-items': 'courses.manage',
      'patch /library-items/:libraryItemId': 'courses.manage',
      'post /library-items/:libraryItemId/archive': 'courses.manage',
      'post /library-items/:libraryItemId/restore': 'courses.manage',
      'get /questions': 'courses.manage',
      'get /questions/:questionId': 'courses.manage',
      'post /questions': 'courses.manage',
      'put /questions/:questionId': 'courses.manage',
      'post /questions/:questionId/archive': 'courses.manage',
      'post /questions/:questionId/restore': 'courses.manage',
      'get /page-draft': 'courses.manage',
      'post /page-draft': 'courses.manage',
      'post /lesson-pages': 'courses.manage',
      'get /lesson-pages/:pageId': 'courses.manage',
      'get /lesson-pages/:pageId/markdown': 'courses.manage',
      'put /lesson-pages/:pageId': 'courses.manage',
      'get /lesson-pages/:pageId/versions': 'courses.manage',
      'get /lesson-pages/:pageId/versions/:versionId': 'courses.manage',
      'post /lesson-pages/:pageId/versions/:versionId/restore': 'courses.manage',
      'post /lesson-pictures': 'courses.manage',
      'get /lesson-pictures/:pictureId': 'courses.manage',
      'get /me/courses/:courseId/items/:itemId/pictures/:pictureId': 'signed-in',
      'get /me/courses/:courseId/items/:itemId/page': 'signed-in',
      'post /me/courses/:courseId/items/:itemId/explanation': 'signed-in',
    });
  });

  it('answer 500 in the error shape, with the reason logged, when no database was given', async () => {
    const logs = captureLogs();
    const reader = { ...PERSON, permissions: [...PERMISSIONS] };
    const noDatabase = createApp({
      authenticate: () => Promise.resolve(reader),
      logger: createLogger({ service: 'api', destination: logs.stream }),
    });

    const res = await request(noDatabase).get('/people');

    expect(res.status).toBe(500);
    expect(ErrorBody.parse(res.body).error.code).toBe('internal');
    expect(logs.lines()).toContainEqual(
      expect.objectContaining({ error: expect.stringContaining('database') }),
    );
  });

  it('answer in the error shape when sign-in is not wired, and stay up', async () => {
    const res = await request(server).get('/me').set('authorization', 'Bearer abc');
    expect(res.status).toBe(503);
    expect(ErrorBody.parse(res.body).error.code).toBe('auth_unavailable');
    expect((await request(server).get('/health')).status).toBe(200);
  });
});

describe('GET /me', () => {
  let idp: FakeIdentityProvider;
  let t: OpenTestDb;
  let server: Express;
  let org: string;

  beforeAll(async () => {
    idp = await startIdentityProvider();
    t = await openTestDb();
    org = await seedOrganisation(t.db);
    const verify = createTokenVerifier({
      issuer: ISSUER,
      jwksUrl: idp.jwksUrl,
      audience: AUDIENCE,
    });
    const authenticate = createAuthenticate(verify, (claims) => loadPrincipal(t.db, claims));
    server = createApp({ authenticate });
  });

  afterAll(async () => {
    await idp.close();
    await t.close();
  });

  const me = async (claims: Record<string, unknown>) =>
    request(server)
      .get('/me')
      .set('authorization', `Bearer ${await idp.token(claims)}`);

  it('asks to sign in when there is no token', async () => {
    const res = await request(server).get('/me');
    expect(res.status).toBe(401);
    expect(ErrorBody.parse(res.body).error.code).toBe('unauthenticated');
  });

  it('refuses a token from somewhere else', async () => {
    const res = await me({ iss: 'https://elsewhere.example.test' });
    expect(res.status).toBe(401);
  });

  it('turns away a signed-in person nobody added', async () => {
    const res = await me({ sub: 'stranger', email: 'stranger@example.test' });
    expect(res.status).toBe(403);
    expect(ErrorBody.parse(res.body).error.code).toBe('not_registered');
  });

  it('turns away a deactivated person', async () => {
    await seedPerson(t.db, org, {
      externalId: 'gone',
      status: 'deactivated',
      deactivatedAt: new Date(),
    });
    const res = await me({ sub: 'gone' });
    expect(res.status).toBe(403);
    expect(ErrorBody.parse(res.body).error.code).toBe('deactivated');
  });

  it('answers who the person is and what they may do, at their first sign-in', async () => {
    const id = await seedPerson(t.db, org, { email: 'mina@example.test', displayName: 'Mina' });
    await t.db
      .insert(schema.roleAssignments)
      .values({ organisationId: org, userId: id, role: 'manager' });

    const res = await me({ sub: 'mina-subject', email: 'Mina@Example.test' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id,
      organisationId: org,
      email: 'mina@example.test',
      displayName: 'Mina',
      roles: ['manager'],
      permissions: ['people.read', 'progress.read'],
    });
    expect(MeResponse.parse(res.body)).toEqual(res.body);
  });
});

describe('the first admin', () => {
  it('named in the settings signs in and may do everything', async () => {
    const idp = await startIdentityProvider();
    const t = await openTestDb();
    const verify = createTokenVerifier({
      issuer: ISSUER,
      jwksUrl: idp.jwksUrl,
      audience: AUDIENCE,
    });
    const authenticate = createAuthenticate(verify, (claims) => loadPrincipal(t.db, claims));
    await ensureFirstAdmin(t.db, { BOOTSTRAP_ADMIN_EMAIL: 'owner@example.test' }, quiet);
    const token = await idp.token({ sub: 'owner-subject', email: 'owner@example.test' });

    const res = await request(createApp({ authenticate }))
      .get('/me')
      .set('authorization', `Bearer ${token}`);

    expect(res.body).toMatchObject({ roles: ['it_admin'], permissions: [...PERMISSIONS] });
    await idp.close();
    await t.close();
  });
});
