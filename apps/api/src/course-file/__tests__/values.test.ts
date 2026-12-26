import { MAX_PAGE_LENGTH, PageDocInput } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { onDisk } from '../../scorm/package/__tests__/packages.js';
import { buildZip } from '../../scorm/package/__tests__/zip-builder.js';
import { listZip } from '../../scorm/package/zip.js';
import { hasTooManyValues, MAX_JSON_VALUES } from '../../http/json-values.js';
import { readCourse } from '../check-course.js';
import { checkWritten } from '../check-written.js';
import { Files } from '../files.js';
import { HEADER } from '../format.js';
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
