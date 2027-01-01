import { describe, expect, it } from 'vitest';
import { ASSIGNMENT_ERRORS as E } from '../assignment-copy';
import { assignmentValuesOf, checkAssignment, EMPTY_ASSIGNMENT } from '../assignment-lesson';
import { OPENING_COPY } from '../../_modules/opening';

const VALUES = {
  ...EMPTY_ASSIGNMENT,
  title: ' Plan a talk ',
  instructions: ' Plan a talk of ten minutes. ',
  accepts: ['link' as const],
  files: false,
  optional: false,
};
const made = () => {
  const checked = checkAssignment({ values: VALUES, was: null, key: 'k1' });
  if (!checked.ok) {
    throw new Error('it should be right');
  }
  return checked.item;
};

describe('an assignment as an author types it', () => {
  it('is a new lesson, without the spaces around the words', () => {
    expect(made()).toMatchObject({
      key: 'k1',
      id: null,
      title: 'Plan a talk',
      content: {
        kind: 'assignment',
        instructions: 'Plan a talk of ten minutes.',
        accepts: ['link'],
      },
    });
  });

  it('says everything that is missing at once', () => {
    const values = { ...EMPTY_ASSIGNMENT, accepts: [] };
    expect(checkAssignment({ values, was: null, key: 'k1' })).toEqual({
      ok: false,
      errors: { title: E.title, instructions: E.instructions, accepts: E.accepts },
    });
  });

  it('keeps which lesson it is when it changes', () => {
    const was = { ...made(), id: '6f6f6f6f-0000-4000-8000-000000000001', started: true };
    expect(assignmentValuesOf(was)).toEqual({
      title: 'Plan a talk',
      instructions: 'Plan a talk of ten minutes.',
      accepts: ['link'],
      files: false,
      optional: false,
      opens: EMPTY_ASSIGNMENT.opens,
    });
    const values = { ...assignmentValuesOf(was), instructions: 'Plan a longer one.' };
    expect(checkAssignment({ values, was, key: was.key })).toMatchObject({
      ok: true,
      item: { id: was.id, started: true, content: { instructions: 'Plan a longer one.' } },
    });
  });

  it('can open some days after the start, and says what is wrong with that', () => {
    const after = (days: string) => ({
      ...VALUES,
      opens: { way: 'after' as const, local: '', days },
    });
    const checked = checkAssignment({ values: after('7'), was: null, key: 'k1' });
    expect(checked).toMatchObject({ ok: true, item: { opens: { afterDays: 7 } } });
    expect(checkAssignment({ values: after('soon'), was: null, key: 'k1' })).toEqual({
      ok: false,
      errors: { opens: OPENING_COPY.daysWrong },
    });
  });

  it('says that files can come, and that they no longer can', () => {
    expect(made().content).not.toHaveProperty('files');
    const on = checkAssignment({ values: { ...VALUES, files: true }, was: null, key: 'k1' });
    if (!on.ok) {
      throw new Error('it should be right');
    }
    expect(on.item.content).toMatchObject({ files: true });
    expect(assignmentValuesOf(on.item).files).toBe(true);
    expect(checkAssignment({ values: VALUES, was: on.item, key: 'k1' })).toMatchObject({
      item: { content: { files: false } },
    });
  });

  it('can be optional, and required again', () => {
    const first = checkAssignment({ values: { ...VALUES, optional: true }, was: null, key: 'k1' });
    expect(first).toMatchObject({ ok: true, item: { optional: true } });
    const was = { ...made(), optional: true };
    expect(assignmentValuesOf(was).optional).toBe(true);
    const values = { ...assignmentValuesOf(was), optional: false };
    expect(checkAssignment({ values, was, key: 'k1' })).toMatchObject({
      ok: true,
      item: { optional: false },
    });
  });
});
