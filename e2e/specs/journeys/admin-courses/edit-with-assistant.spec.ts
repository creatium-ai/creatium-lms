import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { chooseAssistants, controlMcp } from '../../../helpers/mcp-api';
import { noMockApi } from '../../../helpers/mock-api';
import { linesOf } from '../../../helpers/one-line';
import { expectSound } from '../../../helpers/sound';
import { expectDrawnAtTouchSize } from '../../../helpers/targets';
import { COURSES, GENERATED_IDS } from '../../../mock-api/courses-data';
import { MOCK_API_PORT } from '../../../mock-api/personas';
import { ConnectAssistantDialog } from '../../../pages/connect-assistant-dialog';
import { CoursesPage } from '../../../pages/courses-page';

const DRAFT = GENERATED_IDS[0] ?? '';
const EXAMPLE = 'Make lesson 2 of “Discovery calls, part 1” shorter';
const LEAD = 'Connect once, then ask for changes. Publishing stays here.';
const LEAD_LIVE = 'Connect once, then ask for changes. Each one waits here until you press Apply.';
const LINK = 'https://learn.example.org/mcp';
const BOTH = { chatgpt: true, claude: true, write: true };
const WIDTHS = [390, 768, 1280];

test.skip(noMockApi, 'signs in through the mock API');

test('an author learns how to edit a draft with an assistant', async ({
  page,
  context,
  request,
  signInAs,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const connect = new ConnectAssistantDialog(page);
  const courses = new CoursesPage(page);
  await chooseAssistants(request, await signInAs('author'), BOTH);
  await courses.openCourse(DRAFT);
  await expect(connect.way).toHaveText('Edit with Claude or ChatGPT');
  await expectDrawnAtTouchSize(connect.way, 'the way to an assistant');
  await expectSound(page);

  await test.step('three steps, about this course', async () => {
    await connect.open();
    await expect(connect.steps).toHaveCount(3);
    await expect(connect.dialog.getByText(LINK)).toBeVisible();
    await expect(connect.dialog.getByText(LEAD)).toBeVisible();
    await expectSound(page);
  });

  for (const [name, text] of [
    ['Copy link', LINK],
    ['Copy', EXAMPLE],
  ] as const) {
    await test.step(`"${name}" copies, and says so`, async () => {
      await connect.button(name).click();
      await expect(connect.dialog.getByRole('status').filter({ hasText: 'Copied' })).toHaveCount(1);
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);
      await expect(connect.button(name)).toBeVisible();
    });
  }
});

test('the dialog is opened, read and closed with the keyboard', async ({
  page,
  request,
  signInAs,
}) => {
  const connect = new ConnectAssistantDialog(page);
  await chooseAssistants(request, await signInAs('author'), BOTH);
  await new CoursesPage(page).openCourse(DRAFT);
  await expect(async () => {
    await connect.way.press('Enter');
    await expect(connect.dialog).toBeVisible({ timeout: 500 });
  }).toPass();
  for (const name of ['Close', 'Copy link', 'Copy', 'Done']) {
    await page.keyboard.press('Tab');
    await expect(connect.button(name)).toBeFocused();
  }
  await page.keyboard.press('Escape');
  await expect(connect.dialog).toBeHidden();
  await expect(connect.way).toBeFocused();
});

test('the steps are drawn in line', async ({ page, request, signInAs, isMobile }) => {
  test.skip(isMobile, 'sets its own window size');
  const connect = new ConnectAssistantDialog(page);
  await chooseAssistants(request, await signInAs('author'), BOTH);
  await new CoursesPage(page).openCourse(DRAFT);
  await connect.open();
  for (const width of WIDTHS) {
    await test.step(`${width} px`, async () => {
      await page.setViewportSize({ width, height: 860 });
      for (const off of await connect.numbersOffLine()) {
        expect(off, 'number and title').toBeLessThan(1);
      }
      const [link, example] = await Promise.all(
        ['Copy link', 'Copy'].map((name) => connect.button(name).boundingBox()),
      );
      expect(link!.width).toBeGreaterThanOrEqual(112);
      expect(Math.abs(link!.width - example!.width), 'equally wide').toBeLessThan(0.5);
      if (width < 600) {
        const field = await connect.dialog.getByText(LINK).boundingBox();
        expect(Math.abs(link!.width - field!.width), 'as wide as its field').toBeLessThan(0.5);
      }
      const ends = [link!, example!].map(({ x, width: wide }) => x + wide);
      expect(Math.abs(ends[0]! - ends[1]!), 'right edges').toBeLessThan(0.5);
    });
  }
});

