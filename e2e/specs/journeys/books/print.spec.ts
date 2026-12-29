import { bookDoc } from '@open-lms/contracts';
import { expect, test } from '../../../fixtures/learner';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';

test('print loads a picture far below the fold in an unopened chapter', async ({
  page,
  signInAs,
}) => {
  await signInAs('book-learner');
  const pictureId = '11111111-1111-4111-8111-111111111111';
  const book = bookDoc([
    {
      id: 'leaves',
      title: 'Leaves',
      level: 1,
      content: Array.from({ length: 160 }, () => ({
        type: 'paragraph' as const,
        content: [{ type: 'text' as const, text: 'Look at the leaves.' }],
      })),
    },
    {
      id: 'bark',
      title: 'Bark',
      level: 1,
      content: [{ type: 'image', attrs: { pictureId, alt: 'Oak bark' } }],
    },
  ]);
  let requests = 0;
  await page.route('**/pictures/' + pictureId + '*', (route) => {
    requests++;
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="30"><rect width="80" height="30" fill="brown"/></svg>',
    });
  });
  await page.route('**/launch*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), page: book } });
  });
  await page.goto('/courses/' + MODULE_COURSES.book + '/items/' + itemId('book', 1));
  await expect(page.getByRole('heading', { name: '1 Leaves' })).toBeVisible();
  const picture = page.getByAltText('Oak bark');
  await expect(picture).toHaveCount(0);
  expect(requests).toBe(0);
  await page.emulateMedia({ media: 'print' });
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await expect
    .poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBe(80);
  await expect(picture).toBeVisible();
});
