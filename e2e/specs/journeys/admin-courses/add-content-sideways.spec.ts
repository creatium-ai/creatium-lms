import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');

test('adding content fills a phone on its side at every step', async ({ page, signInAs }) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await signInAs('author');
  await modules.open(COURSES.divided);
  await modules.addItemTo(D.practice).click();

  const expectFilled = async (step: string): Promise<void> => {
    for (const size of [
      { width: 844, height: 390 },
      { width: 667, height: 375 },
    ]) {
      await page.setViewportSize(size);
      await expect
        .poll(() => courses.dialog.boundingBox(), `${step} at ${size.width}`)
        .toEqual({ x: 0, y: 0, ...size });
    }
  };
  await expect(courses.tile('Coach')).toBeVisible();
  await expectFilled('the kinds');
  await courses.tile('From the library').click();
  await expect(courses.dialogButton('Back')).toBeVisible();
  await expectFilled('the library');
  await courses.dialogButton('Back').click();
  await courses.tile('File').click();
  await expect(courses.dialogButton('Back')).toBeVisible();
  await expectFilled('a file');
});