test('the ways to edit share a line, under the heading on a phone', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  test.skip(isMobile, 'sets its own window size');
  const connect = new ConnectAssistantDialog(page);
  const courses = new CoursesPage(page);
  await chooseAssistants(request, await signInAs('author'), BOTH);
  await courses.openCourse(DRAFT);
  const parts = [
    courses.main.getByRole('heading', { name: 'Curriculum' }),
    connect.way,
    courses.link('Edit content'),
  ];
  for (const [width, under] of [
    [360, true],
    [390, true],
    [768, false],
    [1280, false],
  ] as const) {
    await test.step(`${width} px`, async () => {
      await page.setViewportSize({ width, height: 860 });
      await expect(async () => {
        const boxes = await Promise.all(parts.map((part) => part.boundingBox()));
        const [heading, way, edit] = boxes.map((box) => box!.y + box!.height / 2);
        expect(Math.abs(way! - edit!), 'the two ways').toBeLessThan(1);
        expect(way! - heading! > 20, 'under the heading').toBe(under);
        expect(await linesOf(connect.way)).toEqual([1]);
      }).toPass({ timeout: 5000 });
      for (const way of parts.slice(1)) {
        await expect(way).toHaveCSS('font-size', under ? '13px' : '14px');
      }
    });
  }
});

test('a course and its dialog fit every window, also with a very long name', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  test.skip(isMobile, 'sets its own window size');
  test.slow();
  const connect = new ConnectAssistantDialog(page);
  const token = await signInAs('author');
  await chooseAssistants(request, token, BOTH);
  const title = `The “${'Donaudampfschifffahrtsgesellschaft'.repeat(3)}” way`;
  const renamed = await request.patch(`http://localhost:${MOCK_API_PORT}/courses/${DRAFT}`, {
    headers: { authorization: `Bearer ${token}` },
    data: { title },
  });
  expect(renamed.ok()).toBe(true);
  await new CoursesPage(page).openCourse(DRAFT);
  await atEverySize(page, () => expect(connect.way).toBeVisible());
  await connect.open();
  await atEverySize(page, async () => {
    await expect(connect.button('Done')).toBeInViewport({ ratio: 1 });
    const { scroll, client } = await connect.dialog.evaluate((all) => ({
      scroll: all.scrollWidth,
      client: all.clientWidth,
    }));
    expect(scroll, 'nothing is cut off at the side').toBeLessThanOrEqual(client);
  });
});

test('only an assistant that is on is named, and none leaves no link', async ({
  page,
  request,
  signInAs,
}) => {
  const connect = new ConnectAssistantDialog(page);
  const courses = new CoursesPage(page);
  const token = await signInAs('author');
  const edit = courses.link('Edit content');
  await chooseAssistants(request, token, { ...BOTH, chatgpt: false });
  await courses.openCourse(DRAFT);
  await expect(connect.way).toHaveText('Edit with Claude');
  await connect.open();
  await expect(connect.dialog.getByText(/ChatGPT/)).toHaveCount(0);

  await test.step('the company does not let them change drafts', async () => {
    await chooseAssistants(request, token, { ...BOTH, write: false });
    await courses.openCourse(DRAFT);
    await expect(edit).toBeVisible();
    await expect(connect.way).toHaveCount(0);
  });

  await test.step('assistants are off for the company', async () => {
    await chooseAssistants(request, token, { ...BOTH, enabled: false });
    await courses.openCourse(DRAFT);
    await expect(edit).toBeVisible();
    await expect(connect.way).toHaveCount(0);
  });

  await test.step('they are off on the server', async () => {
    await chooseAssistants(request, token, { ...BOTH, enabled: true });
    await controlMcp(request, token, { serverEnabled: false });
    await courses.openCourse(DRAFT);
    await expect(edit).toBeVisible();
    await expect(connect.way).toHaveCount(0);
  });
});

test('for a published course the dialog says that a change waits', async ({
  page,
  request,
  signInAs,
}) => {
  const connect = new ConnectAssistantDialog(page);
  await chooseAssistants(request, await signInAs('author'), BOTH);
  await new CoursesPage(page).openCourse(COURSES.manyModules);
  await connect.open();
  await expect(connect.dialog.getByText(LEAD_LIVE)).toBeVisible();
});
