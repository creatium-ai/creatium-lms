import { expect, type Locator, type Page } from '@playwright/test';
import { COURSES } from '../mock-api/courses-data';
import { DIVIDED } from '../mock-api/modules-data';
import { UNITS } from '../mock-api/org-tree-data';
import type { Persona } from '../mock-api/personas';
import { AdminShellPage } from '../pages/admin-shell-page';
import { CoursesPage, COURSES_PATH } from '../pages/courses-page';
import { ModulesPage } from '../pages/modules-page';
import { OrgTreePage } from '../pages/org-tree-page';

interface RadioScreen {
  name: string;
  persona: Persona;
  /** The email settings offer a choice only to a company without email. */
  withoutEmail?: true;
  /** Opens the screen and gives the part of it that has the radios. */
  open: (page: Page) => Promise<Locator>;
}

const settings = (path: string) => async (page: Page) => {
  await new AdminShellPage(page).openShell(`/admin/settings/${path}`);
  return page.getByRole('main');
};

/** The admin screens with the radio group of the design system. */
export const RADIO_SCREENS: readonly RadioScreen[] = [
  {
    name: 'course form',
    persona: 'admin',
    open: async (page) => {
      const courses = new CoursesPage(page);
      await courses.open(`${COURSES_PATH}/${COURSES.link}/edit`);
      return courses.main;
    },
  },
  {
    name: 'lesson dialog',
    persona: 'admin',
    open: async (page) => {
      const modules = new ModulesPage(page);
      await modules.open(COURSES.divided);
      await modules.choose(modules.itemMenu(DIVIDED.tour), 'Change');
      return modules.courses.dialog;
    },
  },
  {
    name: 'new team',
    persona: 'it-admin',
    open: async (page) => {
      const org = new OrgTreePage(page);
      await org.open();
      await org.button('Add team').click();
      await org.dialog().getByRole('button', { name: /^Kind/ }).click();
      return org.dialog();
    },
  },
  {
    name: 'move a team',
    persona: 'it-admin',
    open: async (page) => {
      const org = new OrgTreePage(page);
      await org.open(UNITS.sales);
      await org.choose('Move');
      return org.dialog();
    },
  },
  {
    name: 'outside tool',
    persona: 'it-admin',
    open: async (page) => {
      const main = await settings('outside-tools')(page);
      await main.getByRole('button', { name: 'Add tool' }).click();
      return page.getByRole('dialog');
    },
  },
  { name: 'AI provider', persona: 'it-admin', open: settings('ai') },
  { name: 'email provider', persona: 'it-admin', withoutEmail: true, open: settings('email') },
  {
    name: 'setup, email provider',
    persona: 'it-admin',
    withoutEmail: true,
    open: async (page) => {
      await page.goto('/admin/setup?step=content');
      // The page ignores a press in its first moment, as a double tap.
      await expect(async () => {
        await page.getByRole('button', { name: 'Skip', exact: true }).click();
        await expect(page.getByRole('radio', { name: 'Microsoft 365' })).toBeVisible();
      }).toPass();
      return page.getByRole('main');
    },
  },
];
