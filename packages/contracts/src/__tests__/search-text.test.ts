import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { GroupMembersQuery, GroupsQuery } from '../groups.js';
import { PeopleQuery } from '../people.js';

const LISTS = [
  ['people', PeopleQuery],
  ['groups', GroupsQuery],
  ['the people of a group', GroupMembersQuery],
] as const;

describe.each(LISTS)('the search of %s', (_name, query) => {
  it('keeps the words, without spaces around them', () => {
    expect(query.parse({ q: '  Zoë O’Neil ' }).q).toBe('Zoë O’Neil');
    expect(query.parse({ q: 'x'.repeat(100) }).q).toHaveLength(100);
    expect(query.parse({}).q).toBeUndefined();
  });

  it.each([
    ['nothing but spaces', '  '],
    ['more than 100 characters', 'x'.repeat(101)],
    ['a NUL', 'a\u0000b'],
    ['a line break', 'a\nb'],
    ['a control character of the second block', 'a\u0085b'],
  ])('refuses %s', (_what, q) => {
    expect(query.safeParse({ q }).success).toBe(false);
  });

  it('says what is wrong with a control character', () => {
    const { error } = query.safeParse({ q: 'a\u0000b' });
    expect(error?.issues.map(({ message }) => message)).toEqual([
      'Control characters are not allowed',
    ]);
  });

  it('is described without a pattern only some languages can read', () => {
    expect(JSON.stringify(z.toJSONSchema(query, { io: 'input' }))).not.toContain('p{');
  });
});
