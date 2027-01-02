import { HAND_IN_FILE_LIMITS, HAND_IN_FILE_TYPES } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { expect, it } from 'vitest';
import {
  docm,
  docx,
  listOf,
  oldOffice,
  pdf,
  pptx,
  relationsTo,
} from '../../lesson-files/__tests__/file-bytes.js';
import { lessonFileTypeOf } from '../../lesson-files/type-of.js';
import { buildZip } from '../../scorm/package/__tests__/zip-builder.js';
import { handInFileTypeOf } from '../type-of.js';

const [PDF, WORD, SLIDES, SHEET, PNG, JPEG] = HAND_IN_FILE_TYPES;
const BOOK = 'xl/workbook.xml';
const book = (type: string) =>
  buildZip([listOf(BOOK, type), relationsTo(BOOK), { name: BOOK, data: '<workbook/>' }]);
const xlsx = book(`${SHEET}.main+xml`);
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(20)]);

it.each([
  ['a PDF', pdf(), PDF],
  ['a Word file', docx(), WORD],
  ['slides', pptx(), SLIDES],
  ['an Excel file', xlsx, SHEET],
  ['a PNG picture', png, PNG],
  ['a JPEG picture', Buffer.from('ffd8ffe000104a46', 'hex'), JPEG],
])('takes %s by its bytes', async (_what, bytes, type) => {
  expect(await handInFileTypeOf(bytes)).toBe(type);
});

it.each([
  ['a web page', Buffer.from('<!doctype html><script>alert(1)</script>')],
  ['a drawing with a script', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')],
  ['a WebP picture', Buffer.from('RIFF0000WEBPVP8 ')],
  ['a Word file with macros', docm()],
  ['an Excel file with macros', book('application/vnd.ms-excel.sheet.macroEnabled.main+xml')],
  ['an old Office file', oldOffice()],
  ['another zip', buildZip([{ name: 'a.txt', data: 'a' }])],
])('refuses %s', async (_what, bytes) => {
  expect(await handInFileTypeOf(bytes)).toBeUndefined();
});

it('does not make a lesson of an Excel file', async () => {
  const read = (offset: number, length: number) =>
    Promise.resolve(xlsx.subarray(offset, offset + length));
  expect(await lessonFileTypeOf({ size: xlsx.length, read })).toBeUndefined();
});

it('has the types and the limit of the database', () => {
  expect(schema.HAND_IN_FILE_TYPES).toEqual(HAND_IN_FILE_TYPES);
  expect(schema.HAND_IN_FILE_BYTES).toBe(HAND_IN_FILE_LIMITS.fileBytes);
});
