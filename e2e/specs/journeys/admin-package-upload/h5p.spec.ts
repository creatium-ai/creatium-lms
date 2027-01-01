import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { aZip, H5P } from '../../../helpers/zip-files';
import { ModulesPage } from '../../../pages/modules-page';
import { PackageUploadPage } from '../../../pages/package-upload-page';

test.skip(noMockApi, 'signs in through the mock API');

test('an author adds an .h5p file as a lesson, and sees what it is', async ({
  page,
  signInAs,
}, testInfo) => {
  const upload = new PackageUploadPage(page, 'dialog');
  const { courses } = upload;
  const modules = new ModulesPage(page);
  await signInAs('author');
  await courses.startCourse('Working safely at height');
  await modules.startPackage('Module 1');
  await upload.choose(await aZip(testInfo, 'fire quiz.h5p', H5P));
  await expect(upload.done).toBeFocused();
  await expect(upload.text(/^Interactive content \(H5P\), 48 files/)).toBeVisible();
  await expectSound(page);

  await courses.dialogButton('Done').click();
  await courses.toPreview('Working safely at height');
  await expect(courses.details.getByText('Interactive content (H5P)')).toBeVisible();
  await expect(courses.main.getByText(/reports that the learner has finished/)).toBeVisible();
});
