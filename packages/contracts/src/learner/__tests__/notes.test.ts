import { describe, expect, it } from 'vitest';
import {
  ChangeNoteBody,
  DeleteNoteQuery,
  MAX_NOTE_LENGTH,
  NewNoteBody,
  NotesQuery,
} from '../notes.js';

const ID = '00000000-0000-4000-8000-000000000001';
const note = { id: ID, courseId: ID, text: 'Ask about the oven', atSeconds: null };
const takes = (text: string) => NewNoteBody.safeParse({ ...note, text }).success;

describe('a note', () => {
  it('is kept as it was typed', () => {
    const text = '  first\n\n\tsecond 😀 ';
    expect(NewNoteBody.parse({ ...note, text }).text).toBe(text);
  });

  it('needs words, at most so many, of whole characters', () => {
    expect([takes(' \n '), takes(''), takes('a\u0000b'), takes('\uD83D')]).toEqual(
      Array.from({ length: 4 }, () => false),
    );
    expect(takes('a'.repeat(MAX_NOTE_LENGTH))).toBe(true);
    expect(takes('a'.repeat(MAX_NOTE_LENGTH + 1))).toBe(false);
  });

  it('can carry a moment of a video, in whole seconds', () => {
    const at = (atSeconds: unknown) => NewNoteBody.safeParse({ ...note, atSeconds }).success;
    expect([0, 83, null].map(at)).toEqual([true, true, true]);
    expect([-1, 1.5, 360_000, undefined, '83'].map(at)).not.toContain(true);
  });

  it('names nobody: whose it is comes from the sign-in', () => {
    expect(NewNoteBody.safeParse({ ...note, userId: ID }).success).toBe(false);
  });
});

it('says on which version a change or a deletion was made', () => {
  const change = { text: 'New', atSeconds: 3 };
  expect(ChangeNoteBody.safeParse(change).success).toBe(false);
  expect(ChangeNoteBody.safeParse({ ...change, version: 1 }).success).toBe(true);
  expect(DeleteNoteQuery.parse({ version: '2' })).toEqual({ version: 2 });
  expect(DeleteNoteQuery.safeParse({}).success).toBe(false);
});

it('looks for a lesson in its course only', () => {
  expect(NotesQuery.safeParse({}).success).toBe(true);
  expect(NotesQuery.safeParse({ courseId: ID, itemId: ID }).success).toBe(true);
  expect(NotesQuery.safeParse({ itemId: ID }).success).toBe(false);
});
