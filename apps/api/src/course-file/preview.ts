import { type CheckedCourseFile, type CourseKind, type LessonOpening } from '@open-lms/contracts';
import { type CheckedFile } from './check-file.js';
import { type ContentInFile, isTool, type ItemContentInFile, toolsIn } from './format.js';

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
const setOn = ({ hidden, opens }: { hidden?: boolean; opens?: LessonOpening }) => ({
  ...(hidden && { hidden: true }),
  ...(opens && { opens }),
});

const fileCountOf = (content: ItemContentInFile) =>
  content.kind === 'file' && content.more && { fileCount: content.more.length + 1 };

/** The course as an import would make it, without the lessons that it leaves out. */
export function previewOf({ course, tools }: CheckedFile): CheckedCourseFile {
  const comesAlong = (content: ContentInFile | ItemContentInFile) =>
    !isTool(content) || (content.choice !== undefined && tools?.has(content.choice) === true);
  const { title, content, modules } = course;
  return {
    title,
    kind: content && comesAlong(content) ? kindOf(content) : null,
    modules:
      modules?.map((module) => ({
        title: module.title,
        ...setOn(module),
        ...(module.textBelow && { textBelow: module.textBelow }),
        lessons: module.lessons
          .filter((lesson) => comesAlong(lesson.content))
          .map((lesson) => ({
            title: lesson.title,
            kind: kindOf(lesson.content),
            ...fileCountOf(lesson.content),
            ...(lesson.optional && { optional: true }),
            ...setOn(lesson),
            ...(lesson.textAbove && { textAbove: lesson.textAbove }),
          })),
      })) ?? null,
    toolsLeftOut: toolsIn(course, tools),
  };
}
