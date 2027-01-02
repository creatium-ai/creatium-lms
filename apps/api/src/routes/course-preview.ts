import { randomUUID } from 'node:crypto';
import {
  CourseParams,
  ItemLaunchResponse,
  ItemPage,
  ItemParams,
  MyOutline,
  PageDoc,
} from '@open-lms/contracts';
import {
  findPage,
  previewItem,
  type PreviewOutline,
  previewOutline,
  previewVideo,
  type ReadOnly,
  REPORT_EVERY_SECONDS,
  type Transaction,
  type VideoToPreview,
} from '@open-lms/db';
import { openCmi5Preview } from '../cmi5/preview/open.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { type ScormContent } from '../scorm/launch.js';
import { openScormPreview } from '../scorm/preview/open.js';
import { contentOf, type Found, type Within } from './course-preview-content.js';
import { previewPlayback } from './course-preview-video.js';
import { noSuchCourse } from './course-shapes.js';
import { REFUSED } from './learning-refusals.js';

const ACCESS = 'courses.manage';
const PATH = '/courses/:courseId/preview';

const noSuchItem = REFUSED.item_not_found;

const toOutline = ({ course, inOrder, modules }: PreviewOutline): MyOutline => ({
  courseId: course.id,
  title: course.title,
  objectives: course.objectives,
  coverPhoto: course.coverPhoto,
  coverVersion: course.coverVersion,
  state: 'not_started',
  completedAt: null,
  dueAt: null,
  available: true,
  itemCounts: {
    total: modules.flatMap(({ items }) => items).filter((item) => !item.optional).length,
    completed: 0,
  },
  attempt: null,
  ...(inOrder && { inOrder }),
  outlineLayout: course.outlineLayout,
  modules: modules.map((module) => ({
    ...module,
    items: module.items.map((item) => ({ ...item, attempt: null })),
  })),
});

/** How a first launch leaves a learner. No attempt has this id: it is made up for the answer. */
function begun(isDone: boolean): ItemLaunchResponse['attempt'] {
  const now = new Date().toISOString();
  return {
    attemptId: randomUUID(),
    progress: isDone ? 1 : 0,
    timeSpentSeconds: 0,
    startedAt: now,
    lastActivityAt: now,
    completedAt: isDone ? now : null,
  };
}

function toOpened(found: Found, within: Within): ItemLaunchResponse {
  const { course, item } = found;
  const { page, video, scorm = null, cmi5 = null } = within;
  const opened = item ?? course;
  const content = contentOf(found, within);
  return {
    attempt: begun(opened.completionRule === 'on_open'),
    course: { id: course.id, title: course.title },
    item: { id: opened.id, title: opened.title },
    content,
    resumePositionSeconds: 0,
    reportEverySeconds: REPORT_EVERY_SECONDS,
    launchId: randomUUID(),
    ...(page && { page }),
    // Nothing of what learners answered: a preview is not one of them.
    ...(content.kind === 'poll' && { poll: { optionIds: [], results: null } }),
    playback: video ? previewPlayback({ courseId: course.id, itemId: opened.id }, video) : null,
    scorm,
    cmi5,
  };
}

async function lessonAt(tx: Transaction, asked: VideoToPreview): Promise<Found> {
  const found = await previewItem(tx, asked);
  if (found.status !== 'found') {
    throw found.status === 'not_found' ? noSuchCourse() : noSuchItem();
  }
  return found;
}

/** The words of a lesson: all of a page, or those around a package. */
async function wordsOf(tx: Transaction, { course, item }: Found): Promise<PageDoc | undefined> {
  const page = item?.pageId && (await findPage(tx, course.organisationId, item.pageId));
  return page ? PageDoc.parse(page.doc) : undefined;
}

/** What a lesson plays or shows. The words around a package are asked for by themselves. */
async function withinOf(
  tx: Transaction,
  { asked, scorm }: { asked: VideoToPreview & { userId: string }; scorm?: ScormContent },
  found: Found,
): Promise<Within> {
  const { kind } = found.item ?? found.course;
  if (kind === 'scorm') {
    return { scorm: await openScormPreview(tx, scorm, asked) };
  }
  if (kind === 'cmi5') {
    return { cmi5: await openCmi5Preview(tx, scorm, asked) };
  }
  return kind === 'page'
    ? { page: await wordsOf(tx, found) }
    : { video: await previewVideo(tx, asked) };
}

function registerOutline(api: Api, read: ReadOnly): void {
  api.route({
    method: 'get',
    path: `${PATH}/outline`,
    access: ACCESS,
    params: CourseParams,
    response: MyOutline,
    errors: ['not_found'],
    handler: async ({ principal: { organisationId }, params }) => {
      const outline = await read((tx) => previewOutline(tx, { organisationId, ...params }));
      if (!outline) {
        throw noSuchCourse();
      }
      return toOutline(outline);
    },
  });
}

function registerLessons(api: Api, read: ReadOnly, scorm: ScormContent | undefined): void {
  api.route({
    method: 'post',
    path: `${PATH}/items/:itemId/open`,
    access: ACCESS,
    whileMoveFinishes: true,
    params: ItemParams,
    response: ItemLaunchResponse,
    errors: ['not_found', 'conflict', 'content_unavailable', 'launch_unavailable'],
    handler: ({ principal: { organisationId, id: userId }, params }) =>
      read(async (tx) => {
        const asked = { organisationId, userId, ...params };
        const found = await lessonAt(tx, asked);
        return toOpened(found, await withinOf(tx, { asked, scorm }, found));
      }),
  });

  api.route({
    method: 'get',
    path: `${PATH}/items/:itemId/page`,
    access: ACCESS,
    params: ItemParams,
    response: ItemPage,
    errors: ['not_found'],
    handler: ({ principal: { organisationId }, params }) =>
      read(async (tx) => {
        const page = await wordsOf(tx, await lessonAt(tx, { organisationId, ...params }));
        if (!page) {
          throw new ApiError('not_found', 'This lesson has no words');
        }
        return { page };
      }),
  });
}

/**
 * A course as its learners see it, for whoever may change it: a draft too, and without an
 * enrolment. It gets no database but `read`, so nothing here can be saved.
 */
export function registerCoursePreviewRoutes(api: Api, read: ReadOnly, scorm?: ScormContent): void {
  registerOutline(api, read);
  registerLessons(api, read, scorm);
}
