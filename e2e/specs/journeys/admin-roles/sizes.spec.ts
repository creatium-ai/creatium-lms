import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { expectDrawnAtTouchSize, expectTouchTarget } from '../../../helpers/targets';
import { UNITS } from '../../../mock-api/org-tree-data';

const SMALL_PHONE = { width: 360, height: 800 };
const DESKTOP = { width: 1366, height: 768 };
const SMALL_BUTTON = 34;
/** How wide the window is, in how many rows the five roles stand, and what is side by side. */
const LAYOUTS = [
  [{ width: 360 }, 3, false],
  [{ width: 768 }, 1, true],
  [{ width: 1280 }, 1, true],
] as const;
// A place in the list of holders, so the page has a way back and the pager is drawn.
const SECOND_PAGE = Buffer.from(
  JSON.stringify(['b', '00000000-0000-4000-8000-000000000000']),
).toString('base64url');

async function open(page: Page, query: string): Promise<void> {
  await page.goto(`/admin/roles${query}`);
  await page.waitForFunction(() => document.cookie.includes('lms_shell_layout='));
}

test.describe('the roles screen at every size', () => {
  test('the role cards, and the controls that give and remove a role', async ({
    page,
    signInAs,
    isMobile,
  }) => {
    test.slow();
    await signInAs('it-admin');
    await open(page, `?role=manager&unit=${UNITS.operations}`);
    const main = page.getByRole('main');
    const cards = main.getByRole('navigation', { name: 'Roles' });
    const give = main.getByRole('button', { name: 'Give this role' });
    await give.click();
    const controls = [
      ...(await cards.getByRole('link').all()),
      give,
      main.getByRole('button', { name: /^Give the Manager role/ }),
      main.getByRole('button', { name: /^Remove the Manager role/ }).first(),
      main.getByRole('button', { name: /^Make someone a manager/ }),
    ];
    await atEverySize(page, async () => {
      await expect(cards).toBeVisible();
      const hidden = await cards.evaluate((form) => {
        let most = 0;
        for (let box = form.parentElement; box; box = box.parentElement) {
          most = Math.max(most, box.scrollWidth - box.clientWidth);
        }
        return most;
      });
      expect(hidden, 'what the cards hide to its side').toBeLessThanOrEqual(1);
      for (const control of controls) {
        await control.scrollIntoViewIfNeeded();
        // All of it but for a part of a pixel, which the browser does not scroll for.
        await expect(control).toBeInViewport({ ratio: 0.98 });
        if (isMobile) {
          await expectTouchTarget(control, 'a control of the roles page');
        }
      }
    });
  });

  test('who has the role stands beside what they can do, and under it on a phone', async ({
    page,
    signInAs,
  }) => {
    test.slow();
    await signInAs('it-admin');
    await open(page, '');
    const main = page.getByRole('main');
    const tops = (parts: Locator): Promise<number[]> =>
      parts.evaluateAll((all) => all.map((part) => Math.round(part.getBoundingClientRect().top)));
    for (const [{ width }, rowsOfCards, sideBySide] of LAYOUTS) {
      await test.step(`${width} wide`, async () => {
        await page.setViewportSize({ width, height: 800 });
        const cards = main.getByRole('navigation', { name: 'Roles' }).getByRole('link');
        await expect(cards.first()).toBeVisible();
        expect(new Set(await tops(cards)).size).toBe(rowsOfCards);
        const [who, can] = await tops(
          main.getByRole('heading', { level: 3 }).filter({ hasText: /^Wh/ }),
        );
        expect(who === can).toBe(sideBySide);
      });
    }
  });

  test('giving a role: the question and both answers stay on screen', async ({
    page,
    signInAs,
  }) => {
    test.slow();
    await signInAs('it-admin');
    await open(page, '?role=author');
    const main = page.getByRole('main');
    await main.getByRole('button', { name: 'Give this role' }).click();
    await main.getByRole('button', { name: /^Give the Creator role/ }).click();
    await page.getByRole('combobox', { name: 'Find a person' }).fill('mbeki');
    await page.getByRole('option', { name: /Grace Mbeki/ }).click();
    const dialog = page.getByRole('alertdialog');
    await atEverySize(page, async () => {
      for (const name of ['Cancel', 'Give role']) {
        await expect(dialog.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
      }
    });
  });

  const TAKING = [
    ['a role', /^Remove the Manager role/, 'Remove role'],
    ['a manager', /^Remove .* as a manager of/, 'Remove manager'],
  ] as const;
  for (const [what, button, yes] of TAKING) {
    test(`taking ${what} away: the question and both answers stay on screen`, async ({
      page,
      signInAs,
    }) => {
      test.slow();
      await signInAs('it-admin');
      await open(page, `?role=manager&unit=${UNITS.operations}`);
      await page.getByRole('main').getByRole('button', { name: button }).first().click();
      const dialog = page.getByRole('alertdialog');
      await atEverySize(page, async () => {
        for (const name of ['Cancel', yes]) {
          await expect(dialog.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
        }
      });
    });
  }

  test('a page as narrow as a phone draws Remove and the pager at touch size', async ({
    page,
    signInAs,
  }) => {
    await signInAs('it-admin');
    await page.setViewportSize(SMALL_PHONE);
    await open(page, `?role=manager&after=${SECOND_PAGE}&unit=${UNITS.operations}`);
    const main = page.getByRole('main');
    const controls = [
      main.getByRole('button', { name: /^Remove the Manager role/ }).first(),
      main.getByRole('button', { name: /^Remove .* as a manager of Operations$/ }),
      main.getByRole('button', { name: 'First page', exact: true }),
      main.getByRole('button', { name: 'Next', exact: true }),
    ];
    for (const control of controls) {
      await expect(control).toHaveCount(1);
      await expectDrawnAtTouchSize(control, 'a control of the roles page');
    }
  });

  test('a wide page keeps Remove small, and draws each control once', async ({
    page,
    signInAs,
  }) => {
    await signInAs('it-admin');
    await page.setViewportSize(DESKTOP);
    await open(page, `?role=manager&after=${SECOND_PAGE}&unit=${UNITS.operations}`);
    const main = page.getByRole('main');
    const remove = main.getByRole('button', { name: /^Remove .* as a manager of Operations$/ });
    await expect(remove).toHaveCount(1);
    expect((await remove.boundingBox())?.height).toBe(SMALL_BUTTON);
    await expect(main.getByRole('button', { name: 'First page', exact: true })).toHaveCount(1);
  });
});
