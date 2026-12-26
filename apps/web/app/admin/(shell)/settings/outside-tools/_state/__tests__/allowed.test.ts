import type { LtiField } from '@open-lms/contracts';
import { expect, it } from 'vitest';
import { beforeMyTicks, withMyTicks } from '../allowed';

it.each<[string, LtiField[], LtiField[], LtiField[], LtiField[]]>([
  [
    'a field taken away meanwhile stays away',
    ['name'],
    ['name', 'email'],
    ['name', 'email'],
    ['name'],
  ],
  [
    'so it does when I tick another',
    ['name'],
    ['name', 'email'],
    ['name', 'email', 'roles'],
    ['name', 'roles'],
  ],
  ['a field given meanwhile stays', ['name', 'email'], ['name'], [], ['email']],
  ['what I untick goes', ['name', 'email'], ['name', 'email'], ['email'], ['email']],
  ['what we both ticked is there once', ['roles'], [], ['roles'], ['roles']],
])('%s', (_case, now, was, mine, left) => {
  expect(withMyTicks(now, was, mine)).toEqual(left);
});

it.each<[string, LtiField[], LtiField[][], LtiField[]]>([
  ['what the form opened with', ['name', 'roles'], [['name', 'email']], ['name', 'email']],
  ['what a save without an answer gave', [], [[], ['email']], ['email']],
  ['what it took away', ['email'], [['email'], []], []],
])('my ticks are told from %s', (_case, mine, seen, was) => {
  expect(beforeMyTicks(mine, seen)).toEqual(was);
});
