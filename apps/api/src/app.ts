import express, { type Express } from 'express';
import helmet from 'helmet';
import { type Database, type UploadLimits } from '@open-lms/db';
import { httpLogger, type Logger } from '@open-lms/logger';
import { checkCompany, checkNoMoveFinishing, signInNotWired } from './auth/authenticate.js';
import { databaseOf } from './database-of.js';
import { type FirstAdminPage } from './first-admin-page.js';
import { errorHandler, notFound } from './http/error-handler.js';
import { assignRequestId, logTo, requestFields, silentLog } from './http/request-context.js';
import { createApi, type Api, type Authenticate } from './http/route.js';
import { ltiContext, ltiFromEnv, type LtiContext, type LtiOptions } from './lti/context.js';
import { mountLti } from './lti/endpoint.js';
import type { AssistantAccess } from './mcp/access.js';
import { notWorking } from './not-working.js';
import { registerConnection } from './mcp/discovery.js';
import { mountAssistants } from './mcp/mount.js';
import { type Connectors } from './modules/connectors/settings.js';
import { NO_AI_PROVIDERS, type AiProviders } from './modules/ai-provider/settings.js';
import { NO_CREATIUM, type Creatium } from './modules/creatium/settings.js';
import { type LaunchKey } from './modules/context/launch-keys.js';
import { PICTURE_DEFAULTS, type PictureSettings } from './modules/course-picture/settings.js';
import { type InviteSetup } from './invites/setup.js';
import { registerManyLms } from './my-lms/register.js';
import { registerUploadRoutes, type LessonFileOptions } from './videos/register.js';
import { registerWaysIn } from './my-lms/ways-in.js';
import { type ReadinessChecks } from './readiness.js';
import { type RunningWork } from './running-work.js';
import { registerAiProviderRoutes } from './routes/ai-provider.js';
import { registerPageDraft } from './routes/page-draft.js';
import { type MailAdmin } from './modules/mail-settings/settings.js';
import { startMail } from './mail/start.js';
import { registerJobRoutes } from './routes/jobs.js';
import { registerMailRoutes } from './routes/mail.js';
import { registerNotificationRoutes } from './routes/notifications.js';
import { registerMcpSettings } from './routes/mcp-settings.js';
import { registerCreatiumRoutes } from './routes/creatium.js';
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
import { registerSetupRoutes } from './routes/setup.js';
import { registerScimTokenRoutes } from './routes/scim-tokens.js';
import { registerStatusRoutes } from './routes/status.js';
import { registerWebsiteBrandRoutes } from './routes/website-brand.js';
import { type SampleCourses } from './sample-courses/settings.js';
import { mountScim } from './scim/endpoint.js';
import { type ScormContent } from './scorm/launch.js';
import { type MoveInDeps } from './move-in/deps.js';
import { type MediaStore } from './storage/media-store.js';

export interface AppOptions extends LessonFileOptions {
  db?: Database;
  pushEnabled?: boolean;
  readiness?: ReadinessChecks;
  authenticate?: Authenticate;
  logger?: Logger;
  /** The address seen by the directory when a proxy terminates HTTPS. */
  scimBaseUrl?: string;
  /** Serves AI assistants at /mcp. Off unless MCP_ENABLED is true. */
  mcp?: AssistantAccess;
  /** MCP is switched on but its settings cannot be used: /ready shows `mcp: false`, and stays ready. */
  mcpBroken?: boolean;
  /** Browser origins /mcp answers (MCP_ALLOWED_ORIGINS). Unset refuses every Origin. */
  mcpOrigins?: readonly string[];
  /** Signs coach and roleplay launches; its public half is served at /.well-known/jwks.json. */
  launchKey?: LaunchKey;
  /** `CONTEXT_INSTALL_MODE`. Only `connected` lets a coach or roleplay be launched at all. */
  contextInstallMode?: string;
  /** A launch key is set but cannot be used: /ready shows `launchSigning: false`, and stays ready. */
  launchSigningBroken?: boolean;
  /** Reads company systems for the admin. Off unless CONNECTORS_ENABLED is true. */
  connectors?: Connectors;
  /** Connectors are on but their key cannot be used: /ready shows `connectors: false`. */
  connectorsBroken?: boolean;
  /** LTI 1.3 settings and install mode. Unset: read from the environment. */
  lti?: LtiOptions;
  /** Keeps the AI provider keys. Without it the page says what IT has to set. */
  aiProviders?: AiProviders;
  /** Keeps the Creatium keys. Without it the page says what IT has to set. */
  creatium?: Creatium;
  /** The model that makes course pictures, and how many a company may make in a day. */
  coursePictures?: PictureSettings;
  /** Where uploaded videos are kept. Without it their routes answer `storage_unavailable`. */
  media?: MediaStore;
  /** Brings a company here from another LMS. Without it the routes do not exist. */
  moveIn?: MoveInDeps;
  /** The largest video taken and how many uploads may be open; see `videoLimits`. */
  videoLimits?: UploadLimits;
  /** Where SCORM and cmi5 packages are kept and played from. Without it their routes answer 503. */
  scorm?: ScormContent;
  /** How invites go out. Without it no mail is sent and each invite's link is answered instead. */
  invites?: Partial<InviteSetup>;
  /** The install's mailer and the key that opens its saved password. */
  mail?: MailAdmin;
  /** The ready courses each new company is given. Unset: only the built-in sample, on request. */
  sampleCourses?: SampleCourses;
  /** Counts what the routes run, so a stop can wait for it. */
  running?: RunningWork;
  /** Lets the first visitor of a new install create its admin. Off unless FIRST_ADMIN_PAGE is true. */
  firstAdminPage?: FirstAdminPage;
}

type WithMail = AppOptions & Required<Pick<AppOptions, 'mail'>>;

/** Every email goes out through one mailer: the install's own, or the one given for invites. */
function withMail(given: AppOptions): WithMail {
  const mail = given.mail ?? { mailer: startMail({}) };
  const mailer = given.mail?.mailer ?? given.invites?.mailer ?? mail.mailer;
  return { ...given, mail, invites: { ...given.invites, mailer } };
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
  registerLtiToolRoutes(api, db, lti);
  registerLibraryRoutes(api, db, lti);
  registerAiProviderRoutes(api, db, ai);
  registerCreatiumRoutes(api, db, options.creatium ?? NO_CREATIUM, options.scorm !== undefined);
  registerPageDraft(api, db, ai);
  registerMailRoutes(api, db, options.mail, invites);
  registerJobRoutes(api, db);
  registerNotificationRoutes(api, db, options.pushEnabled);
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
  }
}

export function createApp(given: AppOptions = {}): Express {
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
  registerCompanyRoutes(api, databaseOf(options), app);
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
