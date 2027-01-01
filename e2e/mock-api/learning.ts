// The learner's course routes, answered the way the real API answers them: the same refusals in
// the same order, and the same rule for how much play time one report can add.
import { randomUUID } from 'node:crypto';
import {
  bookDoc,
  type CourseCover,
  type AttemptProgress,
  type CourseContent,
  type LaunchResponse,
  type MyCourse,
  type MyCourseList,
  type ProgressReportBody,
} from '@open-lms/contracts';
import { shownChoice } from './choice.ts';
import {
  isKnownCourse,
  itemsOf,
  withItems,
  type MockAttempt,
  type MockCourse,
  type MockEnrolment,
} from './courses.ts';
import { myPoll } from './poll-content.ts';
import { pathDayOf } from './my-paths.ts';
import { isPackage, isUntracked, openPackage } from './packages.ts';
import { playbackOf } from './playback.ts';
import type { MockFailure } from './personas.ts';
import { endRenewal } from './renewals.ts';
import type { Session } from './sessions.ts';
import { openTool } from './tool-launch.ts';
import { countedOf, isOfFile } from './video-credit.ts';

export type Answer = { ok: true; body: unknown } | { ok: false; failure: MockFailure };

/** The real API asks for a report every 30 seconds; a test cannot wait that long. */
export const REPORT_EVERY_SECONDS = 1;
export const REAL_REPORT_EVERY_SECONDS = 30;
const MAX_CREDIT_SECONDS = 90;
const GRACE_SECONDS = 1;
const DEFAULT_PAGE_SIZE = 25;
const MAX_SECONDS = 86_400;

export const refuse = (status: number, code: string): Answer => ({
  ok: false,
  failure: { status, code },
});
export const NOT_FOUND = refuse(404, 'not_found');
const NOT_ENROLLED = refuse(403, 'not_enrolled');
const ACCESS_ENDED = refuse(403, 'access_ended');
const NOT_PUBLISHED = refuse(409, 'course_not_published');
const CONFLICT = refuse(409, 'conflict');
const SUPERSEDED = refuse(409, 'launch_superseded');
export const NOT_VALID = refuse(400, 'validation_failed');
const BROKEN = refuse(500, 'internal');
const guide = bookDoc(
  ['Leaves', 'Needles', 'Bark'].map((title, index) => ({
    id: title.toLowerCase(),
    title,
    level: index === 1 ? 2 : 1,
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Look closely at ' + title.toLowerCase() + '.' }],
      },
    ],
  })),
);

const NOT_SET_UP = refuse(503, 'content_unavailable');

export const ok = <T>(body: T): Answer => ({ ok: true, body });

export function shown(attempt: MockAttempt): AttemptProgress {
  return {
    attemptId: attempt.attemptId,
    progress: attempt.progress,
    timeSpentSeconds: attempt.timeSpentSeconds,
    startedAt: attempt.startedAt,
    lastActivityAt: attempt.lastActivityAt,
    completedAt: attempt.completedAt,
  };
}

type Always = 'on_confirm' | 'tool_reports' | 'on_answer';
const ALWAYS: Partial<Record<CourseContent['kind'], Always>> = {
  page: 'on_confirm',
  lti: 'tool_reports',
  poll: 'on_answer',
};

export function completionOf(content: CourseContent | null): MyCourse['course']['completion'] {
  if (content === null) {
    return null;
  }
  const always = ALWAYS[content.kind];
  if (always) {
    return { rule: always };
  }
  if (content.kind === 'video') {
    return { rule: 'watched_share', percent: content.completionPercent };
  }
  if (content.kind === 'link') {
    return { rule: content.completionRule };
  }
  if (content.kind === 'file') {
    return { rule: content.more ? 'on_open' : 'on_confirm' };
  }
  if (isUntracked(content)) {
    return { rule: 'on_open' };
  }
  // A package says so itself; a coach or roleplay completes on the result its server sends back.
  return { rule: isPackage(content) ? 'content_reports' : 'on_result' };
}

function placeIn(attempt: MockAttempt, videoId: string | null, length: number | null): number {
  const at = attempt.positionSeconds;
  const isOver = attempt.completedAt !== null || at >= (length ?? 0) - 2;
  return isOver || attempt.videoId !== videoId ? 0 : at;
}

