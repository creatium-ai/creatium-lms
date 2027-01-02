import { describe, expect, it } from 'vitest';
import { checkAnswers } from '../collection-entries.js';
import { CollectionInput, type EntryField, type EntryFieldType } from '../collection-form.js';
import { CreateCourseBody } from '../course.js';

const idOf = (index: number) =>
  `5b0c6f0e-0000-4d0e-9d55-0d0f5f8f6a${String(index).padStart(2, '0')}`;
const field = (index: number, more: Partial<EntryField> = {}): EntryField => ({
  id: idOf(index),
  label: `Field ${index}`,
  type: 'short_text',
  required: false,
  ...more,
});
const many = (count: number, more?: Partial<EntryField>, from = 0) =>
  Array.from({ length: count }, (_, index) => field(from + index, more));
const form = {
  kind: 'collection',
  fields: [field(1)],
  seenBy: 'everyone',
  approval: false,
  entriesNeeded: 1,
};

describe('the form of a collection', () => {
  it('has up to 8 fields, and keeps those that were taken out', () => {
    const fields = [...many(8), ...many(20, { hidden: true }, 20)];
    expect(CollectionInput.safeParse({ ...form, fields }).success).toBe(true);
  });

  it.each([
    ['no field', { fields: [] }],
    ['only fields that were taken out', { fields: [field(1, { hidden: true })] }],
    ['nine fields', { fields: many(9) }],
    ['a field twice', { fields: [field(1), field(1)] }],
    ['a field without a name', { fields: [field(1, { label: ' ' })] }],
    ['a name with half an emoji', { fields: [field(1, { label: 'bad \ud800 end' })] }],
    ['nothing to choose from', { fields: [field(1, { type: 'choice' })] }],
    ['the same choice twice', { fields: [field(1, { type: 'choice', options: ['A', 'A'] })] }],
    ['choices for a text', { fields: [field(1, { options: ['A', 'B'] })] }],
    ['no entry needed', { entriesNeeded: 0 }],
    ['more than ten needed', { entriesNeeded: 11 }],
    ['readers it does not know', { seenBy: 'guests' }],
  ])('refuses %s', (_what, change) => {
    expect(CollectionInput.safeParse({ ...form, ...change }).success).toBe(false);
  });

  it('is only ever a lesson, never a whole course', () => {
    expect(CreateCourseBody.safeParse({ title: 'Words', content: form }).success).toBe(false);
  });
});

describe('what somebody fills in', () => {
  const check = (type: EntryFieldType, value: string, more: Partial<EntryField> = {}) =>
    checkAnswers([field(1, { type, ...more })], { [idOf(1)]: value });
  const AB = { options: ['A', 'B'] };

  it.each<[EntryFieldType, string, string, Partial<EntryField>?]>([
    ['short_text', ' A word ', 'A word'],
    ['short_text', 'bad \ud800\u0000 end', 'bad  end'],
    ['long_text', 'One\nTwo', 'One\nTwo'],
    ['number', '-12.5', '-12.5'],
    ['date', '2027-01-31', '2027-01-31'],
    ['link', 'https://example.test/a', 'https://example.test/a'],
    ['choice', 'B', 'B', AB],
  ])('keeps a %s', (type, value, kept, more) => {
    const answers = [{ fieldId: idOf(1), label: 'Field 1', value: kept }];
    expect(check(type, value, more)).toEqual({ ok: true, answers });
  });

  it.each<[EntryFieldType, string, Partial<EntryField>?]>([
    ['short_text', 'One\nTwo'],
    ['short_text', 'a'.repeat(201)],
    ['number', 'twelve'],
    ['number', 'Infinity'],
    ['date', '2027-02-30'],
    ['link', 'javascript:alert(1)'],
    ['link', 'example'],
    ['choice', 'C', AB],
  ])('refuses as a %s: %s', (type, value, more) => {
    expect(check(type, value, more)).toEqual({ ok: false, wrong: [idOf(1)] });
  });

  it('asks for what is required, and for something at all', () => {
    const fields = [field(1), field(2, { required: true })];
    expect(checkAnswers(fields, { [idOf(1)]: 'A' })).toEqual({ ok: false, wrong: [idOf(2)] });
    expect(checkAnswers([field(1), field(2)], { [idOf(2)]: '\u200b' })).toEqual({
      ok: false,
      wrong: [idOf(1)],
    });
  });

  it('takes nothing for a field that is not there, or that was taken out', () => {
    const fields = [field(1), field(2, { hidden: true, required: true })];
    expect(checkAnswers(fields, { [idOf(1)]: 'A' }).ok).toBe(true);
    for (const id of [idOf(2), idOf(3)]) {
      expect(checkAnswers(fields, { [idOf(1)]: 'A', [id]: 'B' })).toEqual({
        ok: false,
        wrong: [id],
      });
    }
  });
});
