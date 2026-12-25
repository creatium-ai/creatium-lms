import { describe, expect, it } from 'vitest';
import { AUDIT_LIMITS } from '../../audit.js';
import {
  CourseLearnersQuery,
  LEARNERS_FILE_ROWS,
  LearnersFileQuery,
  scorePercent,
} from '../attempt.js';

describe('which learners of a course are asked for', () => {
  it.each([CourseLearnersQuery, LearnersFileQuery])('is everyone unless it says so', (Query) => {
    expect(Query.parse({}).status).toBe('all');
    expect(Query.parse({ status: 'late' }).status).toBe('late');
    expect(Query.safeParse({ status: 'overdue' }).success).toBe(false);
  });

  it('has pages in the list, and none in the file', () => {
    expect(CourseLearnersQuery.parse({ cursor: 'x' })).toMatchObject({ cursor: 'x', limit: 25 });
    expect(LearnersFileQuery.safeParse({ limit: '5' }).success).toBe(false);
    expect(LEARNERS_FILE_ROWS).toBe(AUDIT_LIMITS.exportRows);
  });
});

it.each([
  [0.29, 29],
  [0.999, 99],
  [1, 100],
  [-0.1, -10],
  [1.5, 150],
])('says a share of %d as %d percent', (share, percent) => {
  expect(scorePercent(share)).toBe(percent);
});
