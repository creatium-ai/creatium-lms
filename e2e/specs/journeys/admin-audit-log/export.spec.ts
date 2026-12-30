import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test as browserTest, type Page } from '@playwright/test';
import { collectPageProblems } from '../../../fixtures/page-problems';
import { ACCESS_TOKEN_COOKIE, expect, test } from '../../../fixtures/test';
import { expectTouchTarget } from '../../../helpers/targets';
import { AUDIT_CUT_OFF } from '../../../mock-api/audit';

const AUDIT_PATH = '/admin/settings/audit-log';
const PAGE_SIZE = 50;

async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`${AUDIT_PATH}${query}`);
  await page.waitForFunction(() => document.cookie.includes('lms_shell_layout='));
}
const exportButton = (page: Page) =>
  page.getByRole('main').getByRole('button', { name: 'Export CSV' });

async function exported(page: Page): Promise<{ name: string; records: string[] }> {
  const saved = page.waitForEvent('download');
  await exportButton(page).click();
  const file = await saved;
  const [, ...records] = (await readFile(await file.path(), 'utf8')).trimEnd().split('\r\n');
  return { name: file.suggestedFilename(), records };
}

test.describe('the audit log as a file', () => {
  test('holds every record the filters leave, not only this page', async ({
    page,
    signInAs,
    isMobile,
  }) => {
    await signInAs('admin');
    await open(page);
    if (isMobile) {
      await expectTouchTarget(exportButton(page), 'Export CSV');
    }
    const all = await exported(page);
    expect(all.name).toMatch(/^audit-log-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(all.records.length).toBeGreaterThan(PAGE_SIZE);

    await open(page, '?group=roles');
    const roles = await exported(page);
    expect(roles.records).toHaveLength(5);
    expect(roles.records.every((record) => record.includes('role'))).toBe(true);
  });

  test('cannot be asked for when there is nothing in it', async ({ page, signInAs }) => {
    await signInAs('it-admin');
    await open(page, '?from=2002-01-01T00:00:00.000Z&to=2002-01-02T00:00:00.000Z');
    await expect(exportButton(page)).toBeDisabled();
  });

  test('is not given to a manager who asks for its address', async ({ page, signInAs }) => {
    await signInAs('manager');
    await open(page);
    // Not from the page itself: a refused request there fails the test.
    const answer = await page.request.get(`${AUDIT_PATH}/export`);
    expect(answer.status()).toBe(403);
  });
});

// This journey deliberately receives HTTP 502, which the shared page fixture flags as unexpected.
browserTest(
  'an interrupted audit CSV saves nothing and can be retried',
  async ({ page, baseURL }) => {
    const problems = collectPageProblems(page);
    const value = `admin${AUDIT_CUT_OFF}${randomUUID()}`;
    await page.context().addCookies([{ name: ACCESS_TOKEN_COOKIE, value, url: baseURL }]);
    await open(page, '?group=roles');
    const downloads: string[] = [];
    page.on('download', (file) => downloads.push(file.suggestedFilename()));
    const refused = page.waitForResponse(
      (response) => new URL(response.url()).pathname === `${AUDIT_PATH}/export`,
    );
    await exportButton(page).click();
    const response = await refused;
    expect(response.status()).toBe(502);
    expect(response.headers()['content-disposition']).toBeUndefined();
    await expect(page.getByText('The file could not be made just now. Try again.')).toBeVisible();
    expect(downloads).toEqual([]);

    const file = await exported(page);
    const again = await exported(page);
    for (const { records } of [file, again]) {
      expect(records).toHaveLength(5);
      expect(records.every((record) => record.includes('role'))).toBe(true);
    }
    expect(downloads).toEqual([file.name, again.name]);
    const expected = [
      `HTTP 502: ${response.url()}`,
      'console error: Failed to load resource: the server responded with a status of 502 (Bad Gateway)',
    ];
    expect(problems.filter((problem) => !expected.includes(problem))).toEqual([]);
  },
);
