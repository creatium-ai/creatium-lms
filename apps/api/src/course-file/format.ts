import {
  Category,
  ContentUrl,
  CoverPhoto,
  CreateCourseBody,
  Description,
  ItemDescription,
  MAX_COURSE_ITEMS,
  MAX_COURSE_MODULES,
  MAX_MODULE_ITEMS,
  NewTitle,
  OutlineLayout,
  OutlineText,
} from '@open-lms/contracts';
import { z } from 'zod';
import { CourseContent, isTool, ItemContent, PictureFile } from './contents.js';
import type { ContentInFile, ItemContentInFile, Tool } from './contents.js';
import { canOpen, OpeningInFile } from './opening.js';
import { FORMAT, NEWEST_VERSION } from './version.js';

export {
  isTool,
  PictureFile,
  type ComingAlong,
  type ContentInFile,
  type ItemContentInFile,
  type NamedFile,
} from './contents.js';

/**
 * What `course.json` in the file of a course says. The other files have numbers for names, and it
 * names them: nothing in it is an id of ours, and nothing says who made or learned the course.
 */

export const COURSE_JSON = 'course.json';

const Lesson = z.strictObject({
  optional: z.boolean().optional(),
  hidden: z.boolean().optional(),
  opens: OpeningInFile.optional(),
  title: NewTitle,
  description: ItemDescription,
  textAbove: OutlineText.unwrap().optional(),
  content: ItemContent,
});
const Module = z.strictObject({
  title: NewTitle,
  hidden: z.boolean().optional(),
  opens: OpeningInFile.optional(),
  textBelow: OutlineText.unwrap().optional(),
  lessons: z.array(Lesson).max(MAX_MODULE_ITEMS),
});
const Modules = z
  .array(Module)
  .max(MAX_COURSE_MODULES)
  .refine(
    (all) => all.reduce((sum, { lessons }) => sum + lessons.length, 0) <= MAX_COURSE_ITEMS,
    `A course holds at most ${MAX_COURSE_ITEMS} lessons`,
  )
  .refine(canOpen, 'A lesson or a module waits for itself, or for one that is not there');

/** At most one picture: a photo that comes with the LMS, an address, or a file. */
const Cover = z.union([
  z.strictObject({ photo: CoverPhoto }),
  z.strictObject({ address: ContentUrl }),
  z.strictObject({ picture: PictureFile }),
]);

export const CourseFile = z
  .strictObject({
    format: z.literal(FORMAT),
    version: z.int().min(1).max(NEWEST_VERSION),
    title: NewTitle,
    description: Description,
    objectives: CreateCourseBody.shape.objectives.unwrap(),
    category: Category.nullable(),
    /** Whether its lessons open one after another. */
    inOrder: z.boolean(),
    /** How learners see its modules and lessons. Left out: a list of modules. */
    outlineLayout: OutlineLayout.optional(),
    cover: Cover.nullable(),
    /** What a course without modules opens. */
    content: CourseContent.nullable(),
    /** Null for a course without modules. */
    modules: Modules.nullable(),
  })
  .refine(({ content, modules }) => content === null || modules === null, {
    path: ['content'],
    message: 'A course has modules, or content of its own',
  });
export type CourseFile = z.infer<typeof CourseFile>;

/** Whether it says it is a course file, of whichever version. */
export const Header = z.looseObject({ format: z.literal(FORMAT), version: z.int().min(1) });

interface Named {
  title: string;
  content: ContentInFile | ItemContentInFile;
}

/** Everything a course file says a lesson is. A course without modules is one itself. */
export function lessonsOf({ title, content, modules }: CourseFile): Named[] {
  if (modules) {
    return modules.flatMap(({ lessons }) => lessons);
  }
  return content ? [{ title, content }] : [];
}

/** What opened an outside tool, by the names an author knows it by. */
export function toolsIn(
  { title, content, modules }: CourseFile,
  restored?: ReadonlyMap<string, unknown>,
) {
  const omitted = (tool: Tool) => !tool.choice || !restored?.has(tool.choice);
  if (content && isTool(content) && omitted(content)) {
    return [{ module: null, title }];
  }
  return (modules ?? []).flatMap((module) =>
    module.lessons
      .filter((lesson) => isTool(lesson.content) && omitted(lesson.content))
      .map((lesson) => ({ module: module.title, title: lesson.title })),
  );
}
