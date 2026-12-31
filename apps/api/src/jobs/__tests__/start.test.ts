import { JOB_NAMES, type Database, type JobName } from '@open-lms/db';
import { afterEach, expect, it, vi } from 'vitest';
import * as files from '../../lesson-files/sweep.js';
import { noMailer } from '../../mail/mailer.js';
import { queueMail } from '../../mail-queue/writers.js';
import * as bucket from '../../storage/bucket.js';
import { startJobs } from '../start.js';
import * as track from '../track.js';

type Options = Parameters<typeof startJobs>[1];
const base = {
  db: {} as Database,
  log: vi.fn(),
  mail: queueMail(noMailer, undefined),
  pauseHours: 12,
};
const sample = 'ready-made-courses';
/** With every setting on, so that no job is left out. */
const everything = {
  ...base,
  connectors: {},
  moveIn: base,
  sampleCourses: [{ title: 'Sample' }],
  storage: {},
  media: {},
} as Options;

afterEach(() => {
  vi.restoreAllMocks();
});

it('registers only the jobs scheduled without optional workers', () => {
  const schedule = vi.spyOn(track, 'jobSchedule').mockReturnValue(vi.fn());
  const workers = new Set<JobName>();
  startJobs(workers, base);
  expect(workers).toEqual(new Set(schedule.mock.calls.map(([plan]) => plan.name)));
  expect(workers.has(sample)).toBe(false);
  expect(workers.has('company-import')).toBe(false);
  expect(workers.has('connector-sync')).toBe(false);
});

it('registers file jobs only after storage setup finishes', async () => {
  vi.spyOn(track, 'jobSchedule').mockReturnValue(vi.fn());
  vi.spyOn(track, 'pollJob').mockReturnValue(vi.fn());
  vi.spyOn(files, 'startLessonFileSweep').mockReturnValue(vi.fn());
  const ready = Promise.withResolvers<void>();
  vi.spyOn(bucket, 'prepareBucket').mockReturnValue(ready.promise);
  const workers = new Set<JobName>();
  startJobs(workers, everything);
  expect(workers.has(sample)).toBe(true);
  expect(workers.has('video-files')).toBe(false);
  expect(workers.has('lesson-files')).toBe(false);
  expect(workers.has('package-files')).toBe(false);
  ready.resolve();
  await ready.promise;
  expect(workers).toEqual(new Set(JOB_NAMES));
});

it('gives a way to stop every job that it started', async () => {
  const going = new Set<JobName>();
  const schedule = ({ name }: { name: JobName }) => {
    going.add(name);
    return () => void going.delete(name);
  };
  vi.spyOn(track, 'jobSchedule').mockImplementation(schedule);
  vi.spyOn(track, 'pollJob').mockImplementation(schedule);
  vi.spyOn(bucket, 'prepareBucket').mockResolvedValue();
  const jobs = startJobs(new Set(), everything);
  await vi.waitFor(() => expect(going).toEqual(new Set(JOB_NAMES)));

  jobs.stopSync?.();
  await Promise.all([
    jobs.stopMail(),
    jobs.stopMovingIn?.(),
    jobs.stopNotifications(),
    jobs.stopSweeps(),
  ]);

  expect(going).toEqual(new Set());
});
