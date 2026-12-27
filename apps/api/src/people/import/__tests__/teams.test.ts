import { describe, expect, it } from 'vitest';
import { teamFinder } from '../teams.js';

const unit = (id: string, name: string, parentId: string | null = null) => ({ id, name, parentId });
const find = teamFinder([
  unit('head', 'Head office'),
  unit('sales', 'Sales', 'head'),
  unit('support', 'Support', 'head'),
  unit('sales-north', 'North', 'sales'),
  unit('support-north', 'North', 'support'),
  unit('odd', 'R > D', 'head'),
  unit('cafe', 'Cafe\u0301', 'head'),
  unit('eu', 'Sales  EU', 'head'),
  unit('us', 'Sales US', 'head'),
]);

describe('teamFinder', () => {
  it.each([
    ['sales', 'sales'],
    [' SALES ', 'sales'],
    ['Sales > North', 'sales-north'],
    ['head office>support>NORTH', 'support-north'],
    ['R > D', 'odd'],
    ['Caf\u00e9', 'cafe'],
    ['Sales EU', 'eu'],
    ['Head office > Sales\u00a0EU', 'eu'],
    ['Sales  US', 'us'],
  ])('finds %j', (typed, id) => {
    expect(find(typed)).toEqual({ id });
  });

  it.each([
    ['North', 'ambiguous_team'],
    ['Nort', 'unknown_team'],
    ['Head office > North', 'unknown_team'],
    ['Sales >', 'unknown_team'],
    ['> Sales', 'unknown_team'],
  ])('cannot tell %j', (typed, reason) => {
    expect(find(typed)).toBe(reason);
  });

  describe('with two from before that look the same', () => {
    const findOfTwo = teamFinder([
      unit('one', 'Sales EU'),
      unit('two', 'Sales  EU'),
      unit('one-north', 'North', 'one'),
      unit('two-north', 'North', 'two'),
      unit('head', 'Head'),
      unit('head-one', 'Care Caf\u00e9', 'head'),
      unit('head-two', 'Care Cafe\u0301', 'head'),
    ]);

    it.each([
      ['Sales EU', 'one'],
      ['sales  eu ', 'two'],
      ['Sales EU > North', 'one-north'],
      ['Sales  EU > North', 'two-north'],
      ['Head > Care Caf\u00e9', 'head-one'],
      ['HEAD > care cafe\u0301', 'head-two'],
    ])('finds each as it is spelled: %j', (typed, id) => {
      expect(findOfTwo(typed)).toEqual({ id });
    });

    it.each(['Sales\u00a0EU', 'Sales   EU > North', 'Head > Care  Caf\u00e9', 'North'])(
      'cannot tell %j',
      (typed) => {
        expect(findOfTwo(typed)).toBe('ambiguous_team');
      },
    );
  });
});
