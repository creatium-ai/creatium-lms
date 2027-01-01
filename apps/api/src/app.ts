import express, { type Express } from 'express';
import helmet from 'helmet';
import { judgeGradesWith, type Database } from '@open-lms/db';
import { httpLogger } from '@open-lms/logger';
import { checkCompany, checkNoMoveFinishing, signInNotWired } from './auth/authenticate.js';
import { databaseOf } from './database-of.js';
import { errorHandler, notFound } from './http/error-handler.js';
import { assignRequestId, logTo, requestFields, silentLog } from './http/request-context.js';
import { createApi, type Api } from './http/route.js';
import { ltiContext, ltiFromEnv, type LtiContext } from './lti/context.js';
import { mountLti } from './lti/endpoint.js';
import { notWorking } from './not-working.js';
import { passesCourse } from './progress/course-grades.js';
import { registerConnection } from './mcp/discovery.js';
import { mountAssistants } from './mcp/mount.js';
import { NO_AI_PROVIDERS } from './modules/ai-provider/settings.js';
import { NO_CREATIUM } from './modules/creatium/settings.js';
import { PICTURE_DEFAULTS } from './modules/course-picture/settings.js';
import { registerManyLms } from './my-lms/register.js';
import { registerUploadRoutes } from './videos/register.js';
import { registerWaysIn } from './my-lms/ways-in.js';
import { registerAddonRoutes } from './routes/addons.js';
import { registerAiProviderRoutes } from './routes/ai-provider.js';
import { registerPageDraft } from './routes/page-draft.js';
import { startMail } from './mail/start.js';
import { registerJobRoutes } from './routes/jobs.js';
import { registerMailRoutes } from './routes/mail.js';
import { registerSavedReportRoutes } from './routes/saved-reports.js';
import { registerBadgeRoutes } from './routes/badges.js';
import { registerCloudFileRoutes } from './routes/cloud-files.js';
import { registerMyCloudFileRoutes } from './routes/my-cloud-files.js';
import { registerCompanyPolicyRoutes } from './routes/company-policies.js';
import { registerCompanyRegistration } from './routes/company-registration.js';
import { registerMyCompanyPolicyRoutes } from './routes/my-company-policies.js';
import { registerCompanyCalendarRoutes } from './routes/my-calendar.js';
import { registerNotificationRoutes } from './routes/notifications.js';
import { registerMcpSettings } from './routes/mcp-settings.js';
import { registerCreatiumRoutes } from './routes/creatium.js';
import { registerMeetings } from './routes/session-room.js';
import { registerContentRoutes } from './routes/content.js';
import { registerAuditEventRoutes } from './routes/audit-events.js';
import { registerAiCoachRoutes } from './routes/ai-coach.js';
import { registerBrandRoutes } from './routes/brand.js';
import { registerCompanyRoutes } from './routes/companies.js';
import { registerConsentRoutes } from './routes/consents.js';
import { registerContextLaunchRoutes } from './routes/context-launch.js';
import { registerConnectorAppRoutes } from './routes/connector-apps.js';
import { registerContextPolicyRoutes } from './routes/context-policy.js';
import { registerDataExportRoutes } from './routes/data-export.js';
import { registerFirstAdminRoutes } from './routes/first-admin.js';
import { registerGroupRoleMappingRoutes } from './routes/group-role-mappings.js';
import { registerGroupRoutes } from './routes/groups.js';
import { registerLaunchKeyRoutes } from './routes/launch-keys.js';
import { registerLibraryRoutes } from './routes/library.js';
import { registerLtiToolRoutes } from './routes/lti-tools.js';
import { registerMoveInRoutes } from './routes/move-in.js';
import { registerMoveOutRoutes } from './routes/move-out.js';
import { registerPausedMoveRoutes } from './routes/paused-move.js';
import { registerMyAccountRoutes } from './routes/my-account.js';
import { registerMyConnectorRoutes } from './routes/my-connectors.js';
import { registerOpenApiRoutes } from './routes/openapi.js';
import { registerOrgTreeRoutes } from './routes/org-tree.js';
import { registerOverviewRoutes } from './routes/overview.js';
import { registerPeopleRoutes } from './routes/people.js';
import { registerProfileRoutes } from './routes/profile.js';
import { registerQuestionRoutes } from './routes/questions.js';
import { registerSetupRoutes } from './routes/setup.js';
import { registerScimTokenRoutes } from './routes/scim-tokens.js';
import { registerStatusRoutes } from './routes/status.js';
import { registerWebhookRoutes } from './routes/webhooks.js';
import { registerWebsiteBrandRoutes } from './routes/website-brand.js';
import { mountScim } from './scim/endpoint.js';
import type { InviteSetup } from './invites/setup.js';
import type { AppOptions } from './app-options.js';

export type { AppOptions } from './app-options.js';

type WithMail = AppOptions & Required<Pick<AppOptions, 'mail'>>;

/** Every email goes out through one mailer: the install's own, or the one given for invites. */
function withMail(given: AppOptions): WithMail {
  const mail = given.mail ?? { mailer: startMail({}) };
  const mailer = given.mail?.mailer ?? given.invites?.mailer ?? mail.mailer;
  return { ...given, mail, invites: { ...given.invites, mailer } };
}

/** What courses are put together from: the library and the question bank. */
function registerMaterialRoutes(api: Api, db: () => Database, lti: () => LtiContext): void {
  registerLibraryRoutes(api, db, lti);
  registerQuestionRoutes(api, db);
}

