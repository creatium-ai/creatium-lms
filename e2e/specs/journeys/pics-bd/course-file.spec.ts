import { expect, test } from '../../../fixtures/learner';
import { controlCourseFile } from '../../../helpers/course-file-api';
import { noMockApi } from '../../../helpers/mock-api';
import { aZip } from '../../../helpers/zip-files';
import { CourseFilePage } from '../../../pages/course-file-page';
import { takePicture } from './take-picture';

test.skip(noMockApi, 'signs in through the mock API');

test('pictures of a look into a course file before the draft', async ({
  page,
  request,
  signInAs,
}, testInfo) => {
  const file = new CourseFilePage(page);
  await controlCourseFile(request, await signInAs('author'), {
    toolsLeftOut: [{ module: 'Practice', title: 'Ask the tool' }],
  });
  await file.open();
  await expect(file.button('Choose a file')).toBeVisible();
  await takePicture(page, 'course-file-1-choose');
  await file.choose(await aZip(testInfo, 'fire.zip', ['course.json', 'pages/1.json']));
  await expect(file.heading('The file is good')).toBeVisible();
  await expect(file.button('Make a draft')).toBeVisible();
  await takePicture(page, 'course-file-2-what-is-in-it');
});
