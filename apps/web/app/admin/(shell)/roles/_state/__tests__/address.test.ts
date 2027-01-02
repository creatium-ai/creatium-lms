import { describe, expect, it } from 'vitest';
import {
  countQuery,
  holdersQuery,
  parseRolesState,
  rolesHref,
  unitManagersHref,
  type RolesState,
} from '../address';

const UNIT = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a03';
const state = (change: Partial<RolesState> = {}): RolesState => ({
  role: 'admin',
  after: null,
  unit: null,
  ...change,
});

describe('the roles address', () => {
  it('starts at the first role, the first page and no unit', () => {
    expect(parseRolesState({})).toEqual(state());
  });

  it('reads a role, a page and a unit', () => {
    expect(parseRolesState({ role: 'manager', after: 'abc', unit: UNIT })).toEqual(
      state({ role: 'manager', after: 'abc', unit: UNIT }),
    );
  });

  it('reads and writes the learners, who have no role', () => {
    expect(parseRolesState({ role: 'none' }).role).toBe('none');
    expect(rolesHref(state({ role: 'none' }))).toBe('/admin/roles?role=none');
    expect(holdersQuery(state({ role: 'none' }))).toBe('role=none&limit=50');
  });

  it('opens the managers for a link from before, which names a unit and no role', () => {
    expect(parseRolesState({ unit: UNIT })).toEqual(state({ role: 'manager', unit: UNIT }));
  });

  it('has a unit only with the managers', () => {
    expect(parseRolesState({ role: 'author', unit: UNIT }).unit).toBeNull();
    expect(rolesHref(state({ role: 'author', unit: UNIT }))).toBe('/admin/roles?role=author');
  });

  it.each([
    ['a role that does not exist', { role: 'owner' }],
    ['a role named like an object member', { role: 'constructor' }],
    ['a unit that is not an id', { unit: 'sales' }],
    ['an empty cursor', { after: '' }],
    ['a cursor longer than the API takes', { after: 'c'.repeat(2049) }],
  ])('drops %s', (_what, params) => {
    expect(parseRolesState(params)).toEqual(state());
  });

  it('reads an old link to the IT admins as the admins', () => {
    expect(parseRolesState({ role: 'it_admin' }).role).toBe('admin');
  });

  it('takes the first of a value given twice', () => {
    expect(parseRolesState({ role: ['manager', 'admin'] }).role).toBe('manager');
  });

  it('reads a unit id in any case as the same unit', () => {
    expect(parseRolesState({ unit: UNIT.toUpperCase() }).unit).toBe(UNIT);
  });

  it('writes the plain path for the first role and page', () => {
    expect(rolesHref(state())).toBe('/admin/roles');
  });

  it('writes what differs from the start, and reads back the same', () => {
    const wanted = state({ role: 'manager', after: 'x+y/z', unit: UNIT });
    const href = rolesHref(wanted);
    const params = Object.fromEntries(new URL(href, 'http://web').searchParams);
    expect(parseRolesState(params)).toEqual(wanted);
  });

  it('leads straight to the managers of one unit, wherever they sit on the page', () => {
    const href = unitManagersHref(UNIT);
    expect(href).toBe(`/admin/roles?role=manager&unit=${UNIT}#managers-over-a-unit`);
    const params = Object.fromEntries(new URL(href, 'http://web').searchParams);
    expect(parseRolesState(params)).toEqual(state({ role: 'manager', unit: UNIT }));
    expect(unitManagersHref(null)).toBe('/admin/roles?role=manager#managers-over-a-unit');
    expect(unitManagersHref(UNIT, 'abc')).toBe(
      `/admin/roles?role=manager&after=abc&unit=${UNIT}#managers-over-a-unit`,
    );
  });

  it('asks for and counts every admin, whichever of the two roles they hold', () => {
    const asked = [holdersQuery(state()), countQuery('admin')];
    expect(asked.map((query) => new URLSearchParams(query).get('role'))).toEqual([
      'any_admin',
      'any_admin',
    ]);
  });

  it('asks for and counts every manager, of everything and of one team', () => {
    const asked = [holdersQuery(state({ role: 'manager' })), countQuery('manager')];
    expect(asked).toEqual([
      'role=any_manager&limit=50&roleReview=true',
      'role=any_manager&limit=100',
    ]);
  });

  it('asks the API for one page of the role, from the cursor', () => {
    const query = new URLSearchParams(holdersQuery(state({ role: 'author', after: 'abc' })));
    expect(Object.fromEntries(query)).toEqual({
      role: 'author',
      cursor: 'abc',
      limit: '50',
      roleReview: 'true',
    });
  });

  it('counts up to one hundred holders', () => {
    expect(countQuery('author')).toBe('role=author&limit=100');
  });
});
