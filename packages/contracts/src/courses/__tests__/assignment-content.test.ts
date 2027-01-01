import { describe, expect, it } from 'vitest';
import { AssignmentInput } from '../assignment-content.js';
import { CreateCourseBody } from '../course.js';

const task = { kind: 'assignment', instructions: 'Plan a talk.', accepts: ['text'] };

describe('an assignment', () => {
  it('keeps each way once, in one order', () => {
    const read = AssignmentInput.parse({ ...task, accepts: ['link', 'text', 'link'] });
    expect(read.accepts).toEqual(['text', 'link']);
  });

  it.each([
    ['no way to hand in', { accepts: [] }],
    ['a way that is not there yet', { accepts: ['file'] }],
    ['no instructions', { instructions: ' ' }],
    ['more words than fit', { instructions: 'a'.repeat(5001) }],
    ['something else', { url: 'https://example.test' }],
  ])('refuses %s', (_what, change) => {
    expect(AssignmentInput.safeParse({ ...task, ...change }).success).toBe(false);
  });

  it('is only ever a lesson, never a whole course', () => {
    expect(CreateCourseBody.safeParse({ title: 'Talks', content: task }).success).toBe(false);
  });
});
