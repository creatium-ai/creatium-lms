// A stand-in for the LMS API, so the web app's server-side calls have something to ask.
// Run by Playwright (see playwright.config.ts). Node runs this TypeScript file as it is.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import process from 'node:process';
import { answerCompanyLanguage, answerMyLanguage } from './languages.ts';
import { answerCourses, isCoursesPath } from './admin-courses.ts';
import { answerAiProvider, isAiProviderPath } from './ai-provider.ts';
import { answerEntries, isEntriesPath } from './entries.ts';
import { answerCreatium, isCreatiumPath } from './creatium.ts';
import { answerMeetingServer, isMeetingServerPath } from './meeting-server.ts';
import { answerAnnouncements, isAnnouncementsPath } from './announcements.ts';
import { answerWiki, isWikiPath } from './course-wiki.ts';
import { answerAudit, isAuditPath } from './audit.ts';
import { answerAiCoach, isAiCoachPath } from './ai-coach.ts';
import { answerBrand, isBrandPath, pendingReads } from './brand.ts';
import { answerRegistration, isRegistrationPath } from './company-registration.ts';
import { answerSignUp, isSignUpPath } from './company-sign-up.ts';
import { answerCatalog, catalogMenu, isCatalogPath } from './catalog.ts';
import { answerCaptions, isCaptionsPath } from './captions.ts';
import { answerCommunity, communityMenu, isCommunityPath } from './community.ts';
import { answerCompany, isCompanyPath } from './company.ts';
import { allowed, SIGN_IN_PATH } from './connections.ts';
import { answerCloudFiles, isCloudFilesPath } from './cloud-files.ts';
import { answerConnectorApps, isConnectorAppsPath } from './connector-apps.ts';
import { answerContextPolicy, isContextPolicyPath } from './context-policy.ts';
import { answerCourseBackups, isCourseBackupsPath } from './course-backups.ts';
import { answerCourseFile, isCourseFilePath } from './course-file.ts';
import { answerCoursePreview, isCoursePreviewPath } from './course-preview.ts';
import { answerRoleExport } from './role-export.ts';
import { answerDataExport, isDataExportPath } from './data-export.ts';
import { answerGlossary, isGlossaryPath } from './glossary.ts';
import { answerGoogle, isGooglePath } from './google.ts';
import { answerInviteLink, isInviteLinkPath } from './invite-password.ts';
import { answerLessonFiles, isLessonFilesPath } from './lesson-files.ts';
import { answerLessonPages, isLessonPagesPath } from './lesson-pages.ts';
import { answerLibrary, isLibraryPath } from './library.ts';
import { answerLibraryPackages, isLibraryPackagesPath } from './library-packages.ts';
import { answerQuestions, isQuestionsPath } from './questions.ts';
import { answerLtiShared, isLtiSharedPath } from './lti-shared.ts';
import { answerLtiTools, isLtiToolsPath } from './lti-tools.ts';
import { answerMcp, answerMcpConnection, controlMcp } from './mcp.ts';
import { answerMyLms, enterOpenLms, isMyLmsPath, personIn } from './my-lms.ts';
import { answerMySignIn } from './my-sign-in.ts';
import { answerLearner } from './learner-routes.ts';
import { answerPaths, isPathsPath } from './learning-paths.ts';
import { answerSavedReports, isSavedReportsPath } from './saved-reports.ts';
import { answerBadges, isBadgesPath } from './badges.ts';
import { answerCompanyPolicies, isCompanyPoliciesPath } from './company-policies.ts';
import { answerCalendarEvents, isCalendarEventsPath } from './calendar-events.ts';
import { answerNotes, isNotesPath } from './notes.ts';
import { answerMessages, isMessagesPath } from './messages.ts';
import { answerNotifications, isNotificationsPath } from './notifications.ts';
import { answerOrgTree, isOrgTreePath } from './org-tree.ts';
import { answerOverview } from './overview.ts';
import { answerPackages, isPackagesPath } from './package-uploads.ts';
import { answerPeople, isPeoplePath, meNow, peopleNow } from './people.ts';
import { answerLearningLog } from './learning-log.ts';
import { answerAtRisk, answerSummary, answerUnitProgress } from './progress-summary.ts';
import { sessionFor, tokenOf } from './sessions.ts';
import { answerSignIn, isSignInPath } from './sign-in.ts';
import {
  BROKEN_REQUEST_ID,
  FAILURES,
  MOCK_API_PORT,
  PEOPLE,
  UNREACHABLE,
  type MockFailure,
} from './personas.ts';
import { answerClassroom, isClassroomPath } from './classroom-sessions.ts';
import { answerHandIns, isHandInsPath } from './hand-ins-trainer.ts';
import { answerCourseGroups, isCourseGroupsPath } from './course-groups.ts';
import { answerSurvey, isSurveyPath } from './survey.ts';
import { answerSetup } from './setup.ts';
import { afterSignOut, SIGN_IN_PAGE, SIGN_IN_PAGE_PATH } from './sign-in-page.ts';
import { answerUploads, isUploadsPath } from './video-uploads.ts';
import { answerTeamRequests, isTeamRequestPath } from './team-requests.ts';

