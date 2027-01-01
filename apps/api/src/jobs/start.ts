import type { Database, JobName } from '@open-lms/db';
import type { AppOptions } from '../app-options.js';
import type { Log } from '../http/request-context.js';
import type { queueMail } from '../mail-queue/writers.js';
import type { PushSettings } from '../notifications/settings.js';
import type { S3Settings } from '../storage/s3-store.js';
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
import { startPreviewSweep } from '../modules/course-picture/sweep.js';
import { startPageSweep } from '../lesson-pages/sweep.js';
import { startOldUploadSweep } from '../scorm/package/old-uploads.js';
import { startPackageSweep } from '../scorm/package/sweep.js';
import { startVideoSweep } from '../videos/sweep.js';
import { stopAll, type StopJob } from './stop-all.js';

interface Options extends Pick<
  AppOptions,
  'connectors' | 'moveIn' | 'sampleCourses' | 'media' | 'lti'
> {
  db: Database;
  log: Log;
  push?: PushSettings;
  mail: ReturnType<typeof queueMail>;
  pauseHours: number;
  storage?: S3Settings;
}

export function startJobs(workers: Set<JobName>, options: Options) {
  const { db, log, connectors, moveIn, push, mail } = options;
  const { sampleCourses, pauseHours, storage, media, lti } = options;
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
    started('overdue-moves', startMoveLimit(db, pauseHours, log)),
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

  if (storage && media) {
    const prepare = (signal: AbortSignal) =>
      prepareBucket(() => ensureBucket(storage, signal), log, { signal });
    const stopStorage = startStorageSweeps(prepare, () => [
      started('video-files', startVideoSweep(db, media, log)),
      started('lesson-files', startLessonFileSweep(db, media, log)),
      started('package-files', startPackageSweep(db, media, log)),
    ]);
    sweeps.push(stopStorage);
  }
  return { stopSync, stopMovingIn, stopMail, stopNotifications, stopSweeps: () => stopAll(sweeps) };
}
