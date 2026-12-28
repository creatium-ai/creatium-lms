import { describe, expect, it } from 'vitest';
import { detailsRevision } from '../details-revision.js';

const details = { title: 'Fire safety', description: null, objectives: ['a', 'b'], category: null };

describe('the revision of the details of a course', () => {
  it('is the same for the same details', () => {
    expect(detailsRevision({ ...details })).toBe(detailsRevision(details));
  });

  it.each([
    { title: 'Fire' },
    { description: 'What to do' },
    { description: '' },
    { objectives: ['b', 'a'] },
    { objectives: ['a,b'] },
    { category: 'Safety' },
  ])('is another one with %j', (change) => {
    expect(detailsRevision({ ...details, ...change })).not.toBe(detailsRevision(details));
  });
});
