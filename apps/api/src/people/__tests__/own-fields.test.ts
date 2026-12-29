import { describe, expect, it } from 'vitest';
import { OWN_VALUE_PROBLEMS } from '@open-lms/contracts';
import { type Refusal } from '@open-lms/db';
import { refuseOwnFields } from '../own-fields.js';

const REASONS: [Refusal, string][] = [
  ['own_value_taken', OWN_VALUE_PROBLEMS.taken],
  ['own_choice_gone', OWN_VALUE_PROBLEMS.choiceGone],
];

describe('a value that only the database refused, as two were saved at one moment', () => {
  it.each(REASONS)('%s is told without a place', (refused, path) => {
    expect(() => refuseOwnFields({ ok: false, refused, ownFields: [] }, {})).toThrow(
      expect.objectContaining({
        code: 'conflict',
        details: [{ path, message: expect.any(String) }],
      }),
    );
  });
});
