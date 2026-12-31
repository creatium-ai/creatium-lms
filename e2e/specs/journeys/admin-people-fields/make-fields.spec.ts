import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { controlPeople } from '../../../helpers/people-api';
import { expectSound } from '../../../helpers/sound';
import { expectDrawnAtTouchSize, expectTouchTarget } from '../../../helpers/targets';
import { FIXTURES } from '../../../mock-api/people-data';
import { PeopleFieldsPage } from '../../../pages/people-fields-page';
import { PeoplePage } from '../../../pages/people-page';

test.skip(noMockApi, 'signing in needs the mock API');

test('an admin makes fields, puts them in order, and finds them on a person', async ({
  page,
  signInAs,
  isMobile,
}) => {
  const settings = new PeopleFieldsPage(page);
  const form = settings.form();
  const input = (name: string) => form.getByRole('textbox', { name, exact: true });
  await signInAs('admin');
  await settings.open();

  await test.step('at first there is none', async () => {
    await expect(settings.heading).toBeVisible();
    await expect(settings.main.getByText('No fields yet')).toBeVisible();
    await expectSound(page);
  });

  await test.step('a text that no two people can have the same of', async () => {
    await settings.addButton.click();
    await input('Name').fill('Employee number');
    await expect(form.getByText(/00123 becomes 123/)).toBeVisible();
    await form.getByRole('switch', { name: 'No two people can have the same one' }).click();
    await form.getByRole('button', { name: 'Add field' }).click();
    await expect(form).toBeHidden();
    await expect(settings.rows).toHaveText([/Employee number.*Text, no two the same/]);
  });

  await test.step('a list, typed and pasted, whose form fits every size', async () => {
    await settings.addButton.click();
    await input('Name').fill('Office');
    await form.getByRole('button', { name: 'List', exact: true }).click();
    await input('Choice 1').fill('Berlin');
    await input('Choice 1').press('Enter');
    await expect(input('Choice 2')).toBeFocused();
    if (isMobile) {
      for (const name of ['Add a choice', 'Paste a list']) {
        await expectDrawnAtTouchSize(form.getByRole('button', { name }), name);
      }
    }
    await form.getByRole('button', { name: 'Paste a list' }).click();
    await input('One choice on each line').fill('Lisbon\nberlin\nPorto');
    await form.getByRole('button', { name: 'Add these' }).click();
    await expect(form.getByText('2 choices were added. 1 was in the list already.')).toBeVisible();
    await expect(input('Choice 3')).toHaveValue('Porto');
    if (isMobile) {
      await expectTouchTarget(settings.actions('Porto'), 'the menu of a choice');
    }
    await atEverySize(page, async () => {
      await expect(form.getByRole('button', { name: 'Add field' })).toBeInViewport();
    });
    await form.getByRole('button', { name: 'Add field' }).click();
    await expect(settings.rows).toHaveText([/Employee number/, /Office.*List with 3 choices/]);
  });

  await test.step('a name that is taken, or that the LMS has itself, is refused', async () => {
    await settings.addButton.click();
    await input('Name').fill('office');
    await form.getByRole('button', { name: 'Add field' }).click();
    await expect(form.getByText('You already have a field with this name.')).toBeVisible();
    await input('Name').fill('Job title');
    await form.getByRole('button', { name: 'Add field' }).click();
    await expect(form.getByText(/^The LMS already has this/)).toBeVisible();
    await form.getByRole('button', { name: 'Cancel' }).click();
  });

  await test.step('the order is changed from the menu, and a person has it too', async () => {
    await settings.choose('Office', 'Move up');
    await expect(settings.rows).toHaveText([/Office/, /Employee number/]);
    await expect(settings.actions('Office')).toBeFocused();
    await atEverySize(page, async () => {
      await expect(settings.rows).toHaveCount(2);
    });
    const people = new PeoplePage(page);
    await people.openPerson(FIXTURES.plain);
    await expect(
      people.section('Details').getByText('Empty: Office, Employee number'),
    ).toBeVisible();
  });
});

test('an order is not saved over a change of another admin', async ({
  page,
  request,
  signInAs,
}) => {
  const settings = new PeopleFieldsPage(page);
  const token = await signInAs('admin');
  const field = (n: number, name: string) => ({
    ...{ id: `cccccccc-0000-4000-8000-00000000000${n}`, about: 'person' as const, name },
    ...{ kind: 'text' as const, options: [], isUnique: false, managersSee: false, revision: 0 },
  });
  const have = (...fields: ReturnType<typeof field>[]) =>
    controlPeople(request, token, { op: 'ownFields', fields, values: {} });
  await have(field(1, 'First'), field(2, 'Second'));
  await settings.open();
  await expect(settings.rows).toHaveCount(2);
  await have(field(1, 'First'), field(2, 'Second'), field(3, 'Third'));
  await settings.choose('Second', 'Move up');
  await expect(settings.main.getByRole('alert')).toContainText('Someone else changed your fields');
  await expect(settings.rows).toHaveText([/First/, /Second/, /Third/]);
});

test('whoever does not manage the company has no way to its fields', async ({ page, signInAs }) => {
  const settings = new PeopleFieldsPage(page);
  await signInAs('manager');
  await settings.open();
  await expect(settings.heading).toHaveCount(0);
  await expect(page.getByText('You do not have access to this page')).toBeVisible();
});
