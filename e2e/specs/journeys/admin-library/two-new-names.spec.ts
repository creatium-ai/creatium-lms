import type { Locator, Page } from '@playwright/test';
import { collectPageProblems } from '../../../fixtures/page-problems';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectTouchTarget } from '../../../helpers/targets';
import { LibraryPage } from '../../../pages/library-page';
import { PageWriter } from '../../../pages/page-writer';

const LONG = 180_000;
const FIRST = 'Spring plan';
const THEIRS = 'Spring plan for new people';
const MINE = 'Spring plan for the whole team';
const WORDS = 'Meet the team, then read the handbook.';
const LONG_NAME =
  'Spring plan for new people and those who come back. '.repeat(4).slice(0, 199) + 'x';
const renamedTo = (name: string) => `Someone else renamed this page to “${name}”.`;

test.skip(noMockApi, 'signs in through the mock API');

/** A page in use cannot be edited in place. Let the editor create its replacement through the API. */
async function requireReplacement(page: Page, problems: string[]): Promise<() => void> {
  const origin = new URL(page.url()).origin;
  const conflicts: string[] = [];
  await page.route(
    (url) => url.origin === origin && /^\/admin-api\/lesson-pages\/[^/]+$/.test(url.pathname),
    (route) => {
      const request = route.request();
      if (request.method() !== 'PUT') {
        return route.fallback();
      }
      conflicts.push(request.url());
      return route.fulfill({ status: 409, json: { error: { code: 'conflict' } } });
    },
  );
  return () => {
    expect(conflicts, 'one in-place edit was refused').toHaveLength(1);
    expect([...problems].sort()).toEqual(
      [
        `HTTP 409: ${conflicts[0]}`,
        'console error: Failed to load resource: the server responded with a status of 409 (Conflict)',
      ].sort(),
    );
  };
}

async function writeFirst(page: Page): Promise<void> {
  const library = new LibraryPage(page);
  const writer = new PageWriter(page);
  await library.open();
  await library.button('Add to library').click();
  await library.choice('Write a page').click();
  await writer.title.fill(FIRST);
  await writer.words.fill(WORDS);
  await writer.done();
  await expect(writer.screen).toHaveCount(0);
}

async function openAgain(page: Page): Promise<PageWriter> {
  const library = new LibraryPage(page);
  const writer = new PageWriter(page);
  await library.chooseAction(FIRST, 'Edit');
  await expect(writer.words).toContainText(WORDS);
  return writer;
}

/** One person gives the page a name, then the other one, who had it open all the while. */
async function bothRename(page: Page, second: Page, name: string): Promise<PageWriter> {
  await writeFirst(page);
  await new LibraryPage(second).open();
  const mine = await openAgain(page);
  const theirs = await openAgain(second);
  await theirs.title.fill(name);
  await theirs.done();
  await expect(theirs.screen).toHaveCount(0);

  await mine.title.fill(MINE);
  await mine.done();
  await expect(mine.note).toHaveText(renamedTo(name));
  await expect(mine.title).toHaveValue(MINE);
  return mine;
}

const linesOf = (text: Locator): Promise<number> =>
  text.evaluate((node) =>
    Math.round(node.clientHeight / Number.parseFloat(getComputedStyle(node).lineHeight)),
  );

test.describe('two people give a page of the library a new name', () => {
  for (const [choice, kept] of [
    ['Show theirs', THEIRS],
    ['Keep mine', MINE],
  ] as const) {
    test(`the second one hears of it and chooses: ${choice}`, async ({
      page,
      context,
      signInAs,
      isMobile,
    }) => {
      test.setTimeout(LONG);
      await signInAs('admin');
      const second = await context.newPage();
      const problems = collectPageProblems(second);
      const mine = await bothRename(page, second, THEIRS);
      await atEverySize(page, async () => {
        await expect(mine.button('Show theirs')).toBeInViewport();
        await expect(mine.button('Keep mine')).toBeInViewport();
      });
      if (isMobile) {
        await expectTouchTarget(mine.button(choice), choice);
      }

      await mine.button(choice).click();
      await expect(mine.title).toHaveValue(kept);
      await expect(mine.note).not.toHaveText(renamedTo(THEIRS));
      await mine.done();
      await expect(mine.screen).toHaveCount(0);
      const library = new LibraryPage(page);
      await expect(library.itemMenu(kept)).toBeVisible();
      await expect(library.itemMenu(kept === MINE ? THEIRS : MINE)).toHaveCount(0);
      expect(problems).toEqual([]);
    });
  }

  test('asks before replacing words saved after the rename warning', async ({
    context,
    signInAs,
  }) => {
    test.setTimeout(LONG);
    await signInAs('admin');
    const page = await context.newPage();
    const second = await context.newPage();
    const problems = collectPageProblems(page);
    const otherProblems = collectPageProblems(second);
    const mine = await bothRename(page, second, THEIRS);
    const otherLibrary = new LibraryPage(second);
    const theirs = new PageWriter(second);
    const theirWords = 'Start with the new handbook.';
    const myWords = 'Start by meeting your mentor.';
    const checkMine = await requireReplacement(page, problems);
    const checkTheirs = await requireReplacement(second, otherProblems);

    await otherLibrary.chooseAction(THEIRS, 'Edit');
    await expect(theirs.words).toContainText(WORDS);
    await theirs.words.fill(theirWords);
    await theirs.done();
    await expect(theirs.screen).toHaveCount(0);

    await mine.words.fill(myWords);
    await expect(mine.note).toContainText('Its words there are not these.');
    await expect(mine.words).toContainText(myWords);
    await expect(mine.button('Keep mine')).toHaveCount(0);
    await otherLibrary.chooseAction(THEIRS, 'Edit');
    await expect(theirs.words).toContainText(theirWords);
    await theirs.done();
    await expect(theirs.screen).toHaveCount(0);

    await mine.done();
    await expect(mine.screen).toHaveCount(0);
    await second.reload();
    await otherLibrary.chooseAction(MINE, 'Edit');
    await expect(theirs.words).toContainText(myWords);
    checkMine();
    checkTheirs();
  });

  test('a long name from the other one leaves the tools and Done where they are', async ({
    page,
    context,
    signInAs,
  }) => {
    test.setTimeout(LONG);
    await signInAs('admin');
    const mine = await bothRename(page, await context.newPage(), LONG_NAME);
    await expect(mine.note).toHaveAttribute('title', renamedTo(LONG_NAME));
    await atEverySize(page, async () => {
      expect(await linesOf(mine.note)).toBe(2);
      await expect(mine.button('Done')).toBeInViewport({ ratio: 1 });
      await expect(mine.tools).toBeInViewport();
      await expect(mine.button('Show theirs')).toBeInViewport({ ratio: 1 });
      await expect(mine.button('Keep mine')).toBeInViewport({ ratio: 1 });
    });
  });
});
