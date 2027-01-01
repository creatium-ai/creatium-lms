import { describe, expect, it } from 'vitest';
import { type ReportedScore } from '@open-lms/contracts';
import { allLearnersCsv, learnersCsv, type LearnerOfFile } from '../learners-csv.js';

const ID = '11111111-1111-4111-8111-111111111111';
const LATER = '2026-03-03T00:00:00.000Z';
const GONE = { status: 'deactivated' } as const;
const learner = (is: Partial<LearnerOfFile> = {}): LearnerOfFile => ({
  enrolmentId: ID,
  userId: ID,
  displayName: 'Ada',
  email: null,
  enrolledAt: '2026-03-01T23:59:00.000Z',
  removedAt: null,
  completedAt: null,
  dueAt: null,
  overdue: false,
  status: 'active',
  byHand: true,
  attempt: null,
  scores: [],
  teams: [],
  ...is,
});
const score = (is: Partial<ReportedScore>): ReportedScore => ({
  item: null,
  scaled: null,
  raw: null,
  verdict: null,
  final: true,
  ...is,
});
const cellsOf = (is: Partial<LearnerOfFile>): string[] =>
  learnersCsv([learner(is)])
    .trimEnd()
    .split('\r\n')[1]
    .slice(1, -1)
    .split('","');
const [NAME, TEAM, STATUS, FINISHED, SCORE, BY_HAND] = [0, 1, 2, 6, 7, 8];
const COMPLETED = { completedAt: '2026-03-02T00:00:00.000Z' };
const MARK = { byName: 'Robin', reason: 'Attended the class', day: '2026-03-01' };

describe('one learner of the file', () => {
  it.each([
    ['Not started', {}],
    ['In progress', { attempt: {} as LearnerOfFile['attempt'] }],
    ['Finished', { completedAt: '2026-03-02T00:00:00.000Z' }],
    ['Removed', { completedAt: '2026-03-02T00:00:00.000Z', removedAt: '2026-03-03T00:00:00.000Z' }],
    ['Removed', { ...GONE, removedAt: '2026-03-03T00:00:00.000Z' }],
    ['Deactivated', GONE],
    ['Deactivated', { ...GONE, attempt: {} as LearnerOfFile['attempt'] }],
  ])('is "%s"', (status, is) => {
    expect(cellsOf(is)[STATUS]).toBe(status);
  });

  it('keeps the original headers by default, even without rows', () => {
    expect(learnersCsv([])).toBe(
      '\ufeff"Name","Team","Status","Enrolled (UTC)","Due (UTC)","Late","Finished (UTC)","Score","Completed by hand"\r\n',
    );
  });

  it('keeps the course column and original fields in the all-course export', () => {
    const csv = allLearnersCsv([{ ...learner(), course: { title: 'Safety' } }]);
    expect(csv.trimEnd().split('\r\n')).toEqual([
      '\ufeff"Name","Team","Course","Status","Enrolled (UTC)","Due (UTC)","Late","Finished (UTC)","Score","Completed by hand"',
      '"Ada","","Safety","Not started","2026-03-01","","No","","","No"',
    ]);
  });

  it('has no last activity while only marks by hand say how far they are', () => {
    const at = '2026-03-02T09:10:11.000Z';
    const attempt = { lastActivityAt: at, unopened: true } as LearnerOfFile['attempt'];
    const csv = learnersCsv([learner({ attempt, completedAt: at })], ['name', 'lastActivityAt']);
    expect(csv.trimEnd().split('\r\n')[1]).toBe('"Ada",""');
  });

  it('uses the chosen order and the report fallback for older completions', () => {
    const completedAt = '2026-03-02T09:10:11.000Z';
    const csv = learnersCsv(
      [learner({ completedAt, displayName: '+Bo' })],
      ['lastActivityAt', 'name', 'timeSpentSeconds'],
    );
    expect(csv).toBe(
      `\ufeff"Last activity (UTC)","Name","Time spent (seconds)"\r\n"${completedAt}","'+Bo",""\r\n`,
    );
  });

  it('leaves last activity blank for a manual completion without an attempt', () => {
    const row = learner({ ...COMPLETED, completionMark: MARK });
    expect(learnersCsv([row], ['lastActivityAt'])).toBe('\ufeff"Last activity (UTC)"\r\n""\r\n');
  });

  it('keeps the day a deactivated person finished', () => {
    const cells = cellsOf({ ...GONE, completedAt: '2026-03-02T00:00:00.000Z' });
    expect([cells[STATUS], cells[FINISHED]]).toEqual(['Deactivated', '2026-03-02']);
  });

  it('has the day that was marked by hand, also where the time kept for it is on the day before', () => {
    const cells = cellsOf({
      completedAt: '2026-12-25T20:00:00.000Z',
      completionMark: { byName: 'Robin', reason: 'Attended the class', day: '2026-12-26' },
    });
    expect([cells[STATUS], cells[FINISHED]]).toEqual(['Finished', '2026-12-26']);
  });

  it.each([
    ['Yes', 'was marked by hand', { ...COMPLETED, completionMark: MARK }],
    ['Yes', 'was marked and is removed', { ...COMPLETED, completionMark: MARK, removedAt: LATER }],
    ['No', 'finished the course', COMPLETED],
    ['No', 'has not finished', {}],
  ])('says "%s" at the end for somebody who %s', (said, _who, is) => {
    const cells = cellsOf(is);
    expect(cells).toHaveLength(BY_HAND + 1);
    expect(cells[BY_HAND]).toBe(said);
  });

  it('keeps who marked it, and why, out of the file', () => {
    const file = learnersCsv([learner({ ...COMPLETED, completionMark: MARK })]);
    expect(file).not.toMatch(/Robin|Attended/);
  });

  it('has a name, else an email, else says that there is none', () => {
    const of = (displayName: string | null, email: string | null) =>
      cellsOf({ displayName, email })[NAME];
    expect(of('Ada', null)).toBe('Ada');
    expect(of(null, 'ada@example.test')).toBe('ada@example.test');
    expect(of(null, null)).toBe('Name not given');
  });

  it.each([
    ['85%', score({ scaled: 0.859, raw: 17 })],
    ['29%', score({ scaled: 0.29 })],
    ['17 points', score({ raw: 17 })],
    ['1 point', score({ raw: 1 })],
    ['2.33 points', score({ raw: 7 / 3 })],
    ['85%, passed', score({ scaled: 0.85, verdict: 'passed' })],
    ['failed', score({ verdict: 'failed' })],
    ['40% so far', score({ scaled: 0.4, final: false })],
    ['Fire drill: 40%', score({ scaled: 0.4, item: { id: ID, title: 'Fire drill' } })],
  ])('has the score "%s"', (said, given) => {
    expect(cellsOf({ scores: [given] })[SCORE]).toBe(said);
  });

  it('keeps what others typed from running, in the middle of a cell too', () => {
    const items = ['Quiz', '=1+1'].map((title) => score({ raw: 1, item: { id: ID, title } }));
    const cells = cellsOf({ teams: ['Leeds', '=SUM(A1)', '@x'], scores: items });
    expect(cells[TEAM]).toBe("Leeds; '=SUM(A1); '@x");
    expect(cells[SCORE]).toBe("Quiz: 1 point; '=1+1: 1 point");
  });
});
