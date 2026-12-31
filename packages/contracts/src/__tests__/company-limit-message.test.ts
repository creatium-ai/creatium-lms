import { expect, it } from 'vitest';
import { companyLimitMessage } from '../api.js';

it.each([
  ['people', 1, undefined, 'This LMS has a limit of 1 person. Ask the person who runs this LMS.'],
  [
    'people',
    5,
    2,
    'This LMS has a limit of 5 people. 2 people did not fit. Ask the person who runs this LMS.',
  ],
  [
    'storage',
    500,
    undefined,
    'This LMS has a limit of 500 MB of storage. Deleted courses and lessons count until they are gone for good. For more space, ask the person who runs this LMS.',
  ],
  [
    'categories',
    200,
    undefined,
    'This LMS has a limit of 200 course categories. Deleted courses count until they are gone for good. Choose a category that is there.',
  ],
] as const)('says the limit of %s (%i, %s refused)', (kind, limit, refused, message) => {
  expect(companyLimitMessage(kind, limit, refused)).toBe(message);
});
