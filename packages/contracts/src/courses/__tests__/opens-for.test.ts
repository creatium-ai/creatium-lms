import { describe, expect, it } from 'vitest';
import { SaveModulesBody } from '../modules.js';
import { MAX_ANSWER_LENGTH, MAX_PEOPLE_CONDITIONS, OpensFor } from '../opens-for.js';

const ID = '11111111-1111-4111-8111-111111111111';
const rule = (...conditions: unknown[]) => ({ match: 'all', conditions });

describe('whom a lesson opens for', () => {
  it('is a group, or a field and what it is', () => {
    const sent = rule({ group: ID }, { field: ID, is: 'Berlin' });
    expect(OpensFor.parse(sent)).toEqual(sent);
    expect(OpensFor.parse(rule({ field: ID, is: '  Berlin ' }))).toEqual(
      rule({ field: ID, is: 'Berlin' }),
    );
  });

  it.each([
    ['nothing', rule()],
    ['another way to match', { ...rule({ group: ID }), match: 'some' }],
    ['a field without what it is', rule({ field: ID })],
    ['empty text', rule({ field: ID, is: ' ' })],
    ['text that is too long', rule({ field: ID, is: 'a'.repeat(MAX_ANSWER_LENGTH + 1) })],
    ['a line break', rule({ field: ID, is: 'Ber\nlin' })],
    ['a group and a field in one', rule({ group: ID, field: ID, is: 'Berlin' })],
    ['a name, which is only shown', rule({ group: ID, name: 'Night shift' })],
    ['too many', rule(...Array.from({ length: MAX_PEOPLE_CONDITIONS + 1 }, () => ({ group: ID })))],
  ])('is never %s', (_, sent) => {
    expect(OpensFor.safeParse(sent).success).toBe(false);
  });

  it('can be left out of a save, or null, on a lesson and on a module', () => {
    for (const opensFor of [undefined, null, rule({ group: ID })]) {
      const items = [{ id: ID, title: 'Guide', opensFor }];
      const sent = { revision: 0, modules: [{ title: 'Start', opensFor, items }] };
      expect(SaveModulesBody.safeParse(sent).success).toBe(true);
    }
  });
});
