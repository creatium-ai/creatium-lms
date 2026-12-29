import { randomUUID } from 'node:crypto';
import {
  type CourseContent,
  type CourseKind,
  CourseParams,
  ItemLaunchResponse,
  ItemParams,
  MyOutline,
  PageDoc,
} from '@open-lms/contracts';
import {
  type CourseToPreview,
  findPage,
  type PreviewItem,
  previewItem,
  type PreviewOutline,
  previewOutline,
  type PreviewVideo,
  previewVideo,
  type ReadOnly,
  REPORT_EVERY_SECONDS,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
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
  scorm: false,
  cmi5: false,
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
}

/** Never half of a lesson: a page comes with its words, and anything else with an address or file. */
function opensWhole(content: CourseContent, { page, video }: Within): boolean {
  if (!OPENS[content.kind]) {
    return false;
  }
  return content.kind === 'page'
    ? page !== undefined
    : video !== undefined || ('url' in content && content.url !== null);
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

function toOpened({ course, item }: Found, { page, video }: Within): ItemLaunchResponse {
  const opened = item ?? course;
  // Before its content is read: a file has none without its row, and is no missing lesson for that.
  if (opened.kind !== null && !OPENS[opened.kind]) {
    throw notOpened();
  }
  const content = toContent({ ...course, ...item }, video?.file);
  if (content === null) {
    throw noSuchItem();
  }
  if (!opensWhole(content, { page, video })) {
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
    scorm: null,
    cmi5: null,
  };
}

const openItem = (read: ReadOnly, asked: CourseToPreview & { itemId: string }) =>
  read(async (tx) => {
    const found = await previewItem(tx, asked);
    if (found.status !== 'found') {
      throw found.status === 'not_found' ? noSuchCourse() : noSuchItem();
    }
    const pageId = found.item?.pageId;
    const page = pageId ? await findPage(tx, asked.organisationId, pageId) : undefined;
    const video = await previewVideo(tx, asked);
    return toOpened(found, { video, ...(page && { page: PageDoc.parse(page.doc) }) });
  });

/**
 * A course as its learners see it, for whoever may change it: a draft too, and without an
 * enrolment. It gets no database but `read`, so nothing here can be saved.
 */
export function registerCoursePreviewRoutes(api: Api, read: ReadOnly): void {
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

  api.route({
    method: 'post',
    path: `${PATH}/items/:itemId/open`,
    access: ACCESS,
    whileMoveFinishes: true,
    params: ItemParams,
    response: ItemLaunchResponse,
    errors: ['not_found', 'conflict'],
    handler: ({ principal: { organisationId }, params }) =>
      openItem(read, { organisationId, ...params }),
  });
}
