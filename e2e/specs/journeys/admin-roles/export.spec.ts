import { readFile } from 'node:fs/promises';
import { expect, test } from '../../../fixtures/test';

test('the role report downloads one row per assignment', async ({ page, signInAs }) => {
  await signInAs('admin');
  await page.goto('/admin/roles');
  await page.waitForFunction(() => document.cookie.includes('lms_shell_layout='));
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export all roles (CSV)' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^role-assignments-\d{4}-\d{2}-\d{2}\.csv$/);
  const rows = (await readFile(await file.path(), 'utf8')).trimEnd().split('\r\n');
  expect(rows).toHaveLength(3);
  expect(rows[0]).toContain('"Name","Email","Status","Role"');
  expect(rows[1]).toContain('"priya.shah@example.org","active","Admin"');
  expect(rows[2]).toContain('"priya.shah@example.org","active","Creator"');
});
