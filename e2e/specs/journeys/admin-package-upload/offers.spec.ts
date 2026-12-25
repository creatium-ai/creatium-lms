import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { controlPackages } from '../../../helpers/packages-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { LIBRARY_PATH, LibraryPage } from '../../../pages/library-page';
import { ModulesPage } from '../../../pages/modules-page';
import { PackageUploadPage } from '../../../pages/package-upload-page';

test.skip(noMockApi, 'signs in through the mock API');

const INSTALLS = [
  { name: 'takes packages', isOffered: true, empty: 'Add a page, PDF, video or package.' },
  { name: 'takes no packages', isOffered: false, empty: 'Add a page, PDF or video.' },
];

for (const { name, isOffered, empty } of INSTALLS) {
  test(`an LMS that ${name} ${isOffered ? 'offers' : 'does not offer'} to upload one`, async ({
    page,
    request,
    signInAs,
  }) => {
    const modules = new ModulesPage(page);
    const library = new LibraryPage(page);
    const { courses } = modules;
    const count = isOffered ? 1 : 0;
    const token = await signInAs('author');
    const code = isOffered ? null : 'content_unavailable';
    await controlPackages(request, token, { op: 'refuse', code });

    await test.step('when a lesson is added to a new course', async () => {
      await courses.startCourse('Working safely at height');
      await expect(courses.main.getByText(empty)).toBeVisible();
      await courses.startItem();
      await expect(courses.dialog.getByRole('radio', { name: 'A video file' })).toBeVisible();
      await expect(courses.dialog.getByRole('radio', { name: /package/ })).toHaveCount(count);
      await expectSound(page);
    });

    await test.step('in the library', async () => {
      await library.open();
      await library.button('Add to library').click();
      await expect(library.choice('Upload a video')).toBeVisible();
      await expect(library.choice('Upload a package')).toHaveCount(count);
      await expectSound(page);
    });

    await test.step('on a course that is a package, which stays as it is', async () => {
      await courses.openCourse(COURSES.packaged);
      await expect(courses.heading('Working at height')).toBeVisible();
      await expect(courses.link('Replace the package')).toHaveCount(count);
      await expectSound(page);
    });

    await test.step('at the address of the upload, which a bookmark still opens', async () => {
      const off = courses.main.getByText('Packages are not set up on this LMS');
      await new PackageUploadPage(page).open(COURSES.empty);
      await expect(courses.heading('Upload a package')).toBeVisible();
      await expect(off).toHaveCount(1 - count);
      await expect(page.getByRole('button', { name: 'Choose a file' })).toHaveCount(count);
      await expectSound(page);

      await courses.open(`${LIBRARY_PATH}/package`);
      await expect(courses.heading('Uploaded package')).toBeVisible();
      await expect(off).toHaveCount(1 - count);
      await expect(page.getByRole('button', { name: 'Next: choose the file' })).toHaveCount(count);
      await expectSound(page);
    });
  });
}