/** The other systems an admin lets in: outside tools, add-ons, and the addresses that are told. */
function registerToolRoutes(
  api: Api,
  db: () => Database,
  lti: () => LtiContext,
  webhooks: AppOptions['webhooks'] = {},
): void {
  registerLtiToolRoutes(api, db, lti);
  registerAddonRoutes(api, { db, lti, webhooks });
  registerWebhookRoutes(api, db, webhooks);
}

/** What a company keeps beside its courses. */
function registerCompanyOwnRoutes(api: Api, db: () => Database): void {
  registerCompanyPolicyRoutes(api, db);
  registerMyCompanyPolicyRoutes(api, db);
  registerSavedReportRoutes(api, db);
  registerCompanyCalendarRoutes(api, db);
  registerBadgeRoutes(api, db);
}

function registerDataRoutes(
  api: Api,
  db: () => Database,
  { lti, invites }: { lti: () => LtiContext; invites: InviteSetup },
  options: WithMail,
): void {
  registerPeopleRoutes(api, db, invites);
  if (options.firstAdminPage) {
    registerFirstAdminRoutes(api, db, options.firstAdminPage, options.sampleCourses);
  }
  registerProfileRoutes(api, db);
  registerMyAccountRoutes(api, db, invites);
  registerDataExportRoutes(api, db);
  registerContextPolicyRoutes(api, db);
  registerBrandRoutes(api, db);
  registerWebsiteBrandRoutes(api);
  registerAiCoachRoutes(api, db);
  registerConsentRoutes(api, db, options.connectors);
  registerGroupRoutes(api, db);
  registerSetupRoutes(api, db);
  registerScimTokenRoutes(api, db);
  registerGroupRoleMappingRoutes(api, db);
  registerOrgTreeRoutes(api, db);
  registerOverviewRoutes(api, db);
  registerAuditEventRoutes(api, db);
  const ai = options.aiProviders ?? NO_AI_PROVIDERS;
  const maker = { ai, ...(options.coursePictures ?? PICTURE_DEFAULTS) };
  registerContentRoutes(api, db, lti, { ...options, maker, webOrigin: invites.webOrigin });
  registerToolRoutes(api, db, lti, options.webhooks);
  registerMaterialRoutes(api, db, lti);
  registerAiProviderRoutes(api, db, ai);
  registerCreatiumRoutes(api, db, options.creatium ?? NO_CREATIUM, options.scorm !== undefined);
  registerMeetings(api, db, options.meetings);
  registerPageDraft(api, db, ai);
  registerMailRoutes(api, db, options.mail, invites);
  registerJobRoutes(api, db, options.jobWorkers);
  registerNotificationRoutes(api, db, options.pushEnabled);
  registerCompanyOwnRoutes(api, db);
}

/** The launch routes exist only on an install that holds a launch key. */
function registerLaunchRoutes(api: Api, options: AppOptions): void {
  const { launchKey } = options;
  if (!launchKey) {
    return;
  }
  registerLaunchKeyRoutes(api, launchKey);
  registerContextLaunchRoutes(api, databaseOf(options), {
    key: launchKey,
    installMode: options.contextInstallMode,
  });
}

/** The connector routes exist only while connectors are on. */
function registerConnectors(api: Api, options: AppOptions): void {
  const { connectors } = options;
  if (connectors) {
    const db = databaseOf(options);
    registerConnectorAppRoutes(api, db, connectors);
    registerMyConnectorRoutes(api, db, connectors);
    registerCloudFileRoutes(api, db, connectors, options);
    registerMyCloudFileRoutes(api, db, connectors);
  }
}

export function createApp(given: AppOptions = {}): Express {
  judgeGradesWith(passesCourse);
  const options = withMail(given);
  const app = express();
  app.use(assignRequestId);
  if (options.logger) {
    const logRequest = httpLogger(options.logger, requestFields);
    app.use(function writeRequestLine(req, res, next) {
      logRequest(req, res, next);
    });
  }
  app.use(helmet());
  const authenticate = checkCompany(options.db, options.authenticate ?? signInNotWired);
  const log = options.logger ? logTo(options.logger) : silentLog;
  const mayChange = checkNoMoveFinishing(options.db);
  const api = createApi(app, authenticate, log, mayChange, options.running);
  registerStatusRoutes(api, options.readiness, notWorking(options));
  registerLaunchRoutes(api, options);
  const signUp = registerManyLms(api, databaseOf(options), options, log);
  registerConnection(api, databaseOf(options), options.mcp);
  registerMcpSettings(api, databaseOf(options), options.mcp);
  registerOpenApiRoutes(api);
  const lti = ltiContext(databaseOf(options), options.lti ?? ltiFromEnv(), log);
  const invites = registerWaysIn(api, databaseOf(options), options, { signUp, log });
  registerDataRoutes(api, databaseOf(options), { lti, invites }, options);
  const joining = registerCompanyRegistration(api, databaseOf(options), { invites, log });
  registerCompanyRoutes(api, databaseOf(options), app, joining);
  registerMoveOutRoutes(api, databaseOf(options), options.media);
  registerMoveInRoutes(api, options.moveIn);
  registerPausedMoveRoutes(app, databaseOf(options), options.authenticate, log);
  registerConnectors(api, options);
  registerUploadRoutes(api, databaseOf(options), options);
  mountScim(app, databaseOf(options), log, options.scimBaseUrl);
  mountLti(app, lti);
  app.locals.routes = api.routes;
  mountAssistants(app, api.tools, options, log);

  app.use(notFound);
  app.use(errorHandler(log));
  return app;
}
