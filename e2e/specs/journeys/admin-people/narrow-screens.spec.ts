import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { addPerson, changeEmail } from '../../../helpers/people-api';
import { GROUP_FIXTURES } from '../../../mock-api/groups-data';
import { FIXTURES } from '../../../mock-api/people-data';
import { GroupsPage } from '../../../pages/groups-page';
import { PeoplePage } from '../../../pages/people-page';

test.skip(noMockApi, 'signs in through the mock API');

const HEIGHT = 800;

for (const width of [320, 360, 390]) {
  test(`an email too long to stand beside "Edit details" at ${width} px breaks only after its @`, async ({
    page,
    signInAs,
    request,
  }) => {
    await page.setViewportSize({ width, height: HEIGHT });
    const token = await signInAs('it-admin');
    const email = 'sam@northwindtraders.example';
    const id = await addPerson(request, token, { email, displayName: 'Sam Okafor' });
    const people = new PeoplePage(page);
    await people.openPerson(id);

    const domain = people.main.locator('p', { hasText: 'northwindtraders' });
    const lines = await domain.evaluate((line) => {
      const range = document.createRange();
      range.selectNodeContents(line.lastChild!);
      return range.getClientRects().length;
    });
    expect(lines, 'lines the part after the @ takes').toBe(1);
    await expect(people.button('Edit details')).toBeVisible();
  });
}

/** What each line of a text says, but for the last one. */
const endedLines = (text: Locator): Promise<string[]> =>
  text.evaluate((element) => {
    const letters: { top: number; letter: string }[] = [];
    const nodes = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (nodes.nextNode()) {
      const said = nodes.currentNode.textContent ?? '';
      [...said].forEach((letter, at) => {
        const range = document.createRange();
        range.setStart(nodes.currentNode, at);
        range.setEnd(nodes.currentNode, at + 1);
        letters.push({ top: Math.round(range.getBoundingClientRect().top), letter });
      });
    }
    const tops = [...new Set(letters.map(({ top }) => top))].slice(0, -1);
    return tops.map((top) =>
      letters
        .filter((one) => one.top === top)
        .map(({ letter }) => letter)
        .join(''),
    );
  });

for (const email of [
  'sam@northwindtraders.example',
  'maximiliane.vandenberghe@northwindtraders.example',
  'training.coordinator.north@learning.northwindtraders.example.org',
]) {
  test(`somebody without a name is headed by ${email}, never broken inside a word`, async ({
    page,
    signInAs,
    request,
  }) => {
    test.slow();
    const token = await signInAs('it-admin');
    await changeEmail(request, token, FIXTURES.noName, email);
    const people = new PeoplePage(page);
    await people.openPerson(FIXTURES.noName);
    const heading = people.main.getByRole('heading', { level: 1, name: email });
    await atEverySize(page, async () => {
      expect((await endedLines(heading)).filter((line) => !/[@.]$/.test(line))).toEqual([]);
      await expect(people.button('Edit details')).toBeVisible();
    });
  });
}

test('a long name of a group has the whole width of a phone', async ({ page, signInAs }) => {
  const groups = new GroupsPage(page);
  await signInAs('it-admin');
  await groups.openGroup(GROUP_FIXTURES.longName);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: HEIGHT });
    const name = await groups.main.getByRole('heading', { level: 1 }).boundingBox();
    const under = await groups.section('Members').boundingBox();
    expect(Math.round(name!.width), `the name at ${width} px`).toBe(Math.round(under!.width));
  }
});