const UNAUTHENTICATED: MockFailure = { status: 401, code: 'unauthenticated' };
const BEARER = /^Bearer (.+)$/;
// A test may add `~<anything>` to a key to get a counter of its own.
const NONCE = /~.*$/;
type Handler = (req: IncomingMessage, res: ServerResponse, url: URL) => unknown;
// Routes that live at one exact address.
const FIXED_ROUTES = new Map<string, Handler>([
  ['/admin/mcp', answerMcp],
  ['/__mcp/control', controlMcp],
  ['/me/google', answerMySignIn],
  ['/me/language', answerMyLanguage],
  ['/admin/language', answerCompanyLanguage],
  ['/me/mcp-connection', answerMcpConnection],
  ['/me/password', answerMySignIn],
  ['/me/sign-in', answerMySignIn],
  ['/me/two-step', answerMySignIn],
  ['/admin/overview', answerOverview],
  ['/admin/setup', answerSetup],
  ['/learning-events', answerLearningLog],
  ['/progress/at-risk', answerAtRisk],
  ['/progress/summary', answerSummary],
  ['/progress/units', answerUnitProgress],
]);
const calls = new Map<string, number>();

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json', 'x-request-id': BROKEN_REQUEST_ID });
  res.end(JSON.stringify(body));
}

function fail(res: ServerResponse, { status, code }: MockFailure): void {
  const message = `mock ${code}: this text must never reach the page`;
  send(res, status, { error: { code, message, requestId: BROKEN_REQUEST_ID } });
}

function answerMe(req: IncomingMessage, res: ServerResponse): void {
  const token = BEARER.exec(req.headers.authorization ?? '')?.[1] ?? '';
  calls.set(token, (calls.get(token) ?? 0) + 1);
  const key = token.replace(NONCE, '');
  if (key === UNREACHABLE) {
    req.socket.destroy();
  } else if (Object.hasOwn(PEOPLE, key)) {
    const persona = PEOPLE[key as keyof typeof PEOPLE];
    const displayName = sessionFor(token)?.displayName ?? persona.displayName;
    const person = personIn(token, { ...meNow(token, persona), displayName });
    send(res, 200, { ...person, ...catalogMenu(token), ...communityMenu(token) });
  } else if (Object.hasOwn(FAILURES, key)) {
    fail(res, FAILURES[key as keyof typeof FAILURES]);
  } else {
    fail(res, UNAUTHENTICATED);
  }
}

function answerRest(req: IncomingMessage, res: ServerResponse, url: URL): void {
  const signedOut = afterSignOut(url);
  if (url.pathname === '/me') {
    answerMe(req, res);
  } else if (url.pathname === SIGN_IN_PATH) {
    res.writeHead(302, { location: allowed(url) }).end();
  } else if (signedOut !== null) {
    res.writeHead(302, { location: signedOut }).end();
  } else if (url.pathname === SIGN_IN_PAGE_PATH) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(SIGN_IN_PAGE);
  } else if (url.pathname === '/__calls') {
    const token = url.searchParams.get('token') ?? '';
    send(res, 200, { me: calls.get(token) ?? 0, pendingReads: pendingReads(token) });
  } else if (url.pathname === '/__health') {
    send(res, 200, { status: 'ok' });
  } else {
    fail(res, { status: 404, code: 'not_found' });
  }
}

interface Area {
  holds: (path: string) => boolean;
  answer: (req: IncomingMessage, res: ServerResponse, url: URL) => unknown;
}

