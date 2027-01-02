import type { Database, JobName } from '@open-lms/db';
import type { AppOptions } from '../app-options.js';
import type { Log } from '../http/request-context.js';
import type { queueMail } from '../mail-queue/writers.js';
import type { PushSettings } from '../notifications/settings.js';
import type { ObjectStore } from '../storage/object-store.js';
import type { S3Settings } from '../storage/s3-store.js';
import { startCourseBackups } from '../course-backups/sweep.js';
import { startConnectorSync } from '../modules/connectors/sync.js';
import { startMoveLimit } from '../move/overdue.js';
import { startMailQueue } from '../mail-queue/start.js';
import { startMailSweep } from '../mail-queue/sweep.js';
import { startNotificationSweep } from '../notifications/sweep.js';
import { startReadyCourses } from '../sample-courses/give.js';
import { ensureBucket, prepareBucket } from '../storage/bucket.js';
import { startStorageSweeps } from '../storage/sweeps.js';
import { startMovingIn } from '../move-in/worker.js';
import { startLessonFileSweep } from '../lesson-files/sweep.js';
import { startLtiScores } from '../lti/send-scores.js';
import { startNextCourses } from '../next-courses/look.js';
import { startCoursePlaces } from '../course-places/look.js';
import { startMemoryCleanUp } from '../modules/coach-memory/clean-up.js';
import { startPreviewSweep } from '../modules/course-picture/sweep.js';
import { startPageSweep } from '../lesson-pages/sweep.js';
import { startOldUploadSweep } from '../scorm/package/old-uploads.js';
import { startPackageSweep } from '../scorm/package/sweep.js';
import { startVideoSweep } from '../videos/sweep.js';
import { startWebhooks } from '../webhooks/send.js';
import { stopAll, type StopJob } from './stop-all.js';

type Given = 'connectors' | 'moveIn' | 'sampleCourses' | 'media' | 'webhooks' | 'lti';

interface Options extends Pick<AppOptions, Given> {
  db: Database;
  log: Log;
  push?: PushSettings;
  mail: ReturnType<typeof queueMail>;
  pauseHours: number;
  storage?: S3Settings;
  /** What the automatic course files need beside `media`. */
  packages?: ObjectStore;
  toolKey?: Buffer;
}

type Started = <T>(name: JobName, stop: T) => T;

/** What looks after the kept files, on a server that keeps any. */
function startStorage(options: Options, started: Started): StopJob | undefined {
  const { db, log, storage, media, packages, toolKey } = options;
  if (!storage || !media) {
    return undefined;
  }
  const stores = { packages, videos: media };
  const prepare = (signal: AbortSignal) =>
    prepareBucket(() => ensureBucket(storage, signal), log, { signal });
  return startStorageSweeps(prepare, () => [
    started('video-files', startVideoSweep(db, media, log)),
    started('lesson-files', startLessonFileSweep(db, media, log)),
    started('package-files', startPackageSweep(db, media, log)),
    started('course-backups', startCourseBackups({ db, log, media, stores, toolKey })),
  ]);
}

export function startJobs(workers: Set<JobName>, options: Options) {
  const { db, log, connectors, moveIn, push, mail } = options;
  const { sampleCourses, pauseHours, lti } = options;
  function started<T>(name: JobName, stop: T): T {
    workers.add(name);
    return stop;
  }

  const stopSync = connectors && started('connector-sync', startConnectorSync(db, connectors, log));
  const stopMovingIn = moveIn && started('company-import', startMovingIn(moveIn));
  const stopNotifications = started('notifications', startNotificationSweep(db, log, push));
  const stopMail = started('mail', startMailQueue({ db, ...mail, log }));

  const sweeps: StopJob[] = [
    // Each server cleans its own temporary files, independent of shared storage and job claims.
    startOldUploadSweep(log),
    started('lesson-pages', startPageSweep(db, log)),
    started('next-courses', startNextCourses(db, log)),
    started('course-places', startCoursePlaces(db, log)),
    started('old-mail', startMailSweep(db, log)),
    started('course-previews', startPreviewSweep(db, log)),
    started('coach-notes', startMemoryCleanUp(db, log)),
    started('overdue-moves', startMoveLimit(db, pauseHours, log)),
    started('webhooks', startWebhooks(db, options.webhooks ?? {}, log)),
  ];
  if (sampleCourses) {
    const stopGiving = started('ready-made-courses', startReadyCourses(db, sampleCourses, log));
    sweeps.push(stopGiving);
  }

  // Nobody comes from another LMS while LTI is not set up.
  if (lti?.settings.ok) {
    const stopScores = started('scores-to-other-lms', startLtiScores(db, log, lti));
    sweeps.push(stopScores);
  }

  const stopStorage = startStorage(options, started);
  if (stopStorage) {
    sweeps.push(stopStorage);
  }
  return { stopSync, stopMovingIn, stopMail, stopNotifications, stopSweeps: () => stopAll(sweeps) };
}
