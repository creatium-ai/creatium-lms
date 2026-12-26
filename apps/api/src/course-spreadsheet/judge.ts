import {
  ContentUrl,
  fitsInCourse,
  linkedCourseFields,
  LinkedLesson,
  MAX_COURSE_ITEMS,
  MAX_COURSE_MODULES,
  MAX_MODULE_ITEMS,
  SPREADSHEET_KINDS,
  type SpreadsheetColumn,
  type SpreadsheetFault,
  type SpreadsheetKind,
  type SpreadsheetReason,
} from '@open-lms/contracts';
import { z } from 'zod';
import { type GroupedCourse, type GroupedModule } from './group.js';
import { type LessonLine } from './lines.js';

const LinkedCourse = fitsInCourse(z.strictObject(linkedCourseFields));
export type CourseValue = z.infer<typeof LinkedCourse>;

export interface JudgedCourse {
  title: string;
  modules: number;
  lessons: number;
  /** Set when the course can be made as it is. */
  value: CourseValue | undefined;
  faults: SpreadsheetFault[];
}

const isKind = (text: string): text is SpreadsheetKind =>
  (SPREADSHEET_KINDS as readonly string[]).includes(text);

/** Undefined for a kind that is not known. "Role-play" is one of the ways people write it. */
function kindOf({ cells }: LessonLine): SpreadsheetKind | undefined {
  const text = cells.kind.toLowerCase().replace(/[\s_-]+/g, '') || 'link';
  return isKind(text) ? text : undefined;
}

const lessonOf = (line: LessonLine) => ({
  // A fault of its own says when it is not known. The rest of the line is still looked at.
  type: kindOf(line) ?? 'link',
  title: line.cells.lesson,
  url: line.cells.address,
});

const asTyped = ({ title, description, category, modules }: GroupedCourse) => ({
  title: title.text,
  description: description?.text,
  category: category?.text,
  modules: modules.map((module) => ({
    title: module.title.text,
    items: module.lessons.map(lessonOf),
  })),
});

/** Where a part of the course was read from: a cell, or a list that is too long at that line. */
type Place = { line: number; column: SpreadsheetColumn } & (
  { text: string } | { reason: SpreadsheetReason }
);
type Places = [path: string, place: Place][];

function placesInModule({ title, lessons }: GroupedModule, at: number): Places {
  const path = `modules.${at}`;
  const line = lessons.at(MAX_MODULE_ITEMS)?.line ?? title.line;
  return [
    [`${path}.title`, { ...title, column: 'module' }],
    [`${path}.items`, { line, column: 'module', reason: 'too_many_in_module' }],
    ...lessons.flatMap((lesson, place): Places => [
      [
        `${path}.items.${place}.title`,
        { line: lesson.line, column: 'lesson', text: lesson.cells.lesson },
      ],
      [
        `${path}.items.${place}.url`,
        { line: lesson.line, column: 'address', text: lesson.cells.address },
      ],
    ]),
  ];
}

/** The first module, or the first lesson, that is one too many for the course. */
function tooMany({ title, modules }: GroupedCourse): Place {
  const module = modules.at(MAX_COURSE_MODULES);
  if (module) {
    return { line: module.title.line, column: 'module', reason: 'too_many_modules' };
  }
  const lines = modules.flatMap(({ lessons }) => lessons.map(({ line }) => line));
  const line = lines.sort((a, b) => a - b).at(MAX_COURSE_ITEMS) ?? title.line;
  return { line, column: 'lesson', reason: 'too_many_lessons' };
}

/** By the path at which the rule for a course names each part. */
function placesIn(course: GroupedCourse): ReadonlyMap<string, Place> {
  const { title, description, category, modules } = course;
  return new Map<string, Place>([
    ['title', { ...title, column: 'course' }],
    ...(description ? [['description', { ...description, column: 'description' }] as const] : []),
    ...(category ? [['category', { ...category, column: 'category' }] as const] : []),
    ['modules', tooMany(course)],
    ...modules.flatMap(placesInModule),
  ]);
}

function reasonOf(place: Place, tooBig: boolean): SpreadsheetReason {
  if ('reason' in place) {
    return place.reason;
  }
  if (place.text === '') {
    return 'missing';
  }
  if (tooBig) {
    return 'too_long';
  }
  if (place.column === 'address') {
    return ContentUrl.safeParse(place.text).success ? 'not_https' : 'invalid_address';
  }
  return 'bad_characters';
}

type Issue = Pick<z.core.$ZodIssue, 'path' | 'code'>;

/** The rule for a course does not look into a list that is too long, so each lesson is asked too. */
const lessonIssues = ({ modules }: GroupedCourse): Issue[] =>
  modules.flatMap(({ lessons }, at) =>
    lessons.flatMap((lesson, place) =>
      (LinkedLesson.safeParse(lessonOf(lesson)).error?.issues ?? []).map(({ path, code }) => ({
        path: ['modules', at, 'items', place, ...path],
        code,
      })),
    ),
  );

function faultsIn(course: GroupedCourse, { issues }: z.ZodError): SpreadsheetFault[] {
  const places = placesIn(course);
  const found = new Map<Place, SpreadsheetFault>();
  for (const { path, code } of [...issues, ...lessonIssues(course)]) {
    const place = places.get(path.join('.'));
    if (!place) {
      throw new Error(`the file has no place for ${path.join('.')}`);
    }
    // One cell can be named twice, and the first says enough.
    if (!found.has(place)) {
      const { line, column } = place;
      found.set(place, { line, column, reason: reasonOf(place, code === 'too_big') });
    }
  }
  return [...found.values()];
}

/** Holds a course of the file against the rule every course written in a file is held to. */
export function judgeCourse(course: GroupedCourse): JudgedCourse {
  const lessons = course.modules.flatMap((module) => module.lessons);
  const kinds = lessons
    .filter((lesson) => kindOf(lesson) === undefined)
    .map(({ line }) => ({ line, column: 'kind' as const, reason: 'unknown_kind' as const }));
  const read = LinkedCourse.safeParse(asTyped(course));
  return {
    title: course.title.text,
    modules: course.modules.length,
    lessons: lessons.length,
    value: read.success && kinds.length === 0 ? read.data : undefined,
    faults: [...kinds, ...(read.success ? [] : faultsIn(course, read.error))],
  };
}
