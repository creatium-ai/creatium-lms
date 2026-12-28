import type { PageDoc } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { factRows } from '../facts';

const page: PageDoc = { type: 'doc', content: [] };

describe('what a change is about', () => {
  it('is said once for each thing, in one order, with an old and a new side', () => {
    const before = { objectives: ['Find the exit'], title: 'Fire safety' };
    const after = { objectives: [], title: 'Fire drill' };
    expect(factRows({ before, after })).toEqual([
      {
        fact: 'title',
        label: 'Title',
        before: { kind: 'text', text: 'Fire safety' },
        after: { kind: 'text', text: 'Fire drill' },
      },
      {
        fact: 'objectives',
        label: 'What people can do after it',
        before: { kind: 'list', lines: ['Find the exit'] },
        after: null,
      },
    ]);
  });

  it.each([null, ''])('has nothing on a side that is %j', (description) => {
    const [row] = factRows({ before: { description }, after: { description: 'What to do' } });
    expect(row).toMatchObject({ before: null, after: { text: 'What to do' } });
  });

  it('keeps a page as a page, and says a place in words', () => {
    const rows = factRows({ before: null, after: { page, position: 2 } });
    expect(rows.map(({ fact, after }) => [fact, after])).toEqual([
      ['position', { kind: 'text', text: '2' }],
      ['page', { kind: 'page', doc: page }],
    ]);
  });
});
