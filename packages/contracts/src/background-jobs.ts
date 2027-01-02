import { z } from 'zod';

export const JOB_LABELS = {
  'company-import': 'Company imports',
  mail: 'Outgoing email',
  'next-courses': 'Next course assignments',
  'course-places': 'Course requests and waitlists',
  'connector-sync': 'Updates from connected apps',
  'overdue-moves': 'Overdue company moves',
  'course-previews': 'Old course previews',
  'coach-notes': 'Old coach notes',
  'ready-made-courses': 'Sample courses',
  'video-files': 'Old videos',
  'lesson-files': 'Old lesson files',
  'package-files': 'Old course files',
  'old-mail': 'Old emails',
  notifications: 'Learner notifications',
  'lesson-pages': 'Deleted course and lesson cleanup',
  'course-backups': 'Automatic course files',
  webhooks: 'Webhooks',
  'scores-to-other-lms': 'Scores for other LMSs',
} as const;

export const JobKey = z.enum(Object.keys(JOB_LABELS) as (keyof typeof JOB_LABELS)[]);
export const JobParams = z.strictObject({ job: JobKey });
export const JobRetryBody = z.strictObject({ runId: z.guid() });
export const JobRetryResult = z.strictObject({
  result: z.enum(['requested', 'already_requested']),
});

export const BackgroundJob = z.strictObject({
  job: JobKey,
  name: z.enum(Object.values(JOB_LABELS)),
  outcome: z.enum(['worked', 'failed', 'running', 'stopped', 'never']),
  runId: z.guid().nullable(),
  startedAt: z.iso.datetime().nullable(),
  finishedAt: z.iso.datetime().nullable(),
  lastSuccess: z.iso.datetime().nullable(),
  failures: z.int().nonnegative(),
  errorCode: z.literal('work_failed').nullable(),
  canRetry: z.boolean(),
  turnedOff: z.literal(true).optional(),
  importBlocked: z.literal(true).optional(),
  retryRequested: z.boolean(),
});
export type BackgroundJob = z.infer<typeof BackgroundJob>;
export const BackgroundJobs = z.strictObject({ items: z.array(BackgroundJob) });
