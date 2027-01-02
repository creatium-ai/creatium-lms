import { describe, expect, it } from 'vitest';
import type { DraftItem } from '../../_modules/draft';
import { COLLECTION_ERRORS } from '../collection-copy';
import {
  checkCollection,
  collectionValuesOf,
  emptyCollection,
  movedUp,
  newField,
  shownOf,
  withBack,
  without,
  type CollectionValues,
} from '../collection-lesson';

const id = (last: number): string => `6e6e6e6e-0000-4000-8000-${String(last).padStart(12, '0')}`;
const LESSON: DraftItem = {
  key: 'i1',
  id: id(9),
  started: true,
  title: 'Plants we know',
  description: 'Add two.',
  content: {
    kind: 'collection',
    fields: [
      { id: id(1), label: 'Plant', type: 'short_text', required: true },
      { id: id(2), label: 'Season', type: 'choice', required: false, options: ['Spring', 'Fall'] },
    ],
    seenBy: 'authors',
    approval: true,
    entriesNeeded: 3,
  },
};
const check = (values: CollectionValues, was: DraftItem | null = LESSON) =>
  checkCollection({ values, was, key: 'i1' });

describe('a collection that is changed', () => {
  it('stays what it was when nothing is typed', () => {
    expect(check(collectionValuesOf(LESSON))).toMatchObject({ ok: true, item: LESSON });
  });

  it('keeps a field that was saved, hidden and as it was', () => {
    const values = collectionValuesOf(LESSON);
    const typed = values.fields.map((field) => ({ ...field, label: '' }));
    const fields = [...without(typed, id(2)).slice(1), { ...newField(), label: 'Place' }];
    const checked = check({ ...values, fields });
    expect(checked).toMatchObject({
      ok: true,
      item: {
        content: {
          fields: [
            { id: id(2), label: 'Season', options: ['Spring', 'Fall'], hidden: true },
            { label: 'Place', type: 'short_text' },
          ],
        },
      },
    });
  });

  it('forgets a field that was never saved', () => {
    const added = newField();
    expect(without([added, ...collectionValuesOf(LESSON).fields], added.id)).toHaveLength(2);
  });

  it('brings a hidden field back at the end', () => {
    const { fields } = collectionValuesOf(LESSON);
    const removed = without(fields, id(1));
    expect(shownOf(removed).map((field) => field.id)).toEqual([id(2)]);
    expect(shownOf(withBack(removed, id(1))).map((field) => field.id)).toEqual([id(2), id(1)]);
  });

  it('moves a field over the one that is shown before it', () => {
    const third = { ...newField(), id: id(3) };
    const fields = without([...collectionValuesOf(LESSON).fields, third], id(2));
    expect(shownOf(movedUp(fields, id(3))).map((field) => field.id)).toEqual([id(3), id(1)]);
  });
});

describe('a new collection', () => {
  it('needs a title and a name for each field', () => {
    const values = emptyCollection();
    const [field] = values.fields;
    expect(check(values, null)).toEqual({
      ok: false,
      errors: {
        title: COLLECTION_ERRORS.title,
        fields: { [field!.id]: { label: COLLECTION_ERRORS.label } },
      },
    });
  });

  it('needs two different choices where one is to be chosen', () => {
    const field = { ...newField(), label: 'Season', type: 'choice' as const, options: 'Spring' };
    const values = { ...emptyCollection(), title: 'Plants', fields: [field] };
    expect(check(values, null)).toMatchObject({
      ok: false,
      errors: { fields: { [field.id]: { options: COLLECTION_ERRORS.options } } },
    });
    const right = { ...field, options: 'Spring\n\nFall' };
    expect(check({ ...values, fields: [right] }, null)).toMatchObject({
      ok: true,
      item: { id: null, content: { fields: [{ options: ['Spring', 'Fall'] }] } },
    });
  });
});
