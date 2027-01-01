import { describe, expect, it } from 'vitest';
import { groupClaims } from '../group-claims.js';

const school = { saml_idp: 'north-1', saml_groups: { 'north-1': ['Science'], south: ['Math'] } };

describe('sign-in group claims', () => {
  it('combines full paths and exact school names without crossing namespaces', () => {
    expect(
      groupClaims({
        ...school,
        groups: ['/LDAP/Staff', 'saml:north-1:Other'],
        saml_groups: {
          'north-1': ['Science', '/Admins', 'Science', 'Art: Studio/1 ', 'saml:south:A'],
        },
      }).groups,
    ).toEqual([
      '/LDAP/Staff',
      'saml:north-1:Science',
      'saml:north-1:/Admins',
      'saml:north-1:Art: Studio/1 ',
      'saml:north-1:saml:south:A',
    ]);
  });

  it('selects only the session school even when the account has groups at two schools', () => {
    expect(groupClaims(school).groups).toEqual(['saml:north-1:Science']);
    expect(groupClaims({ ...school, saml_idp: 'south' }).groups).toEqual(['saml:south:Math']);
    expect(groupClaims({ saml_groups: school.saml_groups }).groups).toBeUndefined();
  });

  it('keeps school groups when the local claim is malformed', () => {
    expect(groupClaims({ ...school, groups: ['/Admins', 1] }).groups).toEqual([
      'saml:north-1:Science',
    ]);
  });

  it.each(['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty', 'north:1'])(
    'rejects reserved or invalid alias %s even with its own group list',
    (alias) => {
      expect(
        groupClaims({ saml_idp: alias, saml_groups: { [alias]: ['Science'] } }).groups,
      ).toBeUndefined();
    },
  );

  it.each([
    { saml_idp: undefined },
    { saml_idp: 'North-1' },
    { saml_idp: ['north-1'] },
    { saml_groups: undefined },
    { saml_groups: null },
    { saml_groups: 'Science' },
    { saml_groups: ['Science'] },
    { saml_idp: '0', saml_groups: [['Science']] },
    { saml_groups: Object.create(school.saml_groups) },
    { saml_groups: { south: ['Science'] } },
    { saml_groups: { 'north-1': 'Science' } },
    { saml_groups: { 'north-1': ['Science', 1] } },
    { saml_groups: { 'north-1': ['Science', ' '] } },
    { saml_groups: { 'north-1': ['A\0B'] } },
  ])('ignores unbound or malformed school data %j independently of local groups', (bad) => {
    expect(groupClaims({ ...school, ...bad, groups: ['/LDAP/Staff'] }).groups).toEqual([
      '/LDAP/Staff',
    ]);
  });
});

describe('directory group snapshots', () => {
  it('separates exact directory paths from school groups, including when the list is empty', () => {
    const path = '/West~/Side/Authors ';
    expect(groupClaims({ ...school, groups: [path, path] })).toEqual({
      groups: [path, 'saml:north-1:Science'],
      directoryGroups: [path],
    });
    expect(groupClaims({ ...school, groups: [] })).toEqual({
      groups: ['saml:north-1:Science'],
      directoryGroups: [],
    });
  });

  it('skips a missing or incomplete snapshot, keeping valid role keys', () => {
    for (const groups of [undefined, 3, ['/Ok', 1], '/Ok', null]) {
      expect(groupClaims({ ...school, groups })).toEqual({ groups: ['saml:north-1:Science'] });
    }
    for (const bad of ['not a path', '/A//B', '/A\0B', '/A\u200bB', '/' + 'x'.repeat(512)]) {
      expect(groupClaims({ groups: ['/Ok', bad] })).toEqual({ groups: ['/Ok'] });
    }
  });

  it('checks the size before removing duplicates and never truncates the list', () => {
    const groups = Array<string>(499).fill('/A').concat('/B');
    expect(groupClaims({ groups })).toEqual({
      groups: ['/A', '/B'],
      directoryGroups: ['/A', '/B'],
    });
    expect(groupClaims({ groups: [...groups, '/C'] })).toEqual({ groups: ['/A', '/B', '/C'] });
  });
});
