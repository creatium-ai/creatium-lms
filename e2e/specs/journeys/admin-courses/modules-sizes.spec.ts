import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { MANY_MODULES } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';

const LONG = 240_000;
const OWN_SIZES = 'sets its own sizes';

test.skip(noMockApi, 'signs in through the mock API');

test('fifty modules and the longest names fit every size', async ({ page, signInAs, isMobile }) => {
  test.skip(isMobile, OWN_SIZES);
  test.setTimeout(LONG);
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await signInAs('admin');
  await modules.open(COURSES.manyModules);
  await expect(modules.name(MANY_MODULES)).toBeAttached();
  await expect(courses.button('New module')).toBeDisabled();
  await expect(courses.main.getByText('A course holds up to 50 modules.')).toBeVisible();
  await atEverySize(page, async () => {
    await expect(modules.moduleRow(1).getByRole('button').first()).toBeVisible();
  });

  await courses.openCourse(COURSES.manyModules);
  const curriculum = courses.main.getByRole('region', { name: 'Curriculum' });
  await atEverySize(page, () => expect(curriculum).toBeVisible());
  await courses.openTab('Details');
  await atEverySize(page, () => expect(courses.details).toBeVisible());
});

test('one of fifty modules is found by typing its name', async ({ page, signInAs }) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await signInAs('admin');
  await modules.open(COURSES.manyModules);
  await modules.choose(modules.itemMenu('Page 2'), 'Move to another module');
  await courses.dialog.getByRole('button', { name: /^Module/ }).click();
  await page.getByRole('combobox', { name: 'Search' }).fill('Part 50');
  // Playwright scrolls the page behind the dialog on a second try, which nobody using it can. The
  // list then moves between the press and the release, and nothing is chosen.
  await courses.option('Module 50: Part 50').click({ scroll: 'none' });
  await courses.dialogButton('Move').click();
  await expect(modules.moduleRow(MANY_MODULES)).toContainText('Page 2');
});

test('the content page and its dialogs fit every size', async ({ page, signInAs, isMobile }) => {
  test.skip(isMobile, OWN_SIZES);
  test.setTimeout(LONG);
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await signInAs('author');
  await modules.open(COURSES.divided);
  await modules.name(1).fill('Before you start');
  // While something is not saved, the way to save it stays on the screen.
  await atEverySize(page, () => expect(modules.next).toBeInViewport());

  await modules.addItemTo('Practice').click();
  // On a low screen the cross makes room for the button beside the title.
  const wayOut = courses.dialogButton('Close').or(courses.dialogButton('Cancel')).first();
  await atEverySize(page, () => expect(wayOut).toBeInViewport());
  await courses.tile('From the library').click();
  await expect(courses.dialog.getByRole('listitem').first()).toBeVisible();
  await atEverySize(page, () => expect(modules.leaveLibrary('Cancel')).toBeInViewport());
  await modules.leaveLibrary('Cancel').click();

  await courses.startItem('Practice', 'Video');
  await courses.dialogField('Link').fill('https://media.example.org/tour.mp4');
  await courses.dialogButton('Change').click();
  await atEverySize(page, () => expect(courses.dialogButton('Add video')).toBeInViewport());
});
