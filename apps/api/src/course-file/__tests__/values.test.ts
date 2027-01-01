import {
  MAX_COURSE_ITEMS,
  MAX_MODULE_ITEMS,
  MAX_PAGE_LENGTH,
  PageDocInput,
} from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { onDisk } from '../../scorm/package/__tests__/packages.js';
import { buildZip } from '../../scorm/package/__tests__/zip-builder.js';
import { listZip } from '../../scorm/package/zip.js';
import { hasTooManyValues, MAX_JSON_VALUES } from '../../http/json-values.js';
import { readCourse } from '../check-course.js';
import { checkWritten } from '../check-written.js';
import { Files } from '../files.js';
import { HEADER } from '../version.js';
import { COURSE_FILE_LIMITS } from '../limits.js';
import { courseOf } from './one-package.js';

const filesOf = async (name: string, value: unknown) => {
  const zip = buildZip([{ name, data: JSON.stringify(value) }]);
  return new Files(await listZip(await onDisk(zip), COURSE_FILE_LIMITS));
};
/** Has nothing else wrong first: its shape is what would be checked next. */
const listOf = (count: number) => ({
  ...HEADER,
  content: Array.from({ length: count - 3 }, () => 0),
});
const refusedFor = (path: string) => ({
  code: 'package_refused',
  message: 'This file in the course file has too many values',
  details: [{ path }],
});

describe('a file with more values than any JSON text may have', () => {
  it('is refused before its shape is checked when it is the course', async () => {
    const over = await filesOf('course.json', listOf(MAX_JSON_VALUES + 1));
    await expect(readCourse(over)).rejects.toMatchObject(refusedFor('course.json'));
    const most = await filesOf('course.json', listOf(MAX_JSON_VALUES));
    await expect(readCourse(most)).rejects.toMatchObject({
      message: expect.stringContaining('is not as it should be'),
    });
  });

  it('is refused before its shape is checked when it is a page', async () => {
    const page = 'pages/1.json';
    const files = await filesOf(page, listOf(MAX_JSON_VALUES + 1));
    const course = courseOf({ kind: 'page', page });
    await expect(checkWritten(files, course)).rejects.toMatchObject(refusedFor(page));
  });
});

it('is no page that can be saved here, also not the one with the most values', () => {
  const colwidth = Array.from({ length: 12 }, () => 0);
  const cell = {
    ...{ type: 'tableCell', attrs: { colspan: 12, colwidth } },
    content: [{ type: 'paragraph' }],
  };
  const row = { type: 'tableRow', content: [cell] };
  const table = { type: 'table', content: Array.from({ length: 10 }, () => row) };
  const count = Math.floor(MAX_PAGE_LENGTH / (JSON.stringify(table).length + 1)) - 1;
  const page = { type: 'doc', content: Array.from({ length: count }, () => table) };
  expect(PageDocInput.safeParse(page).success).toBe(true);
  expect(hasTooManyValues(page)).toBe(false);
});

describe('a course file holds what the editor can', () => {
  const written = (letters: number) => ({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a'.repeat(letters) }] }],
  });
  const around = JSON.stringify(written(1)).length - 1;

  it('takes a page as long as one may be saved, and refuses a longer one', async () => {
    const page = 'pages/1.json';
    const course = courseOf({ kind: 'page', page });
    const most = await filesOf(page, written(MAX_PAGE_LENGTH - around));
    await expect(checkWritten(most, course)).resolves.toBeDefined();
    const over = await filesOf(page, written(MAX_PAGE_LENGTH - around + 1));
    await expect(checkWritten(over, course)).rejects.toThrow(/The page is too long/);
  });

  /** As many modules as it takes, none with more than a module holds. */
  const withLessons = (count: number) => {
    const { modules } = courseOf({ kind: 'page', page: 'pages/1.json' });
    const [lesson] = modules?.[0].lessons ?? [];
    const sizes = Array.from({ length: Math.ceil(count / MAX_MODULE_ITEMS) }, (_, at) =>
      Math.min(MAX_MODULE_ITEMS, count - at * MAX_MODULE_ITEMS),
    );
    const all = sizes.map((size) => ({ title: 'All', lessons: Array(size).fill(lesson) }));
    return { ...courseOf({ kind: 'page', page: 'pages/1.json' }), modules: all };
  };

  it.each(['course', 'module', 'lesson'] as const)(
    'refuses an invisible %s title when reading a course file for import',
    async (kind) => {
      const course = courseOf({ kind: 'page', page: 'pages/1.json' });
      const [module] = course.modules!;
      const [lesson] = module.lessons;
      const entry = { course, module, lesson }[kind];
      entry.title = '\u200b';
      const files = await filesOf('course.json', course);

      await expect(readCourse(files)).rejects.toMatchObject({ code: 'package_refused' });
    },
  );

  it('takes as many lessons as a course holds, and refuses one more', async () => {
    const most = await filesOf('course.json', withLessons(MAX_COURSE_ITEMS));
    await expect(readCourse(most)).resolves.toBeDefined();
    const over = await filesOf('course.json', withLessons(MAX_COURSE_ITEMS + 1));
    await expect(readCourse(over)).rejects.toThrow(/at most 200 lessons/);
  });
});
