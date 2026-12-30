import type { OwnField } from '@open-lms/contracts';
import type { APIRequestContext } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { controlPeople } from '../../../helpers/people-api';
import { FIXTURES } from '../../../mock-api/people-data';
import { PeoplePage } from '../../../pages/people-page';

const id = (n: number): string => `cccccccc-0000-4000-8000-00000000000${n}`;
const field = (n: number, name: string, rest: Partial<OwnField> = {}): OwnField => ({
  id: id(n),
  about: 'person',
  name,
  kind: 'text',
  options: [],
  isUnique: false,
  managersSee: false,
  revision: 0,
  ...rest,
});
const LISBON = { id: id(9), name: 'Lisbon' };
const FIELDS = [
  field(1, 'Employee number', { isUnique: true }),
  field(2, 'Office', { kind: 'choice', options: [LISBON], managersSee: true }),
  field(3, 'Start date', { kind: 'date', managersSee: true }),
  field(4, 'Weekly hours', { kind: 'number' }),
];
const LONG_NAME = 'Name of the person to call when something happens at work 12';
const LONG_VALUE = 'Donaudampfschifffahrtsgesellschaft'.repeat(6).slice(0, 200);

/** The company has these fields, and one person has all but their weekly hours. */
const setFields = (request: APIRequestContext, token: string, fields = FIELDS) =>
  controlPeople(request, token, {
    op: 'ownFields',
    fields,
    values: {
      [FIXTURES.plain]: [
        { id: id(1), value: '00123' },
        { id: id(2), value: LISBON.id },
        { id: id(3), value: '2025-03-03' },
        { id: id(5), value: LONG_VALUE },
      ],
    },
  });

test.skip(noMockApi, 'signing in needs the mock API');

test('an admin reads what the company keeps about a person', async ({
  page,
  request,
  signInAs,
}) => {
  const people = new PeoplePage(page);
  const details = people.section('Details');
  const token = await signInAs('admin');

  await test.step('a company without fields of its own sees nothing new', async () => {
    await people.openPerson(FIXTURES.plain);
    await expect(people.section('Status')).toBeVisible();
    await expect(details).toHaveCount(0);
  });

  await test.step('each field is said in its own way, in the order of the company', async () => {
    await setFields(request, token);
    await people.openPerson(FIXTURES.plain);
    await expect(details.getByRole('term')).toHaveText(['Employee number', 'Office', 'Start date']);
    await expect(details.getByRole('definition')).toHaveText(['00123', 'Lisbon', '3 Mar 2025']);
    await expect(details.getByText('Empty: Weekly hours')).toBeVisible();
  });

  await test.step('the longest name and value wrap at every size', async () => {
    await setFields(request, token, [...FIELDS, field(5, LONG_NAME)]);
    await people.openPerson(FIXTURES.plain);
    await atEverySize(page, async () => {
      await expect(details.getByRole('definition').last()).toHaveText(LONG_VALUE);
    });
  });
});

test('a manager sees only the fields that an admin opened to them', async ({
  page,
  request,
  signInAs,
}) => {
  const people = new PeoplePage(page);
  await setFields(request, await signInAs('manager'));
  await people.openPerson(FIXTURES.plain);
  await expect(people.section('Details').getByRole('term')).toHaveText(['Office', 'Start date']);
  await expect(people.main.getByText(/Employee number|Weekly hours|Empty/)).toHaveCount(0);
});
