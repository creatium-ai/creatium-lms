import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';

/** All of it in the window: a browser's rounding can leave a hair of it out. */
const WHOLE = 0.99;

test.skip(noMockApi, 'signs in through the mock API');

// Only a real browser shows this: its parser takes a space in a host, and the server's does not.
test('a lesson address is refused in the dialog, with the reason', async ({ page, signInAs }) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await signInAs('author');
  await modules.open(COURSES.divided);
  await courses.startItem(D.practice);
  const address = courses.dialogField('Link');

  await address.fill('http:// bad host');
  await courses.dialogButton('Add web page').click();
  await expect(courses.dialog.getByText(/Give a full address/)).toBeVisible();

  await address.fill(`https://learn.example.org/${'a'.repeat(3000)}`);
  await courses.dialogButton('Add web page').click();
  await expect(courses.dialog.getByText(/This address is too long/)).toBeVisible();
});

test('a long lesson address leaves the button that adds it in the window', async ({
  page,
  signInAs,
}) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await signInAs('author');
  await modules.open(COURSES.divided);
  await courses.startItem(D.practice);

  await courses.dialogField('Link').fill(`https://learn.example.org/${'a'.repeat(300)}`);

  await expect(courses.dialogButton('Add web page')).toBeInViewport({ ratio: WHOLE });
});
