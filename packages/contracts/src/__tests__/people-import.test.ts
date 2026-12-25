import { describe, expect, it } from 'vitest';
import { ImportCheckResponse, ImportResponse } from '../people-import.js';

// While a new version is rolled out, the web can be newer than the API that answers it.
describe('an answer of an API that only adds people', () => {
  it('is read as a check that changes nobody', () => {
    const answer = {
      counts: { new: 1, existing: 2, refused: 0 },
      encoding: 'utf-8',
      ignoredColumns: [],
      rows: [],
      rowsLeftOut: 3,
    };
    const read = ImportCheckResponse.parse(answer);
    expect(read).toEqual({ ...answer, counts: { ...answer.counts, changed: 0 } });
  });

  it('is read as an import that changed nobody', () => {
    const answer = { added: 1, existing: 2, skipped: 0 };
    expect(ImportResponse.parse(answer)).toEqual({ ...answer, changed: 0 });
  });
});
