import { describe, expect, it } from 'vitest';
import { alsoDueText } from '../due-copy';

describe('what a due date means for people who have the course already', () => {
  it('says that the earlier of the two dates counts', () => {
    expect(alsoDueText({ kind: 'fixed', at: '2027-01-12T23:59:59.000Z' })).toBe(
      'People who have it already get this due date too, unless theirs is earlier.',
    );
  });

  it('says that their days start now', () => {
    expect(alsoDueText({ kind: 'relative', days: 14 })).toBe(
      'People who have it already get this due date too, counted from today, unless theirs is earlier.',
    );
  });

  it.each([[{ kind: 'none' } as const], [null]])('says nothing for %o', (due) => {
    expect(alsoDueText(due)).toBeNull();
  });
});
