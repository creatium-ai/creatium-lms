import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectOneTextStart } from '../../../helpers/text-start';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED } from '../../../mock-api/modules-data';
import { GroupsPage } from '../../../pages/groups-page';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');

// Under each other, a field of one line and a text box have their text on one line down the form.
test('a new group: name and description', async ({ page, signInAs }) => {
  const groups = new GroupsPage(page);
  await signInAs('it-admin');
  await groups.openNew();
  await expectOneTextStart(groups.field('Name'), groups.field('Description'));
  await expectSound(page);
});

test('a lesson of a course: title and description', async ({ page, signInAs }) => {
  const modules = new ModulesPage(page);
  const { dialog } = modules.courses;
  await signInAs('author');
  await modules.open(COURSES.divided);
  await modules.choose(modules.itemMenu(DIVIDED.welcome), 'Change');
  await expectOneTextStart(
    dialog.getByRole('textbox', { name: 'Title' }),
    dialog.getByRole('textbox', { name: 'Description' }),
  );
  await expect(dialog).toBeVisible();
  await expectSound(page);
});
