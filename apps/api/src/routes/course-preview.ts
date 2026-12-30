import { randomUUID } from 'node:crypto';
import {
  type Cmi5Launch,
  type CourseContent,
  type CourseKind,
  CourseParams,
  ItemLaunchResponse,
  ItemPage,
  ItemParams,
  MyOutline,
  PageDoc,
  type ScormLaunch,
} from '@open-lms/contracts';
import {
  findPage,
  type PreviewItem,
  previewItem,
  type PreviewOutline,
  previewOutline,
  type PreviewVideo,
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
import { previewPlayback } from './course-preview-video.js';
import { noSuchCourse, toContent } from './course-shapes.js';
import { REFUSED } from './learning-refusals.js';

const ACCESS = 'courses.manage';
const PATH = '/courses/:courseId/preview';

/**
 * Whether a lesson of this kind opens in the preview. A coach, a roleplay and an outside tool never
 * do: they keep records of their own, which nobody here could take back.
 */
const OPENS: Record<CourseKind, boolean> = {
  link: true,
  page: true,
  video: true,
  scorm: true,
  cmi5: true,
  lti: false,
  coach: false,
  roleplay: false,
  // The address of a file is its learner's own, and asks for an enrolment.
  file: false,
};

/** What a lesson has besides its address. */
interface Within {
  page?: PageDoc;
  video?: PreviewVideo;
  scorm?: ScormLaunch;
  cmi5?: Cmi5Launch;
}

/** Never half of a lesson: it comes with its words, its file or its package, or else an address. */
function opensWhole(content: CourseContent, { page, video, scorm, cmi5 }: Within): boolean {
  if (!OPENS[content.kind]) {
    return false;
  }
  const isPlayed = [page, video, scorm, cmi5].some((held) => held !== undefined);
  return isPlayed || ('url' in content && content.url !== null);
}

type Found = Extract<PreviewItem, { status: 'found' }>;

const notOpened = () => new ApiError('conflict', 'The preview does not open this lesson');
const noSuchItem = REFUSED.item_not_found;

const toOutline = ({ course, modules }: PreviewOutline): MyOutline => ({
  courseId: course.id,
  title: course.title,
  objectives: course.objectives,
  coverPhoto: course.coverPhoto,
  coverVersion: course.coverVersion,
  state: 'not_started',
  completedAt: null,
  dueAt: null,
  available: true,
  itemCounts: { total: modules.flatMap(({ items }) => items).length, completed: 0 },
  attempt: null,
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

function toOpened({ course, item }: Found, within: Within): ItemLaunchResponse {
  const { page, video, scorm = null, cmi5 = null } = within;
  const opened = item ?? course;
  // Before its content is read: a file has none without its row, and is no missing lesson for that.
  if (opened.kind !== null && !OPENS[opened.kind]) {
    throw notOpened();
  }
  const content = toContent({ ...course, ...item }, video?.file);
  if (content === null) {
    throw noSuchItem();
  }
  if (!opensWhole(content, within)) {
    throw notOpened();
  }
  return {
    attempt: begun(opened.completionRule === 'on_open'),
    course: { id: course.id, title: course.title },
    item: { id: opened.id, title: opened.title },
    content,
    resumePositionSeconds: 0,
    reportEverySeconds: REPORT_EVERY_SECONDS,
    launchId: randomUUID(),
    ...(page && { page }),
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
