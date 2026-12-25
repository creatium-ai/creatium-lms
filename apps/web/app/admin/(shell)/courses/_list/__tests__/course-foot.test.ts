// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { CourseCard, LearnerCounts } from '../../_course/model';
import { courseFoot } from '../course-foot';

const COURSE: CourseCard = {
  id: 'a',
  title: 'Price talk',
  kind: null,
  modules: 3,
  state: 'published',
  changed: '2026-11-01T20:00:00.000Z',
  thumbnailUrl: null,
  coverPhoto: null,
  coverVersion: null,
};
const plain = (text: string | null) => text?.replaceAll('\u00a0', ' ') ?? null;
const foot = (counts?: LearnerCounts, change: Partial<CourseCard> = {}) => {
  const { facts, done, isDraft } = courseFoot({ ...COURSE, ...change }, counts);
  return [plain(facts), plain(done), isDraft];
};

describe('the foot of a course card', () => {
  it.each([
    [412, 264, '3 modules · 412 learners', '64% done'],
    [1204, 1204, '3 modules · 1,204 learners', '100% done'],
    // Neither all nor nobody, so neither 100% nor 0%.
    [300, 299, '3 modules · 300 learners', '99% done'],
    [300, 1, '3 modules · 300 learners', '1% done'],
    [1, 0, '3 modules · 1 learner', '0% done'],
  ])('for %i learners of whom %i are done', (learners, completed, facts, done) => {
    expect(foot({ learners, completed })).toEqual([facts, done, false]);
  });

  it('says when nobody learns it yet, and no share of nobody', () => {
    expect(foot({ learners: 0, completed: 0 })).toEqual([
      '3 modules · No learners yet',
      null,
      false,
    ]);
  });

  it('says what the course is while the numbers are not known', () => {
    expect(foot()).toEqual(['3 modules', null, false]);
  });

  it('marks a draft, whatever is still missing from it', () => {
    expect(foot(undefined, { state: 'ready' })).toEqual(['3 modules', null, true]);
    expect(foot(undefined, { state: 'no_content', modules: undefined })).toEqual([
      'No content yet',
      null,
      true,
    ]);
    expect(foot({ learners: 0, completed: 0 }, { state: 'needs_length' })).toEqual([
      '3 modules',
      null,
      true,
    ]);
  });

  it('says who does not see a draft, in place of what it is', () => {
    expect(foot({ learners: 3, completed: 1 }, { state: 'ready' })).toEqual([
      'Not visible to 2 of 3 learners',
      null,
      true,
    ]);
  });

  it('leaves the type out for someone who is not told it', () => {
    expect(foot({ learners: 2, completed: 1 }, { changed: null })).toEqual([
      '2 learners',
      '50% done',
      false,
    ]);
    expect(foot(undefined, { changed: null })).toEqual(['', null, false]);
  });
});