/** What a page may show of a video before it opens. Nothing for any other kind. */
export function videoBefore({ course, attempt }: MockEnrolment): Pick<MyCourse['course'], 'video'> {
  const { content } = course;
  if (content?.kind !== 'video') {
    return {};
  }
  const { file, durationSeconds } = content;
  return {
    video: {
      uploaded: file !== null,
      resumeAtSeconds: attempt ? placeIn(attempt, file?.videoId ?? null, durationSeconds) : 0,
    },
  };
}

/** The attempt of a course or an item; a course made of modules follows from its items. */
export function attemptOf(enrolment: MockEnrolment): AttemptProgress | null {
  const items = itemsOf(enrolment).filter((item) => !item.course.optional);
  const attempts = itemsOf(enrolment).flatMap(({ attempt }) => (attempt === null ? [] : [attempt]));
  const [first] = attempts;
  if (first === undefined) {
    return enrolment.attempt ? shown(enrolment.attempt) : null;
  }
  const sum = (of: (attempt: MockAttempt) => number): number =>
    attempts.reduce((total, attempt) => total + of(attempt), 0);
  return {
    ...shown(first),
    attemptId: enrolment.enrolmentId,
    progress:
      items.reduce((value, item) => value + (item.attempt?.progress ?? 0), 0) / (items.length || 1),
    timeSpentSeconds: sum(({ timeSpentSeconds }) => timeSpentSeconds),
    completedAt: enrolment.renewing ? null : enrolment.completedAt,
  };
}

// The course is done once every item is, and stays done when one is added later.
function settle(enrolment: MockEnrolment): void {
  const items = itemsOf(enrolment).filter((item) => !item.course.optional);
  if (items.length > 0 && items.every(({ completedAt }) => completedAt !== null)) {
    enrolment.completedAt ??= new Date().toISOString();
    endRenewal(enrolment);
  }
}

export function stateOf(enrolment: MockEnrolment): MyCourse['state'] {
  settle(enrolment);
  if (enrolment.renewing) {
    return 'in_progress';
  }
  if (enrolment.completedAt !== null) {
    return 'completed';
  }
  return attemptOf(enrolment) ? 'in_progress' : 'not_started';
}

export const objectivesOf = ({ objectives }: MockCourse): string[] => objectives ?? [];
export const coverOf = ({ coverPhoto }: MockCourse): CourseCover => ({
  coverPhoto: coverPhoto ?? null,
  coverVersion: null,
});

/** Which figure counts it: one that closed before it was completed is `ended`, whatever its state. */
export const countedAs = (enrolment: MockEnrolment): NonNullable<MyCourse['countedAs']> => {
  const state = stateOf(enrolment);
  return state !== 'completed' && accessOf(enrolment).ended ? 'ended' : state;
};

function toMyCourse(enrolment: MockEnrolment): MyCourse {
  const { course } = enrolment;
  const { content } = course;
  const items = itemsOf(enrolment).filter((item) => !item.course.optional);
  const state = stateOf(enrolment);
  const completed = items.filter(({ completedAt }) => completedAt !== null).length;
  return {
    enrolmentId: enrolment.enrolmentId,
    enrolledAt: enrolment.enrolledAt,
    completedAt: enrolment.completedAt,
    completedByHand: enrolment.completedByHand,
    completedDay: enrolment.completedDay,
    dueAt: enrolment.dueAt,
    state,
    renewing: enrolment.renewing,
    countedAs: countedAs(enrolment),
    ...accessOf(enrolment),
    course: {
      id: course.id,
      title: course.title,
      description: course.description,
      objectives: objectivesOf(course),
      ...coverOf(course),
      kind: content?.kind ?? null,
      durationSeconds: content?.kind === 'video' ? content.durationSeconds : null,
      linkHost:
        content?.kind === 'link' || content?.kind === 'lti' ? new URL(content.url).hostname : null,
      completion: completionOf(content),
      ...videoBefore(enrolment),
    },
    attempt: attemptOf(enrolment),
    ...(items.length > 0 ? { itemCounts: { total: items.length, completed } } : {}),
  };
}

