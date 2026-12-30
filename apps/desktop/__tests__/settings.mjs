/* global window */
import { siteWindow } from './runtime.mjs';
import assert from 'node:assert/strict';
import { expect as check } from '@playwright/test';

const expected = check.configure({ timeout: 15000 });
const company = '65a86b38-2a1a-451d-988b-0ea7431f39e0';
const requests = [];
export const fixture = { courses: [] };
const endpoint = '/learner-api/me/courses?lms=' + company;
export const companyCookie =
  'lms_company=' + company + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=600';
const firstCookies = 'fictional=one; lms_company=' + company;
export const companyPage = '<script>localStorage.setItem("lms_open","' + company + '")</script>';

export function accountList(request) {
  const path = request.headers.cookie?.includes('fictional=one') ? '/one' : '/two';
  return `<a href="/account/lms/open?id=${company}"><strong>Art school</strong>
    <span data-address="wide">${request.headers.host}${path}</span></a>`;
}

export function serveCourses(request, response) {
  requests.push([request.url, request.headers['sec-fetch-site'], request.headers.cookie]);
  response.setHeader('Content-Type', 'application/json');
  const nextCursor = request.url === endpoint ? 'second' : null;
  const items = nextCursor && request.headers.cookie === firstCookies ? fixture.courses : [];
  response.end(JSON.stringify({ items, nextCursor }));
}

export async function openTool(app, site, menuId) {
  const windowId = await (
    await (site.url().startsWith('file:') ? app.browserWindow(site) : siteWindow(app, site))
  ).evaluate((win) => win.id);
  const opened = app.waitForEvent('window', { timeout: 20000 });
  await app.evaluate(
    ({ BrowserWindow, Menu, app }, { id, menuId }) => {
      const win = BrowserWindow.fromId(id);
      app.emit('browser-window-focus', {}, win);
      const item = Menu.getApplicationMenu().getMenuItemById(menuId);
      if (!item?.enabled) {
        throw new Error('Missing course menu action');
      }
      item.click(item, win);
    },
    { id: windowId, menuId },
  );
  return opened;
}

async function edit(app, site) {
  const editor = await openTool(app, site, 'course-notifications');
  await expected(editor.locator('nav button')).toHaveText([
    'General',
    'Notifications',
    'Calendar',
    'Shortcut',
    'Your LMSs',
  ]);
  await expected(editor.locator('nav [aria-current]')).toHaveText('Notifications');
  await expected(editor.locator('#enabled')).toBeEnabled();
  return editor;
}

async function save(page) {
  const closed = page.waitForEvent('close', { timeout: 25000 });
  await page.getByRole('button', { name: 'Save changes' }).click();
  await closed;
}

export async function checkReminderSettings(app, first, second, capture) {
  assert.ok(await first.evaluate(() => !('reminders' in window)));
  const editor = await edit(app, first);
  await expected(editor.locator('#enabled')).not.toBeChecked();
  assert.equal(requests.length, 0);
  await editor.locator('#enabled').check();
  await editor.locator('#upcoming').uncheck();
  await editor.locator('#assigned').uncheck();
  await editor.getByText('Save changes').click();
  await expected(editor.getByRole('alert')).toContainText('Select at least one');
  await editor.locator('#assigned').check();
  await editor.locator('#upcoming').check();
  await editor.evaluate(
    () =>
      new Promise((resolve) =>
        window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)),
      ),
  );
  await capture(editor, '05-course-notifications');
  await save(editor);
  assert.deepEqual(requests, [
    [endpoint, 'same-origin', firstCookies],
    [endpoint + '&cursor=second', 'same-origin', firstCookies],
  ]);
  const other = await edit(app, second);
  await expected(other.locator('#enabled')).not.toBeChecked();
  await other.locator('#enabled').check();
  await other.getByText('Cancel').click();
  const canceled = await edit(app, second);
  await expected(canceled.locator('#enabled')).not.toBeChecked();
  await canceled.close();
  const original = await edit(app, first);
  await expected(original.locator('#enabled')).toBeChecked();
  await original.locator('#enabled').uncheck();
  await save(original);
  assert.equal(requests.length, 2);
}
