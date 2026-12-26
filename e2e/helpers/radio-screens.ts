import type { Locator, Page } from '@playwright/test';
import { COURSES } from '../mock-api/courses-data';
import { UNITS } from '../mock-api/org-tree-data';
import type { Persona } from '../mock-api/personas';
import { AdminShellPage } from '../pages/admin-shell-page';
import { CoursesPage, COURSES_PATH } from '../pages/courses-page';
import { LibraryPage } from '../pages/library-page';
import { OrgTreePage } from '../pages/org-tree-page';

interface RadioScreen {
  name: string;
  persona: Persona;
  /** Opens the screen and gives the part of it that has the radios. */
  open: (page: Page) => Promise<Locator>;
}

const settings = (path: string) => async (page: Page) => {
  await new AdminShellPage(page).openShell(`/admin/settings/${path}`);
  return page.getByRole('main');
};

/** Every admin screen with the radio group of the design system. */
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
      const library = new LibraryPage(page);
      await library.open();
      await library.startItem();
      return library.dialog;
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
  { name: 'email provider', persona: 'it-admin', open: settings('email') },
  {
    name: 'setup, email provider',
    persona: 'it-admin',
    open: async (page) => {
      await page.goto('/admin/setup?step=email');
      return page.getByRole('main');
    },
  },
];