const encodeCursor = (after: number): string =>
  Buffer.from(JSON.stringify({ after })).toString('base64url');

function decodeCursor(cursor: string | null): number {
  if (cursor === null) {
    return 0;
  }
  try {
    const key = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as {
      after?: unknown;
    };
    return typeof key.after === 'number' && Number.isInteger(key.after) && key.after > 0
      ? key.after
      : Number.NaN;
  } catch {
    return Number.NaN;
  }
}

/** The caller's courses: the published ones, and any they completed. */
export const seenBy = ({ enrolments }: Session): MockEnrolment[] =>
  enrolments.filter(
    ({ removed, course, completedAt }) => !removed && (course.published || completedAt !== null),
  );

/** A page of the caller's courses. */
export function listCourses(session: Session, url: URL): Answer {
  if (session.failLists > 0) {
    session.failLists -= 1;
    return BROKEN;
  }
  const start = decodeCursor(url.searchParams.get('cursor'));
  const limit = Number(url.searchParams.get('limit') ?? DEFAULT_PAGE_SIZE);
  if (Number.isNaN(start) || !Number.isInteger(limit) || limit < 1) {
    return NOT_VALID;
  }
  const mine = seenBy(session);
  const end = start + limit;
  const page: MyCourseList = {
    items: mine.slice(start, end).map(toMyCourse),
    nextCursor: end < mine.length ? encodeCursor(end) : null,
    ...(start === 0 ? shownChoice(session) : {}),
  };
  return ok(page);
}

/** The caller's own skills, each with a level, a target or both. */
export function readProfile(session: Session): Answer {
  if (session.failProfiles > 0) {
    session.failProfiles -= 1;
    return BROKEN;
  }
  return ok(session.profile);
}

const byCourse = (session: Session, courseId: string): MockEnrolment | undefined =>
  session.enrolments.find((enrolment) => enrolment.course.id === courseId);

const byAttempt = (session: Session, attemptId: string): MockEnrolment | undefined =>
  withItems(session.enrolments).find((enrolment) => enrolment.attempt?.attemptId === attemptId);

/** One course before it is opened. It only reads: nothing starts and nothing completes. */
export function readCourse(session: Session, courseId: string): Answer {
  const found = byCourse(session, courseId);
  if (!found) {
    return isKnownCourse(courseId) ? NOT_ENROLLED : NOT_FOUND;
  }
  if (found.removed) {
    return NOT_ENROLLED;
  }
  return found.course.published || found.completedAt !== null
    ? ok({ ...toMyCourse(found), ...pathDayOf(session, found) })
    : NOT_PUBLISHED;
}

// Enrolment is looked at before the course's state, as the real API does.
/** As the API says it: nothing is available once the end has passed. */
export function accessOf({ endsAt, course }: MockEnrolment) {
  const ended = !!endsAt && Date.parse(endsAt) <= Date.now();
  return { available: course.published && !ended, ...(endsAt ? { endsAt, ended } : {}) };
}

export function courseRefusal(found: MockEnrolment | undefined, courseId = ''): Answer | null {
  if (!found) {
    return isKnownCourse(courseId) ? NOT_ENROLLED : NOT_FOUND;
  }
  if (found.removed) {
    return NOT_ENROLLED;
  }
  if (accessOf(found).ended) {
    return ACCESS_ENDED;
  }
  return found.course.published ? null : NOT_PUBLISHED;
}

// Once completed a course is all done; only a video keeps the share that was really played.
export function complete(enrolment: MockEnrolment, attempt: MockAttempt, now: string): void {
  if (enrolment.course.content?.kind !== 'video') {
    attempt.progress = 1;
  }
  attempt.completedAt ??= now;
  enrolment.completedAt ??= now;
  endRenewal(enrolment);
}

function newAttempt(now: string): MockAttempt {
  return {
    attemptId: randomUUID(),
    progress: 0,
    timeSpentSeconds: 0,
    startedAt: now,
    lastActivityAt: now,
    completedAt: null,
    positionSeconds: 0,
    claimedSeconds: null,
    launchId: null,
    videoId: null,
  };
}

