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
]);

describe('teamFinder', () => {
  it.each([
    ['sales', 'sales'],
    [' SALES ', 'sales'],
    ['Sales > North', 'sales-north'],
    ['head office>support>NORTH', 'support-north'],
    ['R > D', 'odd'],
    ['Caf\u00e9', 'cafe'],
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

  it('does not choose between a team with that name and one inside another', () => {
    const units = [unit('ops', 'Ops'), unit('north', 'North', 'ops'), unit('odd', 'Ops > North')];
    expect(teamFinder(units)('Ops > North')).toBe('ambiguous_team');
    expect(teamFinder(units.slice(0, 2))('Ops > North')).toEqual({ id: 'north' });
  });
});
