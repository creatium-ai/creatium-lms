import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { atEverySize } from '../../../helpers/every-size';
import { AdminShellPage } from '../../../pages/admin-shell-page';
import { CoursesPage } from '../../../pages/courses-page';
import { LIBRARY_PATH } from '../../../pages/library-page';

const TOOL = 'Practice coach';
const COURSE = 'Hard conversations';

const nameField = (page: Page) => page.getByRole('textbox', { name: /^Course name/ });
const toolField = (page: Page) => page.getByRole('combobox', { name: 'Outside tool' });

test.describe('a course from an outside tool', () => {
  test('is made from the tool in Settings, then published', async ({ page, signInAs }) => {
    await signInAs('it-admin');
    const shell = new AdminShellPage(page);
    await shell.openShell('/admin/settings/outside-tools');
    await page.getByRole('button', { name: `Actions for ${TOOL}` }).click();
    await page.getByRole('menuitem', { name: 'Add to library' }).click();
    await expect(shell.heading('Assessment or outside tool')).toBeVisible();
    await expect(toolField(page)).toContainText(TOOL);
    await expectNoA11yViolations(page);
    await nameField(page).fill(COURSE);
    await page.getByRole('button', { name: 'Save as draft' }).click();
    await expect(shell.main).toContainText('Course saved as a draft.');
    await expect(shell.main).toContainText('Outside tool');
    const courses = new CoursesPage(page);
    await courses.publishDraft();
    await expect(courses.heading('Your course is live')).toBeVisible();
  });

  test('is started from the library, which says how it is assigned', async ({ page, signInAs }) => {
    await signInAs('admin');
    const shell = new AdminShellPage(page);
    await shell.openShell(LIBRARY_PATH);
    await page.getByRole('button', { name: 'Add to library' }).click();
    const popup = page.getByRole('dialog', { name: 'What do you want to add?' });
    const entry = popup.getByRole('button', { name: 'Assessment', exact: true });
    await expect(popup).toContainText('assigned on their own for now');
    await expectNoA11yViolations(page);
    await entry.click();
    await expect(toolField(page)).toBeVisible();
    await page.getByRole('link', { name: 'Cancel' }).click();
    await expect(shell.heading('Library')).toBeVisible();
  });

  test('fits every screen', async ({ page, signInAs }) => {
    await signInAs('admin');
    await new AdminShellPage(page).openShell('/admin/courses/library/tool');
    await atEverySize(page, async () => {
      await expect(toolField(page)).toBeVisible();
    });
  });
});