/** A new launch of the caller's attempt, which is made if there is none. */
export function startLaunch(found: MockEnrolment, launchId: string): MockAttempt {
  const now = new Date().toISOString();
  const attempt = found.attempt ?? newAttempt(now);
  found.attempt = attempt;
  // A new player counts on from the credited time.
  Object.assign(attempt, { lastActivityAt: now, claimedSeconds: null, launchId });
  const { content } = found.course;
  if (completionOf(content ?? null)?.rule === 'on_open' || isUntracked(content)) {
    complete(found, attempt, now);
  }
  return attempt;
}

// This launch plays these kinds. The real API refuses any other kind, and writes nothing.
const isPlayedHere = (content: CourseContent): boolean =>
  [
    ...['link', 'video', 'file', 'lti', 'page', 'session', 'questions', 'collection'],
    ...['assignment', 'poll'],
  ].includes(content.kind) || isPackage(content);

type Opened = { refused: Answer } | { found: MockEnrolment; content: CourseContent };

/** What was found, if it is one of the kinds this launch opens. Nothing is written yet. */
function openFound(
  session: Session,
  found: MockEnrolment,
  opens: (content: CourseContent) => boolean,
): Opened {
  if (session.failLaunches > 0) {
    session.failLaunches -= 1;
    return { refused: BROKEN };
  }
  const { content } = found.course;
  if (content === null) {
    return { refused: NOT_PUBLISHED };
  }
  return opens(content) ? { found, content } : { refused: CONFLICT };
}

/** The same of one of the caller's courses. */
export function openCourse(
  session: Session,
  courseId: string,
  opens: (content: CourseContent) => boolean,
): Opened {
  const found = byCourse(session, courseId);
  const refused = courseRefusal(found, courseId);
  return refused || !found ? { refused: refused ?? NOT_FOUND } : openFound(session, found, opens);
}

/** Starts the attempt or carries on with it, and says what to open. */
export function launchFound(session: Session, found: MockEnrolment): Answer {
  const opened = openFound(session, found, isPlayedHere);
  if ('refused' in opened) {
    return opened.refused;
  }
  const { content } = opened;
  if (session.packagesOff && isPackage(content)) {
    return NOT_SET_UP;
  }
  const launchId = randomUUID();
  const attempt = startLaunch(found, launchId);
  // Another file than before starts from 0, so this comes before the place is read.
  const playback = playbackOf(session, found);
  const body: LaunchResponse = {
    attempt: shown(attempt),
    launchId,
    course: { id: found.course.id, title: found.course.title },
    content,
    resumePositionSeconds: attempt.positionSeconds,
    reportEverySeconds: session.reportEverySeconds,
    playback,
    ...(content.kind === 'page' && { page: guide, ...(session.explains && { canExplain: true }) }),
    ...(content.kind === 'poll' && { poll: myPoll(content, attempt.picked) }),
    ...openPackage(found.course, launchId, session.launchLastsSeconds),
    ...openTool(content, launchId),
  };
  return ok(body);
}

/** Opens one of the caller's courses. */
export function launchCourse(session: Session, courseId: string): Answer {
  const found = byCourse(session, courseId);
  const refused = courseRefusal(found, courseId);
  return refused || !found ? (refused ?? NOT_FOUND) : launchFound(session, found);
}

const REPORT_KEYS = new Set(['launchId', 'positionSeconds', 'watchedSeconds', 'seen', 'videoId']);
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isGuid = (value: unknown): boolean => typeof value === 'string' && GUID.test(value);
const isOptional = (value: unknown, isIt: (value: unknown) => boolean): boolean =>
  value === undefined || isIt(value);
const isSeconds = (value: unknown): value is number =>
  typeof value === 'number' && value >= 0 && value <= MAX_SECONDS;

function isReport(body: unknown): body is ProgressReportBody {
  if (typeof body !== 'object' || body === null) {
    return false;
  }
  const report = body as Record<string, unknown>;
  const onlyThese = Object.keys(report).every((key) => REPORT_KEYS.has(key));
  const named = isGuid(report.launchId);
  return (
    onlyThese &&
    named &&
    isSeconds(report.positionSeconds) &&
    isSeconds(report.watchedSeconds) &&
    isOptional(report.seen, Array.isArray) &&
    isOptional(report.videoId, isGuid)
  );
}

type Video = Extract<CourseContent, { kind: 'video' }>;

