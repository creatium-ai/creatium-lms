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
import { startMovingIn } from '../move-in/worker.js';
import { startLessonFileSweep } from '../lesson-files/sweep.js';
import { startNextCourses } from '../next-courses/look.js';
import { startPreviewSweep } from '../modules/course-picture/sweep.js';
import { startPageSweep } from '../lesson-pages/sweep.js';
import { startPackageSweep } from '../scorm/package/sweep.js';
import { startVideoSweep } from '../videos/sweep.js';

interface Options extends Pick<AppOptions, 'connectors' | 'moveIn' | 'sampleCourses' | 'media'> {
  db: Database;
  log: Log;
  push?: PushSettings;
  mail: ReturnType<typeof queueMail>;
  pauseHours: number;
  storage?: S3Settings;
}

export function startJobs(workers: Set<JobName>, options: Options) {
  const { db, log, connectors, moveIn, push, mail } = options;
  const { sampleCourses, pauseHours, storage, media } = options;
  function started<T>(name: JobName, stop: T): T {
    workers.add(name);
    return stop;
  }

  const stopSync = connectors && started('connector-sync', startConnectorSync(db, connectors, log));
  const stopMovingIn = moveIn && started('company-import', startMovingIn(moveIn));
  const stopNotifications = started('notifications', startNotificationSweep(db, log, push));
  const stopMail = started('mail', startMailQueue({ db, ...mail, log }));

  started('lesson-pages', startPageSweep(db, log));
  started('next-courses', startNextCourses(db, log));
  started('old-mail', startMailSweep(db, log));
  started('course-previews', startPreviewSweep(db, log));
  if (sampleCourses) {
    started('ready-made-courses', startReadyCourses(db, sampleCourses, log));
  }
  started('overdue-moves', startMoveLimit(db, pauseHours, log));

  if (storage && media) {
    void prepareBucket(() => ensureBucket(storage), log).then(() => {
      started('video-files', startVideoSweep(db, media, log));
      started('lesson-files', startLessonFileSweep(db, media, log));
      started('package-files', startPackageSweep(db, media, log));
    });
  }
  return { stopSync, stopMovingIn, stopMail, stopNotifications };
}