/** The first one that holds the path answers. */
const AREAS: readonly Area[] = [
  { holds: isCaptionsPath, answer: answerCaptions },
  { holds: isGooglePath, answer: answerGoogle },
  { holds: isMyLmsPath, answer: answerMyLms },
  { holds: (path) => path === '/roles/export', answer: answerRoleExport },
  { holds: isDataExportPath, answer: answerDataExport },
  { holds: isPeoplePath, answer: answerPeople },
  { holds: isAiCoachPath, answer: answerAiCoach },
  { holds: isBrandPath, answer: answerBrand },
  { holds: isCommunityPath, answer: answerCommunity },
  { holds: isCompanyPath, answer: answerCompany },
  { holds: isUploadsPath, answer: answerUploads },
  { holds: isPackagesPath, answer: answerPackages },
  // Before the library and the courses, whose paths it shares.
  { holds: isLibraryPackagesPath, answer: answerLibraryPackages },
  { holds: isLessonFilesPath, answer: answerLessonFiles },
  { holds: isCloudFilesPath, answer: answerCloudFiles },
  { holds: isAuditPath, answer: answerAudit },
  { holds: isRegistrationPath, answer: answerRegistration },
  { holds: isSavedReportsPath, answer: answerSavedReports },
  { holds: isBadgesPath, answer: answerBadges },
  { holds: isCompanyPoliciesPath, answer: answerCompanyPolicies },
  { holds: isCalendarEventsPath, answer: answerCalendarEvents },
  { holds: isNotificationsPath, answer: answerNotifications },
  { holds: isCourseBackupsPath, answer: answerCourseBackups },
  { holds: isMessagesPath, answer: answerMessages },
  { holds: isCourseFilePath, answer: answerCourseFile },
  // Before the courses: the reports of the paths sit under theirs.
  { holds: isPathsPath, answer: answerPaths },
  { holds: isSurveyPath, answer: answerSurvey },
  { holds: isClassroomPath, answer: answerClassroom },
  { holds: isAnnouncementsPath, answer: answerAnnouncements },
  { holds: isWikiPath, answer: answerWiki },
  { holds: isHandInsPath, answer: answerHandIns },
  { holds: isNotesPath, answer: answerNotes },
  { holds: isCourseGroupsPath, answer: answerCourseGroups },
  { holds: isGlossaryPath, answer: answerGlossary },
  { holds: isEntriesPath, answer: answerEntries },
  { holds: isCoursePreviewPath, answer: answerCoursePreview },
  { holds: isCatalogPath, answer: answerCatalog },
  { holds: isTeamRequestPath, answer: answerTeamRequests },
  { holds: isCoursesPath, answer: answerCourses },
  { holds: isAiProviderPath, answer: answerAiProvider },
  { holds: isCreatiumPath, answer: answerCreatium },
  { holds: isMeetingServerPath, answer: answerMeetingServer },
  { holds: isConnectorAppsPath, answer: answerConnectorApps },
  { holds: isContextPolicyPath, answer: answerContextPolicy },
  { holds: isLessonPagesPath, answer: answerLessonPages },
  { holds: isLibraryPath, answer: answerLibrary },
  { holds: isQuestionsPath, answer: answerQuestions },
  {
    holds: isOrgTreePath,
    answer: (req, res, url) => answerOrgTree(req, res, url, peopleNow),
  },
  { holds: isSignInPath, answer: answerSignIn },
  { holds: isLtiToolsPath, answer: answerLtiTools },
  { holds: isLtiSharedPath, answer: answerLtiShared },
];

const urlOf = (req: IncomingMessage): URL => new URL(req.url ?? '/', 'http://mock');

/** Zero unless a test asked for slow answers, so that a page is seen while it loads. */
function delayOf(req: IncomingMessage, url: URL): number {
  const token = tokenOf(req.headers.authorization);
  return url.pathname.startsWith('/me/') ? (sessionFor(token)?.answerAfterMs ?? 0) : 0;
}

function answer(req: IncomingMessage, res: ServerResponse, url: URL): void {
  const fixed = FIXED_ROUTES.get(url.pathname);
  const area = AREAS.find(({ holds }) => holds(url.pathname));
  if (fixed) {
    void fixed(req, res, url);
  } else if (isSignUpPath(url.pathname)) {
    void answerSignUp(req, url).then(({ status, body }) => send(res, status, body));
  } else if (isInviteLinkPath(url.pathname)) {
    void answerInviteLink(req, url.pathname).then(({ status, body }) => send(res, status, body));
  } else if (area) {
    void area.answer(req, res, url);
  } else if (!answerLearner(req, res, url)) {
    answerRest(req, res, url);
  }
}

const server = createServer((req, res) => {
  const url = urlOf(req);
  enterOpenLms(req);
  const delay = delayOf(req, url);
  if (delay > 0) {
    setTimeout(() => answer(req, res, url), delay);
  } else {
    answer(req, res, url);
  }
});

server.listen(MOCK_API_PORT, () =>
  process.stdout.write(`mock api listening on :${MOCK_API_PORT}\n`),
);
