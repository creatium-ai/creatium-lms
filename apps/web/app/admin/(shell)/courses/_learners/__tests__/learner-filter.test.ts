import { describe, expect, it } from 'vitest';
import {
  amongOf,
  amongQuery,
  fileNameOf,
  learnersFileHref,
  statusOf,
  withAmong,
  withStatus,
} from '../learner-filter';

const ID = '33333333-3333-4333-8333-333333333301';
const TEAM = { kind: 'team', id: ID } as const;
const GROUP = { kind: 'group', id: ID } as const;
/** What a cut or mistyped id stands for: nobody has it, so the list is empty and never everyone. */
const NOT_ONE = '00000000-0000-0000-0000-000000000000';

describe('the filter in the address', () => {
  it.each([
    ['late', 'late'],
    ['finished', 'finished'],
    ['not_finished', 'not_finished'],
    ['all', 'all'],
    [undefined, 'all'],
    ['overdue', 'all'],
    [['late', 'finished'], 'all'],
  ])('%j is read as %s', (raw, status) => {
    expect(statusOf(raw)).toBe(status);
  });

  it('keeps what else the address holds, and is left out for everyone', () => {
    expect(withStatus('/a?course=Fire+safety', 'late')).toBe('/a?course=Fire+safety&status=late');
    expect(withStatus('/a?course=Fire+safety', 'all')).toBe('/a?course=Fire+safety');
    expect(withStatus('/a', 'late')).toBe('/a?status=late');
    expect(withStatus('/a', 'all')).toBe('/a');
  });
});

describe('the team or group in the address', () => {
  it.each([
    [{ team: ID }, TEAM],
    [{ group: ID }, GROUP],
    [{}, null],
    [{ team: 'sales' }, { kind: 'team', id: NOT_ONE }],
    [{ group: ID.slice(0, 20) }, { kind: 'group', id: NOT_ONE }],
    [{ team: [ID, ID] }, { kind: 'team', id: NOT_ONE }],
  ])('%j is read as %j', (params, among) => {
    expect(amongOf(params)).toEqual(among);
  });

  it.each([
    ['an empty one', { team: '' }],
    ['an empty group', { group: '' }],
    ['an empty one and then one that is there', { team: ['', ID] }],
    ['a group twice', { group: [ID, ID] }],
    ['a team and a group', { team: ID, group: ID }],
    ['an empty team and a group', { team: '', group: ID }],
    ['a team and an empty group', { team: ID, group: '' }],
  ])('with %s is nobody, and never everyone', (_case, params) => {
    expect(amongOf(params)?.id).toBe(NOT_ONE);
  });

  it('stands beside the status, and is left out for everyone', () => {
    expect(withAmong('/a?course=x', TEAM)).toBe(`/a?course=x&team=${ID}`);
    expect(withStatus(withAmong('/a', GROUP), 'late')).toBe(`/a?group=${ID}&status=late`);
    expect(withAmong('/a', null)).toBe('/a');
  });

  it('is what the API calls it', () => {
    expect([TEAM, GROUP, null].map(amongQuery)).toEqual([{ unitId: ID }, { groupId: ID }, {}]);
  });

  it.each([
    ['coursegroup', 'courseGroupId'],
    ['groupset', 'courseGroupSetId'],
  ] as const)('can be one of the course itself: %s', (kind, name) => {
    expect(amongOf({ [kind]: ID })).toEqual({ kind, id: ID });
    expect(amongQuery({ kind, id: ID })).toEqual({ [name]: ID });
    expect(amongOf({ [kind]: ID, team: ID })?.id).not.toBe(ID);
  });
});

describe('the file', () => {
  it('is asked for with the filter', () => {
    expect(learnersFileHref('c1', 'late')).toBe('/admin/analytics/c1/export?status=late');
    expect(learnersFileHref('c1', 'all')).toBe('/admin/analytics/c1/export?status=all');
    expect(learnersFileHref('c1', 'late', GROUP)).toBe(
      `/admin/analytics/c1/export?status=late&group=${ID}`,
    );
  });

  it.each([
    ['Fire safety', 'Fire safety'],
    ['Café “à la carte”', 'Café “à la carte”'],
    ['Q1/Q2: what\\why? <new> "x" |*', 'Q1 Q2 what why new x'],
    ['  ..hidden. ', 'hidden'],
    ['???', 'learners'],
    ['x'.repeat(200), 'x'.repeat(80)],
  ])('of %j is named %j', (title, name) => {
    expect(fileNameOf(title)).toBe(name);
  });
});
