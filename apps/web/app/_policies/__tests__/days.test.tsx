import type { CompanyPolicy, CompanyPolicySummary } from '@open-lms/contracts';
import { cleanup } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../test/render';
import { MyPolicies as InPaper } from '../../(learner)/_themes/paper/parts';
import { MyPolicies as InStudio } from '../../(learner)/_themes/studio/parts';
import type { PeopleView } from '../../admin/(shell)/settings/policies/_state/people';
import { PoliciesScreen } from '../../admin/(shell)/settings/policies/_screen/PoliciesScreen';
import { PolicyScreen } from '../../admin/(shell)/settings/policies/_screen/PolicyScreen';
import { SETTINGS_ENTRIES } from '../../admin/_menu/settings-entries';
import { AccountPolicies } from '../AccountPolicies';
import { useDayText } from '../useDayText';

vi.mock('../accept-action', () => ({ readPolicyAction: vi.fn() }));
vi.mock('../../admin/(shell)/settings/policies/_actions', () => ({
  savePolicyAction: vi.fn(),
  deleteDraftAction: vi.fn(),
  stopPolicyAction: vi.fn(),
}));
vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);

/** 2 January, 00:54 in India. In UTC it is still the day before. */
const AT = '2027-01-01T19:24:00.000Z';
const ID = '11111111-1111-4111-8111-111111111111';
const MINE = {
  ...{ id: ID, title: 'Code of conduct', url: null },
  ...{ version: 1, acceptedAt: AT, acceptedVersion: 1 },
};
const POLICY: CompanyPolicy = {
  ...{ id: ID, title: 'Code of conduct', content: { kind: 'text', text: 'Be kind.' } },
  ...{ mustAccept: true, version: 1, revision: 1, publishedAt: AT, stoppedAt: null },
  ...{ accepted: 1, people: 1 },
};
const PERSON = { id: ID, name: 'Asha', email: 'asha@example.test' };
const people: PeopleView = {
  kind: 'rows',
  state: { show: null, after: null },
  next: null,
  total: 1,
  recovered: false,
  rows: [{ ...PERSON, acceptedAt: AT, acceptedVersion: 1 }],
};
const list = (more: Partial<CompanyPolicySummary> = {}) => (
  <PoliciesScreen entry={SETTINGS_ENTRIES[0]!} view={{ items: [{ ...POLICY, ...more }] }} />
);

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe.each([
  ['Asia/Kolkata', 'Jan 2, 2027', '2 Jan 2027'],
  ['Pacific/Auckland', 'Jan 2, 2027', '2 Jan 2027'],
  ['America/New_York', 'Jan 1, 2027', '1 Jan 2027'],
])('the days of a policy for a reader in %s', (zone, learnerDay, day) => {
  it.each([
    ['a learner in Paper', () => <InPaper items={[MINE]} />, `Accepted ${learnerDay}`],
    ['a learner in Studio', () => <InStudio items={[MINE]} />, `Accepted ${learnerDay}`],
    [
      'an older version',
      () => <AccountPolicies items={[{ ...MINE, version: 2 }]} />,
      `Accepted an earlier version, ${day}`,
    ],
    ['the list of policies', () => list(), `Version 1, published ${day}`],
    ['one no longer used', () => list({ stoppedAt: AT }), `Version 1, used until ${day}`],
    [
      'the top of a policy',
      () => <PolicyScreen policy={POLICY} people={null} />,
      `Version 1, published ${day}`,
    ],
    [
      'the people who accepted',
      () => <PolicyScreen policy={POLICY} people={people} />,
      `${day}, version 1`,
    ],
  ])('are their own: %s', (_where, screenOf, words) => {
    vi.stubEnv('TZ', zone);
    expect(renderInTheme(screenOf()).container.textContent).toContain(words);
  });
});

it.each([
  [false, 'Jan 1, 2027'],
  [true, '1 Jan 2027'],
])('the server, which does not know the reader, draws the day in UTC', (dayFirst, day) => {
  vi.stubEnv('TZ', 'Asia/Kolkata');
  const Day = () => useDayText({ dayFirst })(AT);
  expect(renderToString(<Day />)).toBe(day);
});
