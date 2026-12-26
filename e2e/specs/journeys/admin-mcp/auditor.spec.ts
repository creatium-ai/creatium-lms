import { expect, test } from '../../../fixtures/test';
import { chooseAssistants } from '../../../helpers/mcp-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { CONNECT_PATH, ConnectPage } from '../../../pages/connect-page';

test.skip(noMockApi, 'signs in through the mock API');

const SETTINGS = '/admin/settings/mcp';
const TOOLS = {
  'People and teams': [
    'Find people',
    'One person',
    'List groups',
    'People in a group',
    'List teams',
    'People in a team',
  ],
  'Progress and reports': [
    'Progress overview',
    'Progress by course',
    'Learners of a course',
    'Progress of a person',
    'Progress by team',
  ],
};

test('an auditor finds the page in their menu, with the tools about everyone and no courses', async ({
  page,
  request,
  signInAs,
}) => {
  const connect = new ConnectPage(page);
  const groups = (['people', 'progress'] as const).map((id) => ({ id, on: true }));
  await chooseAssistants(request, await signInAs('auditor'), {
    chatgpt: true,
    claude: true,
    groups,
  });
  await connect.shell.openShell();
  await expect(await connect.menuOf('Helga Brandt')).toHaveText([
    'Your account',
    'My learning',
    'Connect Claude or ChatGPT',
    'Sign out',
  ]);
  await connect.way.click();
  await expect(page).toHaveURL(new RegExp(`${CONNECT_PATH}$`));
  await expect(connect.group('Own learning')).toHaveText('5 tools');
  await expect(connect.group('Courses')).toHaveCount(0);
  await expect(page.getByRole('switch')).toHaveCount(0);

  for (const [name, tools] of Object.entries(TOOLS)) {
    await test.step(`${name} lists each of its tools`, async () => {
      await connect.group(name).click();
      await expect(connect.toolsOf(name)).toHaveText(tools.map((tool) => `${tool}Reads`));
    });
  }
  await expectSound(page);

  await test.step('the switches are not theirs', async () => {
    await page.goto(SETTINGS);
    await expect(connect.shell.main.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('switch')).toHaveCount(0);
  });
});
