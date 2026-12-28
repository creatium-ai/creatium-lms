import { describe, expect, it } from 'vitest';
import { LessonHistory } from '../lesson-history.js';
import { MAX_COURSE_ITEMS } from '../modules.js';

const item = { id: crypto.randomUUID(), title: 'Overview', attempt: null };

describe('lesson history response', () => {
  it('accepts unopened lessons and limits the list to one course', () => {
    const items = Array.from({ length: MAX_COURSE_ITEMS }, () => item);
    expect(LessonHistory.safeParse({ items }).success).toBe(true);
    expect(LessonHistory.safeParse({ items: [...items, item] }).success).toBe(false);
  });

  it('requires a real start and last visit on every attempt', () => {
    const attempt = { startedAt: null, lastActivityAt: null, completedAt: null };
    expect(LessonHistory.safeParse({ items: [{ ...item, attempt }] }).success).toBe(false);
  });
});
