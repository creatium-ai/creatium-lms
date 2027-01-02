import type { APIRequestContext } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { GENERATED_IDS } from '../../../mock-api/courses-data';
import { MOCK_API_PORT } from '../../../mock-api/personas';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');

// Published and made of modules: its content page is headed by the path to the course.
const COURSE = GENERATED_IDS[1] ?? '';
const API = `http://localhost:${MOCK_API_PORT}/courses`;

// A short draft leaves spare height below its lessons, never between the title and the first module.
for (const size of [
  { width: 390, height: 844 },
  { width: 1440, height: 980 },
]) {
  test(`a saved draft keeps its content near the title at ${size.width} wide`, async ({
    page,
    signInAs,
  }) => {
    await page.setViewportSize(size);
    await signInAs('author');
    const modules = new ModulesPage(page);
    await modules.open(GENERATED_IDS[0] ?? '');
    const next = modules.courses.button('Next: review');
    await expect(next).toBeInViewport({ ratio: 1 });
    const title = await modules.courses.main.getByRole('heading', { level: 1 }).boundingBox();
    const first = await modules.moduleRow(1).boundingBox();
    if (!title || !first) {
      throw new Error('Missing draft title or first module');
    }
    const gap = first.y - (title.y + title.height);
    // Allow for the drag hint on wide screens and the gap between sections.
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThan(96);
    await expectNoHorizontalOverflow(page);
  });
}

for (const width of [768, 1024, 1366]) {
  test(`at ${width} wide the LMS's name is not drawn over the path`, async ({ page, signInAs }) => {
    await page.setViewportSize({ width, height: 800 });
    await signInAs('author');
    await new ModulesPage(page).open(COURSE);
    const name = page.getByText('Your LMS', { exact: true });
    const path = page.getByRole('link', { name: 'Courses', exact: true });
    await expect(name).toBeVisible();
    // The install name is fixed at server start. Stress the same label without changing the server.
    const longName = 'W'.repeat(80);
    await name.evaluate((label, value) => {
      label.textContent = value;
    }, longName);
    await expectNoHorizontalOverflow(page);
    const corner = await page.getByText(longName, { exact: true }).boundingBox();
    const first = await path.boundingBox();
    const isApart =
      !!corner &&
      !!first &&
      (first.y >= corner.y + corner.height || first.x >= corner.x + corner.width);
    expect(isApart).toBe(true);
  });
}

/** A published course of this name, in the data of this one test. */
async function publishedCourse(
  request: APIRequestContext,
  token: string,
  title: string,
): Promise<string> {
  const headers = { authorization: `Bearer ${token}` };
  const link = 'https://learn.example.org/page';
  const content = { kind: 'link', url: link, completionRule: 'on_confirm' };
  const made = await request.post(API, { headers, data: { title, content } });
  const { id } = (await made.json()) as { id: string };
  expect((await request.post(`${API}/${id}/publish`, { headers })).ok()).toBe(true);
  return id;
}

const worded = (length: number): string =>
  'Handling price questions with care '.repeat(8).slice(0, length).trim();

const NAMES = [
  { named: 'a short name', title: 'Giving feedback' },
  { named: 'a name of 60 letters', title: worded(60) },
  { named: 'a name of 190 letters', title: worded(190) },
  { named: 'a name of one very long word', title: 'Donaudampfschiff'.repeat(10) },
];

for (const { named, title } of NAMES) {
  for (const width of [360, 390, 768, 1024, 1366]) {
    test(`at ${width} wide the editor of a course with ${named} fits`, async ({
      page,
      request,
      signInAs,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      const token = await signInAs('author');
      await new ModulesPage(page).open(await publishedCourse(request, token, title));
      await expect(page.getByRole('button', { name: 'Save changes' })).toBeInViewport({ ratio: 1 });
      await expectNoHorizontalOverflow(page);
      const close = await page.getByRole('link', { name: 'Leave this course' }).boundingBox();
      const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('listitem');
      await expect(crumbs).toHaveCount(3);
      for (const crumb of await crumbs.all()) {
        const box = await crumb.boundingBox();
        const isClear =
          !!box &&
          !!close &&
          (box.x + box.width <= close.x ||
            box.y >= close.y + close.height ||
            box.y + box.height <= close.y);
        expect(isClear).toBe(true);
      }
    });
  }
}
