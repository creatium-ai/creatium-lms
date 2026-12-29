import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { chooseAssistants, controlMcp } from '../../../helpers/mcp-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { CONNECT_PATH, ConnectPage } from '../../../pages/connect-page';

const LINK = 'https://learn.example.org/mcp';
const BOTH = { chatgpt: true, claude: true };
const WAY = 'Connect Claude or ChatGPT';
const ALL_OFF = 'Your company has turned off everything your role could use here.';
const NONE = 'Claude and ChatGPT are not available to you here.';

const AGAIN = 'If you connected earlier, connect again so it can change draft courses.';

test.skip(noMockApi, 'signs in through the mock API');

test('a creator connects an assistant from their picture', async ({
  page,
  context,
  request,
  signInAs,
  isMobile,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const connect = new ConnectPage(page);
  await chooseAssistants(request, await signInAs('author'), BOTH);
  await connect.shell.openShell();
  await expect(await connect.menuOf('Mara Voss')).toHaveText([
    'Your account',
    'My learning',
    WAY,
    'Sign out',
  ]);
  await expectSound(page);
  await connect.way.click();
  await expect(page).toHaveURL(new RegExp(`${CONNECT_PATH}$`));
  await expect(connect.shell.heading('Claude and ChatGPT')).toBeVisible();
  await expect(page).toHaveTitle(/^Claude and ChatGPT/);

  await test.step('the link and what to do with it', async () => {
    await expect(connect.card('Connect once').getByText(LINK)).toBeVisible();
    await expect(connect.steps).toHaveText([
      /Copy the link.*ChatGPT or Claude account/,
      /Sign in.*your own account/,
      /Ask.*Which courses are still drafts/,
    ]);
    await page.getByRole('button', { name: 'Copy link' }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(LINK);
  });

  await test.step('only what a creator has, and nothing to switch', async () => {
    await expect(connect.group('Own learning')).toHaveText('5 tools');
    await expect(connect.group('Courses')).toHaveText('3 tools');
    await expect(connect.group('People and teams')).toHaveCount(0);
    await expect(connect.group('Progress and reports')).toHaveCount(0);
    await expect(page.getByRole('switch')).toHaveCount(0);
  });

  await test.step('a group opens with the keyboard to list its tools', async () => {
    if (isMobile) {
      await expectTouchTarget(connect.group('Courses'), 'the button that opens a group');
    }
    await expect(connect.toolsOf('Courses')).toHaveCount(0);
    await connect.group('Courses').press('Enter');
    await expect(connect.toolsOf('Courses')).toHaveText([
      /Find a course, drafts too.*Reads/,
      /Read the modules and lessons of a course.*Reads/,
      /Read a written lesson.*Reads/,
    ]);
    await expectSound(page);
  });
});

test('who makes courses reads that an earlier connection has to be made again for drafts', async ({
  page,
  request,
  signInAs,
}) => {
  const connect = new ConnectPage(page);
  const token = await signInAs('author');
  await chooseAssistants(request, token, BOTH);
  await connect.shell.openShell(CONNECT_PATH);
  await expect(connect.group('Courses')).toHaveText('3 tools');
  await expect(page.getByText(AGAIN)).toHaveCount(0);

  await chooseAssistants(request, token, { ...BOTH, write: true });
  await page.reload();
  await expect(connect.group('Courses')).toHaveText('11 tools');
  await expect(connect.card('Connect once').getByText(AGAIN)).toBeVisible();
  await expectSound(page);
});

test('who may not make courses reads nothing of drafts', async ({ page, request, signInAs }) => {
  const connect = new ConnectPage(page);
  await chooseAssistants(request, await signInAs('manager'), { ...BOTH, write: true });
  await connect.shell.openShell(CONNECT_PATH);
  await expect(connect.card('Connect once')).toBeVisible();
  await expect(page.getByText(AGAIN)).toHaveCount(0);
});

test('with one assistant on, the page names that one only', async ({ page, request, signInAs }) => {
  const connect = new ConnectPage(page);
  await chooseAssistants(request, await signInAs('author'), { chatgpt: true, claude: false });
  await page.goto(CONNECT_PATH);
  await expect(connect.shell.heading('ChatGPT')).toBeVisible();
  await expect(page).toHaveTitle(/^ChatGPT/);
  await expect(connect.card('What ChatGPT can do for you')).toBeVisible();
  await expect(page.getByRole('main').getByText('Claude', { exact: false })).toHaveCount(0);
  await expectSound(page);
  await page.screenshot({});
});

// A manager of the whole company reads what an auditor does: the page of settings says so too. Who
// manages one team only may not see the groups of people, so has two tools less.
for (const [who, name, tools] of [
  ['manager', 'Daniel Okafor', '6 tools'],
  ['auditor', 'Helga Brandt', '6 tools'],
  ['unit-manager', 'Tomas Varga', '4 tools'],
] as const) {
  test(`the ${who} has a page of their own, with people on it once an admin allows that`, async ({
    page,
    request,
    signInAs,
  }) => {
    const connect = new ConnectPage(page);
    const token = await signInAs(who);
    await chooseAssistants(request, token, BOTH);
    await connect.shell.openShell();
    await connect.menuOf(name);
    await connect.way.click();
    await expect(connect.steps.last()).toHaveText(/Which of my courses are unfinished\?/);
    await expect(connect.group('Own learning')).toBeVisible();
    await expect(connect.group('People and teams')).toHaveCount(0);
    await expect(connect.group('Progress and reports')).toHaveCount(0);

    const groups = (['people', 'progress'] as const).map((id) => ({ id, on: true }));
    await chooseAssistants(request, token, { groups });
    await page.reload();
    await expect(connect.steps.last()).toHaveText(/Who is late in my team\?/);
    await expect(connect.group('People and teams')).toHaveText(tools);
    await expect(connect.group('Progress and reports')).toHaveText('5 tools');
    await expect(connect.group('Courses')).toHaveCount(0);
  });
}

test('an admin connects beside the switches, and the way there follows them', async ({
  page,
  signInAs,
}) => {
  const connect = new ConnectPage(page);
  await signInAs('it-admin');
  await connect.shell.openShell();
  await connect.menuOf('Asha Rao');
  await expect(connect.way).toHaveText('Connect ChatGPT');
  await connect.way.click();
  await expect(connect.shell.heading('Claude and ChatGPT')).toBeVisible();
  await expect(connect.card('Connect ChatGPT').getByText(LINK)).toBeVisible();

  await test.step('all assistants off: neither the link nor the item', async () => {
    await page.getByRole('switch', { name: 'Assistants' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Turn off' }).click();
    await expect(page.getByRole('switch', { name: 'ChatGPT' })).toBeDisabled();
    await expect(page.getByText(LINK)).toHaveCount(0);
    await expect(async () => {
      await connect.menuOf('Asha Rao');
      await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeVisible();
      const items = await connect.way.count();
      await page.keyboard.press('Escape');
      expect(items).toBe(0);
    }).toPass();
  });
});

test('with nothing to connect there is no item, and the address says so', async ({
  page,
  request,
  signInAs,
}) => {
  const connect = new ConnectPage(page);
  await chooseAssistants(request, await signInAs('author'), { ...BOTH, enabled: false });
  await connect.shell.openShell(CONNECT_PATH);
  await expect(connect.shell.main.getByText(NONE)).toBeVisible();
  await expect(page.getByText(LINK)).toHaveCount(0);
  await expectSound(page);
  await expect(await connect.menuOf('Mara Voss')).toHaveText([
    'Your account',
    'My learning',
    'Sign out',
  ]);
});

test('a person whose groups are all off is told so', async ({ page, request, signInAs }) => {
  const connect = new ConnectPage(page);
  const groups = (['learning', 'courses'] as const).map((id) => ({ id, on: false }));
  await chooseAssistants(request, await signInAs('author'), { ...BOTH, groups });
  await connect.shell.openShell(CONNECT_PATH);
  await expect(connect.shell.main.getByText(ALL_OFF)).toBeVisible();
  await expect(connect.steps).toHaveCount(2);
  await expectSound(page);
});

test('a slow answer keeps nobody waiting', async ({ page, request, signInAs }) => {
  const connect = new ConnectPage(page);
  const token = await signInAs('author');
  await chooseAssistants(request, token, BOTH);
  await controlMcp(request, token, { serverEnabled: true, waitMs: 6000 });
  await page.goto('/admin/courses', { waitUntil: 'commit' });
  await expect(connect.shell.main.getByRole('heading', { level: 1 })).toBeVisible({
    timeout: 5000,
  });
  await expect(async () => {
    await connect.shell.accountButton('Mara Voss').click();
    await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeVisible({ timeout: 300 });
  }).toPass();
  await expect(connect.way).toHaveCount(0);
  await expect(connect.way).toHaveText(WAY, { timeout: 10_000 });
});

test('the card and an open group fit every window', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  test.skip(isMobile, 'sets its own window size');
  test.slow();
  const connect = new ConnectPage(page);
  await chooseAssistants(request, await signInAs('author'), { ...BOTH, write: true });
  await connect.shell.openShell(CONNECT_PATH);
  await connect.group('Courses').click();
  await atEverySize(page, async () => {
    await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible();
    await expect(page.getByText(AGAIN)).toBeVisible();
    await expect(connect.toolsOf('Courses')).toHaveCount(11);
  });
});

test('steps and tools stand beside each other where there is room', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  test.skip(isMobile, 'sets its own window size');
  const connect = new ConnectPage(page);
  await chooseAssistants(request, await signInAs('author'), BOTH);
  await connect.shell.openShell(CONNECT_PATH);
  await connect.group('Courses').click();
  /** How many share the first one's line. */
  const inRow = (parts: typeof connect.steps) =>
    parts.evaluateAll((all) => {
      const tops = all.map((one) => one.getBoundingClientRect().top);
      return tops.filter((top) => Math.abs(top - tops[0]!) < 1).length;
    });
  for (const [width, steps, tools] of [
    [390, 1, 1],
    [768, 3, 1],
    [1280, 3, 2],
  ] as const) {
    await test.step(`${width} px`, async () => {
      await page.setViewportSize({ width, height: 860 });
      await expect.poll(() => inRow(connect.steps)).toBe(steps);
      await expect.poll(() => inRow(connect.toolsOf('Courses'))).toBe(tools);
    });
  }
});
