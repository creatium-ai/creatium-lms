import { type LearnerProgress, MAX_COURSE_ITEMS, type ReportedScore } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { MAX_PART_LENGTH } from '../../lesson-pages/markdown/part.js';
import {
  courseLearnersTool,
  personProgressTool,
  progressSummaryTool,
  teamProgressTool,
} from '../progress-tools.js';

/** The longest title of a lesson. */
const TITLE = 200;
const ID = '11111111-1111-4111-8111-111111111111';
const score: ReportedScore = {
  item: { id: ID, title: 'The quiz' },
  scaled: 0.8,
  raw: 8,
  verdict: 'passed',
  final: true,
};
const learner = {
  userId: ID,
  displayName: 'Ada',
  email: null,
  attempt: null,
  byHand: true,
  scores: [score, { ...score, item: null }],
} as LearnerProgress;
const course = { id: ID, title: 'Fire safety', published: true, coverPhoto: ID };

describe('someone who never opened the course, with a lesson marked by hand', () => {
  it('has progress, and neither a start nor a visit', () => {
    const at = '2026-01-31T00:00:00.000Z';
    const figures = { progress: 0.5, timeSpentSeconds: 0 };
    const attempt = { ...figures, startedAt: at, lastActivityAt: at, unopened: true };
    const body = { items: [{ ...learner, attempt }], nextCursor: null };
    const { items } = courseLearnersTool.select?.(body) as { items: { attempt: unknown }[] };
    expect(items[0].attempt).toEqual({ ...figures, startedAt: null, lastActivityAt: null });
  });
});

describe('the scores an assistant gets', () => {
  it.each([
    ['of a course', courseLearnersTool],
    ['of a person', personProgressTool],
  ])('name the lesson they belong to, without its id (%s)', (_of, { select }) => {
    const body = { items: [{ ...learner, course }], nextCursor: null };
    const { items } = select?.(body) as { items: { scores: unknown }[] };
    const { item: _item, ...said } = score;
    expect(items[0].scores).toEqual([
      { ...said, lesson: 'The quiz' },
      { ...said, lesson: null },
    ]);
  });
});

const SCORED = [
  ['list_course_learners', courseLearnersTool],
  ['get_person_progress', personProgressTool],
] as const;

describe.each(SCORED)('an answer of %s', (_name, { description, select }) => {
  const manyScores = (lessons: number, title: string) =>
    Array.from({ length: lessons }, () => ({ ...score, item: { id: ID, title } }));
  const page = (rows: number, scores: ReportedScore[], nextCursor = 'next') => {
    const items = Array.from({ length: rows }, () => ({ ...learner, course, scores }));
    return select?.({ items, nextCursor }) as {
      items: { scores?: unknown[] }[];
      nextCursor: string;
      leftOut?: string;
    };
  };
  const QUIZ = 'What to do when somebody raises the price';

  it('leaves the scores out, and says so, where they make it too long', () => {
    const answer = page(100, manyScores(40, QUIZ));
    expect(JSON.stringify(answer).length).toBeLessThanOrEqual(MAX_PART_LENGTH);
    expect(answer.leftOut).toMatch(/^The scores: .* the same cursor and limit \d+/);
    expect(answer.items).toHaveLength(100);
    expect(answer.items.filter((item) => 'scores' in item)).toEqual([]);
    expect(answer.nextCursor).toBe('next');
    expect(description).toContain('leftOut');
  });

  it.each([
    ['100', 100, 40],
    ['10', 10, 120],
    ['5', 5, 200],
    ['2', 2, 500],
  ])(
    'names a limit that has them all, and not far too small a one, when asked with %s',
    (_asked, rows, lessons) => {
      const scores = manyScores(lessons, QUIZ);
      const limit = Number(/limit (\d+)/.exec(page(rows, scores).leftOut ?? '')?.[1]);
      expect(limit).toBeLessThan(rows);
      const answer = page(limit, scores);
      expect(answer).not.toHaveProperty('leftOut');
      expect(answer.items.map((item) => item.scores?.length)).toEqual(Array(limit).fill(lessons));
      // One row may go to the room that is kept for a longer cursor.
      expect(page(limit + 2, scores)).toHaveProperty('leftOut');
    },
  );

  it('counts with the longest cursor a shorter page can end with', () => {
    const scores = manyScores(40, QUIZ);
    const limit = Number(/limit (\d+)/.exec(page(100, scores).leftOut ?? '')?.[1]);
    expect(page(limit, scores, 'x'.repeat(4000))).not.toHaveProperty('leftOut');
  });

  it('says limit 1 when the first fits alone, but not with the longest cursor', () => {
    const fits = (lessons: number) => !('leftOut' in (page(1, manyScores(lessons, QUIZ)) ?? {}));
    let lessons = 1;
    while (fits(lessons + 1)) {
      lessons += 1;
    }
    const { leftOut } = page(2, manyScores(lessons, QUIZ));
    expect(leftOut).toMatch(/the same cursor and limit 1 to get them/);
    expect(leftOut).not.toContain('in the LMS');
  });

  it('says where to look, and to go on, when the scores of one are too long alone', () => {
    const { leftOut } = page(1, manyScores(1000, QUIZ));
    expect(leftOut).toMatch(/too long for an answer even alone/);
    expect(leftOut).toContain('on the course’s page in the LMS');
    expect(leftOut).toMatch(/Go on from nextCursor\.$/);
  });

  // The cursor of this page leads past all ten, so going on from it would miss nine of them.
  it('says limit 1 when the first of ten is too long alone', () => {
    const { leftOut } = page(10, manyScores(1000, QUIZ));
    expect(leftOut).toMatch(/the same cursor and limit 1 to get them/);
    expect(leftOut).not.toContain('in the LMS');
  });

  it('has room for one with as many lessons as a course can hold, and the longest titles', () => {
    const answer = page(1, manyScores(MAX_COURSE_ITEMS, 'x'.repeat(TITLE)));
    expect(answer.items[0].scores).toHaveLength(MAX_COURSE_ITEMS);
  });
});

describe('a field the page gets later', () => {
  const step = { id: ID, name: 'Sales' };
  const counts = { enrolled: 2, completed: 1 };
  const summary = {
    asOf: '2026-01-31T00:00:00.000Z',
    period: { days: 30, from: '2026-01-01T00:00:00.000Z', to: '2026-01-31T00:00:00.000Z' },
    covers: { units: 'all' },
    unit: step,
    figures: {
      ...counts,
      activeLearners: { last7Days: 1, last30Days: 2 },
      completion: { completed: 1, enrolments: 2, rate: 0.5 },
    },
    previous: counts,
    daily: [{ ...counts, to: '2026-01-31T00:00:00.000Z' }],
  };
  const team = { ...step, path: [step], enrolments: 2, completed: 1 };

  it('stays out of the summary an assistant gets', () => {
    expect(progressSummaryTool.select?.({ ...summary, later: 'x' })).toEqual(summary);
  });

  it('stays out of the teams an assistant gets', () => {
    const body = { items: [{ ...team, later: 'x' }], nextCursor: null };
    expect(teamProgressTool.select?.(body)).toEqual({ items: [team], nextCursor: null });
  });
});
