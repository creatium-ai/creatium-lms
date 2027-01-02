import { type CheckedCourseFile, type CourseKind } from '@open-lms/contracts';
import { shownOpening } from '../routes/lesson-opening.js';
import { type CheckedFile } from './check-file.js';
import { type ContentInFile, isTool, type ItemContentInFile, toolsIn } from './format.js';
import { newlyNumbered, type Numbered, openingFromFile, type OpeningInFile } from './opening.js';

/** What the LMS calls it once it is in a course. */
function kindOf({ kind }: ContentInFile | ItemContentInFile): CourseKind {
  switch (kind) {
    case 'video-file':
      return 'video';
    case 'tool':
      return 'lti';
    default:
      return kind;
  }
}

/** Whether learners see it, and when they can open it. */
const setOn = (
  { hidden, opens }: { hidden?: boolean; opens?: OpeningInFile },
  numbered: Numbered,
) => ({
  ...(hidden && { hidden: true }),
  ...shownOpening(openingFromFile(opens, numbered)),
});

const fileCountOf = (content: ItemContentInFile) =>
  content.kind === 'file' && content.more && { fileCount: content.more.length + 1 };

type FileModules = NonNullable<CheckedFile['course']['modules']>;
type Comes = (content: ContentInFile | ItemContentInFile) => boolean;

/** Only what comes after something else says which by an id, so without that nothing has one. */
function modulesOf(modules: FileModules, comesAlong: Comes): CheckedCourseFile['modules'] {
  const numbered = newlyNumbered(modules);
  const isNamed = modules.some(({ opens, lessons }) =>
    [opens, ...lessons.map((lesson) => lesson.opens)].some((one) => one?.when),
  );
  const ids = numbered.lessons.values();
  return modules.map((module, at) => ({
    ...(isNamed && { id: numbered.modules[at] }),
    title: module.title,
    ...setOn(module, numbered),
    ...(module.textBelow && { textBelow: module.textBelow }),
    lessons: module.lessons
      .map((lesson) => ({ lesson, id: ids.next().value }))
      .filter(({ lesson }) => comesAlong(lesson.content))
      .map(({ lesson, id }) => ({
        ...(isNamed && { id }),
        title: lesson.title,
        kind: kindOf(lesson.content),
        ...fileCountOf(lesson.content),
        ...(lesson.optional && { optional: true }),
        ...setOn(lesson, numbered),
        ...(lesson.textAbove && { textAbove: lesson.textAbove }),
      })),
  }));
}

/** The course as an import would make it, without the lessons that it leaves out. */
export function previewOf({ course, tools }: CheckedFile): CheckedCourseFile {
  const comesAlong: Comes = (content) =>
    !isTool(content) || (content.choice !== undefined && tools?.has(content.choice) === true);
  const { title, content, modules } = course;
  return {
    title,
    kind: content && comesAlong(content) ? kindOf(content) : null,
    modules: modules && modulesOf(modules, comesAlong),
    toolsLeftOut: toolsIn(course, tools),
  };
}
