import { describe, expect, it } from 'vitest';
import { fitsLines, hasVariable, linesOf, readCustom, type CustomFault } from '../custom';

const faultOf = (text: string): CustomFault | null => {
  const read = readCustom(text);
  return read.ok ? null : read.fault;
};

describe('what is typed', () => {
  it.each([
    ['nothing', ' \n\n ', {}],
    ['one on each line', 'level=beginner\nunit=3', { level: 'beginner', unit: '3' }],
    ['with room around each part and empty lines', '\n level = a b \r\n\n', { level: 'a b' }],
    ['more than one =', 'query=a=1&b=2', { query: 'a=1&b=2' }],
    ['nothing after the =', 'level=', { level: '' }],
    [
      'names that differ only in capital letters',
      'courseId=1\ncourseid=2',
      { courseId: '1', courseid: '2' },
    ],
    ['a variable, as it is written', 'who=$Person.name.full', { who: '$Person.name.full' }],
  ])('takes %s', (_what, text, custom) => {
    expect(readCustom(text)).toEqual({ ok: true, custom });
  });

  it.each<[string, string, CustomFault]>([
    ['a line without =', 'level=1\n\nbeginner', { kind: 'no_equals', line: 3 }],
    ['a line without a name', '=beginner', { kind: 'name', line: 1 }],
    ['a name with a dash', 'level=1\nmy-unit=3', { kind: 'name', line: 2 }],
    ['a name that is too long', `${'a'.repeat(65)}=1`, { kind: 'name', line: 1 }],
    ['a name that is there already', 'level=1\nunit=2\nlevel=1', { kind: 'twice', line: 3 }],
    ['a value that is too long', `level=${'a'.repeat(1025)}`, { kind: 'value', line: 1 }],
    [
      'more than 50',
      Array.from({ length: 51 }, (_, at) => `p${at}=1`).join('\n'),
      { kind: 'too_many' },
    ],
  ])('names what is wrong with %s', (_what, text, fault) => {
    expect(faultOf(text)).toEqual(fault);
  });
});

describe('what is saved', () => {
  it('is shown as it can be typed', () => {
    const custom = { level: 'beginner', courseId: '', query: 'a=1' };
    expect(linesOf(custom)).toBe('level=beginner\ncourseId=\nquery=a=1');
    expect(readCustom(linesOf(custom))).toEqual({ ok: true, custom });
  });

  it.each([
    ['a value with a line break', { note: 'one\ntwo' }, false],
    ['a value with room around it', { note: ' one ' }, false],
    ['plain values', { note: 'one' }, true],
    ['nothing', {}, true],
  ])('says whether %s fits on lines', (_what, custom, fits) => {
    expect(fitsLines(custom)).toBe(fits);
  });
});

it('knows a value that asks for a variable, and only that', () => {
  expect(hasVariable('level=1\nwho = $Person.name.full')).toBe(true);
  expect(hasVariable('price=5$\n$who=1\n$')).toBe(false);
});
