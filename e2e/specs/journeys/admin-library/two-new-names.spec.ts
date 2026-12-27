import type { Page } from '@playwright/test';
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
const CHANGED = 'Someone else changed this page.';

test.skip(noMockApi, 'signs in through the mock API');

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
      await writeFirst(page);
      const second = await context.newPage();
      const problems = collectPageProblems(second);
      await new LibraryPage(second).open();
      const mine = await openAgain(page);
      const theirs = await openAgain(second);
      await theirs.title.fill(THEIRS);
      await theirs.done();
      await expect(theirs.screen).toHaveCount(0);

      await mine.title.fill(MINE);
      await mine.done();
      await expect(mine.note).toHaveText(CHANGED);
      await expect(mine.title).toHaveValue(MINE);
      await atEverySize(page, async () => {
        await expect(mine.button('Show theirs')).toBeInViewport();
        await expect(mine.button('Keep mine')).toBeInViewport();
      });
      if (isMobile) {
        await expectTouchTarget(mine.button(choice), choice);
      }

      await mine.button(choice).click();
      await expect(mine.title).toHaveValue(kept);
      await expect(mine.note).not.toHaveText(CHANGED);
      await mine.done();
      await expect(mine.screen).toHaveCount(0);
      const library = new LibraryPage(page);
      await expect(library.itemMenu(kept)).toBeVisible();
      await expect(library.itemMenu(kept === MINE ? THEIRS : MINE)).toHaveCount(0);
      expect(problems).toEqual([]);
    });
  }
});
