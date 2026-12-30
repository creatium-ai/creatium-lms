import './instrument.js';
import { companyLimits, createDb, ping } from '@open-lms/db';
import { createApp } from './app.js';
import { drainingHttp } from './draining-http.js';
import { startSignIn } from './auth/authenticate.js';
import { loadAssistantPrincipal, loadPrincipal } from './auth/principal.js';
import { askTiedTo } from './auth/tied-to.js';
import { adminMfaLine } from './auth/settings.js';
import { issuerSetting, s3Endpoint, webUrlSetting } from './config.js';
import { reasonOf } from './errors.js';
import { ensureFirstAdmin } from './first-admin.js';
import { startFirstAdminPage } from './first-admin-page.js';
import { logTo } from './http/request-context.js';
import { startInvites, type StartedInvites } from './invites/start.js';
import { ltiSettings } from './lti/settings.js';
import { logger } from './logger.js';
import { warnOfAccountsNotKept } from './my-lms/not-kept.js';
import { startAssistantAccess } from './mcp/access.js';
import { mcpAllowedOrigins, mcpSwitchLine } from './mcp/settings.js';
import { migrate } from './migrate.js';
import { logMistypedSettings } from './mistyped-settings.js';
import { loadConnectors } from './modules/connectors/settings.js';
import { startConnectorSync } from './modules/connectors/sync.js';
import { savedMail } from './modules/mail-settings/settings.js';
import { loadAiProviders, resealAiKeys } from './modules/ai-provider/settings.js';
import { startCreatiumCourses } from './modules/creatium/course-work.js';
import { creatiumOf, resealCreatiumKeys } from './modules/creatium/settings.js';
import { startLaunchSigning } from './modules/context/launch-keys.js';
import { contextInstallMode } from './modules/context/install-mode.js';
import { pictureSettings, type PictureSettings } from './modules/course-picture/settings.js';
import { startMoveLimit } from './move/overdue.js';
import { movePauseHours } from './move/settings.js';
import { startMailQueue } from './mail-queue/start.js';
import { startMailSweep } from './mail-queue/sweep.js';
import { startNotificationSweep } from './notifications/sweep.js';
import { queueMail } from './mail-queue/writers.js';
import { storageAnswers } from './readiness.js';
import { startReadyCourses } from './sample-courses/give.js';
import { loadSampleCourses } from './sample-courses/settings.js';
import { runningWork } from './running-work.js';
import { scimBaseUrl } from './scim/settings.js';
import { startScorm } from './scorm/start.js';
import { stopApi } from './stopping.js';
import { ensureBucket, prepareBucket } from './storage/bucket.js';
import { moveInDeps } from './move-in/settings.js';
import { startMovingIn } from './move-in/worker.js';
import { s3MediaStore } from './storage/media-store.js';
import { s3Settings } from './storage/s3-store.js';
import { videoLimits } from './videos/settings.js';
import { lessonFileMaxBytes } from './lesson-files/settings.js';
import { startLessonFileSweep } from './lesson-files/sweep.js';
import { startNextCourses } from './next-courses/look.js';
import { startPreviewSweep } from './modules/course-picture/sweep.js';
import { startPageSweep } from './lesson-pages/sweep.js';
import { startOldUploadSweep } from './scorm/package/old-uploads.js';
import { startPackageSweep } from './scorm/package/sweep.js';
import { startVideoSweep } from './videos/sweep.js';

const issuer = issuerSetting(process.env);
if (issuer) {
  process.env.OIDC_ISSUER = issuer;
}
const webUrl = webUrlSetting(process.env);
if (webUrl) {
  process.env.LMS_WEB_URL = webUrl;
}
logMistypedSettings(process.env, logTo(logger));

// Settings that cannot be used stop the start before anything is written. The reason is already
// logged as one line, so the process ends without a stack trace on top of it.
let coursePictures: PictureSettings;
try {
  companyLimits();
  coursePictures = pictureSettings(process.env);
} catch (error) {
  logger.error((error as Error).message);
  process.exit(1);
}
const invites = ((): StartedInvites => {
  try {
    return startInvites(process.env, logTo(logger));
  } catch {
    return process.exit(1);
  }
})();
const { mailer } = invites;
const tiedTo = askTiedTo(invites.accounts.own);

// A wrong value stops the start before anything is written.
const pauseHours = movePauseHours(process.env);
const db = createDb(process.env.DATABASE_URL, (reason) =>
  logger.warn({ reason: reasonOf(reason) }, 'a database connection was lost'),
);
if (process.env.MIGRATE_ON_START === 'true') {
  await migrate(db);
  logger.info('migrations applied');
}
await ensureFirstAdmin(db, process.env, logTo(logger));

const mcp = startAssistantAccess(
  process.env,
  (claims) => loadAssistantPrincipal(db, claims, tiedTo),
  (line) => logger.error(line),
);
logTo(logger)(mcpSwitchLine(!!mcp.access));

