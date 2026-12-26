import { describe, expect, it } from 'vitest';
import { nextItemOf } from '../../_learning/model';
import { myCourse } from '../../../../test/learning';
import type { ApiFailure } from '../../../_api/call';
import { courseStateOf } from '../../_course/read';
import { LEARNER_COPY } from '../../_ui/state-copy';
import { accessOf, accessWords, closedWords } from '../access';
import { toCourseRow } from '../course-row';
import { canPick, dueOfCourse, dueOfRow } from '../path-groups';

const AHEAD = '2999-01-14T23:59:59.000Z';
const PAST = '2020-01-14T23:59:59.000Z';
const ended = { endsAt: PAST, ended: true as const, available: false, dueAt: PAST };

describe('a course whose access ends', () => {
  it('says until when it is open, and afterwards that access ended', () => {
    expect(accessWords(accessOf({ endsAt: AHEAD })!)).toBe('Open until 14 Jan 2999');
    expect(accessWords(accessOf(ended)!)).toBe('Your access ended on 14 Jan 2020');
    expect(accessOf({})).toBeNull();
  });

  it('keeps its page, and has no due date and nothing to pick once ended', () => {
    const row = toCourseRow(myCourse(ended));
    expect(row.href).not.toBeNull();
    expect(row.dueAt).toBeNull();
    expect(dueOfRow([], row)).toBeUndefined();
    expect(canPick(row)).toBe(false);
    expect(dueOfCourse({ dueAt: PAST, pathDueAt: AHEAD, ended: true }, false)).toBeNull();
  });

  it('has no next lesson once ended', () => {
    const item = { id: 'a', title: 'A', kind: 'Video', done: false, href: '/x' };
    const modules = [{ id: 'm', title: 'M', opensAfter: null, items: [item] }];
    expect(nextItemOf({ modules, access: accessOf(ended) })).toBeUndefined();
    expect(nextItemOf({ modules, access: accessOf({ endsAt: AHEAD }) })).toBe(item);
  });
});

describe('the words for someone who was in the course when it closed', () => {
  it('say the day once it is known to have passed, and none otherwise', () => {
    expect(closedWords(PAST)).toBe(
      'Your access ended on 14 Jan. What you did before then is saved.',
    );
    const unknown = 'Your access ended. What you did before then is saved.';
    expect([closedWords(undefined), closedWords(AHEAD)]).toEqual([unknown, unknown]);
  });
});

describe('a launch refused because access ended', () => {
  it('has its own words, on a new page and in one already open', () => {
    const failure = { kind: 'forbidden', code: 'access_ended', requestId: null } as const;
    expect(courseStateOf(failure as unknown as ApiFailure)).toBe('access_ended');
    expect(LEARNER_COPY.access_ended.body).toContain('saved');
  });
});