// The real rule: no more than was claimed, than has really passed since the last report, or
// than the cap. The body can claim play time, never progress or completion.
function credit(enrolment: MockEnrolment, attempt: MockAttempt, report: ProgressReportBody): void {
  const { durationSeconds, completionPercent, file } = enrolment.course.content as Video;
  const duration = durationSeconds ?? Number.POSITIVE_INFINITY;
  const now = Date.now();
  const passed = Math.max(0, (now - Date.parse(attempt.lastActivityAt)) / 1000);
  const claimed = Math.max(0, report.watchedSeconds - attempt.timeSpentSeconds);
  const credited = attempt.timeSpentSeconds + Math.min(claimed, passed, MAX_CREDIT_SECONDS);
  const counted = countedOf(attempt, { report, duration, credited, file });
  // Credit is counted from this clock: a report that adds nothing leaves it.
  if (credited > attempt.timeSpentSeconds) {
    attempt.lastActivityAt = new Date(now).toISOString();
  }
  attempt.timeSpentSeconds = credited;
  attempt.progress = Math.max(attempt.progress, Math.min(1, counted / duration));
  if (report.watchedSeconds >= (attempt.claimedSeconds ?? 0)) {
    attempt.positionSeconds = Math.min(report.positionSeconds, duration);
    attempt.claimedSeconds = report.watchedSeconds;
  }
  const share = (duration * completionPercent) / 100;
  if (counted >= Math.max(share - GRACE_SECONDS, share / 2)) {
    complete(enrolment, attempt, new Date(now).toISOString());
  }
}

// A completed attempt answers what it holds; only the latest launch of a video can add to it.
function heldBack(
  found: MockEnrolment,
  attempt: MockAttempt,
  body: ProgressReportBody,
): Answer | null {
  if (attempt.completedAt !== null) {
    return ok(shown(attempt));
  }
  if (body.launchId !== attempt.launchId) {
    return SUPERSEDED;
  }
  if (found.course.content?.kind !== 'video') {
    return CONFLICT;
  }
  // A player that still shows a file the attempt no longer plays: the attempt stays as it is.
  return isOfFile(attempt, body) ? null : ok(shown(attempt));
}

/** The video player's heartbeat. */
export function reportProgress(session: Session, attemptId: string, body: unknown): Answer {
  if (!isReport(body)) {
    return NOT_VALID;
  }
  if (session.failReports > 0) {
    session.failReports -= 1;
    return BROKEN;
  }
  const found = byAttempt(session, attemptId);
  const refused = courseRefusal(found);
  if (refused || !found?.attempt) {
    return refused ?? NOT_FOUND;
  }
  const held = heldBack(found, found.attempt, body);
  if (held) {
    return held;
  }
  credit(found, found.attempt, body);
  if (session.loseAnswers > 0) {
    session.loseAnswers -= 1;
    return BROKEN;
  }
  return ok(shown(found.attempt));
}

/** "I have finished this", for a course whose rule is the learner's confirmation. */
export function confirmCompletion(session: Session, attemptId: string): Answer {
  const found = byAttempt(session, attemptId);
  const refused = courseRefusal(found);
  if (refused || !found?.attempt) {
    return refused ?? NOT_FOUND;
  }
  const { content } = found.course;
  if (found.attempt.completedAt !== null) {
    return ok(shown(found.attempt));
  }
  if (completionOf(content)?.rule !== 'on_confirm') {
    return CONFLICT;
  }
  const now = new Date().toISOString();
  found.attempt.lastActivityAt = now;
  complete(found, found.attempt, now);
  return ok(shown(found.attempt));
}

/** A new address for the uploaded video of the player with the latest launch. */
export function renewPlayback(session: Session, attemptId: string, body: unknown): Answer {
  const found = byAttempt(session, attemptId);
  const refused = courseRefusal(found);
  if (refused || !found?.attempt) {
    return refused ?? NOT_FOUND;
  }
  const { content } = found.course;
  if (content?.kind !== 'video' || content.file === null) {
    return CONFLICT;
  }
  const { launchId } = (body ?? {}) as { launchId?: unknown };
  return launchId === found.attempt.launchId ? ok(playbackOf(session, found)) : SUPERSEDED;
}
