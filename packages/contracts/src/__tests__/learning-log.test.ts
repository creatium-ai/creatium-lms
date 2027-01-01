import { describe, expect, it } from 'vitest';
import { LearningLogEvent, LearningLogQuery } from '../learning-log.js';

const ID = 'AAAAAAAA-1111-4111-8111-111111111101';
const FROM = '2026-12-01T00:00:00Z';
const TO = '2026-12-02T00:00:00Z';

describe('what the learning log is asked', () => {
  it('takes a person, a course, a kind and a time, and gives 50 records', () => {
    const asked = { personId: ID, courseId: ID, kind: 'started', from: FROM, to: TO };
    expect(LearningLogQuery.parse(asked)).toEqual({
      ...asked,
      personId: ID.toLowerCase(),
      courseId: ID.toLowerCase(),
      limit: 50,
    });
  });

  it.each([
    { kind: 'answered' },
    { personId: 'maria' },
    { limit: '101' },
    { from: 'yesterday' },
    { from: TO, to: FROM },
    { search: 'maria' },
  ])('refuses %j', (asked) => {
    expect(LearningLogQuery.safeParse(asked).success).toBe(false);
  });
});

it('leaves out anything that is not who, where, what and when', () => {
  const event = {
    id: ID,
    at: '2026-12-01T00:00:00.000001Z',
    kind: 'lesson_completed',
    person: { id: ID, displayName: null, email: 'ada@example.test' },
    course: { id: ID, title: 'First aid' },
    lesson: { id: ID, title: 'Burns' },
  };
  expect(LearningLogEvent.parse({ ...event, answers: ['private'] })).toEqual(event);
});
