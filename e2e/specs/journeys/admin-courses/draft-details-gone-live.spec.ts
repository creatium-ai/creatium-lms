import type { APIRequestContext, Page, TestInfo } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectClearOfTabs } from '../../../helpers/clear-of-tabs';
import { courseRequests, publishElsewhere } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { EDGE_SIZES, SIZES } from '../../../helpers/sizes';
import { expectSound } from '../../../helpers/sound';
import { aZip, SCORM } from '../../../helpers/zip-files';
import { COURSES_PATH } from '../../../pages/courses-page';
import { ModulesPage } from '../../../pages/modules-page';
import { PackageUploadPage } from '../../../pages/package-upload-page';

const NAME = 'Working safely at height';
const NEW_NAME = 'QA review • Safe handling update';
const RECOVERED_LIVE = 'This course was published since it was added.';

test.skip(noMockApi, 'signs in through the mock API');

interface Others {
  page: Page;
  request: APIRequestContext;
  token: string;
  testInfo: TestInfo;
}

/** A package saves the draft of a new course. It is published before the author goes on. */
async function draftGoesLive(upload: PackageUploadPage, others: Others): Promise<void> {
  const { courses } = upload;
  const { page, request, token, testInfo } = others;
  await courses.startCourse(NAME);
  await new ModulesPage(page).startPackage('Module 1');
  await upload.choose(await aZip(testInfo, 'height.zip', SCORM));
  await expect(upload.done).toBeVisible();
  await courses.dialogButton('Done').click();
  const log = await courseRequests(request, token);
  const id = log.join('\n').match(/PUT \/courses\/([^/]+)\/modules/)?.[1] ?? '';
  await publishElsewhere(request, token, id);
}

test('a new name for a draft that someone else published is saved on purpose', async ({
  page,
  request,
  signInAs,
}, testInfo) => {
  const upload = new PackageUploadPage(page, 'dialog');
  const { courses } = upload;
  await page.setViewportSize(
    testInfo.project.use.isMobile ? { width: 390, height: 844 } : { width: 1272, height: 716 },
  );
  const token = await signInAs('author');
  const patches = async () =>
    (await courseRequests(request, token)).filter((line) => line.startsWith('PATCH /courses/'));

  await test.step('a package saves the draft, and someone else publishes it', async () => {
    await draftGoesLive(upload, { page, request, token, testInfo });
  });

  const message = courses.main.getByRole('alert').filter({ hasText: RECOVERED_LIVE });
  const before = (await patches()).length;
  await test.step('saving another name says so, and learners still have the old one', async () => {
    await courses.button('Back').click();
    // As a person does. A press soon after the last one, with none elsewhere, is a double tap.
    await courses.field('Course name').click();
    await courses.field('Course name').fill(NEW_NAME);
    await courses.button('Next: add content').click();
    await courses.heading(NEW_NAME).click();
    await courses.toPreview(NEW_NAME);
    await courses.button('Save as draft').click();
    await expect(message).toContainText('Learners will see your changes when you save.');
    await expect(message).toBeFocused();
    expect(await patches()).toHaveLength(before);
    await expectClearOfTabs(message);
    await expectSound(page);
  });

  await test.step('the published status can be read above the save button', async () => {
    const status = courses.main.getByText('Published', { exact: true });
    const save = courses.button('Save live changes');
    await expect(status).toHaveCount(1);
    await expect(status).toBeInViewport({ ratio: 1 });
    await expect(save).toBeInViewport({ ratio: 1 });
    const statusBox = await status.boundingBox();
    const saveBox = await save.boundingBox();
    expect(statusBox && saveBox && statusBox.y + statusBox.height <= saveBox.y).toBe(true);
  });

  await test.step('it can be read at every size', async () => {
    const before = page.viewportSize();
    for (const size of [...SIZES, ...EDGE_SIZES]) {
      await page.setViewportSize(size);
      await expect(message).toBeVisible();
      await expectNoHorizontalOverflow(page);
    }
    await page.setViewportSize(before ?? { width: 1280, height: 720 });
  });

  await test.step('saving again is on purpose', async () => {
    await courses.button('Save live changes').click();
    await expect(page).toHaveURL(new RegExp(`${COURSES_PATH}/[^/?]+$`));
    await expect(courses.heading(NEW_NAME)).toBeVisible();
    await expect(courses.main.getByText('Changes saved. Learners can see them now.')).toBeVisible();
    expect(await patches()).toHaveLength(before + 1);
  });
});

test('a picture for a draft that someone else published is sent on purpose', async ({
  page,
  request,
  signInAs,
}, testInfo) => {
  const upload = new PackageUploadPage(page, 'dialog');
  const { courses } = upload;
  const token = await signInAs('author');
  const pictures = async () =>
    (await courseRequests(request, token))
      .filter((line) => /^PUT .*\/picture/.test(line))
      .map((line) => line.split('?')[1]);

  await draftGoesLive(upload, { page, request, token, testInfo });
  await courses.button('Back').click();
  const picture = await page.screenshot();
  await courses.openCovers();
  await courses.uploadCover(picture);
  await expect(courses.covers.getByRole('radio', { name: 'Your own picture' })).toBeChecked();
  await courses.button('Next: add content').click();
  await courses.heading(NAME).click();
  await courses.toPreview(NAME);

  await courses.button('Save as draft').click();
  const message = courses.main.getByRole('alert').filter({ hasText: RECOVERED_LIVE });
  await expect(message).toContainText('Learners will see your changes when you save.');
  await expect(message).toBeFocused();
  expect(await pictures()).toEqual([]);
  await expectClearOfTabs(message);
  await expectSound(page);

  await courses.button('Save live changes').click();
  await expect(page).toHaveURL(new RegExp(`${COURSES_PATH}/[^/?]+$`));
  await expect(courses.heading(NAME)).toBeVisible();
  await expect(courses.main.getByText('Changes saved. Learners can see them now.')).toBeVisible();
  expect(await pictures()).toEqual(['wasPublished=true']);
  await expect.poll(() => courses.pictureIn(courses.main)).toMatch(/\/picture\?v=/);
});
