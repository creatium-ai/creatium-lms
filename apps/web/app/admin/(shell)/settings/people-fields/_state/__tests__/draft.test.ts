import { describe, expect, it } from 'vitest';
import { bodyOf, checkDraft, EMPTY_DRAFT, pasted, type FieldDraft } from '../draft';

const KEY = 'aaaaaaaa-0000-4000-8000-000000000001';
const choice = (key: string, name: string) => ({ key, name });
const list = (...names: string[]): FieldDraft => ({
  ...EMPTY_DRAFT,
  name: 'Office',
  kind: 'choice',
  choices: names.map((name, n) => choice(`c${n}`, name)),
});

describe('a new field, before it is sent', () => {
  it('needs a name that nothing has yet', () => {
    const named = (name: string) => checkDraft({ ...EMPTY_DRAFT, name }, ['Cost center']).name;
    expect(named('Employee number')).toBeUndefined();
    expect(named('  ')).toBe('Give it a name.');
    expect(named(' cost  CENTER')).toBe('You already have a field with this name.');
    expect(named('Job_Title')).toBe('The LMS already has this. Give the field another name.');
    expect(named('Of\u200bfice')).toBe('This has characters that cannot be seen. Type it again.');
  });

  it('needs a choice when it is a list, and no choice twice', () => {
    expect(checkDraft(list(), []).list).toBe('Add at least one choice.');
    expect(checkDraft(list('', ' '), []).list).toBe('Add at least one choice.');
    expect(checkDraft(list('Berlin', 'Lisbon', ' berlin'), []).choices).toEqual({
      c2: 'This choice is in the list already.',
    });
    expect(checkDraft(list('x'.repeat(101)), []).choices).toEqual({
      c0: 'Use up to 100 characters.',
    });
    expect(checkDraft({ ...list(), kind: 'text' }, [])).toEqual({ choices: {} });
  });

  it('is sent without what its kind does not have', () => {
    const draft = { ...list('Berlin', '', ' Lisbon '), isUnique: true, managersSee: true };
    expect(bodyOf(draft, KEY)).toEqual({
      ...{ name: 'Office', kind: 'choice', options: ['Berlin', 'Lisbon'] },
      ...{ isUnique: false, managersSee: true, key: KEY },
    });
    expect(bodyOf({ ...draft, kind: 'text' }, KEY)).toEqual({
      ...{ name: 'Office', kind: 'text', isUnique: true, managersSee: true, key: KEY },
    });
  });
});

describe('a pasted list', () => {
  it('gives a choice for each line that is not there yet', () => {
    const { names, twice } = pasted('Berlin\r\n\n Lisbon \nlisbon\nPorto', ['porto']);
    expect(names).toEqual(['Berlin', 'Lisbon']);
    expect(twice).toBe(2);
  });

  it('stops at what a list can hold', () => {
    const lines = Array.from({ length: 205 }, (_, n) => `Choice ${n}`).join('\n');
    expect(pasted(lines, ['Berlin']).names).toHaveLength(199);
    expect(pasted(lines, ['Berlin']).tooMany).toBe(6);
  });
});
