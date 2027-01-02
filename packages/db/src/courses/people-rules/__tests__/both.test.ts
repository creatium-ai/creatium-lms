import { expect, it } from 'vitest';
import { type OpensFor } from '../../items/for-people.js';
import { bothRules, MOST_PEOPLE_CONDITIONS } from '../both.js';

const rule = (match: OpensFor['match'], ...groups: string[]): OpensFor => ({
  match,
  conditions: groups.map((group) => ({ group })),
});

it.each<[string, OpensFor | null, OpensFor | null, OpensFor | null | undefined]>([
  ['none', null, null, null],
  ['the one there is', null, rule('any', 'a', 'b'), rule('any', 'a', 'b')],
  ['the other', rule('any', 'a', 'b'), null, rule('any', 'a', 'b')],
  ['what both ask, once', rule('all', 'a', 'b'), rule('all', 'b', 'c'), rule('all', 'a', 'b', 'c')],
  ['one condition each', rule('any', 'a'), rule('any', 'b'), rule('all', 'a', 'b')],
  ['the same twice', rule('any', 'a', 'b'), rule('any', 'a', 'b'), rule('any', 'a', 'b')],
  ['nothing for any of several', rule('any', 'a', 'b'), rule('all', 'c'), undefined],
  ['nothing for any of several in the other', rule('all', 'c'), rule('any', 'a', 'b'), undefined],
])('two rules are written as one: %s', (_name, one, other, both) => {
  expect(bothRules(one, other)).toEqual(both);
});

it('asks for no more than one rule can hold', () => {
  const many = Array.from({ length: MOST_PEOPLE_CONDITIONS }, (_, at) => `group ${at}`);
  expect(bothRules(rule('all', ...many.slice(1)), rule('all', 'group 0'))?.conditions).toHaveLength(
    MOST_PEOPLE_CONDITIONS,
  );
  expect(bothRules(rule('all', ...many), rule('all', 'one more'))).toBeUndefined();
});
