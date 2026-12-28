import { describe, expect, it } from 'vitest';
import { percentDone } from '../../../../_ui/percent';
import { aReportCourse, aSummary, aTeam, FIGURES } from '../../../../../../test/progress';
import { barOf, changeText, figuresOf, percentOf, teamBarOf } from '../numbers';

describe('a share in whole percent', () => {
  it.each([
    [0, 0, null],
    [0, 10, 0],
    [1, 1000, 1],
    [1, 2, 50],
    [999, 1000, 99],
    [10, 10, 100],
  ])('%i of %i is %s', (part, all, percent) => {
    expect(percentOf(part, all)).toBe(percent);
  });

  // Home and the cards of the courses say it with `percentDone`.
  it.each([
    [2, 3, 66],
    [5, 8, 62],
    [199, 200, 99],
    [1, 400, 1],
  ])(
    '%i of %i is %i percent here and on the card of the course',
    (completed, learners, percent) => {
      expect(barOf(aReportCourse({ learners, completed })).percent).toBe(percent);
      expect(percentDone(completed, learners)).toBe(percent);
    },
  );
});

describe('a count beside the period before', () => {
  it.each([
    [112, 100, 'Up 12% on the 30 days before'],
    [50, 100, 'Down 50% on the 30 days before'],
    [1001, 1000, 'About the same as the 30 days before'],
    [5, 0, 'None in the 30 days before'],
    [0, 0, 'None in the 30 days before either'],
  ])('%i after %i reads %s', (now, before, text) => {
    expect(changeText(now, before, '30')).toBe(text);
  });
});

describe('the figures', () => {
  it('are the ones the API gave, each beside the period before', () => {
    expect(figuresOf(aSummary(), '30')).toEqual([
      { label: 'Completion rate', value: '49%', note: '60 of 122 enrollments' },
      { label: 'Active learners', value: '118', note: 'In the last 30 days' },
      { label: 'Completed', value: '97', note: 'Down 3% on the 30 days before' },
      { label: 'Enrolled', value: '3,912', note: 'Up 30% on the 30 days before' },
    ]);
  });

  it.each([
    ['7', '46', 'In the last 7 days'],
    // The API counts no further back.
    ['90', '118', 'In the last 30 days'],
  ] as const)('over %s days, active learners says which days it counts', (days, value, note) => {
    expect(figuresOf(aSummary(), days)[1]).toEqual({ label: 'Active learners', value, note });
  });

  it('show no rate when there is nothing to complete', () => {
    const completion = { completed: 0, enrolments: 0, rate: null };
    const figures = { ...FIGURES, completion };
    expect(figuresOf(aSummary({ figures }), '30')[0]).toMatchObject({
      value: '\u2014',
      note: 'No one is enrolled in a published course',
    });
  });
});

describe('the bar of a team', () => {
  it('says how many enrolments are finished, or that no one is enrolled', () => {
    expect(teamBarOf(aTeam())).toMatchObject({
      title: 'Sales',
      percent: 75,
      low: false,
      caption: '30 of 40 enrollments finished',
    });
    expect(teamBarOf(aTeam({ enrolments: 0, completed: 0 }))).toMatchObject({
      percent: null,
      caption: 'No one enrolled',
    });
  });
});

describe('the bar of a course', () => {
  it('is gold only under 60%', () => {
    expect(barOf(aReportCourse({ learners: 100, completed: 60 })).low).toBe(false);
    expect(barOf(aReportCourse({ learners: 100, completed: 59 })).low).toBe(true);
  });

  it('says when no one is enrolled, and when learners cannot open it yet', () => {
    const empty = barOf(aReportCourse({ learners: 0, completed: 0, published: false }));
    expect(empty).toMatchObject({ percent: null, low: false, caption: 'Draft, no one enrolled' });
    expect(barOf(aReportCourse()).caption).toBe('42 of 50 finished');
  });
});
