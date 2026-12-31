import type { OwnField } from '@open-lms/contracts';
import type { APIRequestContext } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { controlPeople } from '../../../helpers/people-api';
import { expectSound } from '../../../helpers/sound';
import { FIXTURES } from '../../../mock-api/people-data';
import { PeopleFieldsPage } from '../../../pages/people-fields-page';
import { PeoplePage } from '../../../pages/people-page';

const id = (n: number): string => `cccccccc-0000-4000-8000-00000000000${n}`;
const field = (n: number, name: string, rest: Partial<OwnField> = {}): OwnField => ({
  ...{ id: id(n), about: 'person', name, kind: 'text', options: [], isUnique: false },
  ...{ managersSee: false, revision: 0 },
  ...rest,
});
const OPTIONS = ['Berlin', 'Lisbon', 'Porto'].map((name, n) => ({ id: id(n + 5), name }));
const OFFICE = field(2, 'Office', { kind: 'choice', options: OPTIONS });
const FIELDS = [field(1, 'Employee number', { isUnique: true }), OFFICE];

/** These people are in Lisbon, and the fields are as another admin may have left them. */
const have = (
  request: APIRequestContext,
  token: string,
  inLisbon: string[],
  fields: OwnField[] = FIELDS,
) =>
  controlPeople(request, token, {
    op: 'ownFields',
    fields,
    values: Object.fromEntries(inLisbon.map((person) => [person, [{ id: id(2), value: id(6) }]])),
  });

test.skip(noMockApi, 'signing in needs the mock API');

test('a choice that people have goes only after a question with the number', async ({
  page,
  request,
  signInAs,
}) => {
  const settings = new PeopleFieldsPage(page);
  const form = settings.form('Change Office');
  const token = await signInAs('admin');
  await have(request, token, [FIXTURES.plain, FIXTURES.invited]);
  await settings.open();
  await settings.choose('Office', 'Change');

  await test.step('the form of a field fits every size', async () => {
    await atEverySize(page, async () => {
      await expect(form.getByRole('button', { name: 'Save' })).toBeInViewport();
    });
  });

  await test.step('it says how many people have it, and that it is for good', async () => {
    await form.getByRole('textbox', { name: 'Choice 1' }).fill('Berlin Mitte');
    await settings.choose('Lisbon', 'Remove');
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(settings.question.getByText('2 people have \u201cLisbon\u201d.')).toBeVisible();
    await expect(settings.question.getByText(/This cannot be undone/)).toBeVisible();
    await expectSound(page);
  });

  await test.step('it asks again when it is about others by then', async () => {
    await have(request, token, [FIXTURES.plain, FIXTURES.longName, FIXTURES.invited]);
    await settings.question.getByRole('button', { name: 'Delete for 2 people' }).click();
    await expect(settings.question.getByText(/about other people by now/)).toBeVisible();
    await settings.question.getByRole('button', { name: 'Delete for 3 people' }).click();
    await expect(form).toBeHidden();
    await expect(settings.rows.last()).toContainText('List with 2 choices');
  });

  await test.step('the people have nothing there any more', async () => {
    const people = new PeoplePage(page);
    await people.openPerson(FIXTURES.plain);
    await expect(people.section('Details').getByText(/^Empty: .*Office/)).toBeVisible();
  });
});

test('a field is deleted with what people have in it', async ({ page, request, signInAs }) => {
  const settings = new PeopleFieldsPage(page);
  const token = await signInAs('admin');
  await have(request, token, [FIXTURES.plain, FIXTURES.invited]);
  await settings.open();

  await test.step('after a no, all is as it was', async () => {
    await settings.choose('Office', 'Delete');
    await expect(settings.question).toContainText('2 people have something in this field.');
    await atEverySize(page, async () => {
      await expect(settings.question.getByRole('button', { name: /^Delete for/ })).toBeInViewport();
    });
    await settings.question.getByRole('button', { name: 'Cancel' }).click();
    await expect(settings.rows).toHaveCount(2);
  });

  await test.step('after a yes it is gone, here and in Settings', async () => {
    await settings.choose('Office', 'Delete');
    await settings.question.getByRole('button', { name: 'Delete for 2 people' }).click();
    await expect(settings.main.getByText('Office was deleted.').last()).toBeVisible();
    await expect(settings.rows).toHaveText([/Employee number/]);
    await settings.main.getByRole('link', { name: 'Company' }).click();
    const row = settings.main.getByRole('link', { name: /Fields for people/ });
    await expect(row).toContainText('1 field');
    await row.click();
    await expect(settings.heading).toBeVisible();
  });
});

test('two admins who change one field at once see each other', async ({
  page,
  request,
  signInAs,
}) => {
  const settings = new PeopleFieldsPage(page);
  const form = settings.form('Change Office');
  const token = await signInAs('admin');
  await have(request, token, []);
  await settings.open();
  await settings.choose('Office', 'Change');
  await form.getByRole('textbox', { name: 'Name' }).fill('Site');
  const theirs = { ...OFFICE, name: 'Location', managersSee: true, revision: 1 };
  await have(request, token, [], [theirs]);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form.getByRole('alert')).toContainText('Name is now \u201cLocation\u201d.');
  await expect(form.getByRole('switch', { name: /Managers and auditors/ })).toBeChecked();
  await expectSound(page);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(settings.rows).toHaveText([/Site.*Managers and auditors see it too/]);
});
