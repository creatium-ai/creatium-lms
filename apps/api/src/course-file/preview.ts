import { type CheckedCourseFile, type CourseKind } from '@open-lms/contracts';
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
        ...(module.hidden && { hidden: true }),
        ...(module.opens && { opens: module.opens }),
        lessons: module.lessons
          .filter((lesson) => comesAlong(lesson.content))
          .map((lesson) => ({
            title: lesson.title,
            kind: kindOf(lesson.content),
            ...(lesson.optional && { optional: true }),
            ...(lesson.hidden && { hidden: true }),
            ...(lesson.opens && { opens: lesson.opens }),
          })),
      })) ?? null,
    toolsLeftOut: toolsIn(course, tools),
  };
}
