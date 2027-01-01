import { describe, expect, it } from 'vitest';
import { AllLearnersFileQuery } from '../../analytics.js';
import { AUDIT_LIMITS } from '../../audit.js';
import { LEARNERS_FILE_ROWS } from '../attempt.js';
import { CourseLearnersQuery, LearnersFileQuery } from '../course-learners-query.js';
import { scorePercent } from '../reported-score.js';

describe('which learners of a course are asked for', () => {
  it.each([CourseLearnersQuery, LearnersFileQuery, AllLearnersFileQuery])(
    'is everyone unless it says so',
    (Query) => {
      expect(Query.parse({}).status).toBe('all');
      expect(Query.parse({ status: 'late' }).status).toBe('late');
      expect(Query.parse({ status: 'not_started' }).status).toBe('not_started');
      expect(Query.safeParse({ status: 'overdue' }).success).toBe(false);
    },
  );

  it('has pages in the list, and none in the file', () => {
    expect(CourseLearnersQuery.parse({ cursor: 'x' })).toMatchObject({ cursor: 'x', limit: 25 });
    expect(LearnersFileQuery.safeParse({ limit: '5' }).success).toBe(false);
    expect(LEARNERS_FILE_ROWS).toBe(AUDIT_LIMITS.exportRows);
  });

  it('keeps the requested order for one course and leaves the default file alone', () => {
    const fields = 'lastActivityAt,name,timeSpentSeconds,status';
    expect(LearnersFileQuery.parse({ fields }).fields).toEqual(fields.split(','));
    expect(LearnersFileQuery.parse({})).toEqual({ status: 'all' });
    expect(AllLearnersFileQuery.safeParse({ fields }).success).toBe(false);
  });

  it.for(['', 'name,', 'name,name', 'userId', 'name,unknown', ['name', 'score']])(
    'rejects invalid CSV columns %j',
    (fields) => {
      expect(LearnersFileQuery.safeParse({ fields }).success).toBe(false);
    },
  );

  it('can be of one team in the file with every course, and of no other thing', () => {
    const unit = '11111111-1111-4111-8111-111111111111';
    expect(AllLearnersFileQuery.parse({ unit, status: 'late' })).toEqual({ unit, status: 'late' });
    expect(AllLearnersFileQuery.safeParse({ unit: 'Sales' }).success).toBe(false);
    expect(AllLearnersFileQuery.safeParse({ limit: '5' }).success).toBe(false);
    expect(LearnersFileQuery.safeParse({ unit }).success).toBe(false);
  });

  describe.each([CourseLearnersQuery, LearnersFileQuery])('in one course', (Query) => {
    const unitId = '11111111-1111-4111-8111-111111111111';
    const groupId = '22222222-2222-4222-8222-222222222222';

    it('can be of one team, or of one group', () => {
      expect(Query.parse({ unitId, status: 'late' })).toMatchObject({ unitId, status: 'late' });
      expect(Query.parse({ groupId })).toMatchObject({ groupId, status: 'all' });
      expect(Query.safeParse({ unitId: 'Sales' }).success).toBe(false);
      expect(Query.safeParse({ groupId: 'March class' }).success).toBe(false);
    });

    it('is never of both, and says so', () => {
      const { error } = Query.safeParse({ unitId, groupId });
      expect(error?.issues).toMatchObject([
        { path: ['groupId'], message: 'Choose a team or a group, not both' },
      ]);
    });
  });

  it('is of no group in the file with every course', () => {
    const groupId = '22222222-2222-4222-8222-222222222222';
    expect(AllLearnersFileQuery.safeParse({ groupId }).success).toBe(false);
    expect(AllLearnersFileQuery.safeParse({ unitId: groupId }).success).toBe(false);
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
