import { describe, expect, it } from 'vitest';
import { keepResults } from '../keep.js';
import { type H5pStatement, valuesOf } from '../results.js';
import { createScorm12Api } from '../../scorm/v12/runtime/api.js';

const verb = (name: string) => ({ id: `http://adlnet.gov/expapi/verbs/${name}` });
const STATUS = 'cmi.core.lesson_status';
const scored = (score: NonNullable<H5pStatement['result']>['score'], success?: boolean) =>
  valuesOf({ verb: verb('completed'), result: { score, success } });
const rawOf = (values: ReturnType<typeof valuesOf>) =>
  values?.find(([element]) => element === 'cmi.core.score.raw')?.[1];

describe('what a statement of H5P content means', () => {
  it.each(['completed', 'answered'])('is done once the whole content is %s', (name) => {
    expect(valuesOf({ verb: verb(name) })).toEqual([[STATUS, 'completed']]);
  });

  it.each(['attempted', 'interacted', 'progressed', 'consumed'])('is nothing yet: %s', (name) => {
    expect(valuesOf({ verb: verb(name) })).toBeUndefined();
  });

  it('is nothing for a part of the content, or without a verb', () => {
    const context = { contextActivities: { parent: [{ id: 'https://lms.example.org/whole' }] } };
    expect(valuesOf({ verb: verb('completed'), context })).toBeUndefined();
    expect(valuesOf({})).toBeUndefined();
    const whole = { contextActivities: { parent: [] } };
    expect(valuesOf({ verb: verb('completed'), context: whole })).toBeDefined();
  });

  it('has a score of 100, whatever the content counts to', () => {
    expect(rawOf(scored({ raw: 3, max: 4, scaled: 0.75 }))).toBe('75');
    expect(rawOf(scored({ raw: 2, max: 3 }))).toBe('66.67');
    expect(rawOf(scored({ scaled: -0.5 }))).toBe('0');
    expect(rawOf(scored({ raw: 9, max: 4 }))).toBe('100');
  });

  it('has none when there was nothing to score', () => {
    expect(rawOf(scored({ raw: 0, max: 0 }))).toBeUndefined();
    expect(rawOf(scored(undefined))).toBeUndefined();
  });

  it('is passed only when the content says so, and never failed', () => {
    expect(scored({ scaled: 1 }, true)?.at(-1)).toEqual([STATUS, 'passed']);
    expect(scored({ scaled: 0.2 }, false)?.at(-1)).toEqual([STATUS, 'completed']);
  });
});

describe('what the LMS is told', () => {
  const opened = (stored: Parameters<typeof createScorm12Api>[0]['stored'] = null) => {
    let time = 0;
    const commits: string[] = [];
    const settings = {
      masteryScore: null,
      maxTimeAllowed: null,
      timeLimitAction: null,
      launchData: null,
      learnerId: 'learner-1',
      learnerName: 'Ada',
    };
    const api = createScorm12Api({
      settings,
      stored,
      onCommit: ({ lessonStatus }) => void commits.push(lessonStatus),
    });
    const keeping = keepResults(api, () => time);
    return { api, commits, ...keeping, wait: (ms: number) => void (time += ms) };
  };

  it('keeps the result with the time so far', () => {
    const { api, commits, hear, wait } = opened();
    expect(api.LMSGetValue(STATUS)).toBe('incomplete');
    wait(3_725_000);
    hear({ verb: verb('completed'), result: { success: true, score: { raw: 4, max: 5 } } });
    expect(commits).toEqual(['passed']);
    expect(api.snapshot()).toMatchObject({
      lessonStatus: 'passed',
      score: { raw: '80', min: '0', max: '100' },
      sessionTime: '01:02:05',
    });
  });

  it('leaves a lesson that was done before as it was', () => {
    const first = opened();
    first.hear({ verb: verb('completed') });
    const again = opened(first.api.snapshot());
    again.hear({ verb: verb('attempted') });
    expect(again.commits).toEqual([]);
    expect(again.api.LMSGetValue(STATUS)).toBe('completed');
  });
});
