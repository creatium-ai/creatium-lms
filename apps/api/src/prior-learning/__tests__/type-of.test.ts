import { PRIOR_LEARNING_FILE_TYPES, PRIOR_LEARNING_LIMITS } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { expect, it } from 'vitest';
import { priorFileTypeOf } from '../type-of.js';

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0];

it.each([
  ['a PDF', '%PDF-1.7\nhello\n%%EOF\n', 'application/pdf'],
  ['a PDF that is cut off', '%PDF-1.7\nhello', undefined],
  ['a page that says it is a PDF', '<script>1</script>%PDF-1.7\n%%EOF', undefined],
  ['an empty file', '', undefined],
])('tells %s by its bytes', async (_, text, type) => {
  expect(await priorFileTypeOf(Buffer.from(text))).toBe(type);
});

it('knows a picture', async () => {
  expect(await priorFileTypeOf(Buffer.from(PNG))).toBe('image/png');
  expect(await priorFileTypeOf(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
});

it('has the types and the limit of the database', () => {
  expect(schema.PRIOR_FILE_TYPES).toEqual(PRIOR_LEARNING_FILE_TYPES);
  expect(schema.PRIOR_FILE_BYTES).toBe(PRIOR_LEARNING_LIMITS.fileBytes);
});
