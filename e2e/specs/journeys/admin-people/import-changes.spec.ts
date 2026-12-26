import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { controlPeople } from '../../../helpers/people-api';
import { expectSound } from '../../../helpers/sound';
import { FIXTURES } from '../../../mock-api/people-data';
import { PeopleImportPage } from '../../../pages/people-import-page';
import { PeoplePage } from '../../../pages/people-page';

const CHANGES = 'People to change';
const REFUSED = "Lines that can't be used";
/** Four who are here, one who left, one the directory keeps, and someone new. */
const FILE = [
  'email,name,team,role',
  'GRACE.MBEKI@example.org,Grace M. Mbeki,Sales,Manager',
  'h.lindqvist@example.org,Hanna Lindqvist,,',
  'ben.carter@example.org,,Support,',
  'farid.haddad@example.org,Farid Haddad,,Creator',
  'elena.petrova@example.org,Elena Petrova,,',
  'aiko.tanaka@example.org,Somebody Else,,',
  'noor.halim@example.org,Noor Halim,Sales,',
].join('\r\n');
const AIKO = '22222222-2222-4222-8222-000000000130';

test.skip(noMockApi, 'signs in through the mock API');

test('an admin sees each change before it is made, and the same file then changes nothing', async ({
  page,
  signInAs,
  request,
}) => {
  const people = new PeoplePage(page);
  const file = new PeopleImportPage(page);
  const token = await signInAs('admin');
  await controlPeople(request, token, {
    op: 'edit',
    id: AIKO,
    patch: { source: 'scim' },
  });
  await file.open();
  await expect(file.updateToo).not.toBeChecked();
  await expect(file.updateToo).toHaveAccessibleDescription(/An empty cell changes nothing/);
  await file.updateToo.check();

  await test.step('the check says what becomes of each', async () => {
    await file.choose(FILE);
    await expect(file.heading('people.csv')).toBeFocused();
    await expect(file.counts).toHaveText([
      '1 new',
      '3 to change',
      '1 unchanged',
      "2 can't be used",
    ]);
    await expect(file.main.getByRole('status')).toHaveText(
      "1 new, 3 to change, 1 unchanged, 2 can't be used",
    );
    await expect(file.lines(CHANGES)).toHaveText([
      /Line 2.*Grace Mbeki.*Name: Grace Mbeki.*Grace M\. Mbeki.*Team: no team.*Sales.*Role: Learner.*Manager/,
      /Line 3.*h\.lindqvist@example\.org.*Name: no name.*Hanna Lindqvist/,
      /Line 4.*ben\.carter@example\.org.*Team: no team.*Support/,
    ]);
    await expect(file.lines(REFUSED)).toHaveText([
      /Line 6.*deactivated/,
      /Line 7.*A directory keeps their name or team/,
    ]);
    await expect(file.main.getByText(/open invite, it stops working/)).toBeVisible();
    await expectSound(page);
  });

  await test.step('they are changed, and the result says how many', async () => {
    await file.button('Add 1 person, change 3, leave out 2 lines').click();
    await expect(file.heading('1 person added, 3 changed')).toBeFocused();
    await expect(
      file.main.getByText('1 person was left unchanged. 2 lines were left out.'),
    ).toBeVisible();
    await expectSound(page);
  });

  await test.step('the same file again has nothing to do', async () => {
    await file.button('Import another file').click();
    await file.choose(FILE);
    await expect(file.counts).toHaveText([
      '0 new',
      '0 to change',
      '5 unchanged',
      "2 can't be used",
    ]);
    await expect(
      file.main.getByText('There is nobody in this file to add or change.'),
    ).toBeVisible();
    await expect(file.button(/^(?:Import|Add|Change) /)).toHaveCount(0);
  });

  await test.step('someone who has one team is moved, and that is shown first', async () => {
    await file.button('Choose another file').click();
    await file.choose('email,team\ngrace.mbeki@example.org,Support');
    await expect(file.lines(CHANGES)).toHaveText([/Team: Sales.*Support/]);
    await expect(file.main.getByText(/loses the courses they have only through/)).toBeVisible();
    // The result reads the people again. Leaving before that is done would cut it off.
    const isRead = page.waitForEvent('requestfinished', (sent) => /[?&]_rsc=/.test(sent.url()));
    await file.button('Change 1 person').click();
    await expect(file.heading('1 person changed')).toBeFocused();
    await isRead;
  });

  await test.step('the list shows the new name and role', async () => {
    await people.openList();
    await people.search.fill('grace m. mbeki');
    await expect(people.people).toHaveCount(1);
    await expect(people.results).toContainText('Manager');
  });
});

test('someone changed by another admin after the check stops the import', async ({
  pageExpecting,
  signInAs,
  request,
}) => {
  const page = await pageExpecting([/HTTP 409: .*\/admin-api\/people\/import/, /status of 409/]);
  const file = new PeopleImportPage(page);
  const token = await signInAs('admin');
  await file.open();
  await file.updateToo.check();
  await file.choose('email,name\ngrace.mbeki@example.org,Grace M. Mbeki');
  await expect(file.button('Change 1 person')).toBeVisible();
  const patch = { displayName: 'Grace by hand' };
  await controlPeople(request, token, { op: 'edit', id: FIXTURES.plain, patch });

  await file.button('Change 1 person').click();
  await expect(file.heading('people.csv was not imported')).toBeFocused();
  await expect(file.main.getByText(/was changed after the check, so nothing was/)).toBeVisible();
  await expectSound(page);
  await file.button('Check the file again').click();
  await expect(file.lines(CHANGES)).toHaveText([/Name: Grace by hand.*Grace M\. Mbeki/]);
});

test('the changes fit every size', async ({ page, signInAs }) => {
  test.slow();
  const file = new PeopleImportPage(page);
  await signInAs('admin');
  await file.open();
  await file.updateToo.check();
  const long = 'Wolfeschlegelsteinhausenbergerdorff'.repeat(5);
  const more = `mateo.silva@example.org,${long},Help desk,Manager\r\nnew.person@example.org,,,\r\nx,,,`;
  await file.choose(`${FILE}\r\n${more}`);
  // Too long for one line of the smallest phone, where it was cut.
  const add = file.button('Add 2 people, change 5, leave out 2 lines');
  await atEverySize(page, async () => {
    await expect(file.lines(CHANGES)).toHaveCount(5);
    const box = await add.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  });
});
