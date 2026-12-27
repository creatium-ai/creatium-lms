import { describe, expect, it } from 'vitest';
import { DraftChange } from '../draft-changes.js';
import { ChangeKind, ChangeWaits, ShownChange, WaitingChange } from '../waiting-changes.js';

const id = crypto.randomUUID();
const asked = {
  id,
  kind: 'details',
  name: 'Fire safety',
  askedBy: 'Asha Rao',
  assistant: 'claude',
  askedAt: '2026-12-28T04:00:00.000Z',
  shown: { before: { title: 'Fire safety' }, after: { title: 'Fire drill' } },
};

describe('a change that waits', () => {
  it('has a kind for each change an assistant can ask for', () => {
    const kinds = DraftChange.options.map((one) => one.shape.kind.value);
    expect(ChangeKind.options).toEqual(kinds);
  });

  it('shows old and new, or that the course is no longer as it was read', () => {
    expect(WaitingChange.parse(asked)).toEqual(asked);
    expect(WaitingChange.parse({ ...asked, shown: null, askedBy: null }).shown).toBeNull();
  });

  it('has nothing on the old side for something new', () => {
    const added = { before: null, after: { title: 'Exits', module: 'Basics', position: 2 } };
    expect(ShownChange.parse(added)).toEqual(added);
    expect(ShownChange.safeParse({ before: null, after: null }).success).toBe(false);
  });

  it('is told to the assistant with its id and in words', () => {
    const told = { courseId: id, link: null, waiting: { id, message: 'It waits' } };
    expect(ChangeWaits.parse(told)).toEqual(told);
  });
});
