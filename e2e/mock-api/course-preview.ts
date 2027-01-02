// A course as its learners see it, for whoever may change it: the real API's outline and what one
// lesson opens. Nothing is kept here either. Its lessons open what the mock itself serves.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  shownModules,
  type Course,
  type CourseContent,
  type CourseItem,
  type CourseModule,
  type CourseModules,
  type ItemLaunchResponse,
  type MyItem,
  type MyOutline,
} from '@open-lms/contracts';
import { courseNow } from './admin-courses.ts';
import { readModules } from './admin-modules.ts';
import { failure, type Answer } from './answers.ts';
import { completionOf, REPORT_EVERY_SECONDS } from './learning.ts';
import { previewAddress } from './package-content.ts';
import { permissionsNow, personaFailure, send, whoCalls } from './people.ts';
import { MOCK_API_PORT } from './personas.ts';

const PATH = /^\/courses\/([\w-]+)\/preview\/(?:outline|items\/([\w-]+)\/open)$/;
const MOCK = `http://localhost:${MOCK_API_PORT}`;

/** A hidden lesson, or one in a hidden module, does not exist here. */
const lessonsOf = ({ modules }: CourseModules): CourseItem[] =>
  shownModules(modules).flatMap(({ items }) => items);

const HOUR_MS = 60 * 60 * 1000;

/** The later of the dates of a lesson and its module, for who starts now. Null when it has come. */
function opensAtOf(item: CourseItem, module: CourseModule): string | null {
  const now = Date.now();
  const times = [item.opens, module.opens].flatMap((opens) => {
    if (opens && 'at' in opens) {
      return [Date.parse(opens.at)];
    }
    return opens && 'afterDays' in opens ? [now + opens.afterDays * 24 * HOUR_MS] : [];
  });
  const latest = Math.max(...times, now);
  return latest > now ? new Date(latest).toISOString() : null;
}

/** Nobody has begun here. The page works out which ones wait when they open in order. */
function toItem(item: CourseItem, module: CourseModule): MyItem {
  const opensAt = opensAtOf(item, module);
  const { id, title, description, content } = item;
  const completion = completionOf(content);
  if (completion === null) {
    throw new Error('a lesson always holds something');
  }
  return {
    id,
    title,
    description,
    optional: item.optional,
    textAbove: item.textAbove,
    kind: content.kind,
    durationSeconds: content.kind === 'video' ? content.durationSeconds : null,
    linkHost: content.kind === 'link' ? new URL(content.url).hostname : null,
    completion,
    ...(content.kind === 'video' && {
      video: { uploaded: content.file !== null, resumeAtSeconds: 0 },
    }),
    ...(opensAt && { opensAt }),
    state: 'not_started',
    attempt: null,
  };
}

function outlineOf(course: Course, held: CourseModules): MyOutline {
  const lessons = lessonsOf(held);
  return {
    courseId: course.id,
    title: course.title,
    objectives: course.objectives,
    coverPhoto: course.coverPhoto,
    coverVersion: course.coverVersion,
    state: 'not_started',
    completedAt: null,
    dueAt: null,
    available: true,
    itemCounts: { total: lessons.filter((lesson) => !lesson.optional).length, completed: 0 },
    attempt: null,
    ...(course.inOrder && { inOrder: true }),
    outlineLayout: course.outlineLayout,
    modules: shownModules(held.modules).map((module) => ({
      id: module.id,
      title: module.title,
      textBelow: module.textBelow,
      items: module.items.map((item) => toItem(item, module)),
    })),
  };
}

const PREVIEW_MS = 2 * HOUR_MS;

/** The package of a lesson, as a launch says where it plays. */
function packageOf({ title, content }: CourseItem): Pick<ItemLaunchResponse, 'scorm' | 'cmi5'> {
  const expiresAt = new Date(Date.now() + PREVIEW_MS).toISOString();
  const playerUrl = () => previewAddress(title, 'scorm');
  const launchUrl = () =>
    `${previewAddress(title, 'cmi5')}?endpoint=${encodeURIComponent(`${MOCK}/xapi/`)}`;
  return {
    scorm:
      content.kind === 'scorm'
        ? { scormVersion: '1.2', playerUrl: playerUrl(), mayRecord: false, expiresAt }
        : null,
    cmi5:
      content.kind === 'cmi5'
        ? { launchUrl: launchUrl(), launchMethod: 'AnyWindow', expiresAt }
        : null,
  };
}

/** The same lesson at an address of the mock. Null for a kind that the preview does not open. */
function served(content: CourseContent, id: string): CourseContent | null {
  if (content.kind === 'link') {
    return { ...content, url: `${MOCK}/__pages/${id}` };
  }
  if (content.kind === 'scorm' || content.kind === 'cmi5' || content.kind === 'poll') {
    return content;
  }
  return content.kind === 'video' && content.file === null
    ? { ...content, url: `${MOCK}/__media/clip.wav?seconds=${content.durationSeconds ?? 1}` }
    : null;
}

function open(course: Course, item: CourseItem): Answer {
  const { id, title, content } = item;
  const opened = served(content, id);
  if (opened === null) {
    return failure('conflict');
  }
  const now = new Date().toISOString();
  const isDone = opened.kind === 'link' && opened.completionRule === 'on_open';
  const body: ItemLaunchResponse = {
    attempt: {
      attemptId: randomUUID(),
      progress: isDone ? 1 : 0,
      timeSpentSeconds: 0,
      startedAt: now,
      lastActivityAt: now,
      completedAt: isDone ? now : null,
    },
    course: { id: course.id, title: course.title },
    item: { id, title },
    content: opened,
    resumePositionSeconds: 0,
    reportEverySeconds: REPORT_EVERY_SECONDS,
    launchId: randomUUID(),
    playback: null,
    ...(content.kind === 'poll' && { poll: { optionIds: [], results: null } }),
    ...packageOf(item),
  };
  return { status: 200, body };
}

function answer(req: IncomingMessage, url: URL): Answer {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return personaFailure(caller);
  }
  if (!permissionsNow(caller.token).includes('courses.manage')) {
    return failure('forbidden');
  }
  const [, courseId = '', itemId] = PATH.exec(url.pathname) ?? [];
  const course = courseNow(caller.token, courseId);
  if (!course) {
    return failure('not_found');
  }
  const held = readModules(caller.token, course, false);
  if (itemId === undefined) {
    return { status: 200, body: outlineOf(course, held) };
  }
  const item = lessonsOf(held).find(({ id }) => id === itemId);
  return item ? open(course, item) : failure('not_found');
}

export const isCoursePreviewPath = (pathname: string): boolean => PATH.test(pathname);

export function answerCoursePreview(req: IncomingMessage, res: ServerResponse, url: URL): void {
  send(res, answer(req, url));
}
