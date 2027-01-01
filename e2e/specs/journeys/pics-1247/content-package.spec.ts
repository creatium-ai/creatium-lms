import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { controlPackages } from '../../../helpers/packages-api';
import { aZip, SCORM } from '../../../helpers/zip-files';
import { COURSE_IDS } from '../../../mock-api/courses';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';
import { PackagePage } from '../../../pages/package-page';
import { PackageUploadPage } from '../../../pages/package-upload-page';
import { LOOKS } from './looks';
import { takePicture } from './take-picture';

/** What the mock API says every package calls itself. */
const LESSON = 'Working at height, the basics';

test.skip(noMockApi, 'signs in through the mock API');

test('pictures of an author who imports an IMS package', async ({
  page,
  signInAs,
  request,
}, testInfo) => {
  const modules = new ModulesPage(page);
  const upload = new PackageUploadPage(page, 'dialog');
  const token = await signInAs('author');
  await controlPackages(request, token, { op: 'pages', on: true });
  await modules.open(COURSES.divided);
  await modules.startPackage(D.basics);
  await expect(upload.text(/cmi5 or IMS content/)).toBeVisible();
  await takePicture(page, 'ims-1-choose-a-file');

  await upload.choose(await aZip(testInfo, 'working-at-height.zip', SCORM));
  await expect(upload.done).toBeVisible();
  await expect(upload.text('Content package, 48 files, 12 MB unpacked')).toBeVisible();
  await takePicture(page, 'ims-2-added');

  await modules.courses.dialogButton('Done').click();
  const item = modules.item(LESSON);
  await expect(item).toContainText('Content package');
  await takePicture(page, 'ims-3-in-the-course', item);
});

for (const { look, theme } of LOOKS) {
  test(`pictures of a learner in an IMS package in ${look}`, async ({
    page,
    signInAs,
    request,
  }) => {
    const learner = new PackagePage(page);
    const menu = learner.main.getByRole('navigation', { name: 'Pages' });
    const heading = (name: string) => learner.lesson.getByRole('heading', { name });
    await pickTheme(request, await signInAs('it-admin'), theme);
    await signInAs('package-learner');
    await learner.openCourse(COURSE_IDS.siteRules);
    const start = learner.button('Start the course');
    await expect(start).toBeVisible();
    await takePicture(page, `ims-4-start-${look}`, start);

    await start.click();
    await expect(heading('Bring your badge')).toBeVisible();
    await takePicture(page, `ims-5-first-page-${look}`, menu);

    await menu.getByRole('button', { name: 'Where to park' }).click();
    await expect(heading('Park behind the hall')).toBeVisible();
    await takePicture(page, `ims-6-other-page-${look}`, menu);
  });
}