const launchSigning = await startLaunchSigning(process.env, (line) => logger.error(line));
logger.info(adminMfaLine(process.env));
const lti = ltiSettings(process.env);
if (!lti.ok) {
  logger.warn(`LTI is off: ${lti.problem}. LTI launches and /lti answer 503 until then.`);
}

const connectors = await loadConnectors(process.env, logTo(logger));
const aiProviders = await loadAiProviders(process.env, logTo(logger));
const creatium = creatiumOf(process.env, aiProviders, logTo(logger));
// The same install key opens mail passwords even when AI calls are switched off.
const mail = { mailer, box: aiProviders.box };
await mailer.start(savedMail(db, mail.box, logTo(logger)), logTo(logger));
const { scorm, withContent } = await startScorm(process.env, db, logTo(logger));

const storageEndpoint = s3Endpoint();
const storage = s3Settings(process.env);
const media = storage && s3MediaStore(storage);
if (!storage) {
  logger.warn('S3_ENDPOINT (or S3_HOST) and S3_BUCKET are not set. Videos cannot be uploaded.');
}
const sampleCourses = await loadSampleCourses(process.env, logTo(logger));
const moveIn = moveInDeps(process.env, { db, aiProviders, media, mailer, log: logTo(logger) });
const running = runningWork();
const app = createApp({
  db,
  running,
  moveIn,
  readiness: {
    database: () => ping(db),
    storage: () => (storageEndpoint ? storageAnswers(storageEndpoint) : Promise.resolve(false)),
  },
  authenticate: startSignIn(
    process.env,
    (claims, asked) => loadPrincipal(db, claims, logTo(logger), asked, tiedTo),
    logTo(logger),
  ),
  logger,
  mcp: mcp.access,
  mcpBroken: mcp.broken,
  mcpOrigins: mcpAllowedOrigins(process.env),
  launchKey: launchSigning.key,
  launchSigningBroken: launchSigning.broken,
  contextInstallMode: contextInstallMode(process.env),
  connectors: connectors.on,
  connectorsBroken: connectors.broken,
  aiProviders,
  creatium,
  coursePictures,
  scimBaseUrl: scimBaseUrl(process.env),
  lti: { settings: lti, installMode: contextInstallMode(process.env) },
  media,
  videoLimits: videoLimits(process.env),
  lessonFileMaxBytes: lessonFileMaxBytes(process.env),
  scorm,
  invites,
  mail,
  sampleCourses,
  firstAdminPage: startFirstAdminPage(process.env, invites.accounts, logTo(logger)),
});

const port = Number(process.env.PORT ?? 4000);
const http = drainingHttp(withContent(app));
const { server } = http;
// A 512 MB course package over a slow line takes longer than Node's five minutes.
server.requestTimeout = 60 * 60 * 1000;
server.listen(port, process.env.LMS_API_BIND_HOST, () => {
  logger.info({ port }, 'api listening');
});
const { on: enabled } = connectors;
const stopSync = enabled && startConnectorSync(db, enabled, logTo(logger));
const stopMovingIn = moveIn && startMovingIn(moveIn);
const stopNotifications = startNotificationSweep(db, logTo(logger));
const stopMail = startMailQueue({
  db,
  ...queueMail(mailer, invites.webOrigin),
  log: logTo(logger),
});
process.once('SIGTERM', () => {
  logger.info('api stopping');
  const stopped = stopApi({
    http,
    running,
    stopMovingIn,
    stopSync,
    stopMail,
    stopNotifications,
    mailer,
  });
  void stopped.then(() => logger.info('api stopped'));
});

startPageSweep(db, logTo(logger));
startNextCourses(db, logTo(logger));
startMailSweep(db, logTo(logger));
startPreviewSweep(db, logTo(logger));
if (sampleCourses) {
  startReadyCourses(db, sampleCourses, logTo(logger));
}
startMoveLimit(db, pauseHours, logTo(logger));
startOldUploadSweep(logTo(logger));
void warnOfAccountsNotKept(db, logTo(logger));
void resealAiKeys(db, aiProviders, logTo(logger));
void resealCreatiumKeys(db, creatium, logTo(logger));

if (scorm && creatium.status === 'ready') {
  const assistantsWrite = mcp.access?.writes === true;
  const work = { creatium, store: scorm.store, assistantsWrite, log: logTo(logger) };
  const stopCreatiumCourses = startCreatiumCourses(db, work);
  process.once('SIGTERM', () => void stopCreatiumCourses());
}

if (storage && media) {
  void prepareBucket(() => ensureBucket(storage), logTo(logger)).then(() => {
    startVideoSweep(db, media, logTo(logger));
    startLessonFileSweep(db, media, logTo(logger));
    startPackageSweep(db, media, logTo(logger));
  });
}
