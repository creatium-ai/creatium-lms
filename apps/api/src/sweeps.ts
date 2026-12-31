import { type Database } from '@open-lms/db';
import { type Log } from './http/request-context.js';
import { startPageSweep } from './lesson-pages/sweep.js';
import { startMailSweep } from './mail-queue/sweep.js';
import { startMemoryCleanUp } from './modules/coach-memory/clean-up.js';
import { startPreviewSweep } from './modules/course-picture/sweep.js';
import { startOldUploadSweep } from './scorm/package/old-uploads.js';

/** Deletes now and then what was kept only for a while. None of these needs the file storage. */
export function startSweeps(db: Database, log: Log): void {
  startPageSweep(db, log);
  startMailSweep(db, log);
  startPreviewSweep(db, log);
  startOldUploadSweep(log);
  startMemoryCleanUp(db, log);
}
