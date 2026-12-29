import { at, LAUNCH, FILE } from './request-fixtures.js';
const CAPTIONS = Buffer.from('WEBVTT\n\n00:00.000 --> 00:01.000\nHello\n');
const TOOL = {
  name: 'Tool',
  loginUrl: 'https://tool.example.test/login',
  redirectUris: ['https://tool.example.test/launch'],
  targetLinkUri: 'https://tool.example.test/launch',
  key: { kind: 'jwks_url', url: 'https://tool.example.test/jwks' },
};
const PROVIDER = '/admin/ai-provider/openai';
const APP = '/admin/connector-apps/google_drive';
export const activityRequests = {
  'GET /me/courses': at(() => '/me/courses'),
  'PUT /me/active-course': at(
    () => '/me/active-course',
    (a) => ({ courseId: a.course }),
  ),
  'GET /me/courses/:courseId': at((a) => `/me/courses/${a.course}`),
  'GET /me/courses/:courseId/video-preview': at(
    (a) => `/me/courses/${a.playedCourse}/video-preview`,
  ),
  'GET /me/courses/:courseId/picture': at((a) => `/me/courses/${a.course}/picture`),
  'GET /me/courses/:courseId/outline': at((a) => `/me/courses/${a.course}/outline`),
  'GET /me/courses/:courseId/survey': at((a) => `/me/courses/${a.course}/survey`),
  'POST /me/courses/:courseId/survey': at(
    (a) => `/me/courses/${a.course}/survey`,
    () => ({ withNames: true, answers: [{ questionId: LAUNCH, stars: 5 }] }),
  ),
  'POST /me/courses/:courseId/survey/skip': at((a) => `/me/courses/${a.course}/survey/skip`),
  'GET /me/lesson-search': at(() => '/me/lesson-search?q=real'),
  'POST /me/courses/:courseId/launch': at((a) => `/me/courses/${a.course}/launch`),
  'GET /me/courses/:courseId/items/:itemId/page': at(
    (a) => `/me/courses/${a.dividedCourse}/items/${a.pageItem}/page`,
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
    () => ({ score: 0.5 }),
  ),
  'GET /me/learning-paths': at(() => '/me/learning-paths'),
  'GET /me/learning-paths/:pathId': at((a) => `/me/learning-paths/${a.path}`),
  'GET /me/progress': [at(() => '/me/progress'), at((a) => `/me/progress?courseId=${a.course}`)],
  'GET /me/progress/summary': at(() => '/me/progress/summary'),
  'POST /me/attempts/:attemptId/progress': at(
    (a) => `/me/attempts/${a.attempt}/progress`,
    () => ({ launchId: LAUNCH, positionSeconds: 1, watchedSeconds: 1 }),
  ),
  'POST /me/attempts/:attemptId/complete': at((a) => `/me/attempts/${a.attempt}/complete`),
  'POST /me/attempts/:attemptId/playback': at(
    (a) => `/me/attempts/${a.attempt}/playback`,
    () => ({ launchId: LAUNCH }),
  ),
  'POST /courses/:courseId/video-uploads': at(
    (a) => `/courses/${a.videoCourse}/video-uploads`,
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
  'GET /progress/courses': [
    at(() => '/progress/courses'),
    at((a) => `/progress/courses?unit=${a.unit}`),
  ],
  'GET /progress/courses/:courseId/lessons': [
    at((a) => `/progress/courses/${a.course}/lessons`),
    at((a) => `/progress/courses/${a.course}/lessons?unitId=${a.unit}`),
    at((a) => `/progress/courses/${a.course}/lessons?groupId=${a.group}`),
  ],
  'GET /progress/courses/:courseId/learners': [
    at((a) => `/progress/courses/${a.course}/learners`),
    at((a) => `/progress/courses/${a.course}/learners?status=not_finished`),
    at((a) => `/progress/courses/${a.course}/learners?unitId=${a.unit}`),
    at((a) => `/progress/courses/${a.course}/learners?groupId=${a.group}`),
  ],
  'GET /progress/courses/:courseId/learners/:userId/lessons': at(
    (a) => `/progress/courses/${a.dividedCourse}/learners/${a.lead}/lessons`,
  ),
  'GET /progress/courses/:courseId/learners/export': [
    at((a) => `/progress/courses/${a.course}/learners/export`),
    at((a) => `/progress/courses/${a.course}/learners/export?unitId=${a.unit}`),
    at((a) => `/progress/courses/${a.course}/learners/export?groupId=${a.group}`),
  ],
  'GET /progress/learners/export': [
    at(() => '/progress/learners/export'),
    at((a) => `/progress/learners/export?unit=${a.unit}`),
  ],
  'GET /progress/people/:id/courses': at((a) => `/progress/people/${a.person}/courses`),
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
    () => ({ enabled: false, chatgpt: false, claude: false, version: 1 }),
  ),
  'GET /admin/course-emails': at(() => '/admin/course-emails'),
  'PUT /admin/course-emails': at(
    () => '/admin/course-emails',
    () => ({ enabled: false }),
  ),
  'GET /admin/reminders': at(() => '/admin/reminders'),
  'PUT /admin/reminders': at(
    () => '/admin/reminders',
    () => ({ enabled: false, daysBefore: [7], daysAfter: [] }),
  ),
  'POST /admin/scim/tokens': at(
    () => '/admin/scim/tokens',
    () => ({ label: 'New' }),
  ),
  'GET /admin/scim/tokens': at(() => '/admin/scim/tokens'),
  'DELETE /admin/scim/tokens/:id': at((a) => `/admin/scim/tokens/${a.scimToken}`),
  'POST /admin/lti/tools': at(
    () => '/admin/lti/tools',
    () => TOOL,
  ),
  'GET /admin/lti/tools': at(() => '/admin/lti/tools'),
  'GET /lti-tools': at(() => '/lti-tools'),
  'GET /admin/lti/tools/:toolId': at((a) => `/admin/lti/tools/${a.ltiTool}`),
  'PATCH /admin/lti/tools/:toolId': at(
    (a) => `/admin/lti/tools/${a.ltiTool}`,
    () => ({ name: 'New' }),
  ),
  'DELETE /admin/lti/tools/:toolId': at((a) => `/admin/lti/tools/${a.ltiTool}`),
  'POST /admin/lti/tools/:toolId/test': at((a) => `/admin/lti/tools/${a.ltiTool}/test`),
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
  'GET /admin/connector-apps': at(() => '/admin/connector-apps'),
  'PUT /admin/connector-apps/:provider': at(
    () => APP,
    () => ({ clientId: 'new', clientSecret: 'made-up' }),
  ),
  'PUT /admin/connector-apps/:provider/ready-made': at(() => `${APP}/ready-made`),
  'DELETE /admin/connector-apps/:provider': at(() => APP),
  'GET /me/connectors': at(() => '/me/connectors'),
  'DELETE /me/connectors/:provider': at(() => '/me/connectors/google_drive'),
  'PUT /me/connectors/:provider/coaches': at(
    () => '/me/connectors/google_drive/coaches',
    () => ({ allowed: true }),
  ),
};
