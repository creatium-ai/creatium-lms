import {
  CourseContentForAssistant,
  type CourseItem,
  type CourseModules,
  CourseParams,
  type LessonForAssistant,
} from '@open-lms/contracts';
import {
  type Database,
  detailsRevision,
  findCourse,
  findCourseModules,
  pageRevisions,
} from '@open-lms/db';
import { type Api } from '../http/route.js';
import { MAX_PART_LENGTH } from '../lesson-pages/markdown/part.js';
import { describeCourse } from './course-answers.js';
import { toCourseModules } from './course-modules.js';
import { noSuchCourse } from './course-shapes.js';
import { courseContentTool, courseLink } from './managed-course-tools.js';

const LEFT_OUT =
  'The descriptions and addresses of the lessons, the names of their files and any package notes: this course is too long to send whole.';

const pageIdOf = ({ content }: CourseItem): string | undefined =>
  content.kind === 'page' ? content.pageId : undefined;

const fileNamesOf = ({ content }: CourseItem) =>
  content.kind === 'file' && {
    fileName: content.file.fileName,
    ...(content.more?.length && { moreFileNames: content.more.map(({ fileName }) => fileName) }),
  };

function toLesson(item: CourseItem, revisions: ReadonlyMap<string, number>): LessonForAssistant {
  const { id, title, description, started, content } = item;
  const pageId = pageIdOf(item);
  return {
    id,
    title,
    kind: content.kind,
    ...(item.optional && { optional: true }),
    ...(item.hidden && { hidden: true }),
    ...(item.opens && { opens: item.opens }),
    ...(item.package?.prerequisiteNote && { prerequisiteNote: item.package.prerequisiteNote }),
    description,
    ...('url' in content && { url: content.url }),
    ...fileNamesOf(item),
    ...(pageId && { pageId, pageRevision: revisions.get(pageId) }),
    started,
  };
}

/** The answer whole when it is short enough. Else every lesson stays, without its longer texts. */
function fitting(content: CourseContentForAssistant): CourseContentForAssistant {
  if (JSON.stringify(content).length <= MAX_PART_LENGTH) {
    return content;
  }
  const modules = content.modules.map((module) => ({
    ...module,
    lessons: module.lessons.map(
      ({
        description: _description,
        url: _url,
        fileName: _fileName,
        moreFileNames: _moreFileNames,
        prerequisiteNote: _prerequisiteNote,
        ...lesson
      }) => lesson,
    ),
  }));
  return { ...content, modules, leftOut: LEFT_OUT };
}

async function lessonsOf(db: Database, organisationId: string, { modules }: CourseModules) {
  const pageIds = modules.flatMap(({ items }) => items.flatMap((item) => pageIdOf(item) ?? []));
  const revisions = await pageRevisions(db, organisationId, pageIds);
  return modules.map(({ id, title, hidden, opens, items }) => ({
    id,
    title,
    ...(hidden && { hidden: true as const }),
    ...(opens && { opens }),
    lessons: items.map((item) => toLesson(item, revisions)),
  }));
}

async function readContent(
  db: Database,
  organisationId: string,
  courseId: string,
): Promise<Omit<CourseContentForAssistant, 'link'>> {
  const course = await findCourse(db, organisationId, courseId);
  const found = course && (await findCourseModules(db, organisationId, courseId));
  if (!found) {
    throw noSuchCourse();
  }
  const { id, title, description, objectives, category, published } = await describeCourse(
    db,
    course,
  );
  const divided = await toCourseModules(db, organisationId, found);
  const { revision, canChange } = divided;
  const modules = await lessonsOf(db, organisationId, divided);
  const details = { id, title, description, objectives, category, published };
  return {
    ...details,
    detailsRevision: detailsRevision(course),
    revision,
    canChange,
    modules,
    leftOut: null,
  };
}

/** A whole course in one answer, short enough for an assistant to take in. */
export function registerCourseForAssistants(
  api: Api,
  db: () => Database,
  webOrigin: string | undefined,
): void {
  api.route({
    method: 'get',
    path: '/courses/:courseId/content',
    access: 'courses.manage',
    params: CourseParams,
    response: CourseContentForAssistant,
    errors: ['not_found'],
    mcp: courseContentTool,
    handler: async ({ principal, params: { courseId }, log }) => {
      const content = await readContent(db(), principal.organisationId, courseId);
      const answer = fitting({ ...content, link: courseLink(webOrigin, content.id) });
      log({
        level: 'info',
        msg: 'course content read',
        courseId,
        revision: answer.revision,
        modules: answer.modules.length,
        lessons: answer.modules.reduce((count, { lessons }) => count + lessons.length, 0),
        whole: answer.leftOut === null,
      });
      return answer;
    },
  });
}
