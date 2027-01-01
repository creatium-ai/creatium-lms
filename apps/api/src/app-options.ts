import type { Database, JobName, UploadLimits } from '@open-lms/db';
import type { Logger } from '@open-lms/logger';
import type { FirstAdminPage } from './first-admin-page.js';
import type { Authenticate } from './http/route.js';
import type { LtiOptions } from './lti/context.js';
import type { AssistantAccess } from './mcp/access.js';
import type { Connectors } from './modules/connectors/settings.js';
import type { AiProviders } from './modules/ai-provider/settings.js';
import type { Creatium } from './modules/creatium/settings.js';
import type { Meetings } from './modules/meetings/settings.js';
import type { LaunchKey } from './modules/context/launch-keys.js';
import type { PictureSettings } from './modules/course-picture/settings.js';
import type { InviteSetup } from './invites/setup.js';
import type { LessonFileOptions } from './videos/register.js';
import type { ReadinessChecks } from './readiness.js';
import type { RunningWork } from './running-work.js';
import type { MailAdmin } from './modules/mail-settings/settings.js';
import type { SampleCourses } from './sample-courses/settings.js';
import type { ScormContent } from './scorm/launch.js';
import type { MoveInDeps } from './move-in/deps.js';
import type { MediaStore } from './storage/media-store.js';
import type { Webhooks } from './webhooks/settings.js';

export interface AppOptions extends LessonFileOptions {
  db?: Database;
  jobWorkers?: ReadonlySet<JobName>;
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
  /** Keeps the secrets of meeting servers, and calls those. Without it no room can be opened. */
  meetings?: Meetings;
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
  /** The library keeps SCORM and cmi5 packages for many courses. Off unless LIBRARY_PACKAGES is true. */
  libraryPackages?: boolean;
  /** How invites go out. Without it no mail is sent and each invite's link is answered instead. */
  invites?: Partial<InviteSetup>;
  /** The install's mailer and the key that opens its saved password. */
  mail?: MailAdmin;
  /** The ready courses each new company is given. Unset: only the built-in sample, on request. */
  sampleCourses?: SampleCourses;
  /** Keeps the secrets of webhooks. Without it the page says what IT has to set. */
  webhooks?: Webhooks;
  /** Counts what the routes run, so a stop can wait for it. */
  running?: RunningWork;
  /** Lets the first visitor of a new install create its admin. Off unless FIRST_ADMIN_PAGE is true. */
  firstAdminPage?: FirstAdminPage;
}
