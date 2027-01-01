import { describe, expect, it } from 'vitest';
import { MAX_MARK_REASON } from '../completion-mark.js';
import { LessonHistory } from '../lesson-history.js';
import { MarkLessonBody, UndoLessonBody } from '../lesson-mark.js';

describe('a lesson marked by hand', () => {
  it('needs a short reason in one line', () => {
    expect(MarkLessonBody.parse({ reason: ' On site ' })).toEqual({ reason: 'On site' });
    for (const reason of ['', '  ', 'two\nlines', 'a'.repeat(MAX_MARK_REASON + 1), undefined]) {
      expect(MarkLessonBody.safeParse({ reason }).success).toBe(false);
    }
  });

  it('takes no score with it', () => {
    expect(MarkLessonBody.safeParse({ reason: 'On site', score: 1 }).success).toBe(false);
  });

  it('is undone by the mark that was seen', () => {
    expect(UndoLessonBody.safeParse({}).success).toBe(false);
  });

  it('may be missing from the history of an older API', () => {
    const lesson = { id: crypto.randomUUID(), title: 'Intro', attempt: null };
    expect(LessonHistory.parse({ items: [lesson] }).items[0].mark).toBeUndefined();
  });
});
